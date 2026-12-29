(() => {
  'use strict';

  const canvas = document.getElementById('game-canvas');
  const ctx = canvas.getContext('2d');
  const W = 1280;
  const H = 720;
  const GROUND_Y = 590;
  const GRAVITY = 2100;

  // UI elements
  const hudEl = document.getElementById('hud');
  const overlayTitle = document.getElementById('overlay-title');
  const overlayPause = document.getElementById('overlay-pause');
  const overlayResult = document.getElementById('overlay-result');
  const bannerEl = document.getElementById('banner');
  const playerHpBar = document.getElementById('player-hp-bar');
  const playerHpGhost = document.getElementById('player-hp-ghost');
  const playerHpText = document.getElementById('player-hp-text');
  const playerStaminaBar = document.getElementById('player-stamina-bar');
  const playerFocusBar = document.getElementById('player-focus-bar');
  const bossNameEl = document.getElementById('boss-name');
  const bossSubEl = document.getElementById('boss-subtitle');
  const bossHpBar = document.getElementById('boss-hp-bar');
  const bossHpGhost = document.getElementById('boss-hp-ghost');
  const bossStaggerBar = document.getElementById('boss-stagger-bar');
  const phasePipsEl = document.getElementById('phase-pips');
  const timerEl = document.getElementById('fight-timer');
  const btnMute = document.getElementById('btn-mute');
  const btnPause = document.getElementById('btn-pause');

  // --- Web Audio Synthesizer ---
  const SFX = {
    ctx: null,
    muted: false,
    ensure() {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (AC) this.ctx = new AC();
      }
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
    },
    tone(freq, endFreq, dur, type = 'sine', vol = 0.14, delay = 0) {
      if (this.muted || !this.ctx) return;
      const t = this.ctx.currentTime + delay;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, t);
      if (endFreq !== freq) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), t + dur);
      }
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(vol, t + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(gain);
      gain.connect(this.ctx.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    },
    noise(dur, vol = 0.12, cutoff = 1200) {
      if (this.muted || !this.ctx) return;
      const len = Math.floor(this.ctx.sampleRate * dur);
      const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = cutoff;
      const gain = this.ctx.createGain();
      const t = this.ctx.currentTime;
      gain.gain.setValueAtTime(vol, t);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      src.start(t);
    },
    slash(combo = 0) {
      this.noise(0.11, 0.14, 1800 + combo * 400);
      this.tone(420 + combo * 90, 140, 0.1, 'triangle', 0.1);
    },
    hit() {
      this.tone(170, 55, 0.12, 'sawtooth', 0.14);
      this.noise(0.07, 0.12, 900);
    },
    parry() {
      this.tone(880, 1480, 0.18, 'triangle', 0.22);
      this.tone(1320, 1980, 0.24, 'sine', 0.18, 0.02);
      this.noise(0.09, 0.12, 3200);
    },
    dash() {
      this.noise(0.14, 0.1, 1400);
      this.tone(300, 110, 0.12, 'sine', 0.07);
    },
    jump() {
      this.tone(220, 440, 0.11, 'sine', 0.09);
    },
    hurt() {
      this.tone(160, 48, 0.26, 'sawtooth', 0.22);
      this.noise(0.18, 0.18, 650);
    },
    telegraph() {
      this.tone(320, 620, 0.2, 'sine', 0.08);
    },
    slam() {
      this.tone(110, 28, 0.35, 'sawtooth', 0.26);
      this.noise(0.32, 0.24, 520);
    },
    laser() {
      this.tone(220, 540, 0.4, 'sawtooth', 0.15);
      this.noise(0.38, 0.14, 2400);
    },
    burst() {
      this.tone(260, 880, 0.22, 'sawtooth', 0.18);
      this.tone(520, 110, 0.35, 'triangle', 0.2, 0.05);
      this.noise(0.25, 0.2, 1800);
    },
    roar() {
      this.tone(140, 62, 0.7, 'sawtooth', 0.22);
      this.tone(210, 78, 0.65, 'square', 0.1, 0.04);
      this.noise(0.6, 0.16, 480);
    },
    victory() {
      [440, 554, 659, 880].forEach((f, i) => this.tone(f, f, 0.45, 'triangle', 0.14, i * 0.09));
    },
    defeat() {
      [330, 277, 220, 147].forEach((f, i) => this.tone(f, f * 0.96, 0.42, 'sawtooth', 0.11, i * 0.11));
    }
  };

  // --- Arena Platforms ---
  const PLATFORMS = [
    { x: 180, y: 455, w: 180, h: 14 },
    { x: 920, y: 455, w: 180, h: 14 }
  ];

  // --- Boss Catalog ---
  const BOSS_DEFS = [
    {
      id: 0,
      name: 'VANGUARD-IX',
      subtitle: 'IRON WARDEN',
      maxHp: 560,
      color: '#ff3b5c',
      accent: '#ff9248',
      bgGlow: 'rgba(255, 59, 92, 0.16)',
      w: 92,
      h: 132
    },
    {
      id: 1,
      name: 'SERAPHIM CORE',
      subtitle: 'SOLAR CONSTRUCT',
      maxHp: 620,
      color: '#ffb020',
      accent: '#38e4ff',
      bgGlow: 'rgba(255, 176, 32, 0.16)',
      w: 96,
      h: 108
    },
    {
      id: 2,
      name: 'ECLIPSE REAPER',
      subtitle: 'VOID SOVEREIGN',
      maxHp: 700,
      color: '#a855f7',
      accent: '#ff3b5c',
      bgGlow: 'rgba(168, 85, 247, 0.18)',
      w: 84,
      h: 128
    }
  ];

  // --- Input Handling ---
  const keys = {
    left: false, right: false, up: false,
    jumpPressed: false, attackPressed: false,
    dashPressed: false, parryPressed: false, burstPressed: false
  };

  const keyMap = {
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    ArrowUp: 'up', KeyW: 'up',
    Space: 'jump',
    KeyJ: 'attack', KeyZ: 'attack',
    KeyK: 'dash', KeyX: 'dash', ShiftLeft: 'dash', ShiftRight: 'dash',
    KeyL: 'parry', KeyC: 'parry',
    KeyE: 'burst', KeyU: 'burst', KeyV: 'burst'
  };

  function handleKeyDown(e) {
    SFX.ensure();
    if (e.code === 'KeyM') { toggleMute(); return; }
    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (state.mode === 'playing') setPaused(true);
      else if (state.mode === 'paused') setPaused(false);
      return;
    }
    const action = keyMap[e.code];
    if (!action) return;
    if (['Space', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (action === 'left' || action === 'right' || action === 'up') {
      if (action === 'up' && !keys.up) keys.jumpPressed = true;
      keys[action] = true;
    } else if (action === 'jump') {
      if (!e.repeat) keys.jumpPressed = true;
      keys.up = true;
    } else {
      if (!e.repeat) keys[action + 'Pressed'] = true;
    }
  }

  function handleKeyUp(e) {
    const action = keyMap[e.code];
    if (!action) return;
    if (action === 'left' || action === 'right' || action === 'up') keys[action] = false;
    if (action === 'jump') keys.up = false;
  }

  window.addEventListener('keydown', handleKeyDown);
  window.addEventListener('keyup', handleKeyUp);
  canvas.addEventListener('mousedown', (e) => {
    if (state.mode !== 'playing') return;
    SFX.ensure();
    if (e.button === 0) keys.attackPressed = true;
    if (e.button === 2) keys.dashPressed = true;
  });
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  // Touch support
  if ('ontouchstart' in window || navigator.maxTouchPoints > 0) {
    document.getElementById('touch-controls').classList.remove('hidden');
  }
  document.querySelectorAll('.t-btn').forEach((btn) => {
    const k = btn.dataset.key;
    btn.addEventListener('touchstart', (e) => {
      e.preventDefault();
      SFX.ensure();
      if (k === 'left' || k === 'right') keys[k] = true;
      else keys[k + 'Pressed'] = true;
    });
    btn.addEventListener('touchend', (e) => {
      e.preventDefault();
      if (k === 'left' || k === 'right') keys[k] = false;
    });
  });

  // --- Game State ---
  const state = {
    mode: 'title', // title | playing | paused | victory | defeat
    selectedBoss: 0,
    rushMode: true,
    bossIndex: 0,
    time: 0,
    fightTime: 0,
    hitstop: 0,
    shake: 0,
    bannerTimer: 0,
    flashAlpha: 0,
    flashColor: '#fff',
    stats: {
      parries: 0,
      damageTaken: 0,
      hitsLanded: 0,
      totalTime: 0,
      totalParries: 0,
      totalDamage: 0
    },
    particles: [],
    popups: [],
    afterimages: [],
    projectiles: [],
    hazards: [],
    embers: []
  };

  // Ambient embers
  for (let i = 0; i < 42; i++) {
    state.embers.push({
      x: Math.random() * W,
      y: Math.random() * H,
      r: 1 + Math.random() * 2.4,
      vy: -18 - Math.random() * 34,
      vx: -10 + Math.random() * 20,
      a: 0.25 + Math.random() * 0.5
    });
  }

  // --- Player ---
  const player = {
    x: 260, y: GROUND_Y - 64, w: 34, h: 64,
    vx: 0, vy: 0, facing: 1,
    grounded: true, coyote: 0, jumpBuffer: 0, jumpsLeft: 2,
    hp: 100, maxHp: 100, ghostHp: 100,
    stamina: 100, maxStamina: 100,
    focus: 35, maxFocus: 100,
    invuln: 0, hurtTimer: 0,
    dashTimer: 0, dashCooldown: 0, dashDir: 1,
    attackTimer: 0, attackCooldown: 0, combo: 0, comboReset: 0, attackHit: false,
    parryTimer: 0, parryCooldown: 0,
    burstTimer: 0
  };

  // --- Boss ---
  const boss = {
    def: BOSS_DEFS[0],
    x: 920, y: GROUND_Y - 132, w: 92, h: 132,
    vx: 0, vy: 0, facing: -1,
    hp: 560, maxHp: 560, ghostHp: 560,
    stagger: 0, maxStagger: 100, stunnedTimer: 0,
    phase: 1, phaseTransitioning: false,
    state: 'idle', stateTimer: 0.9,
    attackName: '', attackStep: 0, attackHit: false,
    hitFlash: 0, targetX: 920, targetY: GROUND_Y - 132,
    hoverY: 250, beamAngle: 0, beamTimer: 0, telegraphData: null,
    lastAttack: ''
  };

  function resetPlayer() {
    player.x = 240;
    player.y = GROUND_Y - player.h;
    player.vx = 0;
    player.vy = 0;
    player.facing = 1;
    player.grounded = true;
    player.coyote = 0;
    player.jumpBuffer = 0;
    player.jumpsLeft = 2;
    player.hp = player.maxHp;
    player.ghostHp = player.maxHp;
    player.stamina = player.maxStamina;
    player.focus = 35;
    player.invuln = 0;
    player.hurtTimer = 0;
    player.dashTimer = 0;
    player.dashCooldown = 0;
    player.attackTimer = 0;
    player.attackCooldown = 0;
    player.combo = 0;
    player.comboReset = 0;
    player.parryTimer = 0;
    player.parryCooldown = 0;
    player.burstTimer = 0;
  }

  function resetBoss(index) {
    const def = BOSS_DEFS[index];
    boss.def = def;
    boss.w = def.w;
    boss.h = def.h;
    boss.x = 920;
    boss.y = def.id === 1 ? 260 : GROUND_Y - def.h;
    boss.vx = 0;
    boss.vy = 0;
    boss.facing = -1;
    boss.hp = def.maxHp;
    boss.maxHp = def.maxHp;
    boss.ghostHp = def.maxHp;
    boss.stagger = 0;
    boss.stunnedTimer = 0;
    boss.phase = 1;
    boss.phaseTransitioning = false;
    boss.state = 'idle';
    boss.stateTimer = 0.9;
    boss.attackName = '';
    boss.attackStep = 0;
    boss.attackHit = false;
    boss.hitFlash = 0;
    boss.telegraphData = null;
    boss.lastAttack = '';

    bossNameEl.textContent = def.name;
    bossSubEl.textContent = def.subtitle;
    updatePhasePips();
  }

  function updatePhasePips() {
    phasePipsEl.innerHTML = '';
    for (let i = 0; i < 2; i++) {
      const pip = document.createElement('span');
      pip.className = 'pip' + (i < (boss.phase === 1 ? 2 : 1) ? ' active' : '');
      phasePipsEl.appendChild(pip);
    }
  }

  function showBanner(text, dur = 1.6) {
    bannerEl.textContent = text;
    bannerEl.classList.remove('hidden');
    state.bannerTimer = dur;
  }

  function startFight(bossIdx, rush = false) {
    SFX.ensure();
    state.rushMode = rush;
    state.bossIndex = bossIdx;
    state.fightTime = 0;
    state.stats.parries = 0;
    state.stats.damageTaken = 0;
    state.stats.hitsLanded = 0;
    if (rush && bossIdx === 0) {
      state.stats.totalTime = 0;
      state.stats.totalParries = 0;
      state.stats.totalDamage = 0;
    }
    state.projectiles = [];
    state.hazards = [];
    state.particles = [];
    state.popups = [];
    state.afterimages = [];
    resetPlayer();
    resetBoss(bossIdx);

    overlayTitle.classList.add('hidden');
    overlayPause.classList.add('hidden');
    overlayResult.classList.add('hidden');
    hudEl.classList.remove('hidden');
    state.mode = 'playing';
    showBanner(`${boss.def.name}`, 1.4);
  }

  function setPaused(p) {
    if (p) {
      state.mode = 'paused';
      overlayPause.classList.remove('hidden');
    } else {
      state.mode = 'playing';
      overlayPause.classList.add('hidden');
    }
  }

  function toggleMute() {
    SFX.muted = !SFX.muted;
    btnMute.textContent = SFX.muted ? 'OFF' : 'SFX';
  }

  function returnToTitle() {
    state.mode = 'title';
    hudEl.classList.add('hidden');
    overlayPause.classList.add('hidden');
    overlayResult.classList.add('hidden');
    overlayTitle.classList.remove('hidden');
    resetBoss(state.selectedBoss);
  }

  // --- Button Wiring ---
  document.querySelectorAll('.boss-chip').forEach((chip) => {
    chip.addEventListener('click', () => {
      document.querySelectorAll('.boss-chip').forEach((c) => c.classList.remove('selected'));
      chip.classList.add('selected');
      state.selectedBoss = Number(chip.dataset.boss);
      resetBoss(state.selectedBoss);
    });
  });

  document.getElementById('btn-start').addEventListener('click', () => startFight(0, true));
  document.getElementById('btn-practice').addEventListener('click', () => startFight(state.selectedBoss, false));
  document.getElementById('btn-resume').addEventListener('click', () => setPaused(false));
  document.getElementById('btn-restart').addEventListener('click', () => startFight(state.bossIndex, state.rushMode));
  document.getElementById('btn-title').addEventListener('click', returnToTitle);
  btnMute.addEventListener('click', toggleMute);
  btnPause.addEventListener('click', () => {
    if (state.mode === 'playing') setPaused(true);
    else if (state.mode === 'paused') setPaused(false);
  });

  document.getElementById('btn-result-secondary').addEventListener('click', returnToTitle);
  document.getElementById('btn-result-primary').addEventListener('click', () => {
    if (state.mode === 'victory' && state.rushMode && state.bossIndex < BOSS_DEFS.length - 1) {
      startFight(state.bossIndex + 1, true);
    } else {
      startFight(state.bossIndex, state.rushMode);
    }
  });

  // --- FX Helpers ---
  function spawnParticles(x, y, count, color, speed = 260, size = 4, grav = 400, life = 0.45) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const s = speed * (0.3 + Math.random() * 0.7);
      state.particles.push({
        x, y,
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s - 40,
        size: size * (0.5 + Math.random() * 0.7),
        color,
        life: life * (0.6 + Math.random() * 0.5),
        maxLife: life,
        grav
      });
    }
  }

  function addPopup(x, y, text, color = '#fff', size = 20) {
    state.popups.push({ x, y, text, color, size, life: 0.75, maxLife: 0.75, vy: -72 });
  }

  function rectsOverlap(a, b) {
    return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  }

  function damageBoss(amount, staggerAdd = 10, knockColor = '#fff') {
    if (boss.hp <= 0) return;
    boss.hp = Math.max(0, boss.hp - amount);
    boss.hitFlash = 0.1;
    boss.stagger = Math.min(boss.maxStagger, boss.stagger + staggerAdd);
    state.stats.hitsLanded++;
    player.focus = Math.min(player.maxFocus, player.focus + 7);
    addPopup(boss.x + boss.w / 2 + (Math.random() - 0.5) * 40, boss.y + 10, `${Math.round(amount)}`, knockColor, amount >= 45 ? 26 : 19);
    spawnParticles(boss.x + boss.w / 2, boss.y + boss.h / 2, 10, boss.def.color, 280, 4, 300, 0.36);

    if (boss.stagger >= boss.maxStagger && boss.stunnedTimer <= 0 && !boss.phaseTransitioning) {
      boss.stunnedTimer = 2.6;
      boss.stagger = 0;
      boss.state = 'stunned';
      boss.telegraphData = null;
      state.hitstop = 0.08;
      state.shake = 12;
      addPopup(boss.x + boss.w / 2, boss.y - 24, 'STAGGERED!', '#fde047', 26);
      SFX.parry();
    }

    // Phase 2 transition at 50% HP
    if (boss.phase === 1 && boss.hp > 0 && boss.hp <= boss.maxHp * 0.5 && !boss.phaseTransitioning) {
      boss.phase = 2;
      boss.phaseTransitioning = true;
      boss.state = 'phase_shift';
      boss.stateTimer = 1.15;
      boss.telegraphData = null;
      state.projectiles = [];
      state.hazards = [];
      state.hitstop = 0.1;
      state.shake = 16;
      state.flashAlpha = 0.35;
      state.flashColor = boss.def.color;
      SFX.roar();
      updatePhasePips();
      showBanner('PHASE II — ENRAGED', 1.6);
      spawnParticles(boss.x + boss.w / 2, boss.y + boss.h / 2, 42, boss.def.color, 460, 6, 120, 0.8);
    }

    if (boss.hp <= 0) {
      handleBossDefeat();
    }
  }

  function damagePlayer(amount, fromX, parryable = true) {
    if (state.mode !== 'playing') return false;

    // Parry check!
    if (parryable && player.parryTimer > 0) {
      SFX.parry();
      state.stats.parries++;
      player.focus = Math.min(player.maxFocus, player.focus + 28);
      player.stamina = Math.min(player.maxStamina, player.stamina + 35);
      player.invuln = 0.45;
      state.hitstop = 0.095;
      state.shake = 11;
      state.flashAlpha = 0.28;
      state.flashColor = '#fde047';
      spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 26, '#fde047', 420, 5, 160, 0.45);
      addPopup(player.x + player.w / 2, player.y - 18, 'PARRY!', '#fde047', 26);
      boss.stagger = Math.min(boss.maxStagger, boss.stagger + 34);
      if (boss.stagger >= boss.maxStagger) {
        boss.stunnedTimer = 2.8;
        boss.stagger = 0;
        boss.state = 'stunned';
        boss.telegraphData = null;
        addPopup(boss.x + boss.w / 2, boss.y - 24, 'STAGGERED!', '#fde047', 28);
      }
      return 'parry';
    }

    // Invulnerability / dash i-frames
    if (player.invuln > 0) return false;

    player.hp = Math.max(0, player.hp - amount);
    player.invuln = 0.78;
    player.hurtTimer = 0.18;
    state.stats.damageTaken += amount;
    state.hitstop = 0.07;
    state.shake = 14;
    state.flashAlpha = 0.26;
    state.flashColor = '#ff3b5c';
    const dir = player.x + player.w / 2 < fromX ? -1 : 1;
    player.vx = dir * 320;
    player.vy = -260;
    SFX.hurt();
    spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 18, '#ff3b5c', 320, 5, 340, 0.42);
    addPopup(player.x + player.w / 2, player.y - 10, `-${amount}`, '#ff3b5c', 22);

    if (player.hp <= 0) handlePlayerDefeat();
    return 'hit';
  }

  function handleBossDefeat() {
    state.mode = 'victory';
    state.hitstop = 0.12;
    state.shake = 20;
    state.flashAlpha = 0.45;
    state.flashColor = '#fff';
    SFX.victory();
    spawnParticles(boss.x + boss.w / 2, boss.y + boss.h / 2, 60, boss.def.color, 520, 6, 180, 1.0);

    state.stats.totalTime += state.fightTime;
    state.stats.totalParries += state.stats.parries;
    state.stats.totalDamage += state.stats.damageTaken;

    const isRushEnd = state.rushMode && state.bossIndex === BOSS_DEFS.length - 1;
    const rank = state.stats.damageTaken === 0 ? 'S' : state.stats.damageTaken <= 35 ? 'A' : state.stats.damageTaken <= 70 ? 'B' : 'C';

    document.getElementById('result-eyebrow').textContent = isRushEnd ? 'BOSS RUSH COMPLETE' : 'BOSS DEFEATED';
    document.getElementById('result-title').textContent = isRushEnd ? 'CROWNED HUNTER' : 'PATTERN BROKEN';
    document.getElementById('result-stats').innerHTML = `
      <div class="stat-box"><div class="stat-label">Time</div><div class="stat-value">${formatTime(state.fightTime)}</div></div>
      <div class="stat-box"><div class="stat-label">Rank</div><div class="stat-value" style="color:${rank === 'S' ? '#fde047' : '#39e58c'}">${rank}</div></div>
      <div class="stat-box"><div class="stat-label">Parries</div><div class="stat-value">${state.stats.parries}</div></div>
      <div class="stat-box"><div class="stat-label">Damage Taken</div><div class="stat-value">${Math.round(state.stats.damageTaken)}</div></div>
    `;
    const primaryBtn = document.getElementById('btn-result-primary');
    primaryBtn.textContent = (state.rushMode && !isRushEnd) ? 'NEXT BOSS' : 'PLAY AGAIN';
    setTimeout(() => {
      overlayResult.classList.remove('hidden');
    }, 450);
  }

  function handlePlayerDefeat() {
    state.mode = 'defeat';
    SFX.defeat();
    document.getElementById('result-eyebrow').textContent = 'DEFEATED';
    document.getElementById('result-title').textContent = 'TRY AGAIN';
    document.getElementById('result-stats').innerHTML = `
      <div class="stat-box"><div class="stat-label">Boss Remaining</div><div class="stat-value">${Math.ceil((boss.hp / boss.maxHp) * 100)}%</div></div>
      <div class="stat-box"><div class="stat-label">Time Survived</div><div class="stat-value">${formatTime(state.fightTime)}</div></div>
      <div class="stat-box"><div class="stat-label">Parries</div><div class="stat-value">${state.stats.parries}</div></div>
      <div class="stat-box"><div class="stat-label">Hits Landed</div><div class="stat-value">${state.stats.hitsLanded}</div></div>
    `;
    document.getElementById('btn-result-primary').textContent = 'RETRY BOSS';
    setTimeout(() => {
      overlayResult.classList.remove('hidden');
    }, 420);
  }

  function formatTime(sec) {
    const m = Math.floor(sec / 60);
    const s = Math.floor(sec % 60);
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }

  // --- Update Player ---
  function updatePlayer(dt) {
    if (player.invuln > 0) player.invuln -= dt;
    if (player.hurtTimer > 0) player.hurtTimer -= dt;
    if (player.dashCooldown > 0) player.dashCooldown -= dt;
    if (player.attackCooldown > 0) player.attackCooldown -= dt;
    if (player.parryCooldown > 0) player.parryCooldown -= dt;
    if (player.parryTimer > 0) player.parryTimer -= dt;
    if (player.burstTimer > 0) player.burstTimer -= dt;
    if (player.comboReset > 0) {
      player.comboReset -= dt;
      if (player.comboReset <= 0) player.combo = 0;
    }

    // Regen stamina
    if (player.dashTimer <= 0) {
      player.stamina = Math.min(player.maxStamina, player.stamina + 34 * dt);
    }

    // Buffer jump
    if (keys.jumpPressed) {
      player.jumpBuffer = 0.12;
      keys.jumpPressed = false;
    } else if (player.jumpBuffer > 0) {
      player.jumpBuffer -= dt;
    }

    // Dash
    if (keys.dashPressed) {
      keys.dashPressed = false;
      if (player.dashCooldown <= 0 && player.stamina >= 22 && player.hurtTimer <= 0) {
        player.stamina -= 22;
        player.dashTimer = 0.17;
        player.dashCooldown = 0.34;
        player.invuln = Math.max(player.invuln, 0.24);
        player.dashDir = (keys.right ? 1 : keys.left ? -1 : player.facing);
        player.facing = player.dashDir;
        SFX.dash();
      }
    }

    // Parry
    if (keys.parryPressed) {
      keys.parryPressed = false;
      if (player.parryCooldown <= 0 && player.dashTimer <= 0 && player.hurtTimer <= 0) {
        player.parryTimer = 0.22;
        player.parryCooldown = 0.48;
        player.vx *= 0.35;
        SFX.tone(520, 740, 0.08, 'triangle', 0.08);
      }
    }

    // Focus Burst
    if (keys.burstPressed) {
      keys.burstPressed = false;
      if (player.focus >= 50 && player.burstTimer <= 0 && player.hurtTimer <= 0) {
        player.focus -= 50;
        player.burstTimer = 0.32;
        player.invuln = Math.max(player.invuln, 0.28);
        SFX.burst();
        state.shake = 12;
        state.flashAlpha = 0.2;
        state.flashColor = '#ffb020';
        spawnParticles(player.x + player.w / 2, player.y + player.h / 2, 34, '#ffb020', 480, 6, 80, 0.5);
        // Shockwave hit boss if within radius
        const dx = (boss.x + boss.w / 2) - (player.x + player.w / 2);
        const dy = (boss.y + boss.h / 2) - (player.y + player.h / 2);
        if (Math.hypot(dx, dy) < 260) {
          damageBoss(68, 28, '#ffb020');
          state.hitstop = 0.08;
        }
      }
    }

    // Attack
    if (keys.attackPressed) {
      keys.attackPressed = false;
      if (player.attackCooldown <= 0 && player.dashTimer <= 0 && player.hurtTimer <= 0) {
        player.attackTimer = 0.16;
        player.attackCooldown = 0.24;
        player.attackHit = false;
        player.combo = (player.combo + 1) % 3;
        player.comboReset = 0.65;
        SFX.slash(player.combo);
      }
    }

    // Horizontal movement
    if (player.dashTimer > 0) {
      player.dashTimer -= dt;
      player.vx = player.dashDir * 820;
      player.vy = 0;
      if (Math.random() < 0.85) {
        state.afterimages.push({
          x: player.x, y: player.y, w: player.w, h: player.h,
          color: '#38e4ff', life: 0.18, maxLife: 0.18
        });
      }
    } else if (player.hurtTimer <= 0) {
      const move = (keys.right ? 1 : 0) - (keys.left ? 1 : 0);
      const speed = 385;
      if (move !== 0) {
        player.facing = move;
        player.vx += (move * speed - player.vx) * Math.min(1, dt * 18);
      } else {
        player.vx *= Math.pow(0.001, dt);
      }
    }

    // Jump & double jump
    if (player.grounded) {
      player.coyote = 0.1;
      player.jumpsLeft = 2;
    } else if (player.coyote > 0) {
      player.coyote -= dt;
    }

    if (player.jumpBuffer > 0 && (player.coyote > 0 || player.jumpsLeft > 0)) {
      player.vy = -760;
      player.grounded = false;
      player.coyote = 0;
      player.jumpBuffer = 0;
      player.jumpsLeft = Math.max(0, player.jumpsLeft - 1);
      SFX.jump();
      spawnParticles(player.x + player.w / 2, player.y + player.h, 6, '#38e4ff', 140, 3, 200, 0.25);
    }

    // Variable jump height
    if (!keys.up && player.vy < -280) player.vy *= 0.86;

    // Gravity
    if (player.dashTimer <= 0) player.vy += GRAVITY * dt;

    // Integrate
    const prevBottom = player.y + player.h;
    player.x += player.vx * dt;
    player.y += player.vy * dt;

    // Arena bounds
    if (player.x < 40) { player.x = 40; player.vx = 0; }
    if (player.x + player.w > W - 40) { player.x = W - 40 - player.w; player.vx = 0; }

    // Platforms (one-way)
    player.grounded = false;
    if (player.vy >= 0) {
      for (const p of PLATFORMS) {
        if (
          player.x + player.w > p.x &&
          player.x < p.x + p.w &&
          prevBottom <= p.y + 8 &&
          player.y + player.h >= p.y
        ) {
          player.y = p.y - player.h;
          player.vy = 0;
          player.grounded = true;
        }
      }
    }

    // Ground
    if (player.y + player.h >= GROUND_Y) {
      player.y = GROUND_Y - player.h;
      player.vy = 0;
      player.grounded = true;
    }

    // Attack hitbox
    if (player.attackTimer > 0) {
      player.attackTimer -= dt;
      if (!player.attackHit && player.attackTimer < 0.12) {
        const reach = player.combo === 2 ? 96 : 78;
        const hitbox = {
          x: player.facing === 1 ? player.x + player.w - 6 : player.x - reach + 6,
          y: player.y - 6,
          w: reach,
          h: player.h + 10
        };
        if (rectsOverlap(hitbox, boss)) {
          player.attackHit = true;
          const dmg = (player.combo === 2 ? 32 : 20) * (boss.stunnedTimer > 0 ? 1.35 : 1);
          damageBoss(dmg, player.combo === 2 ? 14 : 8, boss.stunnedTimer > 0 ? '#fde047' : '#fff');
          SFX.hit();
          state.hitstop = player.combo === 2 ? 0.055 : 0.032;
          state.shake = player.combo === 2 ? 7 : 4;
        }
      }
    }
  }

  // --- Boss AI & Pattern Engine ---
  function pickAttack() {
    const id = boss.def.id;
    let pool = [];
    if (id === 0) {
      pool = boss.phase === 1
        ? ['cleave', 'charge', 'slam']
        : ['cleave', 'charge', 'slam', 'barrage'];
    } else if (id === 1) {
      pool = boss.phase === 1
        ? ['orbs', 'laser', 'dive']
        : ['orbs', 'laser', 'meteors', 'dive'];
    } else {
      pool = boss.phase === 1
        ? ['blink_slash', 'scythes', 'void_rain']
        : ['blink_slash', 'scythes', 'void_rain', 'cross_dash'];
    }
    const filtered = pool.filter((a) => a !== boss.lastAttack);
    const choice = filtered[Math.floor(Math.random() * filtered.length)] || pool[0];
    boss.lastAttack = choice;
    boss.state = choice;
    boss.attackStep = 0;
    boss.attackHit = false;
    boss.stateTimer = 0.6;
    boss.telegraphData = null;
    boss.facing = (player.x + player.w / 2 < boss.x + boss.w / 2) ? -1 : 1;
    SFX.telegraph();
  }

  function updateBoss(dt) {
    if (boss.hitFlash > 0) boss.hitFlash -= dt;
    if (boss.hp <= 0) return;

    const pCx = player.x + player.w / 2;
    const bCx = boss.x + boss.w / 2;
    const fast = boss.phase === 2 ? 0.78 : 1;

    // Stunned state
    if (boss.stunnedTimer > 0) {
      boss.stunnedTimer -= dt;
      boss.vx *= Math.pow(0.01, dt);
      if (boss.def.id !== 1) boss.y = Math.min(GROUND_Y - boss.h, boss.y + 400 * dt);
      if (boss.stunnedTimer <= 0) {
        boss.state = 'idle';
        boss.stateTimer = 0.5;
      }
      return;
    }

    // Phase shift animation
    if (boss.state === 'phase_shift') {
      boss.stateTimer -= dt;
      boss.vx = 0;
      if (boss.stateTimer <= 0) {
        boss.phaseTransitioning = false;
        boss.state = 'idle';
        boss.stateTimer = 0.5;
      }
      return;
    }

    // Idle pacing
    if (boss.state === 'idle') {
      boss.facing = pCx < bCx ? -1 : 1;
      boss.stateTimer -= dt;
      if (boss.def.id === 1) {
        // Seraphim floats smoothly
        const tx = Math.max(160, Math.min(W - 160 - boss.w, W / 2 + Math.sin(state.time * 1.4) * 280));
        const ty = 210 + Math.sin(state.time * 2.4) * 32;
        boss.x += (tx - boss.x) * dt * 2.6;
        boss.y += (ty - boss.y) * dt * 3;
      } else {
        const dist = pCx - bCx;
        if (Math.abs(dist) > 220) {
          boss.x += Math.sign(dist) * 140 * dt;
        }
        boss.y = GROUND_Y - boss.h;
      }
      if (boss.stateTimer <= 0) pickAttack();
      return;
    }

    // --- VANGUARD-IX (0) ---
    if (boss.state === 'cleave') {
      boss.stateTimer -= dt;
      if (boss.attackStep === 0) {
        boss.telegraphData = { type: 'arc', x: boss.x + (boss.facing === 1 ? boss.w : -140), y: boss.y + 10, w: 140, h: boss.h - 10 };
        if (boss.stateTimer <= 0) {
          boss.attackStep = 1;
          boss.stateTimer = 0.18;
          boss.telegraphData = null;
          SFX.slam();
          state.shake = 9;
          const hb = { x: boss.x + (boss.facing === 1 ? boss.w - 10 : -140), y: boss.y, w: 150, h: boss.h };
          if (rectsOverlap(hb, player)) damagePlayer(18, bCx, true);
          spawnParticles(hb.x + hb.w / 2, GROUND_Y - 10, 18, boss.def.accent, 340, 5, 380, 0.35);
        }
      } else if (boss.stateTimer <= 0) {
        boss.state = 'idle';
        boss.stateTimer = 0.75 * fast;
      }
    } else if (boss.state === 'charge') {
      boss.stateTimer -= dt;
      if (boss.attackStep === 0) {
        boss.facing = pCx < bCx ? -1 : 1;
        boss.telegraphData = { type: 'line', x1: bCx, y1: boss.y + boss.h / 2, x2: boss.facing === 1 ? W - 40 : 40, y2: boss.y + boss.h / 2 };
        if (boss.stateTimer <= 0) {
          boss.attackStep = 1;
          boss.stateTimer = 0.56;
          boss.vx = boss.facing * (boss.phase === 2 ? 960 : 780);
          boss.telegraphData = null;
          SFX.dash();
        }
      } else if (boss.attackStep === 1) {
        boss.x += boss.vx * dt;
        if (Math.random() < 0.7) {
          state.afterimages.push({ x: boss.x, y: boss.y, w: boss.w, h: boss.h, color: boss.def.color, life: 0.16, maxLife: 0.16 });
        }
        if (rectsOverlap(boss, player)) damagePlayer(20, bCx, true);
        if (boss.x < 40 || boss.x + boss.w > W - 40 || boss.stateTimer <= 0) {
          boss.x = Math.max(40, Math.min(W - 40 - boss.w, boss.x));
          boss.vx = 0;
          boss.state = 'idle';
          boss.stateTimer = 0.72 * fast;
          state.shake = 7;
        }
      }
    } else if (boss.state === 'slam') {
      boss.stateTimer -= dt;
      if (boss.attackStep === 0) {
        boss.y -= 320 * dt;
        if (boss.stateTimer <= 0) {
          boss.attackStep = 1;
          boss.stateTimer = 0.45;
          boss.vy = 0;
          boss.targetX = Math.max(80, Math.min(W - 80 - boss.w, pCx - boss.w / 2));
        }
      } else if (boss.attackStep === 1) {
        boss.x += (boss.targetX - boss.x) * dt * 8;
        boss.telegraphData = { type: 'zone', x: boss.x - 40, y: GROUND_Y - 12, w: boss.w + 80, h: 12 };
        if (boss.stateTimer <= 0) {
          boss.attackStep = 2;
          boss.vy = 1400;
        }
      } else if (boss.attackStep === 2) {
        boss.y += boss.vy * dt;
        if (boss.y >= GROUND_Y - boss.h) {
          boss.y = GROUND_Y - boss.h;
          boss.telegraphData = null;
          SFX.slam();
          state.shake = 14;
          spawnParticles(boss.x + boss.w / 2, GROUND_Y, 26, boss.def.accent, 380, 5, 420, 0.45);
          // Shockwave projectiles left and right
          for (const dir of [-1, 1]) {
            state.projectiles.push({
              x: boss.x + boss.w / 2, y: GROUND_Y - 26, r: 16,
              vx: dir * (boss.phase === 2 ? 520 : 410), vy: 0,
              color: boss.def.accent, kind: 'wave', dmg: 16, life: 2.2, parryable: true
            });
          }
          boss.state = 'idle';
          boss.stateTimer = 0.85 * fast;
        }
      }
    } else if (boss.state === 'barrage') {
      boss.stateTimer -= dt;
      if (boss.attackStep === 0 && boss.stateTimer <= 0) {
        for (let i = 0; i < 6; i++) {
          const sx = 120 + i * 200 + (Math.random() - 0.5) * 40;
          state.hazards.push({ x: sx - 32, y: 0, w: 64, h: GROUND_Y, timer: 0.65, active: 0.25, color: boss.def.color, dmg: 18 });
        }
        boss.state = 'idle';
        boss.stateTimer = 1.15;
      }

    // --- SERAPHIM CORE (1) ---
    } else if (boss.state === 'orbs') {
      boss.stateTimer -= dt;
      if (boss.attackStep === 0 && boss.stateTimer <= 0) {
        const count = boss.phase === 2 ? 7 : 5;
        const baseAngle = Math.atan2((player.y + player.h / 2) - (boss.y + boss.h / 2), pCx - bCx);
        for (let i = 0; i < count; i++) {
          const a = baseAngle + (i - (count - 1) / 2) * 0.28;
          state.projectiles.push({
            x: bCx, y: boss.y + boss.h / 2, r: 11,
            vx: Math.cos(a) * 390, vy: Math.sin(a) * 390,
            color: boss.def.accent, kind: 'orb', dmg: 14, life: 3.0, parryable: true
          });
        }
        SFX.slash(2);
        boss.state = 'idle';
        boss.stateTimer = 0.9 * fast;
      }
    } else if (boss.state === 'laser') {
      boss.stateTimer -= dt;
      const cy = boss.y + boss.h / 2;
      if (boss.attackStep === 0) {
        boss.beamAngle = Math.atan2((player.y + player.h / 2) - cy, pCx - bCx);
        boss.telegraphData = { type: 'beam', x: bCx, y: cy, angle: boss.beamAngle, active: false };
        if (boss.stateTimer <= 0) {
          boss.attackStep = 1;
          boss.stateTimer = 0.45;
          SFX.laser();
          state.shake = 10;
        }
      } else if (boss.attackStep === 1) {
        boss.telegraphData = { type: 'beam', x: bCx, y: cy, angle: boss.beamAngle, active: true };
        // Line-circle/rect hit check
        const px = player.x + player.w / 2;
        const py = player.y + player.h / 2;
        const dx = Math.cos(boss.beamAngle);
        const dy = Math.sin(boss.beamAngle);
        const proj = (px - bCx) * dx + (py - cy) * dy;
        if (proj > 0) {
          const perp = Math.abs((px - bCx) * dy - (py - cy) * dx);
          if (perp < 28) damagePlayer(20, bCx, false);
        }
        if (boss.stateTimer <= 0) {
          boss.telegraphData = null;
          boss.state = 'idle';
          boss.stateTimer = 0.85 * fast;
        }
      }
    } else if (boss.state === 'dive') {
      boss.stateTimer -= dt;
      if (boss.attackStep === 0) {
        boss.targetX = Math.max(80, Math.min(W - 80 - boss.w, pCx - boss.w / 2));
        boss.x += (boss.targetX - boss.x) * dt * 4;
        if (boss.stateTimer <= 0) {
          boss.attackStep = 1;
          boss.stateTimer = 0.55;
          boss.vy = 980;
          SFX.slam();
        }
      } else if (boss.attackStep === 1) {
        boss.y += boss.vy * dt;
        if (rectsOverlap(boss, player)) damagePlayer(18, bCx, true);
        if (boss.y >= GROUND_Y - boss.h - 20) {
          boss.y = GROUND_Y - boss.h - 20;
          boss.vy = 0;
          state.shake = 10;
          boss.attackStep = 2;
          boss.stateTimer = 0.5;
        }
      } else {
        boss.y += (240 - boss.y) * dt * 5;
        if (boss.stateTimer <= 0) {
          boss.state = 'idle';
          boss.stateTimer = 0.7 * fast;
        }
      }
    } else if (boss.state === 'meteors') {
      boss.stateTimer -= dt;
      if (boss.attackStep === 0 && boss.stateTimer <= 0) {
        for (let i = 0; i < 5; i++) {
          const mx = 100 + Math.random() * (W - 200);
          state.hazards.push({ x: mx - 36, y: 0, w: 72, h: GROUND_Y, timer: 0.7, active: 0.28, color: '#ffb020', dmg: 18 });
        }
        boss.state = 'idle';
        boss.stateTimer = 1.05;
      }

    // --- ECLIPSE REAPER (2) ---
    } else if (boss.state === 'blink_slash') {
      boss.stateTimer -= dt;
      if (boss.attackStep === 0) {
        boss.targetX = pCx < W / 2 ? Math.min(W - 140, pCx + 110) : Math.max(60, pCx - 110 - boss.w);
        boss.telegraphData = { type: 'zone', x: boss.targetX, y: GROUND_Y - boss.h, w: boss.w, h: boss.h };
        if (boss.stateTimer <= 0) {
          spawnParticles(bCx, boss.y + boss.h / 2, 16, boss.def.color, 260, 4, 0, 0.3);
          boss.x = boss.targetX;
          boss.y = GROUND_Y - boss.h;
          boss.facing = pCx < boss.x + boss.w / 2 ? -1 : 1;
          boss.telegraphData = null;
          boss.attackStep = 1;
          boss.stateTimer = 0.26;
          SFX.slash(2);
          state.shake = 8;
          const hb = { x: boss.x + (boss.facing === 1 ? boss.w - 16 : -120), y: boss.y, w: 136, h: boss.h };
          if (rectsOverlap(hb, player)) damagePlayer(20, boss.x + boss.w / 2, true);
        }
      } else if (boss.stateTimer <= 0) {
        boss.state = 'idle';
        boss.stateTimer = 0.68 * fast;
      }
    } else if (boss.state === 'scythes') {
      boss.stateTimer -= dt;
      if (boss.attackStep === 0 && boss.stateTimer <= 0) {
        const count = boss.phase === 2 ? 2 : 1;
        for (let i = 0; i < count; i++) {
          const dir = i === 0 ? boss.facing : -boss.facing;
          state.projectiles.push({
            x: bCx, y: GROUND_Y - 58, r: 20,
            vx: dir * 480, vy: 0,
            color: boss.def.color, kind: 'scythe', dmg: 16, life: 2.6, parryable: true
          });
        }
        SFX.slash(1);
        boss.state = 'idle';
        boss.stateTimer = 0.85 * fast;
      }
    } else if (boss.state === 'void_rain') {
      boss.stateTimer -= dt;
      if (boss.attackStep === 0 && boss.stateTimer <= 0) {
        const n = boss.phase === 2 ? 7 : 5;
        for (let i = 0; i < n; i++) {
          const hx = Math.max(80, Math.min(W - 140, pCx + (i - (n - 1) / 2) * 145));
          state.hazards.push({ x: hx, y: 0, w: 58, h: GROUND_Y, timer: 0.68, active: 0.24, color: boss.def.color, dmg: 18 });
        }
        boss.state = 'idle';
        boss.stateTimer = 1.1 * fast;
      }
    } else if (boss.state === 'cross_dash') {
      boss.stateTimer -= dt;
      if (boss.attackStep === 0) {
        boss.facing = pCx < bCx ? -1 : 1;
        boss.telegraphData = { type: 'line', x1: bCx, y1: boss.y + boss.h / 2, x2: boss.facing === 1 ? W - 40 : 40, y2: boss.y + boss.h / 2 };
        if (boss.stateTimer <= 0) {
          boss.attackStep = 1;
          boss.stateTimer = 0.42;
          boss.vx = boss.facing * 1080;
          boss.telegraphData = null;
          SFX.dash();
        }
      } else {
        boss.x += boss.vx * dt;
        state.afterimages.push({ x: boss.x, y: boss.y, w: boss.w, h: boss.h, color: boss.def.color, life: 0.16, maxLife: 0.16 });
        if (rectsOverlap(boss, player)) damagePlayer(22, bCx, true);
        if (boss.x < 40 || boss.x + boss.w > W - 40 || boss.stateTimer <= 0) {
          boss.x = Math.max(40, Math.min(W - 40 - boss.w, boss.x));
          boss.vx = 0;
          boss.state = 'idle';
          boss.stateTimer = 0.6;
        }
      }
    }
  }

  // --- Projectiles & Hazards ---
  function updateProjectiles(dt) {
    for (let i = state.projectiles.length - 1; i >= 0; i--) {
      const p = state.projectiles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0 || p.x < -80 || p.x > W + 80 || p.y < -80 || p.y > H + 80) {
        state.projectiles.splice(i, 1);
        continue;
      }
      const pRect = { x: p.x - p.r, y: p.y - p.r, w: p.r * 2, h: p.r * 2 };
      if (rectsOverlap(pRect, player)) {
        const res = damagePlayer(p.dmg, p.x, p.parryable);
        if (res === 'parry') {
          // Reflect projectile straight back at boss!
          p.vx = -p.vx * 1.4;
          p.vy = -p.vy * 1.4;
          p.color = '#fde047';
          p.reflected = true;
        } else if (res === 'hit') {
          state.projectiles.splice(i, 1);
        }
      } else if (p.reflected && rectsOverlap(pRect, boss)) {
        damageBoss(38, 16, '#fde047');
        state.projectiles.splice(i, 1);
      }
    }

    for (let i = state.hazards.length - 1; i >= 0; i--) {
      const h = state.hazards[i];
      if (h.timer > 0) {
        h.timer -= dt;
      } else {
        if (!h.fired) {
          h.fired = true;
          SFX.slam();
          state.shake = Math.max(state.shake, 7);
        }
        h.active -= dt;
        if (rectsOverlap(h, player)) damagePlayer(h.dmg, h.x + h.w / 2, false);
        if (h.active <= 0) state.hazards.splice(i, 1);
      }
    }
  }

  // --- Main Update ---
  function update(dt) {
    state.time += dt;

    // Ambient embers
    for (const e of state.embers) {
      e.x += e.vx * dt;
      e.y += e.vy * dt;
      if (e.y < -10) { e.y = H + 10; e.x = Math.random() * W; }
      if (e.x < -10) e.x = W + 10;
      if (e.x > W + 10) e.x = -10;
    }

    if (state.flashAlpha > 0) state.flashAlpha = Math.max(0, state.flashAlpha - dt * 1.8);
    if (state.shake > 0) state.shake = Math.max(0, state.shake - dt * 42);

    if (state.bannerTimer > 0) {
      state.bannerTimer -= dt;
      if (state.bannerTimer <= 0) bannerEl.classList.add('hidden');
    }

    // Particles, popups, afterimages
    for (let i = state.particles.length - 1; i >= 0; i--) {
      const p = state.particles[i];
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += p.grav * dt;
      p.life -= dt;
      if (p.life <= 0) state.particles.splice(i, 1);
    }
    for (let i = state.popups.length - 1; i >= 0; i--) {
      const p = state.popups[i];
      p.y += p.vy * dt;
      p.life -= dt;
      if (p.life <= 0) state.popups.splice(i, 1);
    }
    for (let i = state.afterimages.length - 1; i >= 0; i--) {
      const a = state.afterimages[i];
      a.life -= dt;
      if (a.life <= 0) state.afterimages.splice(i, 1);
    }

    if (state.mode !== 'playing') {
      // Gentle boss idle on title screen
      if (boss.def.id === 1) boss.y = 260 + Math.sin(state.time * 2) * 18;
      return;
    }

    if (state.hitstop > 0) {
      state.hitstop -= dt;
      return;
    }

    state.fightTime += dt;
    updatePlayer(dt);
    updateBoss(dt);
    updateProjectiles(dt);

    // Ghost bars
    player.ghostHp += (player.hp - player.ghostHp) * Math.min(1, dt * 6);
    boss.ghostHp += (boss.hp - boss.ghostHp) * Math.min(1, dt * 5);

    // Update HUD DOM
    playerHpBar.style.width = `${(player.hp / player.maxHp) * 100}%`;
    playerHpGhost.style.width = `${(player.ghostHp / player.maxHp) * 100}%`;
    playerHpText.textContent = `${Math.ceil(player.hp)} / ${player.maxHp}`;
    playerStaminaBar.style.width = `${(player.stamina / player.maxStamina) * 100}%`;
    playerFocusBar.style.width = `${(player.focus / player.maxFocus) * 100}%`;
    bossHpBar.style.width = `${(boss.hp / boss.maxHp) * 100}%`;
    bossHpGhost.style.width = `${(boss.ghostHp / boss.maxHp) * 100}%`;
    bossStaggerBar.style.width = `${(boss.stagger / boss.maxStagger) * 100}%`;
    timerEl.textContent = formatTime(state.fightTime);
  }

  // --- Rendering ---
  function render() {
    ctx.save();
    if (state.shake > 0) {
      ctx.translate((Math.random() - 0.5) * state.shake * 1.6, (Math.random() - 0.5) * state.shake * 1.6);
    }

    // Background sky
    const sky = ctx.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#090b12');
    sky.addColorStop(0.65, '#121626');
    sky.addColorStop(1, '#090b10');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, W, H);

    // Atmospheric radial glow behind arena
    const rad = ctx.createRadialGradient(W / 2, GROUND_Y - 120, 40, W / 2, GROUND_Y - 120, 560);
    rad.addColorStop(0, boss.def.bgGlow);
    rad.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = rad;
    ctx.fillRect(0, 0, W, H);

    // Background pillars / sanctum architecture
    ctx.fillStyle = 'rgba(255, 255, 255, 0.025)';
    for (let i = 0; i < 6; i++) {
      const px = 90 + i * 210;
      ctx.fillRect(px, 60, 44, GROUND_Y - 60);
    }
    // Central glowing ring monolith
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.06)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(W / 2, 320, 170, 0, Math.PI * 2);
    ctx.stroke();

    // Ambient embers
    for (const e of state.embers) {
      ctx.globalAlpha = e.a;
      ctx.fillStyle = boss.def.color;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Ground floor
    const floorGrad = ctx.createLinearGradient(0, GROUND_Y, 0, H);
    floorGrad.addColorStop(0, '#1e2235');
    floorGrad.addColorStop(1, '#0b0d14');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, GROUND_Y, W, H - GROUND_Y);

    ctx.strokeStyle = boss.def.color;
    ctx.lineWidth = 2;
    ctx.globalAlpha = 0.55;
    ctx.beginPath();
    ctx.moveTo(0, GROUND_Y);
    ctx.lineTo(W, GROUND_Y);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // Platforms
    for (const p of PLATFORMS) {
      ctx.fillStyle = '#242940';
      ctx.fillRect(p.x, p.y, p.w, p.h);
      ctx.fillStyle = 'rgba(255,255,255,0.18)';
      ctx.fillRect(p.x, p.y, p.w, 3);
    }

    // Hazards (telegraph & active beams)
    for (const h of state.hazards) {
      if (h.timer > 0) {
        ctx.fillStyle = h.color;
        ctx.globalAlpha = 0.16 + Math.sin(state.time * 28) * 0.08;
        ctx.fillRect(h.x, h.y, h.w, h.h);
        ctx.globalAlpha = 0.7;
        ctx.fillRect(h.x, GROUND_Y - 5, h.w, 5);
        ctx.globalAlpha = 1;
      } else {
        ctx.fillStyle = '#fff';
        ctx.fillRect(h.x + 12, h.y, h.w - 24, h.h);
        ctx.fillStyle = h.color;
        ctx.globalAlpha = 0.65;
        ctx.fillRect(h.x, h.y, h.w, h.h);
        ctx.globalAlpha = 1;
      }
    }

    // Afterimages
    for (const a of state.afterimages) {
      ctx.globalAlpha = (a.life / a.maxLife) * 0.45;
      ctx.fillStyle = a.color;
      ctx.fillRect(a.x, a.y, a.w, a.h);
    }
    ctx.globalAlpha = 1;

    // Boss telegraphs
    if (boss.telegraphData) {
      const td = boss.telegraphData;
      if (td.type === 'arc' || td.type === 'zone') {
        ctx.fillStyle = 'rgba(255, 59, 92, 0.22)';
        ctx.strokeStyle = 'rgba(255, 59, 92, 0.85)';
        ctx.lineWidth = 2;
        ctx.fillRect(td.x, td.y, td.w, td.h);
        ctx.strokeRect(td.x, td.y, td.w, td.h);
      } else if (td.type === 'line') {
        ctx.strokeStyle = 'rgba(255, 59, 92, 0.75)';
        ctx.setLineDash([12, 8]);
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.moveTo(td.x1, td.y1);
        ctx.lineTo(td.x2, td.y2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (td.type === 'beam') {
        ctx.save();
        ctx.translate(td.x, td.y);
        ctx.rotate(td.angle);
        if (!td.active) {
          ctx.strokeStyle = 'rgba(255, 176, 32, 0.8)';
          ctx.setLineDash([14, 10]);
          ctx.lineWidth = 4;
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(1400, 0);
          ctx.stroke();
          ctx.setLineDash([]);
        } else {
          ctx.fillStyle = boss.def.accent;
          ctx.fillRect(0, -28, 1400, 56);
          ctx.fillStyle = '#fff';
          ctx.fillRect(0, -12, 1400, 24);
        }
        ctx.restore();
      }
    }

    // Draw Boss
    drawBoss();

    // Draw Player
    drawPlayer();

    // Projectiles
    for (const p of state.projectiles) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.fillStyle = p.color;
      ctx.shadowColor = p.color;
      ctx.shadowBlur = 16;
      if (p.kind === 'scythe') {
        ctx.rotate(state.time * 18);
        ctx.fillRect(-p.r, -6, p.r * 2, 12);
        ctx.fillRect(-6, -p.r, 12, p.r * 2);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#fff';
        ctx.beginPath();
        ctx.arc(0, 0, p.r * 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Particles
    for (const p of state.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;

    // Damage / Parry Popups
    ctx.textAlign = 'center';
    for (const p of state.popups) {
      ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
      ctx.font = `900 ${p.size}px system-ui, sans-serif`;
      ctx.fillStyle = '#000';
      ctx.fillText(p.text, p.x + 2, p.y + 2);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, p.x, p.y);
    }
    ctx.globalAlpha = 1;

    // Screen flash
    if (state.flashAlpha > 0) {
      ctx.globalAlpha = state.flashAlpha;
      ctx.fillStyle = state.flashColor;
      ctx.fillRect(0, 0, W, H);
      ctx.globalAlpha = 1;
    }

    ctx.restore();
  }

  function drawPlayer() {
    ctx.save();
    if (player.invuln > 0 && Math.floor(state.time * 20) % 2 === 0 && player.dashTimer <= 0) {
      ctx.globalAlpha = 0.55;
    }

    const cx = player.x + player.w / 2;
    const cy = player.y + player.h / 2;

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.38)';
    ctx.beginPath();
    ctx.ellipse(cx, GROUND_Y, 20, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Focus burst ring
    if (player.burstTimer > 0) {
      const t = 1 - player.burstTimer / 0.32;
      ctx.strokeStyle = '#ffb020';
      ctx.lineWidth = 8 * (1 - t);
      ctx.beginPath();
      ctx.arc(cx, cy, 40 + t * 220, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Parry shield arc
    if (player.parryTimer > 0) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(cx, cy, 42, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Cloak/body
    ctx.fillStyle = player.hurtTimer > 0 ? '#ff3b5c' : '#1e293b';
    ctx.fillRect(player.x, player.y + 18, player.w, player.h - 18);
    // Armor accent
    ctx.fillStyle = '#38e4ff';
    ctx.fillRect(player.x + 4, player.y + 24, player.w - 8, 6);
    // Head
    ctx.fillStyle = '#e2e8f0';
    ctx.fillRect(player.x + 5, player.y, player.w - 10, 20);
    // Visor
    ctx.fillStyle = '#38e4ff';
    const eyeX = player.facing === 1 ? player.x + 17 : player.x + 7;
    ctx.fillRect(eyeX, player.y + 7, 10, 5);

    // Slash arc
    if (player.attackTimer > 0) {
      const prog = 1 - player.attackTimer / 0.16;
      const reach = player.combo === 2 ? 96 : 78;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.scale(player.facing, 1);
      ctx.strokeStyle = player.combo === 2 ? '#ffb020' : '#38e4ff';
      ctx.lineWidth = 10 * (1 - prog * 0.6);
      ctx.beginPath();
      ctx.arc(10, 0, reach * 0.85, -1.1 + prog * 0.5, 0.9 + prog * 0.2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();
  }

  function drawBoss() {
    ctx.save();
    const cx = boss.x + boss.w / 2;
    const cy = boss.y + boss.h / 2;
    const col = boss.hitFlash > 0 ? '#ffffff' : boss.def.color;

    // Ground shadow
    ctx.fillStyle = 'rgba(0,0,0,0.42)';
    ctx.beginPath();
    ctx.ellipse(cx, GROUND_Y, boss.w * 0.62, 7, 0, 0, Math.PI * 2);
    ctx.fill();

    // Stun stars indicator
    if (boss.stunnedTimer > 0) {
      ctx.strokeStyle = '#fde047';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(cx, boss.y - 16, 18, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (boss.def.id === 0) {
      // VANGUARD-IX heavy knight-mech
      ctx.fillStyle = boss.hitFlash > 0 ? '#fff' : '#1b1d2b';
      ctx.fillRect(boss.x, boss.y + 18, boss.w, boss.h - 18);
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.strokeRect(boss.x, boss.y + 18, boss.w, boss.h - 18);
      // Helmet & glowing visor
      ctx.fillStyle = col;
      ctx.fillRect(boss.x + 14, boss.y, boss.w - 28, 28);
      ctx.fillStyle = boss.def.accent;
      ctx.fillRect(boss.facing === 1 ? cx : boss.x + 18, boss.y + 11, 24, 6);
      // Greatsword
      ctx.fillStyle = '#cbd5e1';
      const swX = boss.facing === 1 ? boss.x + boss.w + 2 : boss.x - 18;
      ctx.fillRect(swX, boss.y + 10, 16, 98);
    } else if (boss.def.id === 1) {
      // SERAPHIM CORE floating solar construct
      ctx.translate(cx, cy);
      ctx.rotate(state.time * (boss.phase === 2 ? 1.8 : 0.8));
      ctx.strokeStyle = col;
      ctx.lineWidth = 5;
      ctx.strokeRect(-42, -42, 84, 84);
      ctx.rotate(Math.PI / 4);
      ctx.strokeStyle = boss.def.accent;
      ctx.lineWidth = 3;
      ctx.strokeRect(-38, -38, 76, 76);
      ctx.fillStyle = boss.hitFlash > 0 ? '#fff' : col;
      ctx.beginPath();
      ctx.arc(0, 0, 22, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // ECLIPSE REAPER void sovereign
      ctx.fillStyle = boss.hitFlash > 0 ? '#fff' : '#141022';
      ctx.beginPath();
      ctx.moveTo(cx, boss.y);
      ctx.lineTo(boss.x + boss.w, boss.y + boss.h);
      ctx.lineTo(boss.x, boss.y + boss.h);
      ctx.closePath();
      ctx.fill();
      ctx.strokeStyle = col;
      ctx.lineWidth = 3;
      ctx.stroke();
      // Glowing eyes
      ctx.fillStyle = boss.def.accent;
      ctx.fillRect(cx - 12, boss.y + 30, 8, 5);
      ctx.fillRect(cx + 4, boss.y + 30, 8, 5);
      // Scythe
      ctx.strokeStyle = col;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.moveTo(cx + boss.facing * 26, boss.y + 16);
      ctx.lineTo(cx - boss.facing * 28, boss.y + boss.h - 10);
      ctx.stroke();
    }

    ctx.restore();
  }

  // --- Loop ---
  let lastTs = performance.now();
  function loop(ts) {
    const dt = Math.min(0.05, (ts - lastTs) / 1000);
    lastTs = ts;
    update(dt);
    render();
    requestAnimationFrame(loop);
  }

  resetBoss(0);
  requestAnimationFrame(loop);
})();
