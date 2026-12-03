const vscode = require('vscode');
const fs = require('fs');
const path = require('path');
const os = require('os');

const CUSTOMIZE_URL = 'https://www.petenna.com/pets/?utm_source=vscode_cursor&utm_medium=ide_plugin';
const HOME_URL = 'https://www.petenna.com/?utm_source=vscode_cursor&utm_medium=ide_plugin_footer';
const STATE_PET_KEY = 'petenna.selectedPetId';
const STATE_CUSTOM_PETS_KEY = 'petenna.customPets';

function isZhLocale() {
  const lang = (vscode.env.language || 'en').toLowerCase();
  return lang.startsWith('zh');
}

function readPetsFromDir(baseDir, source) {
  const results = [];
  if (!baseDir || !fs.existsSync(baseDir)) return results;
  let entries;
  try {
    entries = fs.readdirSync(baseDir, { withFileTypes: true });
  } catch {
    return results;
  }
  for (const ent of entries) {
    if (!ent.isDirectory()) continue;
    const petDir = path.join(baseDir, ent.name);
    const jsonPath = path.join(petDir, 'pet.json');
    const spritePath = path.join(petDir, 'spritesheet.webp');
    if (!fs.existsSync(spritePath)) continue;
    let displayName = ent.name;
    let id = ent.name;
    if (fs.existsSync(jsonPath)) {
      try {
        const meta = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
        if (meta.id) id = String(meta.id);
        if (meta.displayName) displayName = String(meta.displayName);
      } catch {
        // Ignore malformed json and fall back to folder name
      }
    }
    results.push({ id, displayName, spritePath, source });
  }
  return results;
}

class PetennaViewProvider {
  constructor(context) {
    this.context = context;
    this.view = null;
    this.typingTimer = null;
    this.idleTimer = null;
    this.disposables = [];
  }

  getAllPets() {
    const bundledDir = path.join(this.context.extensionPath, 'pets');
    const codexDir = path.join(os.homedir(), '.codex', 'pets');
    const map = new Map();

    for (const p of readPetsFromDir(bundledDir, 'bundled')) {
      map.set(p.id, p);
    }
    for (const p of readPetsFromDir(codexDir, 'codex')) {
      if (!map.has(p.id)) {
        map.set(p.id, p);
      }
    }

    const savedCustom = this.context.globalState.get(STATE_CUSTOM_PETS_KEY, []);
    for (const cp of savedCustom) {
      if (cp && cp.spritePath && fs.existsSync(cp.spritePath)) {
        map.set(cp.id, cp);
      }
    }
    return Array.from(map.values());
  }

  resolveWebviewView(webviewView) {
    this.view = webviewView;
    const pets = this.getAllPets();
    const localRoots = [
      vscode.Uri.joinPath(this.context.extensionUri, 'media'),
      vscode.Uri.joinPath(this.context.extensionUri, 'pets'),
      vscode.Uri.file(path.join(os.homedir(), '.codex', 'pets'))
    ];
    for (const p of pets) {
      const dir = path.dirname(p.spritePath);
      localRoots.push(vscode.Uri.file(dir));
    }

    webviewView.webview.options = {
      enableScripts: true,
      localResourceRoots: localRoots
    };

    webviewView.webview.html = this.buildHtml(webviewView.webview);

    webviewView.webview.onDidReceiveMessage(async (msg) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'ready') {
        this.pushPetCatalog();
      } else if (msg.type === 'selectPet' && typeof msg.petId === 'string') {
        await this.context.globalState.update(STATE_PET_KEY, msg.petId);
      } else if (msg.type === 'openCustomize') {
        vscode.env.openExternal(vscode.Uri.parse(CUSTOMIZE_URL));
      } else if (msg.type === 'openHome') {
        vscode.env.openExternal(vscode.Uri.parse(HOME_URL));
      } else if (msg.type === 'importCustom') {
        await this.importCustomPet();
      }
    });

    this.attachEditorListeners();
    webviewView.onDidDispose(() => {
      this.view = null;
      this.clearTimers();
    });
  }

  pushPetCatalog() {
    if (!this.view) return;
    const pets = this.getAllPets();
    const selectedId = this.context.globalState.get(STATE_PET_KEY) || (pets[0] && pets[0].id) || 'petenna-corgi';
    const payload = pets.map((p) => ({
      id: p.id,
      displayName: p.displayName,
      source: p.source,
      spriteUri: this.view.webview.asWebviewUri(vscode.Uri.file(p.spritePath)).toString()
    }));
    this.view.webview.postMessage({
      type: 'catalog',
      locale: isZhLocale() ? 'zh' : 'en',
      selectedId,
      pets: payload
    });
  }

  postMood(mood, bubble) {
    if (!this.view || !this.view.visible) return;
    this.view.webview.postMessage({ type: 'mood', mood, bubble });
  }

  async importCustomPet() {
    const zh = isZhLocale();
    const picked = await vscode.window.showOpenDialog({
      canSelectMany: false,
      openLabel: zh ? '选择宠物 spritesheet.webp' : 'Select spritesheet.webp',
      filters: { 'WebP Spritesheet': ['webp'] }
    });
    if (!picked || picked.length === 0) return;

    const spritePath = picked[0].fsPath;
    const folderName = path.basename(path.dirname(spritePath)) || 'my-pet';
    const customId = 'custom-' + Date.now();
    const displayName = (zh ? '我的专属宠 · ' : 'My Pet · ') + folderName;

    const existing = this.context.globalState.get(STATE_CUSTOM_PETS_KEY, []);
    const next = [...existing.filter((x) => x.spritePath !== spritePath), {
      id: customId,
      displayName,
      spritePath,
      source: 'custom'
    }];
    await this.context.globalState.update(STATE_CUSTOM_PETS_KEY, next);
    await this.context.globalState.update(STATE_PET_KEY, customId);

    if (this.view) {
      const currentRoots = this.view.webview.options.localResourceRoots || [];
      this.view.webview.options = {
        enableScripts: true,
        localResourceRoots: [...currentRoots, vscode.Uri.file(path.dirname(spritePath))]
      };
      this.pushPetCatalog();
      this.postMood('jumping', zh ? '欢迎回家！✨' : 'Welcome home! ✨');
    }
  }

  clearTimers() {
    if (this.typingTimer) clearTimeout(this.typingTimer);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.typingTimer = null;
    this.idleTimer = null;
  }

  resetIdleTimer() {
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => {
      this.postMood('sleep', isZhLocale() ? '有点困啦，眯一会儿… 💤' : 'Taking a quick nap… 💤');
    }, 90000);
  }

  attachEditorListeners() {
    while (this.disposables.length) {
      const d = this.disposables.pop();
      d.dispose();
    }

    let lastTypingPush = 0;
    this.disposables.push(
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (!e.contentChanges || e.contentChanges.length === 0) return;
        this.resetIdleTimer();
        const now = Date.now();
        if (now - lastTypingPush > 1500) {
          lastTypingPush = now;
          this.postMood('running');
        }
        if (this.typingTimer) clearTimeout(this.typingTimer);
        this.typingTimer = setTimeout(() => {
          this.postMood('idle');
        }, 4500);
      }),
      vscode.workspace.onDidSaveTextDocument(() => {
        this.resetIdleTimer();
        const zh = isZhLocale();
        const lines = zh
          ? ['保存成功！继续加油 ✨', '写得真棒！', '这段代码很干净～']
          : ['Saved! Keep shipping ✨', 'Great work!', 'Clean code!'];
        const pick = lines[Math.floor(Math.random() * lines.length)];
        this.postMood('jumping', pick);
      }),
      vscode.languages.onDidChangeDiagnostics(() => {
        const editor = vscode.window.activeTextEditor;
        if (!editor) return;
        const diags = vscode.languages.getDiagnostics(editor.document.uri);
        const errors = diags.filter((d) => d.severity === vscode.DiagnosticSeverity.Error);
        if (errors.length > 0) {
          this.postMood(
            'waiting',
            isZhLocale()
              ? `发现 ${errors.length} 个报错，陪你一起修！`
              : `${errors.length} error(s) here — let's fix them!`
          );
        }
      }),
      vscode.window.onDidChangeActiveTextEditor(() => {
        this.resetIdleTimer();
        this.postMood('review');
      })
    );
    this.resetIdleTimer();
  }

  buildHtml(webview) {
    const scriptUri = webview.asWebviewUri(
      vscode.Uri.joinPath(this.context.extensionUri, 'media', 'webview.js')
    );
    const nonce = String(Math.random()).slice(2) + String(Date.now());
    return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${webview.cspSource} data: blob:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}';" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Petenna Pets</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 10px;
    font-family: var(--vscode-font-family, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    color: var(--vscode-foreground, #e5e7eb);
    background: var(--vscode-sideBar-background, #18181b);
    user-select: none;
    overflow-x: hidden;
  }
  .top-bar {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-bottom: 8px;
  }
  select {
    flex: 1;
    min-width: 0;
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid var(--vscode-dropdown-border, rgba(128,128,128,0.35));
    background: var(--vscode-dropdown-background, rgba(128,128,128,0.14));
    color: var(--vscode-dropdown-foreground, inherit);
    font-size: 12px;
    outline: none;
  }
  .icon-btn {
    padding: 5px 8px;
    border-radius: 6px;
    border: 1px solid var(--vscode-button-border, rgba(128,128,128,0.28));
    background: var(--vscode-button-secondaryBackground, rgba(128,128,128,0.16));
    color: var(--vscode-button-secondaryForeground, inherit);
    font-size: 12px;
    cursor: pointer;
    white-space: nowrap;
  }
  .icon-btn:hover {
    background: var(--vscode-button-secondaryHoverBackground, rgba(128,128,128,0.26));
  }
  .stage-wrap {
    position: relative;
    width: 100%;
    height: 226px;
    border-radius: 12px;
    overflow: hidden;
    background: radial-gradient(circle at 50% 78%, rgba(251, 191, 36, 0.14), transparent 68%),
                linear-gradient(180deg, rgba(128,128,128,0.06) 0%, rgba(128,128,128,0.14) 100%);
    border: 1px solid rgba(128,128,128,0.2);
    cursor: pointer;
  }
  canvas {
    width: 100%;
    height: 100%;
    display: block;
  }
  .status-pill {
    position: absolute;
    top: 8px;
    left: 8px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 8px;
    border-radius: 999px;
    font-size: 11px;
    background: rgba(0, 0, 0, 0.38);
    color: #fff;
    backdrop-filter: blur(6px);
    pointer-events: none;
  }
  .dot {
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: #34d399;
  }
  .bubble {
    position: absolute;
    top: 10px;
    right: 10px;
    max-width: 70%;
    padding: 5px 10px;
    border-radius: 12px 12px 12px 4px;
    background: rgba(255, 255, 255, 0.94);
    color: #1f2937;
    font-size: 11.5px;
    line-height: 1.35;
    box-shadow: 0 4px 12px rgba(0,0,0,0.18);
    opacity: 0;
    transform: translateY(4px);
    transition: opacity 0.2s ease, transform 0.2s ease;
    pointer-events: none;
  }
  .bubble.show {
    opacity: 1;
    transform: translateY(0);
  }
  .actions {
    display: flex;
    gap: 6px;
    margin-top: 8px;
    flex-wrap: wrap;
  }
  .chip {
    flex: 1;
    min-width: 58px;
    padding: 5px 6px;
    border-radius: 7px;
    border: 1px solid rgba(128,128,128,0.24);
    background: rgba(128,128,128,0.1);
    color: inherit;
    font-size: 11.5px;
    cursor: pointer;
    text-align: center;
  }
  .chip:hover { background: rgba(128,128,128,0.2); }
  .cta-card {
    margin-top: 10px;
    padding: 10px;
    border-radius: 10px;
    border: 1px solid rgba(245, 158, 11, 0.35);
    background: linear-gradient(135deg, rgba(245, 158, 11, 0.14), rgba(236, 72, 153, 0.08));
  }
  .cta-title {
    font-size: 12px;
    font-weight: 600;
    margin-bottom: 4px;
  }
  .cta-sub {
    font-size: 11px;
    opacity: 0.82;
    line-height: 1.4;
    margin-bottom: 8px;
  }
  .cta-btn {
    width: 100%;
    padding: 7px 10px;
    border: none;
    border-radius: 7px;
    background: linear-gradient(90deg, #f59e0b, #ea580c);
    color: #fff;
    font-weight: 600;
    font-size: 12px;
    cursor: pointer;
  }
  .cta-btn:hover { filter: brightness(1.06); }
  .cta-foot {
    margin-top: 7px;
    text-align: center;
    font-size: 11px;
  }
  .cta-foot a {
    color: var(--vscode-textLink-foreground, #fbbf24);
    text-decoration: none;
    cursor: pointer;
  }
  .cta-foot a:hover { text-decoration: underline; }
</style>
</head>
<body>
  <div class="top-bar">
    <select id="petSelect" aria-label="Select Pet"></select>
    <button id="importBtn" class="icon-btn" title="Import custom Petenna spritesheet">📦</button>
  </div>
  <div id="stageWrap" class="stage-wrap">
    <canvas id="canvas"></canvas>
    <div class="status-pill"><span id="moodDot" class="dot"></span><span id="moodLabel">陪伴中</span></div>
    <div id="bubble" class="bubble"></div>
  </div>
  <div class="actions">
    <button class="chip" data-action="pet" id="btnPet">❤️ 摸摸</button>
    <button class="chip" data-action="walk" id="btnWalk">🐾 散步</button>
    <button class="chip" data-action="jump" id="btnJump">🎉 开心</button>
    <button class="chip" data-action="sleep" id="btnSleep">💤 小憩</button>
  </div>
  <div class="cta-card">
    <div class="cta-title" id="ctaTitle">✨ 用你家真宠物的照片定制同款</div>
    <div class="cta-sub" id="ctaSub">上传 1 张猫狗照片，几分钟生成专属高清 AI 宠，支持 Cursor / VS Code / Codex 与桌面端。</div>
    <button id="ctaBtn" class="cta-btn">立即制作我的专属宠 →</button>
    <div class="cta-foot"><a id="homeLink">想要宠物在全屏桌面上走动、聊天、看天气？了解佩缇宝宝</a></div>
  </div>
  <script nonce="${nonce}" src="${scriptUri}"></script>
</body>
</html>`;
  }
}

function activate(context) {
  const provider = new PetennaViewProvider(context);
  context.subscriptions.push(
    vscode.window.registerWebviewViewProvider('petenna.petView', provider, {
      webviewOptions: { retainContextWhenHidden: true }
    }),
    vscode.commands.registerCommand('petenna.openCustomize', () => {
      vscode.env.openExternal(vscode.Uri.parse(CUSTOMIZE_URL));
    }),
    vscode.commands.registerCommand('petenna.importCustomPet', () => {
      provider.importCustomPet();
    }),
    vscode.commands.registerCommand('petenna.refreshPets', () => {
      provider.pushPetCatalog();
    })
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
