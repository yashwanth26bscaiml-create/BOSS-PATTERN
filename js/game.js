// Main game loop, HUD, arena rendering, and UI flow for BOSS PATTERN
(() => {
  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");

  const startOverlay = document.getElementById("startOverlay");
  const pauseOverlay = document.getElementById("pauseOverlay");
  const resultOverlay = document.getElementById("resultOverlay");

  const bossCards = Array.from(document.querySelectorAll(".boss-card"));
  const startRunBtn = document.getElementById("startRunBtn");
  const practiceBossBtn = document.getElementById("practiceBossBtn");
  const muteBtn = document.getElementById("muteBtn");
  const pauseBtn = document.getElementById("pauseBtn");
  const resumeBtn = document.getElementById("resumeBtn");
  const restartBtn = document.getElementById("restartBtn");
  const quitBtn = document.getElementById("quitBtn");
  const nextOrRetryBtn = document.getElementById("nextOrRetryBtn");
  const resultMenuBtn = document.getElementById("resultMenuBtn");

  const resultEyebrow = document.getElementById("resultEyebrow");
  const resultTitle = document.getElementById("resultTitle");
  const resultSummary = document.getElementById("resultSummary");
  const resultStats = document.getElementById("resultStats");

  const bounds = {
    width: canvas.width,
    height: canvas.height,
    floorY: 470,
  };

  const platforms = [
    { x: 130, y: 350, w: 190, h: 12 },
    { x: bounds.width - 320, y: 350, w: 190, h: 12 },
    { x: bounds.width / 2 - 90, y: 255, w: 180, h: 12 },
  ];

  const sfx = new SoundFX();

  // Game state
  let gameState = "menu"; // menu | playing | paused | victory | gameover
  let selectedBossIndex = 0;
  let rushMode = true;
  let currentStageIndex = 0;
  let elapsedTime = 0;
  let totalHitsTaken = 0;

  let player = new Player(120, bounds.floorY - 44);
  let boss = BOSS_FACTORIES[0](bounds);
  let projectiles = [];
  let hazards = [];
  let particles = new ParticleSystem();
  let bossHpTrail = boss.maxHp;

  let hitstopTimer = 0;
  let shakeMag = 0;
  let shakeTime = 0;
  let stageBannerTimer = 0;

  // Input tracking
  const keys = {};
  const pressedThisFrame = {
    jump: false,
    dash: false,
    melee: false,
    shot: false,
  };

  function triggerShake(mag, duration) {
    shakeMag = Math.max(shakeMag, mag);
    shakeTime = Math.max(shakeTime, duration);
  }

  function showOverlay(which) {
    startOverlay.classList.toggle("active", which === "menu");
    pauseOverlay.classList.toggle("active", which === "paused");
    resultOverlay.classList.toggle("active", which === "result");
  }

  function startEncounter(isRush, bossIdx) {
    rushMode = isRush;
    currentStageIndex = isRush ? 0 : bossIdx;
    elapsedTime = 0;
    totalHitsTaken = 0;
    player = new Player(110, bounds.floorY - 44);
    loadBossStage(currentStageIndex);
    gameState = "playing";
    showOverlay(null);
  }

  function loadBossStage(idx) {
    boss = BOSS_FACTORIES[idx](bounds);
    bossHpTrail = boss.maxHp;
    projectiles = [];
    hazards = [];
    particles = new ParticleSystem();
    stageBannerTimer = 1.6;
  }

  function togglePause() {
    if (gameState === "playing") {
      gameState = "paused";
      showOverlay("paused");
    } else if (gameState === "paused") {
      gameState = "playing";
      showOverlay(null);
    }
  }

  function computeGrade(timeSec, hits) {
    if (hits === 0 && timeSec < 75) return "S";
    if (hits <= 2 && timeSec < 110) return "A";
    if (hits <= 5) return "B";
    return "C";
  }

  function showResult(isVictory) {
    gameState = isVictory ? "victory" : "gameover";
    showOverlay("result");

    if (isVictory) {
      sfx.victory();
      const grade = computeGrade(elapsedTime, totalHitsTaken);
      resultEyebrow.textContent = rushMode ? "BOSS RUSH CLEARED" : "ENCOUNTER CLEARED";
      resultTitle.textContent = "VICTORY";
      resultTitle.style.color = "#38bdf8";
      resultSummary.textContent = rushMode
        ? "You mastered every boss pattern and conquered the Abyssal Core."
        : `You defeated ${boss.name}!`;
      resultStats.innerHTML = `
        <div class="stat-box"><span>TIME</span><strong>${elapsedTime.toFixed(1)}s</strong></div>
        <div class="stat-box"><span>HITS TAKEN</span><strong>${totalHitsTaken}</strong></div>
        <div class="stat-box"><span>RANK</span><strong>${grade}</strong></div>
      `;
      nextOrRetryBtn.textContent = "Play Again";
    } else {
      sfx.defeat();
      resultEyebrow.textContent = "DEFEATED";
      resultTitle.textContent = "GAME OVER";
      resultTitle.style.color = "#f43f5e";
      resultSummary.textContent = `Felled by ${boss.name}. Watch the telegraphs and dash through danger.`;
      resultStats.innerHTML = `
        <div class="stat-box"><span>TIME</span><strong>${elapsedTime.toFixed(1)}s</strong></div>
        <div class="stat-box"><span>BOSS HP</span><strong>${Math.ceil((boss.hp / boss.maxHp) * 100)}%</strong></div>
      `;
      nextOrRetryBtn.textContent = "Retry Fight";
    }
  }

  // UI Listeners
  bossCards.forEach((card) => {
    card.addEventListener("click", () => {
      bossCards.forEach((c) => c.classList.remove("selected"));
      card.classList.add("selected");
      selectedBossIndex = Number(card.dataset.boss);
    });
  });

  startRunBtn.addEventListener("click", () => startEncounter(true, 0));
  practiceBossBtn.addEventListener("click", () => startEncounter(false, selectedBossIndex));

  muteBtn.addEventListener("click", () => {
    const muted = sfx.toggleMute();
    muteBtn.textContent = muted ? "🔇 Sound: OFF" : "🔊 Sound: ON";
  });

  pauseBtn.addEventListener("click", togglePause);
  resumeBtn.addEventListener("click", togglePause);
  restartBtn.addEventListener("click", () => startEncounter(rushMode, selectedBossIndex));
  quitBtn.addEventListener("click", () => {
    gameState = "menu";
    showOverlay("menu");
  });

  nextOrRetryBtn.addEventListener("click", () => startEncounter(rushMode, selectedBossIndex));
  resultMenuBtn.addEventListener("click", () => {
    gameState = "menu";
    showOverlay("menu");
  });

  window.addEventListener("keydown", (e) => {
    const code = e.code;
    if (["Space", "ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(code)) {
      e.preventDefault();
    }

    if (!keys[code]) {
      if (code === "Space" || code === "KeyW" || code === "ArrowUp") pressedThisFrame.jump = true;
      if (code === "ShiftLeft" || code === "ShiftRight" || code === "KeyK") pressedThisFrame.dash = true;
      if (code === "KeyJ" || code === "KeyZ") pressedThisFrame.melee = true;
      if (code === "KeyL" || code === "KeyX") pressedThisFrame.shot = true;
      if (code === "KeyP" || code === "Escape") togglePause();
      if (code === "KeyM") {
        const muted = sfx.toggleMute();
        muteBtn.textContent = muted ? "🔇 Sound: OFF" : "🔊 Sound: ON";
      }
    }
    keys[code] = true;
  });

  window.addEventListener("keyup", (e) => {
    keys[e.code] = false;
  });

  canvas.addEventListener("mousedown", (e) => {
    if (gameState !== "playing") return;
    if (e.button === 0) pressedThisFrame.melee = true;
    if (e.button === 2) pressedThisFrame.shot = true;
  });
  canvas.addEventListener("contextmenu", (e) => e.preventDefault());

  function getInputSnapshot() {
    const snap = {
      left: keys["KeyA"] || keys["ArrowLeft"],
      right: keys["KeyD"] || keys["ArrowRight"],
      down: keys["KeyS"] || keys["ArrowDown"],
      jumpPressed: pressedThisFrame.jump,
      dashPressed: pressedThisFrame.dash,
      meleePressed: pressedThisFrame.melee,
      shotPressed: pressedThisFrame.shot,
    };
    pressedThisFrame.jump = false;
    pressedThisFrame.dash = false;
    pressedThisFrame.melee = false;
    pressedThisFrame.shot = false;
    return snap;
  }

  function update(dt) {
    if (gameState !== "playing") return;

    if (hitstopTimer > 0) {
      hitstopTimer -= dt;
      return;
    }

    elapsedTime += dt;
    stageBannerTimer = Math.max(0, stageBannerTimer - dt);
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeMag = 0;
    }

    const input = getInputSnapshot();
    player.update(dt, input, platforms, bounds, particles, projectiles, sfx);

    boss.update(dt, {
      player,
      bounds,
      projectiles,
      hazards,
      particles,
      sfx,
      triggerShake,
    });

    // Smooth boss HP trail
    bossHpTrail += (boss.hp - bossHpTrail) * Math.min(1, dt * 6);

    // Melee hit check against boss
    const meleeBox = player.getMeleeBox();
    if (meleeBox && !player.attackHitThisSwing && !boss.dead && rectsOverlap(meleeBox, boss.hitbox)) {
      player.attackHitThisSwing = true;
      const dmg = player.comboStep === 2 ? 26 : 18;
      boss.takeDamage(dmg, particles, sfx);
      hitstopTimer = 0.032;
      triggerShake(3.5, 0.09);
    }

    // Update projectiles
    for (let i = projectiles.length - 1; i >= 0; i--) {
      const p = projectiles[i];
      p.update(dt, bounds);
      if (p.dead) {
        projectiles.splice(i, 1);
        continue;
      }

      if (p.owner === "player" && !boss.dead && circleRectOverlap(p.x, p.y, p.r, boss.hitbox)) {
        boss.takeDamage(p.damage, particles, sfx);
        p.dead = true;
      } else if (p.owner === "boss" && circleRectOverlap(p.x, p.y, p.r, player.hitbox)) {
        if (player.takeDamage(p.damage, particles, sfx)) {
          totalHitsTaken += 1;
          triggerShake(6, 0.18);
        }
        p.dead = true;
      }
    }

    // Update hazard zones
    for (let i = hazards.length - 1; i >= 0; i--) {
      const h = hazards[i];
      h.update(dt);
      if (h.dead) {
        hazards.splice(i, 1);
        continue;
      }
      if (h.isActive() && !h.hitApplied && rectsOverlap(h, player.hitbox)) {
        if (player.takeDamage(h.damage, particles, sfx)) {
          h.hitApplied = true;
          totalHitsTaken += 1;
          triggerShake(7, 0.2);
        }
      }
    }

    // Contact damage with boss (only if boss is executing a rush/dive or touching)
    if (!boss.dead && rectsOverlap(player.hitbox, boss.hitbox)) {
      if (player.takeDamage(14, particles, sfx)) {
        totalHitsTaken += 1;
        triggerShake(6, 0.18);
      }
    }

    particles.update(dt);

    // Check player defeat
    if (player.hp <= 0) {
      showResult(false);
      return;
    }

    // Check boss defeat
    if (boss.dead) {
      if (rushMode && currentStageIndex < BOSS_FACTORIES.length - 1) {
        currentStageIndex += 1;
        player.hp = Math.min(player.maxHp, player.hp + 35);
        particles.floatingText(player.x + player.w / 2, player.y - 16, "+35 HP", "#4ade80");
        loadBossStage(currentStageIndex);
      } else {
        showResult(true);
      }
    }
  }

  function drawArena() {
    // Deep cyber-obsidian gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, bounds.height);
    bgGrad.addColorStop(0, "#090d18");
    bgGrad.addColorStop(1, "#111827");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, bounds.width, bounds.height);

    // Subtle background grid
    ctx.strokeStyle = "rgba(56, 189, 248, 0.05)";
    ctx.lineWidth = 1;
    for (let x = 0; x < bounds.width; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, bounds.floorY);
      ctx.stroke();
    }
    for (let y = 0; y < bounds.floorY; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(bounds.width, y);
      ctx.stroke();
    }

    // Elevated platforms
    for (const plat of platforms) {
      ctx.fillStyle = "#1e293b";
      ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(plat.x, plat.y, plat.w, 3);
    }

    // Arena floor
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, bounds.floorY, bounds.width, bounds.height - bounds.floorY);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(0, bounds.floorY, bounds.width, 3);
  }

  function drawHUD() {
    // Player HP bar (top-left)
    const pBarX = 20;
    const pBarY = 18;
    const pBarW = 200;
    const pBarH = 14;
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(pBarX - 2, pBarY - 2, pBarW + 4, pBarH + 4);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(pBarX, pBarY, pBarW, pBarH);
    const pRatio = clamp(player.hp / player.maxHp, 0, 1);
    ctx.fillStyle = pRatio > 0.35 ? "#38bdf8" : "#f43f5e";
    ctx.fillRect(pBarX, pBarY, pBarW * pRatio, pBarH);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 11px 'Segoe UI', sans-serif";
    ctx.fillText(`PLAYER HP  ${player.hp}/${player.maxHp}`, pBarX, pBarY + 28);

    // Dash readiness indicator
    const dashReady = player.dashCooldown <= 0;
    ctx.fillStyle = dashReady ? "#4ade80" : "#64748b";
    ctx.fillText(dashReady ? "DASH READY" : "DASH COOLING", pBarX + 128, pBarY + 28);

    // Boss HP bar (top-right / center-right)
    const bBarW = 420;
    const bBarH = 14;
    const bBarX = bounds.width - bBarW - 20;
    const bBarY = 18;
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(bBarX - 2, bBarY - 2, bBarW + 4, bBarH + 4);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(bBarX, bBarY, bBarW, bBarH);

    const trailRatio = clamp(bossHpTrail / boss.maxHp, 0, 1);
    ctx.fillStyle = "#fbbf24";
    ctx.fillRect(bBarX, bBarY, bBarW * trailRatio, bBarH);

    const bRatio = clamp(boss.hp / boss.maxHp, 0, 1);
    ctx.fillStyle = boss.phase === 2 ? "#f43f5e" : boss.accent;
    ctx.fillRect(bBarX, bBarY, bBarW * bRatio, bBarH);

    ctx.textAlign = "right";
    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 12px 'Segoe UI', sans-serif";
    const phaseText = boss.phase === 2 ? " • PHASE 2 ENRAGED" : "";
    ctx.fillText(`${boss.name}${phaseText}`, bounds.width - 20, bBarY + 28);

    // Timer
    ctx.textAlign = "center";
    ctx.fillStyle = "#94a3b8";
    ctx.font = "bold 12px 'Segoe UI', sans-serif";
    ctx.fillText(`${elapsedTime.toFixed(1)}s`, bounds.width / 2 - 110, 30);
    ctx.textAlign = "left";

    // Stage intro banner
    if (stageBannerTimer > 0) {
      ctx.save();
      ctx.globalAlpha = clamp(stageBannerTimer, 0, 1);
      ctx.textAlign = "center";
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "900 28px 'Segoe UI', sans-serif";
      ctx.fillText(boss.name, bounds.width / 2, 130);
      ctx.fillStyle = boss.accent;
      ctx.font = "bold 13px 'Segoe UI', sans-serif";
      ctx.fillText(boss.title.toUpperCase(), bounds.width / 2, 152);
      ctx.restore();
    }
  }

  function render() {
    ctx.save();
    if (shakeMag > 0 && gameState === "playing") {
      const sx = (Math.random() - 0.5) * shakeMag * 2;
      const sy = (Math.random() - 0.5) * shakeMag * 2;
      ctx.translate(sx, sy);
    }

    drawArena();
    for (const h of hazards) h.draw(ctx);
    boss.draw(ctx);
    player.draw(ctx);
    for (const p of projectiles) p.draw(ctx);
    particles.draw(ctx);
    ctx.restore();

    if (gameState === "playing" || gameState === "paused") {
      drawHUD();
    }
  }

  let lastTime = performance.now();
  function loop(now) {
    const dt = Math.min(0.05, (now - lastTime) / 1000);
    lastTime = now;

    update(dt);
    render();

    requestAnimationFrame(loop);
  }

  requestAnimationFrame(loop);
})();
