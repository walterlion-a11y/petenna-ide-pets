(function () {
  const vscode = acquireVsCodeApi();
  const CELL_W = 192;
  const CELL_H = 208;

  const ANIMS = {
    idle:       { row: 0, frames: 6, fps: 5.5, loop: true },
    walkRight:  { row: 1, frames: 8, fps: 10,  loop: true },
    walkLeft:   { row: 2, frames: 8, fps: 10,  loop: true },
    waving:     { row: 3, frames: 4, fps: 7.5, loop: false, next: 'idle' },
    jumping:    { row: 4, frames: 5, fps: 8.5, loop: false, next: 'idle' },
    sleep:      { row: 5, frames: 8, fps: 5.5, loop: false, holdLast: true },
    waiting:    { row: 6, frames: 6, fps: 5.5, loop: true },
    running:    { row: 7, frames: 6, fps: 8.0, loop: true },
    review:     { row: 8, frames: 6, fps: 5.5, loop: true }
  };

  const I18N = {
    zh: {
      moods: {
        idle: '陪伴中', running: '陪写代码中', waiting: '等待处理',
        jumping: '超开心', waving: '打招呼', sleep: '小憩中',
        review: '认真围观', walkRight: '散步中', walkLeft: '散步中'
      },
      petBubbles: ['呼噜呼噜～ ❤️', '最喜欢你摸头啦！', '写代码辛苦啦 ✨', '加油加油！🐾'],
      btnPet: '❤️ 摸摸', btnWalk: '🐾 散步', btnJump: '🎉 开心', btnSleep: '💤 小憩',
      importTitle: '导入我在 petenna.com 定制的宠物 (spritesheet.webp)',
      ctaTitle: '✨ 用你家真宠物的照片定制同款',
      ctaSub: '上传 1 张猫狗照片，几分钟生成专属高清 AI 宠，支持 Cursor / VS Code / Codex 与桌面端。',
      ctaBtn: '立即制作我的专属宠 →',
      homeLink: '想要宠物在全屏桌面上走动、聊天、看天气？了解佩缇宝宝'
    },
    en: {
      moods: {
        idle: 'Chilling', running: 'Coding together', waiting: 'Needs attention',
        jumping: 'Celebrating!', waving: 'Saying hi', sleep: 'Napping',
        review: 'Reviewing', walkRight: 'Strolling', walkLeft: 'Strolling'
      },
      petBubbles: ['Purrr~ ❤️', 'Love head pats!', 'You got this! ✨', 'Keep shipping! 🐾'],
      btnPet: '❤️ Pet', btnWalk: '🐾 Walk', btnJump: '🎉 Jump', btnSleep: '💤 Nap',
      importTitle: 'Import your custom Petenna pet (spritesheet.webp)',
      ctaTitle: '✨ Turn Your Real Pet Into This',
      ctaSub: 'Upload 1 photo of your cat or dog to create your own photorealistic AI pet for Cursor, VS Code, Codex & Desktop.',
      ctaBtn: 'Create My Own Pet →',
      homeLink: 'Want full-screen roaming, AI chat & weather? Meet Petenna →'
    }
  };

  const petSelect = document.getElementById('petSelect');
  const importBtn = document.getElementById('importBtn');
  const stageWrap = document.getElementById('stageWrap');
  const canvas = document.getElementById('canvas');
  const ctx = canvas.getContext('2d');
  const moodDot = document.getElementById('moodDot');
  const moodLabel = document.getElementById('moodLabel');
  const bubbleEl = document.getElementById('bubble');

  let locale = 'zh';
  let pets = [];
  let spriteImg = null;
  let spriteReady = false;

  let state = 'idle';
  let frameIdx = 0;
  let frameAccum = 0;
  let petX = 0.5; // normalized [0.18..0.82]
  let walkDir = 1;
  let walkUntil = 0;
  let autoWalkTimer = 0;

  let mouseActive = false;
  let mouseX = 0;
  let mouseY = 0;

  let bubbleTimer = null;
  const particles = [];

  function applyLocale() {
    const t = I18N[locale] || I18N.en;
    document.getElementById('btnPet').textContent = t.btnPet;
    document.getElementById('btnWalk').textContent = t.btnWalk;
    document.getElementById('btnJump').textContent = t.btnJump;
    document.getElementById('btnSleep').textContent = t.btnSleep;
    importBtn.title = t.importTitle;
    document.getElementById('ctaTitle').textContent = t.ctaTitle;
    document.getElementById('ctaSub').textContent = t.ctaSub;
    document.getElementById('ctaBtn').textContent = t.ctaBtn;
    document.getElementById('homeLink').textContent = t.homeLink;
    updateMoodBadge();
  }

  function updateMoodBadge() {
    const t = I18N[locale] || I18N.en;
    moodLabel.textContent = (t.moods && t.moods[state]) || state;
    const colors = {
      idle: '#34d399', running: '#38bdf8', waiting: '#f59e0b',
      jumping: '#f472b6', waving: '#fbbf24', sleep: '#a78bfa',
      review: '#60a5fa', walkRight: '#34d399', walkLeft: '#34d399'
    };
    moodDot.style.background = colors[state] || '#34d399';
  }

  function showBubble(text, ms = 3200) {
    if (!text) return;
    bubbleEl.textContent = text;
    bubbleEl.classList.add('show');
    if (bubbleTimer) clearTimeout(bubbleTimer);
    bubbleTimer = setTimeout(() => bubbleEl.classList.remove('show'), ms);
  }

  function setState(nextState, bubble) {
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

  function spawnHearts(cx, cy) {
    for (let i = 0; i < 6; i++) {
      particles.push({
        x: cx + (Math.random() - 0.5) * 34,
        y: cy - 10 + (Math.random() - 0.5) * 16,
        vx: (Math.random() - 0.5) * 28,
        vy: -36 - Math.random() * 34,
        alpha: 1,
        size: 11 + Math.random() * 6,
        char: i % 2 === 0 ? '❤️' : '✨'
      });
    }
  }

  function loadPetById(petId) {
    const pet = pets.find((p) => p.id === petId) || pets[0];
    if (!pet) return;
    spriteReady = false;
    const img = new Image();
    img.onload = () => {
      spriteImg = img;
      spriteReady = true;
      setState('waving');
    };
    img.src = pet.spriteUri;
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

  petSelect.addEventListener('change', () => {
    const id = petSelect.value;
    vscode.postMessage({ type: 'selectPet', petId: id });
    loadPetById(id);
  });

  importBtn.addEventListener('click', () => vscode.postMessage({ type: 'importCustom' }));
  document.getElementById('ctaBtn').addEventListener('click', () => vscode.postMessage({ type: 'openCustomize' }));
  document.getElementById('homeLink').addEventListener('click', () => vscode.postMessage({ type: 'openHome' }));

  document.querySelectorAll('.chip').forEach((btn) => {
    btn.addEventListener('click', () => {
      const act = btn.getAttribute('data-action');
      const rect = stageWrap.getBoundingClientRect();
      if (act === 'pet') {
        const list = (I18N[locale] || I18N.en).petBubbles;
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
    const list = (I18N[locale] || I18N.en).petBubbles;
    setState('jumping', list[Math.floor(Math.random() * list.length)]);
  });

  window.addEventListener('message', (event) => {
    const msg = event.data;
    if (!msg) return;
    if (msg.type === 'catalog') {
      locale = msg.locale || 'zh';
      pets = msg.pets || [];
      petSelect.innerHTML = '';
      for (const p of pets) {
        const opt = document.createElement('option');
        opt.value = p.id;
        opt.textContent = p.displayName + (p.source === 'codex' ? ' (Codex)' : '');
        petSelect.appendChild(opt);
      }
      if (msg.selectedId) petSelect.value = msg.selectedId;
      applyLocale();
      loadPetById(petSelect.value);
    } else if (msg.type === 'mood') {
      setState(msg.mood, msg.bubble);
    }
  });

  let lastTs = performance.now();
  function tick(ts) {
    const dt = Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;

    const rect = stageWrap.getBoundingClientRect();
    const w = rect.width;
    const h = rect.height;

    // Autonomous walking every ~16s when idle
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

    // Draw background floor + shadow + pet
    ctx.clearRect(0, 0, w, h);

    // Subtle ground horizon
    const groundY = h - 22;
    ctx.fillStyle = 'rgba(128,128,128,0.12)';
    ctx.fillRect(0, groundY, w, h - groundY);

    const drawH = Math.min(176, h - 30);
    const drawW = drawH * (CELL_W / CELL_H);
    const cx = Math.max(drawW * 0.45, Math.min(w - drawW * 0.45, w * petX));
    const drawX = cx - drawW / 2;
    const drawY = groundY - drawH + 14;

    // Ground contact shadow
    ctx.save();
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    ctx.beginPath();
    ctx.ellipse(cx, groundY + 2, drawW * 0.28, 7, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    if (spriteReady && spriteImg) {
      let srcRow = anim.row;
      let srcCol = frameIdx;

      // 16-direction cursor eye/head tracking when idle & mouse is inside stage
      if (mouseActive && state === 'idle') {
        const dx = mouseX - cx;
        const dy = mouseY - (drawY + drawH * 0.45);
        const dist = Math.hypot(dx, dy);
        if (dist > 28) {
          // 0 deg = up, clockwise
          let deg = (Math.atan2(dx, -dy) * 180) / Math.PI;
          if (deg < 0) deg += 360;
          const idx = Math.round(deg / 22.5) % 16;
          srcRow = idx < 8 ? 9 : 10;
          srcCol = idx % 8;
        } else {
          // Neutral portrait cell (Row 0, Col 6)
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

    // Particles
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
  vscode.postMessage({ type: 'ready' });
})();
