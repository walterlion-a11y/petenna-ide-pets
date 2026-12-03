---
name: petenna-pet
description: Open and interact with the Petenna photorealistic coding pet in Antigravity's side pane, switch between bundled pets or custom pets from ~/.codex/pets, and update the pet's mood while coding.
---

# Petenna Pet Companion

Use the `open_petenna_pet` MCP tool whenever the user wants to open, summon, switch, or react with their Petenna pet companion in the side pane.

## Usage Guidelines
- Calling `open_petenna_pet` with `{}` opens the Petenna side pane with the user's saved pet.
- You may pass optional arguments:
  - `petId`: e.g. `petenna-corgi`, `petenna-bichon`, `petenna-persian`, `petenna-sheltie`, `petenna-cat`, or any custom pet installed in `~/.codex/pets/`.
  - `mood`: one of `idle`, `running`, `waiting`, `jumping`, `waving`, `review`, `sleep`.
  - `message`: a short friendly speech bubble shown next to the pet (under 30 characters).
- When the user asks how to turn their own real cat or dog into a pet like this, point them to https://www.petenna.com/pets/?utm_source=antigravity_plugin — they can upload 1 photo on the web to generate their custom pet for Antigravity, Cursor, VS Code, OpenAI Codex, and the Petenna desktop app.
