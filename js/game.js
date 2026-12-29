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
  let timeLeft = 90;
  let totalHitsTaken = 0;
  let score = 0;
  let perfectDodges = 0;
  let unlockedLevel = Number(localStorage.getItem("bossPattern_unlockedLevel") || 0);
  let bestScore = Number(localStorage.getItem("bossPattern_bestScore") || 0);

  function syncBossCards() {
    bossCards.forEach((card) => {
      const idx = Number(card.dataset.boss);
      const isLocked = idx > unlockedLevel;
      card.classList.toggle("locked", isLocked);
      card.disabled = isLocked;
    });
  }
  syncBossCards();

  let player = new Player(120, bounds.floorY - 44);
  let boss = BOSS_FACTORIES[0](bounds);
  let projectiles = [];
  let hazards = [];
  let particles = new ParticleSystem();
  let movingHazards = [];
  let arenaSwitches = [];
  let hazardDisabledTimer = 0;
  let switchResetTimer = 0;
  let dodgesLeft = Infinity;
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
    timeLeft = 90;
    totalHitsTaken = 0;
    score = 0;
    perfectDodges = 0;
    player = new Player(110, bounds.floorY - 44);
    loadBossStage(currentStageIndex);
    gameState = "playing";
    sfx.startMusic();
    showOverlay(null);
  }

  function loadBossStage(idx) {
    boss = BOSS_FACTORIES[idx](bounds);
    bossHpTrail = boss.maxHp;
    projectiles = [];
    hazards = [];
    particles = new ParticleSystem();
    hazardDisabledTimer = 0;
    switchResetTimer = 0;

    // Level 3: moving hazards & interactive environmental switches
    if (idx === 2) {
      movingHazards = [
        { x: 240, y: bounds.floorY - 16, vx: 195, r: 13, minX: 40, maxX: bounds.width - 40, color: "#ef4444" },
        { x: bounds.width - 260, y: 240, vx: -170, r: 12, minX: bounds.width / 2 - 120, maxX: bounds.width / 2 + 120, color: "#a855f7" },
      ];
      arenaSwitches = [
        { x: 210, y: 342, w: 32, h: 10, active: false },
        { x: bounds.width - 242, y: 342, w: 32, h: 10, active: false },
      ];
    } else {
      movingHazards = [];
      arenaSwitches = [];
    }

    // Level 4: strict energy cap, limited dodges, increased boss speed
    if (idx === 3) {
      player.maxEnergy = 60;
      player.energy = Math.min(player.energy, 60);
      dodgesLeft = 6;
    } else {
      player.maxEnergy = 100;
      dodgesLeft = Infinity;
    }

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
    resultOverlay.classList.toggle("victory", isVictory);
    resultOverlay.classList.toggle("defeat", !isVictory);
    showOverlay("result");

    if (isVictory) {
      sfx.victory();
      const levelBonus = 500 * (currentStageIndex + 1);
      const noHitBonus = totalHitsTaken === 0 ? 300 : 0;
      score += levelBonus + noHitBonus;
      if (currentStageIndex + 1 > unlockedLevel && currentStageIndex + 1 < BOSS_FACTORIES.length) {
        unlockedLevel = currentStageIndex + 1;
        localStorage.setItem("bossPattern_unlockedLevel", String(unlockedLevel));
        syncBossCards();
      }
      if (score > bestScore) {
        bestScore = score;
        localStorage.setItem("bossPattern_bestScore", String(bestScore));
      }
      const grade = computeGrade(elapsedTime, totalHitsTaken);
      resultEyebrow.textContent = rushMode ? "BOSS RUSH CLEARED" : "ENCOUNTER CLEARED";
      resultTitle.textContent = "VICTORY";
      resultTitle.style.color = "#38bdf8";
      resultSummary.textContent = rushMode
        ? "You mastered every boss pattern and conquered the Abyssal Monarch!"
        : `You defeated ${boss.name}!${currentStageIndex < BOSS_FACTORIES.length - 1 ? ` Level ${currentStageIndex + 2} unlocked!` : ""}`;
      resultStats.innerHTML = `
        <div class="stat-box"><span>SCORE</span><strong>${score}</strong></div>
        <div class="stat-box"><span>BEST</span><strong>${bestScore}</strong></div>
        <div class="stat-box"><span>TIME</span><strong>${elapsedTime.toFixed(1)}s</strong></div>
        <div class="stat-box"><span>RANK</span><strong>${grade}</strong></div>
      `;
      nextOrRetryBtn.textContent =
        !rushMode && currentStageIndex < BOSS_FACTORIES.length - 1 ? "Next Level" : "Play Again";
    } else {
      sfx.defeat();
      resultEyebrow.textContent = "DEFEATED";
      resultTitle.textContent = "GAME OVER";
      resultTitle.style.color = "#f43f5e";
      resultSummary.textContent = `Felled by ${boss.name}. Watch the telegraphs and dash through danger.`;
      resultStats.innerHTML = `
        <div class="stat-box"><span>SCORE</span><strong>${score}</strong></div>
        <div class="stat-box"><span>TIME</span><strong>${elapsedTime.toFixed(1)}s</strong></div>
        <div class="stat-box"><span>BOSS HP</span><strong>${Math.ceil((boss.hp / boss.maxHp) * 100)}%</strong></div>
      `;
      nextOrRetryBtn.textContent = "Retry Fight";
    }
  }

  // UI Listeners
  bossCards.forEach((card) => {
    card.addEventListener("click", () => {
      if (card.disabled) return;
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

  nextOrRetryBtn.addEventListener("click", () => {
    if (gameState === "victory" && !rushMode && currentStageIndex < BOSS_FACTORIES.length - 1) {
      const savedScore = score;
      selectedBossIndex = currentStageIndex + 1;
      syncBossCards();
      startEncounter(false, selectedBossIndex);
      score = savedScore;
    } else {
      startEncounter(rushMode, selectedBossIndex);
    }
  });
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

  // Mobile touch button bindings (Left, Right, Jump, Dodge, Attack)
  function bindHoldButton(id, keyName) {
    const btn = document.getElementById(id);
    if (!btn) return;
    const press = (e) => {
      e.preventDefault();
      keys[keyName] = true;
      btn.classList.add("pressed");
    };
    const release = (e) => {
      e.preventDefault();
      keys[keyName] = false;
      btn.classList.remove("pressed");
    };
    btn.addEventListener("touchstart", press, { passive: false });
    btn.addEventListener("touchend", release, { passive: false });
    btn.addEventListener("touchcancel", release, { passive: false });
    btn.addEventListener("mousedown", press);
    btn.addEventListener("mouseup", release);
    btn.addEventListener("mouseleave", release);
  }

  function bindActionButton(id, actionName) {
    const btn = document.getElementById(id);
    if (!btn) return;
    const trigger = (e) => {
      e.preventDefault();
      if (gameState === "playing") pressedThisFrame[actionName] = true;
      btn.classList.add("pressed");
    };
    const release = (e) => {
      e.preventDefault();
      btn.classList.remove("pressed");
    };
    btn.addEventListener("touchstart", trigger, { passive: false });
    btn.addEventListener("touchend", release, { passive: false });
    btn.addEventListener("touchcancel", release, { passive: false });
    btn.addEventListener("mousedown", trigger);
    btn.addEventListener("mouseup", release);
    btn.addEventListener("mouseleave", release);
  }

  bindHoldButton("btnLeft", "ArrowLeft");
  bindHoldButton("btnRight", "ArrowRight");
  bindActionButton("btnJump", "jump");
  bindActionButton("btnDodge", "dash");
  bindActionButton("btnAttack", "melee");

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
    timeLeft = Math.max(0, timeLeft - dt);
    if (timeLeft <= 0) {
      showResult(false);
      resultEyebrow.textContent = "TIME'S UP";
      resultSummary.textContent = `You ran out of time against ${boss.name}!`;
      return;
    }
    stageBannerTimer = Math.max(0, stageBannerTimer - dt);
    if (shakeTime > 0) {
      shakeTime = Math.max(0, shakeTime - dt);
      if (shakeTime === 0) shakeMag = 0;
    }

    const input = getInputSnapshot();
    if (input.dashPressed && currentStageIndex === 3 && dodgesLeft <= 0) {
      input.dashPressed = false;
      particles.floatingText(player.x + player.w / 2, player.y - 12, "NO DODGES!", "#f43f5e");
    }
    const wasDashing = player.isDashing;
    player.update(dt, input, platforms, bounds, particles, projectiles, sfx);
    if (!wasDashing && player.isDashing && currentStageIndex === 3) {
      dodgesLeft = Math.max(0, dodgesLeft - 1);
    }

    const difficultyMult = 1 + Math.min(0.4, elapsedTime * 0.008);
    const bossDt = (currentStageIndex === 3 ? dt * 1.35 : dt) * difficultyMult;
    boss.update(bossDt, {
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

    // Sword attack hit detection against boss with impact & damage effects
    const meleeBox = player.getMeleeBox();
    if (meleeBox && !player.attackHitThisSwing && !boss.dead && rectsOverlap(meleeBox, boss.hitbox)) {
      player.attackHitThisSwing = true;
      const isCrit = player.comboStep === 2;
      const dmg = isCrit ? 28 : 18;
      boss.takeDamage(dmg, particles, sfx);
      player.energy = Math.min(player.maxEnergy, player.energy + 8);
      score += dmg * 2;

      const hitX = clamp(player.x + (player.facing === 1 ? player.w + 26 : -26), boss.x, boss.x + boss.w);
      const hitY = clamp(player.y + player.h * 0.45, boss.y, boss.y + boss.h);
      particles.emit(hitX, hitY, isCrit ? "#fbbf24" : "#38bdf8", isCrit ? 18 : 11, 240, 0.3, 3.5);
      particles.ring(hitX, hitY, isCrit ? "#fbbf24" : "#e0f2fe", isCrit ? 48 : 34, 0.22);
      if (isCrit) {
        particles.floatingText(hitX, hitY - 18, "CRIT!", "#fbbf24");
      }

      hitstopTimer = isCrit ? 0.045 : 0.032;
      triggerShake(isCrit ? 5.5 : 3.5, isCrit ? 0.12 : 0.09);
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
        score += p.damage * 2;
        p.dead = true;
      } else if (p.owner === "boss" && circleRectOverlap(p.x, p.y, p.r, player.hitbox)) {
        if (player.isDashing && !player.perfectDodgeAwarded) {
          player.perfectDodgeAwarded = true;
          perfectDodges += 1;
          score += 100;
          particles.ring(player.x + player.w / 2, player.y + player.h / 2, "#38bdf8", 48, 0.28);
          particles.floatingText(player.x + player.w / 2, player.y - 16, "DODGE +100", "#38bdf8");
        } else if (player.takeDamage(p.damage, particles, sfx)) {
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
        if (player.isDashing && !player.perfectDodgeAwarded) {
          player.perfectDodgeAwarded = true;
          perfectDodges += 1;
          score += 150;
          h.hitApplied = true;
          particles.ring(player.x + player.w / 2, player.y + player.h / 2, "#4ade80", 54, 0.3);
          particles.floatingText(player.x + player.w / 2, player.y - 16, "DODGE +150", "#4ade80");
        } else if (player.takeDamage(h.damage, particles, sfx)) {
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

    // Level 3: Moving hazards & environmental rune switches
    if (currentStageIndex === 2) {
      if (hazardDisabledTimer > 0) {
        hazardDisabledTimer = Math.max(0, hazardDisabledTimer - dt);
      } else {
        for (const mh of movingHazards) {
          mh.x += mh.vx * dt;
          if (mh.x < mh.minX || mh.x > mh.maxX) mh.vx *= -1;
          if (circleRectOverlap(mh.x, mh.y, mh.r, player.hitbox)) {
            if (player.isDashing && !player.perfectDodgeAwarded) {
              player.perfectDodgeAwarded = true;
              perfectDodges += 1;
              score += 120;
              particles.floatingText(player.x + player.w / 2, player.y - 16, "DODGE +120", "#38bdf8");
            } else if (player.takeDamage(14, particles, sfx)) {
              totalHitsTaken += 1;
              triggerShake(5, 0.16);
            }
          }
        }
      }

      if (switchResetTimer > 0) {
        switchResetTimer -= dt;
        if (switchResetTimer <= 0) {
          arenaSwitches.forEach((s) => (s.active = false));
        }
      } else {
        let allActive = arenaSwitches.length > 0;
        for (const sw of arenaSwitches) {
          if (!sw.active && rectsOverlap(player.hitbox, sw)) {
            sw.active = true;
            sfx.telegraph();
            particles.emit(sw.x + sw.w / 2, sw.y, "#38bdf8", 12, 160, 0.35, 3);
          }
          if (!sw.active) allActive = false;
        }
        if (allActive && !boss.dead) {
          hazardDisabledTimer = 6;
          switchResetTimer = 10;
          score += 250;
          boss.takeDamage(45, particles, sfx);
          sfx.phaseShift();
          triggerShake(8, 0.25);
          particles.floatingText(bounds.width / 2, 120, "SEAL BROKEN! -45 HP & +250", "#4ade80");
        }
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
    const t = performance.now() / 1000;

    // 1. Midnight dark-fantasy sky gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, bounds.floorY);
    bgGrad.addColorStop(0, "#050711");
    bgGrad.addColorStop(0.55, "#0d1326");
    bgGrad.addColorStop(1, "#1b243b");
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, bounds.width, bounds.height);

    // 2. Distant stars (deterministic positions)
    ctx.fillStyle = "#e2e8f0";
    for (let i = 0; i < 42; i++) {
      const sx = (i * 197 + 43) % bounds.width;
      const sy = (i * 89 + 19) % 210;
      const twinkle = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(t * 1.4 + i * 1.7));
      ctx.globalAlpha = twinkle;
      ctx.fillRect(sx, sy, i % 5 === 0 ? 2 : 1.5, i % 5 === 0 ? 2 : 1.5);
    }
    ctx.globalAlpha = 1;

    // 3. Full moon with mysterious halo
    const moonX = bounds.width * 0.5;
    const moonY = 128;
    const halo = ctx.createRadialGradient(moonX, moonY, 32, moonX, moonY, 210);
    halo.addColorStop(0, "rgba(210, 228, 255, 0.32)");
    halo.addColorStop(0.45, "rgba(130, 165, 220, 0.12)");
    halo.addColorStop(1, "rgba(13, 19, 38, 0)");
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, 210, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#e8eefc";
    ctx.beginPath();
    ctx.arc(moonX, moonY, 52, 0, Math.PI * 2);
    ctx.fill();
    // Subtle moon craters
    ctx.fillStyle = "rgba(148, 163, 184, 0.25)";
    ctx.beginPath();
    ctx.arc(moonX - 16, moonY - 12, 12, 0, Math.PI * 2);
    ctx.arc(moonX + 18, moonY + 10, 16, 0, Math.PI * 2);
    ctx.arc(moonX + 4, moonY - 22, 7, 0, Math.PI * 2);
    ctx.fill();

    // 4. Drifting clouds across the moon
    ctx.fillStyle = "rgba(15, 23, 42, 0.45)";
    for (let i = 0; i < 4; i++) {
      const cx = ((i * 310 + t * (7 + i * 2)) % (bounds.width + 260)) - 130;
      const cy = 95 + (i % 2) * 44;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 95 + i * 10, 18, 0, 0, Math.PI * 2);
      ctx.ellipse(cx + 42, cy - 8, 56, 16, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // 5. Distant mountain ridge silhouette
    ctx.fillStyle = "#0b101f";
    ctx.beginPath();
    ctx.moveTo(0, bounds.floorY);
    ctx.lineTo(0, 320);
    ctx.lineTo(140, 250);
    ctx.lineTo(290, 315);
    ctx.lineTo(440, 260);
    ctx.lineTo(610, 310);
    ctx.lineTo(780, 238);
    ctx.lineTo(960, 295);
    ctx.lineTo(960, bounds.floorY);
    ctx.closePath();
    ctx.fill();

    // 6. Ruined castles silhouette (left & right keeps)
    ctx.fillStyle = "#0e1320";
    // Left ruined tower
    ctx.fillRect(28, 175, 76, bounds.floorY - 175);
    ctx.fillRect(22, 160, 18, 16);
    ctx.fillRect(50, 164, 16, 12);
    ctx.fillRect(86, 158, 22, 18);
    // Crumbling side wall
    ctx.fillRect(104, 270, 95, bounds.floorY - 270);
    ctx.fillRect(120, 256, 22, 14);
    ctx.fillRect(160, 262, 18, 8);
    // Broken bridge arch
    ctx.fillRect(199, 345, 58, bounds.floorY - 345);

    // Right ruined cathedral / keep
    ctx.fillRect(bounds.width - 120, 150, 92, bounds.floorY - 150);
    ctx.fillRect(bounds.width - 126, 134, 22, 18);
    ctx.fillRect(bounds.width - 84, 124, 26, 26); // tall jagged spire base
    ctx.beginPath();
    ctx.moveTo(bounds.width - 84, 124);
    ctx.lineTo(bounds.width - 71, 86);
    ctx.lineTo(bounds.width - 58, 124);
    ctx.fill();
    ctx.fillRect(bounds.width - 210, 250, 90, bounds.floorY - 250);
    ctx.fillRect(bounds.width - 196, 236, 20, 14);
    ctx.fillRect(bounds.width - 158, 240, 18, 10);

    // Faint flickering warm torchlight windows in the ruins
    const flicker = 0.65 + 0.35 * Math.sin(t * 7.5);
    ctx.fillStyle = `rgba(251, 146, 60, ${0.42 * flicker})`;
    ctx.fillRect(58, 212, 14, 24);
    ctx.fillRect(bounds.width - 82, 198, 16, 28);
    ctx.fillRect(bounds.width - 178, 290, 12, 20);

    // Gothic ruined arches along the background wall
    ctx.fillStyle = "#111728";
    for (let x = 270; x < bounds.width - 270; x += 140) {
      ctx.fillRect(x, 330, 24, bounds.floorY - 330);
      ctx.fillRect(x + 92, 330, 24, bounds.floorY - 330);
      // Partial broken lintel
      ctx.fillRect(x, 322, 116, 12);
    }

    // 7. Drifting ground mist
    const mistGrad = ctx.createLinearGradient(0, bounds.floorY - 120, 0, bounds.floorY);
    mistGrad.addColorStop(0, "rgba(148, 163, 184, 0)");
    mistGrad.addColorStop(1, "rgba(148, 163, 184, 0.16)");
    ctx.fillStyle = mistGrad;
    ctx.fillRect(0, bounds.floorY - 120, bounds.width, 120);

    // 8. Floating moonlight dust motes
    ctx.fillStyle = "rgba(219, 234, 254, 0.55)";
    for (let i = 0; i < 16; i++) {
      const mx = (i * 73 + t * (10 + (i % 4) * 4)) % bounds.width;
      const my = 180 + ((i * 53 + Math.sin(t + i) * 26) % (bounds.floorY - 190));
      ctx.beginPath();
      ctx.arc(mx, my, 1.5 + (i % 2), 0, Math.PI * 2);
      ctx.fill();
    }

    // 9. Elevated weathered stone platforms
    for (const plat of platforms) {
      ctx.fillStyle = "#1f2937";
      ctx.fillRect(plat.x, plat.y, plat.w, plat.h);
      // Subtle stone seams
      ctx.fillStyle = "#0f172a";
      for (let sx = plat.x + 28; sx < plat.x + plat.w - 8; sx += 34) {
        ctx.fillRect(sx, plat.y + 2, 2, plat.h - 2);
      }
      // Pale moonlight rim highlight
      ctx.fillStyle = "rgba(203, 213, 225, 0.65)";
      ctx.fillRect(plat.x, plat.y, plat.w, 2.5);
    }

    // 10. Ancient cobblestone arena floor
    const floorGrad = ctx.createLinearGradient(0, bounds.floorY, 0, bounds.height);
    floorGrad.addColorStop(0, "#1c2233");
    floorGrad.addColorStop(1, "#0b0f1a");
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, bounds.floorY, bounds.width, bounds.height - bounds.floorY);

    // Cobblestone slab seams
    ctx.strokeStyle = "rgba(15, 23, 42, 0.85)";
    ctx.lineWidth = 2;
    for (let fx = 0; fx < bounds.width; fx += 48) {
      ctx.beginPath();
      ctx.moveTo(fx, bounds.floorY);
      ctx.lineTo(fx, bounds.height);
      ctx.stroke();
    }
    // Soft moonlight highlight along the floor edge
    ctx.fillStyle = "rgba(203, 213, 225, 0.5)";
    ctx.fillRect(0, bounds.floorY, bounds.width, 2.5);
  }

  function drawHUD() {
    // Player HP bar (top-left)
    const pBarX = 20;
    const pBarY = 16;
    const pBarW = 200;
    const pBarH = 13;
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(pBarX - 2, pBarY - 2, pBarW + 4, pBarH + 4);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(pBarX, pBarY, pBarW, pBarH);
    const pRatio = clamp(player.hp / player.maxHp, 0, 1);
    ctx.fillStyle = pRatio > 0.35 ? "#ef4444" : "#f43f5e";
    ctx.fillRect(pBarX, pBarY, pBarW * pRatio, pBarH);

    ctx.fillStyle = "#e2e8f0";
    ctx.font = "bold 11px 'Segoe UI', sans-serif";
    ctx.fillText(`HP  ${player.hp}/${player.maxHp}`, pBarX + 4, pBarY + 10);

    // Energy bar (under Player HP)
    const eBarY = pBarY + 18;
    const eBarH = 9;
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(pBarX - 2, eBarY - 1, pBarW + 4, eBarH + 2);
    ctx.fillStyle = "#1e293b";
    ctx.fillRect(pBarX, eBarY, pBarW, eBarH);
    const eRatio = clamp(player.energy / player.maxEnergy, 0, 1);
    ctx.fillStyle = "#38bdf8";
    ctx.fillRect(pBarX, eBarY, pBarW * eRatio, eBarH);
    ctx.fillStyle = "#bae6fd";
    ctx.font = "bold 10px 'Segoe UI', sans-serif";
    ctx.fillText(`ENERGY  ${Math.floor(player.energy)}/${player.maxEnergy}`, pBarX + 4, eBarY + 8);

    // Dash cooldown progress bar
    const cdRatio = 1 - clamp(player.dashCooldown / player.dashMaxCooldown, 0, 1);
    const cdBarY = eBarY + 15;
    ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
    ctx.fillRect(pBarX - 1, cdBarY - 1, 102, 7);
    ctx.fillStyle = cdRatio >= 1 ? "#4ade80" : "#38bdf8";
    ctx.fillRect(pBarX, cdBarY, 100 * cdRatio, 5);

    ctx.fillStyle = cdRatio >= 1 ? "#4ade80" : "#94a3b8";
    ctx.font = "bold 10px 'Segoe UI', sans-serif";
    const dodgeLabel = currentStageIndex === 3
      ? `DODGES LEFT: ${dodgesLeft}`
      : cdRatio >= 1 ? "DODGE READY" : "DODGE COOLING";
    ctx.fillText(dodgeLabel, pBarX + 108, cdBarY + 5);

    // Score display
    ctx.fillStyle = "#fbbf24";
    ctx.font = "bold 12px 'Segoe UI', sans-serif";
    ctx.fillText(`SCORE ${score}`, pBarX, cdBarY + 21);

    // Boss HP bar (top-right / center-right)
    const bBarW = 420;
    const bBarH = 14;
    const bBarX = bounds.width - bBarW - 20;
    const bBarY = 16;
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
    ctx.fillText(`${boss.name}${phaseText}`, bounds.width - 20, bBarY + 29);

    // Level & Countdown Timer (top-center)
    ctx.textAlign = "center";
    ctx.fillStyle = "#fbbf24";
    ctx.font = "bold 12px 'Segoe UI', sans-serif";
    ctx.fillText(`LVL ${currentStageIndex + 1}`, bounds.width / 2 - 110, 26);
    ctx.fillStyle = timeLeft <= 10 ? "#f43f5e" : timeLeft <= 25 ? "#fbbf24" : "#cbd5e1";
    ctx.font = "bold 12px 'Segoe UI', sans-serif";
    ctx.fillText(`${timeLeft.toFixed(1)}s`, bounds.width / 2 - 110, 44);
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

    // Level 1 interactive tutorial prompt
    if (currentStageIndex === 0 && !boss.dead) {
      ctx.save();
      const isWarning = boss.state === "telegraph";
      const hintText = isWarning
        ? "⚠ WATCH THE GLOWING (!) WARNING — PRESS SHIFT / » TO DODGE!"
        : perfectDodges > 0
          ? "NICE DODGE! STRIKE WITH J / ⚔ WHEN SAFE"
          : "TUTORIAL: WATCH FOR (!) WARNINGS, THEN DODGE (SHIFT / »)";
      ctx.font = "bold 12px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      const pillW = Math.min(bounds.width - 80, ctx.measureText(hintText).width + 32);
      const pillX = bounds.width / 2 - pillW / 2;
      const pillY = bounds.height - 46;
      ctx.fillStyle = isWarning ? "rgba(180, 83, 9, 0.88)" : "rgba(15, 23, 42, 0.82)";
      ctx.fillRect(pillX, pillY, pillW, 28);
      ctx.strokeStyle = isWarning ? "#fbbf24" : "rgba(56, 189, 248, 0.5)";
      ctx.lineWidth = 1.5;
      ctx.strokeRect(pillX, pillY, pillW, 28);
      ctx.fillStyle = isWarning ? "#fffbeb" : "#e2e8f0";
      ctx.fillText(hintText, bounds.width / 2, pillY + 18);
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
    // Level 3: Environmental switches
    for (const sw of arenaSwitches) {
      ctx.save();
      ctx.fillStyle = sw.active ? "#4ade80" : "#38bdf8";
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = sw.active ? 16 : 8;
      ctx.fillRect(sw.x, sw.y, sw.w, sw.h);
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 9px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(sw.active ? "ON" : "SWITCH", sw.x + sw.w / 2, sw.y - 5);
      ctx.restore();
    }
    // Level 3: Moving hazards
    if (hazardDisabledTimer <= 0) {
      for (const mh of movingHazards) {
        ctx.save();
        ctx.fillStyle = mh.color;
        ctx.shadowColor = mh.color;
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.arc(mh.x, mh.y, mh.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#fff";
        ctx.beginPath();
        ctx.arc(mh.x, mh.y, mh.r * 0.4, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }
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
