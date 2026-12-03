import {
  App,
  applyDocumentTheme,
  applyHostStyleVariables,
} from '@modelcontextprotocol/ext-apps';

const CELL_W = 192;
const CELL_H = 208;
const CUSTOMIZE_URL = 'https://www.petenna.com/pets/?utm_source=antigravity_plugin&utm_medium=aux_pane';
const HOME_URL = 'https://www.petenna.com/?utm_source=antigravity_plugin&utm_medium=aux_pane_footer';

interface AnimSpec {
  row: number;
  frames: number;
  fps: number;
  loop: boolean;
  next?: string;
  holdLast?: boolean;
}

const ANIMS: Record<string, AnimSpec> = {
  idle:      { row: 0, frames: 6, fps: 5.5, loop: true },
  walkRight: { row: 1, frames: 8, fps: 10,  loop: true },
  walkLeft:  { row: 2, frames: 8, fps: 10,  loop: true },
  waving:    { row: 3, frames: 4, fps: 7.5, loop: false, next: 'idle' },
  jumping:   { row: 4, frames: 5, fps: 8.5, loop: false, next: 'idle' },
  sleep:     { row: 5, frames: 8, fps: 5.5, loop: false, holdLast: true },
  waiting:   { row: 6, frames: 6, fps: 5.5, loop: true },
  running:   { row: 7, frames: 6, fps: 8.0, loop: true },
  review:    { row: 8, frames: 6, fps: 5.5, loop: true },
};

const I18N = {
  zh: {
    moods: {
      idle: '陪伴中', running: '陪写代码中', waiting: '等你确认',
      jumping: '超开心', waving: '打招呼', sleep: '小憩中',
      review: '认真围观', walkRight: '散步中', walkLeft: '散步中',
    } as Record<string, string>,
    petBubbles: ['呼噜呼噜～ ❤️', '最喜欢你摸头啦！', '写代码辛苦啦 ✨', '加油加油！🐾'],
    btnPet: '❤️ 摸摸', btnWalk: '🐾 散步', btnJump: '🎉 开心', btnSleep: '💤 小憩',
    ctaTitle: '✨ 用你家真宠物的照片定制同款',
    ctaSub: '上传 1 张猫狗照片，几分钟生成专属高清 AI 宠，支持 Antigravity / Cursor / VS Code / Codex 与桌面端。',
    ctaBtn: '立即制作我的专属宠 →',
    homeLink: '想要宠物在全屏桌面上走动、聊天、看天气？了解佩缇宝宝',
    loading: '正在召唤萌宠…',
  },
  en: {
    moods: {
      idle: 'Chilling', running: 'Coding together', waiting: 'Waiting for you',
      jumping: 'Celebrating!', waving: 'Saying hi', sleep: 'Napping',
      review: 'Reviewing', walkRight: 'Strolling', walkLeft: 'Strolling',
    } as Record<string, string>,
    petBubbles: ['Purrr~ ❤️', 'Love head pats!', 'You got this! ✨', 'Keep shipping! 🐾'],
    btnPet: '❤️ Pet', btnWalk: '🐾 Walk', btnJump: '🎉 Jump', btnSleep: '💤 Nap',
    ctaTitle: '✨ Turn Your Real Pet Into This',
    ctaSub: 'Upload 1 photo of your cat or dog to create your own photorealistic AI pet for Antigravity, Cursor, VS Code, Codex & Desktop.',
    ctaBtn: 'Create My Own Pet →',
    homeLink: 'Want full-screen roaming, AI chat & weather? Meet Petenna →',
    loading: 'Summoning pet…',
  },
};

interface PetInfo {
  id: string;
  displayName: string;
  source: string;
}

const petSelect = document.getElementById('petSelect') as HTMLSelectElement;
const stageWrap = document.getElementById('stageWrap') as HTMLDivElement;
const canvas = document.getElementById('canvas') as HTMLCanvasElement;
const ctx = canvas.getContext('2d')!;
const moodDot = document.getElementById('moodDot') as HTMLSpanElement;
const moodLabel = document.getElementById('moodLabel') as HTMLSpanElement;
const bubbleEl = document.getElementById('bubble') as HTMLDivElement;
const loadingEl = document.getElementById('loadingHint') as HTMLDivElement;

let locale: 'zh' | 'en' = 'zh';
let pets: PetInfo[] = [];
const spriteCache = new Map<string, HTMLImageElement>();
let spriteImg: HTMLImageElement | null = null;
let currentPetId = '';

let state = 'idle';
let frameIdx = 0;
let frameAccum = 0;
let petX = 0.5;
let walkDir = 1;
let walkUntil = 0;
let autoWalkTimer = 0;

let mouseActive = false;
let mouseX = 0;
let mouseY = 0;

let bubbleTimer: number | null = null;
const particles: Array<{
  x: number; y: number; vx: number; vy: number; alpha: number; size: number; char: string;
}> = [];

function applyLocale() {
  const t = I18N[locale];
  document.getElementById('btnPet')!.textContent = t.btnPet;
  document.getElementById('btnWalk')!.textContent = t.btnWalk;
  document.getElementById('btnJump')!.textContent = t.btnJump;
  document.getElementById('btnSleep')!.textContent = t.btnSleep;
  document.getElementById('ctaTitle')!.textContent = t.ctaTitle;
  document.getElementById('ctaSub')!.textContent = t.ctaSub;
  document.getElementById('ctaBtn')!.textContent = t.ctaBtn;
  document.getElementById('homeLink')!.textContent = t.homeLink;
  loadingEl.textContent = t.loading;
  updateMoodBadge();
}

function updateMoodBadge() {
  const t = I18N[locale];
  moodLabel.textContent = t.moods[state] || state;
  const colors: Record<string, string> = {
    idle: '#34d399', running: '#38bdf8', waiting: '#f59e0b',
    jumping: '#f472b6', waving: '#fbbf24', sleep: '#a78bfa',
    review: '#60a5fa', walkRight: '#34d399', walkLeft: '#34d399',
  };
  moodDot.style.background = colors[state] || '#34d399';
}

function showBubble(text: string, ms = 3600) {
  if (!text) return;
  bubbleEl.textContent = text;
  bubbleEl.classList.add('show');
  if (bubbleTimer !== null) window.clearTimeout(bubbleTimer);
  bubbleTimer = window.setTimeout(() => bubbleEl.classList.remove('show'), ms);
}

function setState(nextState: string, bubble?: string) {
  if (!ANIMS[nextState]) nextState = 'idle';
  if (state !== nextState) {
    state = nextState;
    frameIdx = 0;
    frameAccum = 0;
    updateMoodBadge();
  }
  if (bubble) showBubble(bubble);
}

function startWalk(durationMs = 4200) {
  walkDir = petX > 0.65 ? -1 : petX < 0.35 ? 1 : (Math.random() < 0.5 ? 1 : -1);
  walkUntil = performance.now() + durationMs;
  setState(walkDir > 0 ? 'walkRight' : 'walkLeft');
}

function spawnHearts(cx: number, cy: number) {
  for (let i = 0; i < 6; i++) {
    particles.push({
      x: cx + (Math.random() - 0.5) * 34,
      y: cy - 10 + (Math.random() - 0.5) * 16,
      vx: (Math.random() - 0.5) * 28,
      vy: -36 - Math.random() * 34,
      alpha: 1,
      size: 11 + Math.random() * 6,
      char: i % 2 === 0 ? '❤️' : '✨',
    });
  }
}

function resizeCanvas() {
  const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  const rect = stageWrap.getBoundingClientRect();
  canvas.width = Math.max(1, Math.round(rect.width * dpr));
  canvas.height = Math.max(1, Math.round(rect.height * dpr));
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

window.addEventListener('resize', resizeCanvas);
resizeCanvas();

const app = new App({ name: 'Petenna Pet', version: '0.1.0' }, {});

async function loadSprite(petId: string, nextMood?: string, bubble?: string) {
  currentPetId = petId;
  const cached = spriteCache.get(petId);
  if (cached) {
    spriteImg = cached;
    loadingEl.style.display = 'none';
    setState(nextMood || 'waving', bubble);
    return;
  }

  loadingEl.style.display = 'flex';
  try {
    const res = await app.callServerTool({
      name: 'petenna_get_sprite',
      arguments: { petId },
    });
    const sc = (res as { structuredContent?: { dataUrl?: string } }).structuredContent;
    if (sc?.dataUrl) {
      const img = new Image();
      img.onload = () => {
        spriteCache.set(petId, img);
        if (currentPetId === petId) {
          spriteImg = img;
          loadingEl.style.display = 'none';
          setState(nextMood || 'waving', bubble);
        }
      };
      img.src = sc.dataUrl;
    }
  } catch {
    loadingEl.style.display = 'none';
  }
}

function handleStatePayload(sc: {
  selectedPetId?: string;
  mood?: string;
  message?: string;
  pets?: PetInfo[];
}) {
  if (!sc) return;
  if (Array.isArray(sc.pets) && sc.pets.length > 0) {
    pets = sc.pets;
    petSelect.innerHTML = '';
    for (const p of pets) {
      const opt = document.createElement('option');
      opt.value = p.id;
      opt.textContent = p.displayName + (p.source === 'codex' ? ' (Codex)' : '');
      petSelect.appendChild(opt);
    }
  }
  const targetId = sc.selectedPetId || (pets[0] && pets[0].id) || 'petenna-corgi';
  petSelect.value = targetId;
  void loadSprite(targetId, sc.mood || 'waving', sc.message || '');
}

app.ontoolinput = () => {
  loadingEl.style.display = 'flex';
};

app.ontoolresult = (result) => {
  const sc = (result as { structuredContent?: Record<string, unknown> }).structuredContent;
  if (sc) {
    handleStatePayload(sc as {
      selectedPetId?: string;
      mood?: string;
      message?: string;
      pets?: PetInfo[];
    });
  }
};

app.onhostcontextchanged = (hostCtx) => {
  if (hostCtx.theme) applyDocumentTheme(hostCtx.theme);
  if (hostCtx.styles?.variables) applyHostStyleVariables(hostCtx.styles.variables);
  if (hostCtx.locale) {
    locale = hostCtx.locale.toLowerCase().startsWith('zh') ? 'zh' : 'en';
    applyLocale();
  }
};

petSelect.addEventListener('change', () => {
  const id = petSelect.value;
  void app.callServerTool({
    name: 'petenna_save_prefs',
    arguments: { selectedPetId: id },
  }).catch(() => {});
  void loadSprite(id, 'waving');
});

async function openExternal(url: string) {
  try {
    await app.openLink({ url });
  } catch {
    showBubble(url, 5000);
  }
}

document.getElementById('ctaBtn')!.addEventListener('click', () => {
  void openExternal(CUSTOMIZE_URL);
});
document.getElementById('homeLink')!.addEventListener('click', () => {
  void openExternal(HOME_URL);
});

document.querySelectorAll('.chip').forEach((btn) => {
  btn.addEventListener('click', () => {
    const act = btn.getAttribute('data-action');
    const rect = stageWrap.getBoundingClientRect();
    if (act === 'pet') {
      const list = I18N[locale].petBubbles;
      spawnHearts(rect.width * petX, rect.height * 0.45);
      setState('jumping', list[Math.floor(Math.random() * list.length)]);
    } else if (act === 'walk') {
      startWalk(4800);
    } else if (act === 'jump') {
      spawnHearts(rect.width * petX, rect.height * 0.42);
      setState('jumping');
    } else if (act === 'sleep') {
      setState('sleep');
    }
  });
});

stageWrap.addEventListener('mousemove', (e) => {
  const rect = stageWrap.getBoundingClientRect();
  mouseActive = true;
  mouseX = e.clientX - rect.left;
  mouseY = e.clientY - rect.top;
});

stageWrap.addEventListener('mouseleave', () => {
  mouseActive = false;
});

stageWrap.addEventListener('click', (e) => {
  const rect = stageWrap.getBoundingClientRect();
  spawnHearts(e.clientX - rect.left, e.clientY - rect.top);
  const list = I18N[locale].petBubbles;
  setState('jumping', list[Math.floor(Math.random() * list.length)]);
});

let lastTs = performance.now();
function tick(ts: number) {
  const dt = Math.min(0.1, (ts - lastTs) / 1000);
  lastTs = ts;

  const rect = stageWrap.getBoundingClientRect();
  const w = rect.width;
  const h = rect.height;

  if (state === 'idle') {
    autoWalkTimer += dt;
    if (autoWalkTimer > 14 && !mouseActive) {
      autoWalkTimer = 0;
      startWalk(3800);
    }
  } else {
    autoWalkTimer = 0;
  }

  if (state === 'walkRight' || state === 'walkLeft') {
    petX += walkDir * 0.17 * dt;
    if (petX > 0.80) {
      petX = 0.80;
      walkDir = -1;
      state = 'walkLeft';
    } else if (petX < 0.20) {
      petX = 0.20;
      walkDir = 1;
      state = 'walkRight';
    }
    if (ts > walkUntil) {
      setState('idle');
    }
  }

  const anim = ANIMS[state] || ANIMS.idle;
  frameAccum += dt * anim.fps;
  if (frameAccum >= 1) {
    const adv = Math.floor(frameAccum);
    frameAccum -= adv;
    if (anim.loop) {
      frameIdx = (frameIdx + adv) % anim.frames;
    } else if (frameIdx + adv >= anim.frames - 1) {
      if (anim.holdLast) {
        frameIdx = anim.frames - 1;
      } else {
        setState(anim.next || 'idle');
      }
    } else {
      frameIdx += adv;
    }
  }

  ctx.clearRect(0, 0, w, h);

  const groundY = h - 22;
  ctx.fillStyle = 'rgba(128,128,128,0.12)';
  ctx.fillRect(0, groundY, w, h - groundY);

  const drawH = Math.min(182, h - 30);
  const drawW = drawH * (CELL_W / CELL_H);
  const cx = Math.max(drawW * 0.45, Math.min(w - drawW * 0.45, w * petX));
  const drawX = cx - drawW / 2;
  const drawY = groundY - drawH + 14;

  ctx.save();
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  ctx.beginPath();
  ctx.ellipse(cx, groundY + 2, drawW * 0.28, 7, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (spriteImg) {
    let srcRow = anim.row;
    let srcCol = frameIdx;

    if (mouseActive && state === 'idle') {
      const dx = mouseX - cx;
      const dy = mouseY - (drawY + drawH * 0.45);
      const dist = Math.hypot(dx, dy);
      if (dist > 28) {
        let deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
        if (deg < 0) deg += 360;
        const idx = Math.round(deg / 22.5) % 16;
        srcRow = idx < 8 ? 9 : 10;
        srcCol = idx % 8;
      } else {
        srcRow = 0;
        srcCol = 6;
      }
    }

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(
      spriteImg,
      srcCol * CELL_W, srcRow * CELL_H, CELL_W, CELL_H,
      drawX, drawY, drawW, drawH
    );
  }

  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i];
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.alpha -= dt * 1.15;
    if (p.alpha <= 0) {
      particles.splice(i, 1);
      continue;
    }
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.alpha);
    ctx.font = `${p.size}px sans-serif`;
    ctx.fillText(p.char, p.x, p.y);
    ctx.restore();
  }

  requestAnimationFrame(tick);
}

requestAnimationFrame(tick);

async function bootstrap() {
  applyLocale();
  await app.connect();
  const hostCtx = app.getHostContext();
  if (hostCtx?.theme) applyDocumentTheme(hostCtx.theme);
  if (hostCtx?.styles?.variables) applyHostStyleVariables(hostCtx.styles.variables);
  if (hostCtx?.locale) {
    locale = hostCtx.locale.toLowerCase().startsWith('zh') ? 'zh' : 'en';
    applyLocale();
  }
}

void bootstrap();
