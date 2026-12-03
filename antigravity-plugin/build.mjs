import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import esbuild from 'esbuild';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const distDir = path.join(__dirname, 'dist');
fs.mkdirSync(distDir, { recursive: true });

// 1. Bundle MCP server into a standalone ESM file (zero node_modules needed at runtime!)
await esbuild.build({
  entryPoints: [path.join(__dirname, 'server.src.mjs')],
  outfile: path.join(distDir, 'server.mjs'),
  bundle: true,
  platform: 'node',
  target: 'node18',
  format: 'esm',
  minify: true,
  banner: {
    js: 'import { createRequire } from "node:module"; const require = createRequire(import.meta.url);',
  },
});

// 2. Bundle MCP App UI into an IIFE and inline into single-file HTML (CSP-clean)
const uiResult = await esbuild.build({
  entryPoints: [path.join(__dirname, 'ui', 'app.ts')],
  bundle: true,
  write: false,
  platform: 'browser',
  target: 'es2022',
  format: 'iife',
  minify: true,
});

const jsCode = uiResult.outputFiles[0].text;
const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0" />
<title>Petenna 萌宠</title>
<style>
  :root { color-scheme: light dark; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    padding: 12px;
    font-family: var(--font-sans, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif);
    color: var(--color-text-primary, #e5e7eb);
    background: var(--color-background-primary, #18181b);
    user-select: none;
    overflow-x: hidden;
  }
  .top-bar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin-bottom: 10px;
  }
  select {
    flex: 1;
    min-width: 0;
    padding: 6px 10px;
    border-radius: 8px;
    border: 1px solid var(--color-border-primary, rgba(128,128,128,0.32));
    background: var(--color-background-secondary, rgba(128,128,128,0.14));
    color: var(--color-text-primary, inherit);
    font-size: 12.5px;
    outline: none;
  }
  .stage-wrap {
    position: relative;
    width: 100%;
    height: 238px;
    border-radius: 14px;
    overflow: hidden;
    background: radial-gradient(circle at 50% 78%, rgba(251, 191, 36, 0.16), transparent 68%),
                linear-gradient(180deg, rgba(128,128,128,0.06) 0%, rgba(128,128,128,0.14) 100%);
    border: 1px solid var(--color-border-primary, rgba(128,128,128,0.22));
    cursor: pointer;
  }
  canvas { width: 100%; height: 100%; display: block; }
  .loading {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    font-size: 12px;
    opacity: 0.78;
    pointer-events: none;
  }
  .status-pill {
    position: absolute;
    top: 8px;
    left: 8px;
    display: inline-flex;
    align-items: center;
    gap: 5px;
    padding: 3px 9px;
    border-radius: 999px;
    font-size: 11px;
    background: rgba(0, 0, 0, 0.42);
    color: #fff;
    backdrop-filter: blur(6px);
    pointer-events: none;
  }
  .dot { width: 7px; height: 7px; border-radius: 50%; background: #34d399; }
  .bubble {
    position: absolute;
    top: 10px;
    right: 10px;
    max-width: 68%;
    padding: 5px 10px;
    border-radius: 12px 12px 12px 4px;
    background: rgba(255, 255, 255, 0.95);
    color: #1f2937;
    font-size: 11.5px;
    line-height: 1.35;
    box-shadow: 0 4px 12px rgba(0,0,0,0.18);
    opacity: 0;
    transform: translateY(4px);
    transition: opacity 0.2s ease, transform 0.2s ease;
    pointer-events: none;
  }
  .bubble.show { opacity: 1; transform: translateY(0); }
  .actions {
    display: flex;
    gap: 6px;
    margin-top: 9px;
    flex-wrap: wrap;
  }
  .chip {
    flex: 1;
    min-width: 60px;
    padding: 6px 8px;
    border-radius: 8px;
    border: 1px solid var(--color-border-primary, rgba(128,128,128,0.24));
    background: var(--color-background-secondary, rgba(128,128,128,0.1));
    color: var(--color-text-primary, inherit);
    font-size: 12px;
    cursor: pointer;
    text-align: center;
  }
  .chip:hover { filter: brightness(1.1); }
  .cta-card {
    margin-top: 11px;
    padding: 11px;
    border-radius: 12px;
    border: 1px solid rgba(245, 158, 11, 0.36);
    background: linear-gradient(135deg, rgba(245, 158, 11, 0.14), rgba(236, 72, 153, 0.08));
  }
  .cta-title { font-size: 12.5px; font-weight: 600; margin-bottom: 4px; }
  .cta-sub { font-size: 11.5px; opacity: 0.84; line-height: 1.45; margin-bottom: 9px; }
  .cta-btn {
    width: 100%;
    padding: 8px 10px;
    border: none;
    border-radius: 8px;
    background: linear-gradient(90deg, #f59e0b, #ea580c);
    color: #fff;
    font-weight: 600;
    font-size: 12.5px;
    cursor: pointer;
  }
  .cta-btn:hover { filter: brightness(1.06); }
  .cta-foot { margin-top: 8px; text-align: center; font-size: 11px; }
  .cta-foot a {
    color: var(--color-text-info, #fbbf24);
    text-decoration: none;
    cursor: pointer;
  }
  .cta-foot a:hover { text-decoration: underline; }
</style>
</head>
<body>
  <div class="top-bar">
    <select id="petSelect" aria-label="Select Pet"></select>
  </div>
  <div id="stageWrap" class="stage-wrap">
    <canvas id="canvas"></canvas>
    <div id="loadingHint" class="loading">正在召唤萌宠…</div>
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
    <div class="cta-sub" id="ctaSub">上传 1 张猫狗照片，几分钟生成专属高清 AI 宠，支持 Antigravity / Cursor / VS Code / Codex 与桌面端。</div>
    <button id="ctaBtn" class="cta-btn">立即制作我的专属宠 →</button>
    <div class="cta-foot"><a id="homeLink">想要宠物在全屏桌面上走动、聊天、看天气？了解佩缇宝宝</a></div>
  </div>
  <script>${jsCode}</script>
</body>
</html>`;

fs.writeFileSync(path.join(distDir, 'pet-app.html'), html, 'utf8');
console.log('Built dist/server.mjs:', fs.statSync(path.join(distDir, 'server.mjs')).size, 'bytes');
console.log('Built dist/pet-app.html:', fs.statSync(path.join(distDir, 'pet-app.html')).size, 'bytes');
