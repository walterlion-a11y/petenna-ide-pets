import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import {
  CallToolRequestSchema,
  ListResourcesRequestSchema,
  ListToolsRequestSchema,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PLUGIN_ROOT = path.resolve(__dirname, '..');
const APP_URI = 'ui://petenna/pet.html';

function parseArg(flag, fallback) {
  const idx = process.argv.indexOf(flag);
  if (idx !== -1 && process.argv[idx + 1]) return process.argv[idx + 1];
  const prefix = `${flag}=`;
  const hit = process.argv.find((a) => a.startsWith(prefix));
  return hit ? hit.slice(prefix.length) : fallback;
}

const DATA_DIR = parseArg('--data-dir', path.join(os.homedir(), '.petenna-antigravity-data'));
const PREFS_FILE = path.join(DATA_DIR, 'prefs.json');

function readPrefs() {
  try {
    if (fs.existsSync(PREFS_FILE)) {
      return JSON.parse(fs.readFileSync(PREFS_FILE, 'utf8'));
    }
  } catch {
    // ignore corrupt prefs
  }
  return {};
}

function writePrefs(patch) {
  try {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const next = { ...readPrefs(), ...patch };
    fs.writeFileSync(PREFS_FILE, JSON.stringify(next, null, 2), 'utf8');
    return next;
  } catch {
    return patch;
  }
}

function scanPetsDir(dir, source) {
  const out = [];
  if (!dir || !fs.existsSync(dir)) return out;
  let entries;
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const petDir = path.join(dir, ent.name);
    const spritePath = path.join(petDir, 'spritesheet.webp');
    if (!fs.existsSync(spritePath)) continue;
    let id = ent.name;
    let displayName = ent.name;
    const jsonPath = path.join(petDir, 'pet.json');
    if (fs.existsSync(jsonPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
        if (meta.id) id = String(meta.id);
        if (meta.displayName) displayName = String(meta.displayName);
      } catch {
        // fallback to directory name
      }
    }
    out.push({ id, displayName, source, spritePath });
  }
  return out;
}

function getAllPets() {
  const map = new Map();
  for (const p of scanPetsDir(path.join(PLUGIN_ROOT, 'pets'), 'bundled')) {
    map.set(p.id, p);
  }
  for (const p of scanPetsDir(path.join(os.homedir(), '.codex', 'pets'), 'codex')) {
    if (!map.has(p.id)) map.set(p.id, p);
  }
  return Array.from(map.values());
}

const server = new Server(
  { name: 'petenna-pet', version: '0.1.0' },
  { capabilities: { tools: {}, resources: {} } }
);

server.setRequestHandler(ListResourcesRequestSchema, async () => ({
  resources: [
    {
      uri: APP_URI,
      name: 'Petenna Pet Companion',
      description: 'Interactive photorealistic coding pet powered by Petenna.',
      mimeType: 'text/html;profile=mcp-app',
      _meta: {
        ui: {
          prefersBorder: false,
        },
      },
    },
  ],
}));

server.setRequestHandler(ReadResourceRequestSchema, async (req) => {
  if (req.params.uri !== APP_URI) {
    throw new Error(`Unknown resource: ${req.params.uri}`);
  }
  const htmlPath = process.env.PETENNA_APP_HTML || path.join(PLUGIN_ROOT, 'dist', 'pet-app.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  return {
    contents: [
      {
        uri: APP_URI,
        mimeType: 'text/html;profile=mcp-app',
        text: html,
      },
    ],
  };
});

server.setRequestHandler(ListToolsRequestSchema, async () => ({
  tools: [
    {
      name: 'open_petenna_pet',
      title: 'Petenna 萌宠',
      description:
        'Open or update the Petenna photorealistic coding pet in the side pane. All arguments are optional; pass {} to open with the saved pet.',
      inputSchema: {
        type: 'object',
        properties: {
          petId: {
            type: 'string',
            description: 'Optional pet ID (e.g. petenna-corgi, petenna-bichon, petenna-persian, petenna-sheltie, petenna-cat).',
          },
          mood: {
            type: 'string',
            enum: ['idle', 'running', 'waiting', 'jumping', 'waving', 'review', 'sleep'],
            description: 'Optional mood state for the pet.',
          },
          message: {
            type: 'string',
            description: 'Optional short speech bubble shown next to the pet.',
          },
        },
      },
      _meta: {
        ui: {
          resourceUri: APP_URI,
        },
        'com.google.antigravity/ui': {
          entrypoints: [
            { type: 'aux_pane', title: 'Petenna 萌宠' },
            { type: 'global', title: 'Petenna 萌宠' },
          ],
        },
      },
    },
    {
      name: 'petenna_get_sprite',
      title: 'Load Pet Sprite',
      description: 'App-only tool that returns the base64 WebP spritesheet for one pet.',
      inputSchema: {
        type: 'object',
        properties: {
          petId: { type: 'string' },
        },
        required: ['petId'],
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
    {
      name: 'petenna_save_prefs',
      title: 'Save Pet Preferences',
      description: 'App-only tool that persists the selected pet ID across reloads.',
      inputSchema: {
        type: 'object',
        properties: {
          selectedPetId: { type: 'string' },
        },
        required: ['selectedPetId'],
      },
      _meta: {
        ui: {
          visibility: ['app'],
        },
      },
    },
  ],
}));

server.setRequestHandler(CallToolRequestSchema, async (req) => {
  const { name, arguments: args = {} } = req.params;

  if (name === 'open_petenna_pet') {
    const pets = getAllPets();
    const prefs = readPrefs();
    let selectedPetId =
      (typeof args.petId === 'string' && pets.some((p) => p.id === args.petId) ? args.petId : null) ||
      (typeof prefs.selectedPetId === 'string' && pets.some((p) => p.id === prefs.selectedPetId)
        ? prefs.selectedPetId
        : null) ||
      (pets[0] ? pets[0].id : 'petenna-corgi');

    if (typeof args.petId === 'string' && pets.some((p) => p.id === args.petId)) {
      writePrefs({ selectedPetId });
    }

    const mood = typeof args.mood === 'string' ? args.mood : 'waving';
    const message = typeof args.message === 'string' ? args.message : '';
    const active = pets.find((p) => p.id === selectedPetId) || pets[0];
    const catalog = pets.map(({ id, displayName, source }) => ({ id, displayName, source }));

    return {
      content: [
        {
          type: 'text',
          text: `Petenna pet "${active ? active.displayName : selectedPetId}" is ready in the side pane (mood: ${mood}). Available pets: ${catalog.map((p) => p.id).join(', ')}.`,
        },
      ],
      structuredContent: {
        selectedPetId,
        mood,
        message,
        pets: catalog,
      },
    };
  }

  if (name === 'petenna_get_sprite') {
    const pets = getAllPets();
    const target = pets.find((p) => p.id === args.petId) || pets[0];
    if (!target) {
      return {
        isError: true,
        content: [{ type: 'text', text: `Pet not found: ${args.petId}` }],
      };
    }
    const b64 = fs.readFileSync(target.spritePath).toString('base64');
    return {
      content: [{ type: 'text', text: `Loaded sprite for ${target.id}` }],
      structuredContent: {
        petId: target.id,
        displayName: target.displayName,
        dataUrl: `data:image/webp;base64,${b64}`,
      },
    };
  }

  if (name === 'petenna_save_prefs') {
    const selectedPetId = typeof args.selectedPetId === 'string' ? args.selectedPetId : 'petenna-corgi';
    const saved = writePrefs({ selectedPetId });
    return {
      content: [{ type: 'text', text: `Saved pet preference: ${selectedPetId}` }],
      structuredContent: saved,
    };
  }

  return {
    isError: true,
    content: [{ type: 'text', text: `Unknown tool: ${name}` }],
  };
});

const transport = new StdioServerTransport();
await server.connect(transport);
