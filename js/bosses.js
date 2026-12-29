// Multi-phase Bosses with readable, telegraphed attack patterns

class BaseBoss {
  constructor({ name, title, maxHp, w, h, x, y, color, accent }) {
    this.name = name;
    this.title = title;
    this.maxHp = maxHp;
    this.hp = maxHp;
    this.w = w;
    this.h = h;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.color = color;
    this.accent = accent;
    this.facing = -1;

    this.phase = 1;
    this.state = "idle"; // idle | telegraph | execute | recover
    this.stateTimer = 0.8;
    this.patternIndex = 0;
    this.currentPattern = null;
    this.hitFlash = 0;
    this.telegraphLine = null; // optional {x1,y1,x2,y2,color}
    this.dead = false;
  }

  get hitbox() {
    // Accurate inner body hitbox (excludes outer floating aura/mantle edges)
    return {
      x: this.x + 6,
      y: this.y + 6,
      w: this.w - 12,
      h: this.h - 10,
    };
  }

  get center() {
    return { x: this.x + this.w / 2, y: this.y + this.h / 2 };
  }

  takeDamage(amount, particles, sfx) {
    if (this.dead) return;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlash = 0.08;
    sfx.hitBoss();
    particles.emit(this.x + this.w / 2, this.y + this.h / 2, this.accent, 6, 150, 0.25, 3);
    particles.floatingText(
      this.x + this.w / 2 + (Math.random() * 24 - 12),
      this.y - 8,
      `${amount}`,
      "#fbbf24"
    );

    if (this.phase === 1 && this.hp > 0 && this.hp <= this.maxHp * 0.5) {
      this.phase = 2;
      sfx.phaseShift();
      particles.ring(this.x + this.w / 2, this.y + this.h / 2, this.accent, 140, 0.45);
      particles.floatingText(this.x + this.w / 2, this.y - 26, "PHASE 2!", "#f43f5e");
    }

    if (this.hp <= 0) {
      this.dead = true;
      particles.emit(this.x + this.w / 2, this.y + this.h / 2, this.accent, 40, 320, 0.8, 5);
      particles.ring(this.x + this.w / 2, this.y + this.h / 2, "#fff", 160, 0.5);
    }
  }

  drawTelegraphLine(ctx) {
    if (!this.telegraphLine) return;
    const t = performance.now() / 1000;
    const pulse = 0.6 + 0.4 * Math.sin(t * 18);
    const color = this.telegraphLine.color || "#f43f5e";
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 18 * pulse + 8;
    ctx.strokeStyle = color;
    ctx.lineWidth = 4;
    ctx.setLineDash([10, 6]);
    ctx.globalAlpha = 0.85 * pulse;
    ctx.beginPath();
    ctx.moveTo(this.telegraphLine.x1, this.telegraphLine.y1);
    ctx.lineTo(this.telegraphLine.x2, this.telegraphLine.y2);
    ctx.stroke();

    // Inner bright core
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = "#fff";
    ctx.setLineDash([]);
    ctx.globalAlpha = 0.7 * pulse;
    ctx.stroke();
    ctx.restore();
  }

  drawWarningGlyph(ctx) {
    if (this.state !== "telegraph") return;
    const t = performance.now() / 1000;
    const pulse = 0.65 + 0.35 * Math.sin(t * 22);
    const cx = this.x + this.w / 2;
    const wy = this.y - 26;

    ctx.save();
    // Glowing danger ring around the boss
    ctx.strokeStyle = this.accent;
    ctx.shadowColor = this.accent;
    ctx.shadowBlur = 22 * pulse + 10;
    ctx.lineWidth = 3;
    ctx.globalAlpha = 0.55 * pulse;
    ctx.beginPath();
    ctx.arc(cx, this.y + this.h / 2, Math.max(this.w, this.h) * 0.65 + pulse * 6, 0, Math.PI * 2);
    ctx.stroke();

    // Floating glowing "!" warning icon above boss
    ctx.globalAlpha = 1;
    ctx.fillStyle = "#1f0a0f";
    ctx.beginPath();
    ctx.arc(cx, wy, 13, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = "#ffffff";
    ctx.font = "900 17px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("!", cx, wy + 1);
    ctx.restore();
  }
}

// STAGE 1: IRON WARDEN
class IronWarden extends BaseBoss {
  constructor(bounds) {
    super({
      name: "IRON WARDEN",
      title: "Level 1 • Tutorial Boss",
      maxHp: 260,
      w: 64,
      h: 82,
      x: bounds.width - 170,
      y: bounds.floorY - 82,
      color: "#64748b",
      accent: "#f59e0b",
    });
    this.patterns = ["slam", "dashCleave", "barrage"];
    this.dashTargetX = this.x;
  }

  update(dt, ctxObj) {
    const { player, bounds, projectiles, hazards, particles, sfx, triggerShake } = ctxObj;
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.stateTimer -= dt;

    if (this.state === "idle") {
      this.facing = player.x < this.x ? -1 : 1;
      // Slowly stalk toward player
      const dist = player.x - this.x;
      if (Math.abs(dist) > 140) {
        this.x += Math.sign(dist) * (this.phase === 2 ? 95 : 65) * dt;
      }
      this.x = clamp(this.x, 24, bounds.width - this.w - 24);

      if (this.stateTimer <= 0) {
        this.currentPattern = this.patterns[this.patternIndex % this.patterns.length];
        this.patternIndex += 1;
        this.startTelegraph(ctxObj);
      }
    } else if (this.state === "telegraph") {
      if (this.stateTimer <= 0) {
        this.startExecute(ctxObj);
      }
    } else if (this.state === "execute") {
      if (this.currentPattern === "dashCleave") {
        const speed = this.phase === 2 ? 760 : 620;
        this.x += this.facing * speed * dt;
        this.x = clamp(this.x, 20, bounds.width - this.w - 20);
        if (Math.random() < 0.5) {
          particles.emit(this.x + this.w / 2, this.y + this.h, "#f59e0b", 2, 70, 0.2, 3);
        }
      }
      if (this.stateTimer <= 0) {
        this.telegraphLine = null;
        this.state = "recover";
        this.stateTimer = this.phase === 2 ? 0.55 : 0.85;
      }
    } else if (this.state === "recover") {
      if (this.stateTimer <= 0) {
        this.state = "idle";
        this.stateTimer = this.phase === 2 ? 0.4 : 0.65;
      }
    }
  }

  startTelegraph({ player, bounds, hazards, sfx }) {
    this.facing = player.x < this.x ? -1 : 1;
    this.state = "telegraph";
    sfx.telegraph();

    if (this.currentPattern === "slam") {
      const tTime = this.phase === 2 ? 0.95 : 1.25;
      this.stateTimer = tTime;
      const slamW = 200;
      const slamX = clamp(this.x + this.w / 2 - slamW / 2, 16, bounds.width - slamW - 16);
      hazards.push(
        new HazardZone({
          x: slamX,
          y: bounds.floorY - 26,
          w: slamW,
          h: 26,
          telegraphTime: tTime,
          activeTime: 0.22,
          damage: 12,
          color: "#f59e0b",
        })
      );
    } else if (this.currentPattern === "dashCleave") {
      this.stateTimer = this.phase === 2 ? 0.9 : 1.15;
      const yMid = this.y + this.h * 0.55;
      this.telegraphLine = {
        x1: this.x + this.w / 2,
        y1: yMid,
        x2: this.facing === 1 ? bounds.width - 24 : 24,
        y2: yMid,
        color: "#f59e0b",
      };
    } else if (this.currentPattern === "barrage") {
      this.stateTimer = this.phase === 2 ? 0.8 : 1.0;
    }
  }

  startExecute({ player, bounds, projectiles, particles, sfx, triggerShake }) {
    this.state = "execute";
    this.telegraphLine = null;

    if (this.currentPattern === "slam") {
      this.stateTimer = 0.35;
      sfx.slam();
      triggerShake(9, 0.25);
      particles.emit(this.x + this.w / 2, bounds.floorY - 6, "#f59e0b", 18, 220, 0.4, 4);
      // Twin ground shockwave projectiles
      for (const dir of [-1, 1]) {
        projectiles.push(
          new Projectile({
            x: this.x + this.w / 2 + dir * 24,
            y: bounds.floorY - 14,
            vx: dir * (this.phase === 2 ? 360 : 280),
            vy: 0,
            r: 10,
            color: "#f59e0b",
            damage: 16,
            owner: "boss",
            life: 2.5,
          })
        );
      }
    } else if (this.currentPattern === "dashCleave") {
      this.stateTimer = 0.55;
      sfx.dash();
      triggerShake(5, 0.15);
    } else if (this.currentPattern === "barrage") {
      this.stateTimer = 0.4;
      sfx.shot();
      const c = this.center;
      const baseAngle = Math.atan2(player.y + player.h / 2 - c.y, player.x + player.w / 2 - c.x);
      const count = this.phase === 2 ? 5 : 3;
      const spread = 0.22;
      for (let i = 0; i < count; i++) {
        const offset = (i - (count - 1) / 2) * spread;
        const speed = this.phase === 2 ? 350 : 290;
        projectiles.push(
          new Projectile({
            x: c.x,
            y: c.y,
            vx: Math.cos(baseAngle + offset) * speed,
            vy: Math.sin(baseAngle + offset) * speed,
            r: 8,
            color: "#fb923c",
            damage: 15,
            owner: "boss",
          })
        );
      }
      // Phase 2 bonus: falling embers
      if (this.phase === 2) {
        for (let i = 0; i < 4; i++) {
          projectiles.push(
            new Projectile({
              x: 120 + i * 220 + (Math.random() * 60 - 30),
              y: 20,
              vx: 0,
              vy: 230,
              r: 7,
              color: "#f43f5e",
              damage: 14,
              owner: "boss",
            })
          );
        }
      }
    }
  }

  draw(ctx) {
    this.drawTelegraphLine(ctx);
    ctx.save();
    const isFlash = this.hitFlash > 0;
    ctx.fillStyle = isFlash ? "#ffffff" : this.state === "telegraph" ? "#f59e0b" : this.color;
    ctx.fillRect(this.x, this.y, this.w, this.h);

    // Shoulder armor plates
    ctx.fillStyle = isFlash ? "#ffffff" : "#334155";
    ctx.fillRect(this.x - 6, this.y + 6, this.w + 12, 16);

    // Glowing core & visor
    ctx.fillStyle = this.phase === 2 ? "#f43f5e" : this.accent;
    const eyeX = this.facing === 1 ? this.x + this.w - 22 : this.x + 8;
    ctx.fillRect(eyeX, this.y + 26, 14, 7);
    ctx.beginPath();
    ctx.arc(this.x + this.w / 2, this.y + 52, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    this.drawWarningGlyph(ctx);
  }
}

// STAGE 2: CRIMSON SERAPH
class CrimsonSeraph extends BaseBoss {
  constructor(bounds) {
    super({
      name: "CRIMSON SERAPH",
      title: "Level 2 • Rapid Volley",
      maxHp: 440,
      w: 54,
      h: 64,
      x: bounds.width - 180,
      y: 130,
      color: "#be123c",
      accent: "#fb7185",
    });
    this.patterns = ["volley", "diveBomb", "laserSweep"];
    this.hoverTime = 0;
    this.diveVx = 0;
    this.diveVy = 0;
    this.homeY = 135;
  }

  update(dt, ctxObj) {
    const { player, bounds, projectiles, particles, sfx, triggerShake } = ctxObj;
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.hoverTime += dt;
    this.stateTimer -= dt;

    if (this.state === "idle") {
      this.facing = player.x < this.x ? -1 : 1;
      // Smooth aerial figure-8 hover
      const targetX = clamp(
        player.x + (player.x < bounds.width / 2 ? 240 : -240),
        60,
        bounds.width - this.w - 60
      );
      const targetY = this.homeY + Math.sin(this.hoverTime * 3) * 24;
      this.x += (targetX - this.x) * 2.5 * dt;
      this.y += (targetY - this.y) * 3.5 * dt;

      if (this.stateTimer <= 0) {
        this.currentPattern = this.patterns[this.patternIndex % this.patterns.length];
        this.patternIndex += 1;
        this.startTelegraph(ctxObj);
      }
    } else if (this.state === "telegraph") {
      if (this.stateTimer <= 0) {
        this.startExecute(ctxObj);
      }
    } else if (this.state === "execute") {
      if (this.currentPattern === "diveBomb") {
        this.x += this.diveVx * dt;
        this.y += this.diveVy * dt;
        if (this.y + this.h >= bounds.floorY) {
          this.y = bounds.floorY - this.h;
          this.stateTimer = 0;
          sfx.slam();
          triggerShake(8, 0.2);
          particles.emit(this.x + this.w / 2, bounds.floorY - 6, "#fb7185", 16, 220, 0.35, 4);
          for (const dir of [-1, 1]) {
            projectiles.push(
              new Projectile({
                x: this.x + this.w / 2,
                y: bounds.floorY - 14,
                vx: dir * 320,
                vy: 0,
                r: 8,
                color: "#fb7185",
                damage: 16,
                owner: "boss",
              })
            );
          }
        }
      }

      if (this.stateTimer <= 0) {
        this.telegraphLine = null;
        this.state = "recover";
        this.stateTimer = this.phase === 2 ? 0.3 : 0.45;
      }
    } else if (this.state === "recover") {
      // Float back up to aerial height
      this.y += (this.homeY - this.y) * 5 * dt;
      if (this.stateTimer <= 0) {
        this.state = "idle";
        this.stateTimer = this.phase === 2 ? 0.22 : 0.36;
      }
    }
  }

  startTelegraph({ player, bounds, hazards, sfx }) {
    this.facing = player.x < this.x ? -1 : 1;
    this.state = "telegraph";
    sfx.telegraph();

    if (this.currentPattern === "volley") {
      this.stateTimer = this.phase === 2 ? 0.45 : 0.6;
    } else if (this.currentPattern === "diveBomb") {
      this.stateTimer = this.phase === 2 ? 0.55 : 0.75;
      const c = this.center;
      const targetX = clamp(player.x + player.w / 2, 60, bounds.width - 60);
      const targetY = bounds.floorY - 20;
      const dx = targetX - c.x;
      const dy = targetY - c.y;
      const len = Math.hypot(dx, dy) || 1;
      const speed = this.phase === 2 ? 780 : 640;
      this.diveVx = (dx / len) * speed;
      this.diveVy = (dy / len) * speed;
      this.telegraphLine = { x1: c.x, y1: c.y, x2: targetX, y2: targetY, color: "#fb7185" };
    } else if (this.currentPattern === "laserSweep") {
      const tTime = this.phase === 2 ? 0.75 : 0.95;
      this.stateTimer = tTime;
      const beamY = Math.random() < 0.5 ? bounds.floorY - 46 : bounds.floorY - 165;
      hazards.push(
        new HazardZone({
          x: 0,
          y: beamY,
          w: bounds.width,
          h: 28,
          telegraphTime: tTime,
          activeTime: 0.35,
          damage: 20,
          color: "#f43f5e",
        })
      );
      if (this.phase === 2) {
        const secondY = beamY > bounds.floorY - 100 ? bounds.floorY - 165 : bounds.floorY - 46;
        hazards.push(
          new HazardZone({
            x: 0,
            y: secondY,
            w: bounds.width,
            h: 26,
            telegraphTime: tTime + 0.2,
            activeTime: 0.35,
            damage: 18,
            color: "#fb7185",
          })
        );
      }
    }
  }

  startExecute({ player, projectiles, sfx }) {
    this.state = "execute";
    this.telegraphLine = null;

    if (this.currentPattern === "volley") {
      this.stateTimer = 0.28;
      sfx.shot();
      const c = this.center;
      const base = Math.atan2(player.y + player.h / 2 - c.y, player.x + player.w / 2 - c.x);
      const count = this.phase === 2 ? 8 : 6;
      for (let i = 0; i < count; i++) {
        const angle = base + (i - (count - 1) / 2) * 0.16;
        const speed = this.phase === 2 ? 450 : 390;
        projectiles.push(
          new Projectile({
            x: c.x,
            y: c.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            r: 7,
            color: i % 2 === 0 ? "#fb7185" : "#f43f5e",
            damage: 14,
            owner: "boss",
          })
        );
      }
    } else if (this.currentPattern === "diveBomb") {
      this.stateTimer = 0.9;
      sfx.dash();
    } else if (this.currentPattern === "laserSweep") {
      this.stateTimer = 0.45;
      sfx.laser();
    }
  }

  draw(ctx) {
    this.drawTelegraphLine(ctx);
    ctx.save();
    const isFlash = this.hitFlash > 0;
    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2;

    // Wings
    ctx.fillStyle = isFlash ? "#ffffff" : this.phase === 2 ? "#f43f5e" : "#881337";
    ctx.beginPath();
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx - 52, cy - 30);
    ctx.lineTo(cx - 32, cy + 16);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(cx, cy - 10);
    ctx.lineTo(cx + 52, cy - 30);
    ctx.lineTo(cx + 32, cy + 16);
    ctx.closePath();
    ctx.fill();

    // Core body
    ctx.fillStyle = isFlash ? "#ffffff" : this.state === "telegraph" ? "#fda4af" : this.color;
    ctx.fillRect(this.x + 10, this.y + 6, this.w - 20, this.h - 12);

    // Visor
    ctx.fillStyle = "#fff1f2";
    ctx.fillRect(cx - 10, this.y + 18, 20, 6);
    ctx.restore();
    this.drawWarningGlyph(ctx);
  }
}

// FINAL STAGE: DARK OVERLORD
class AbyssalCore extends BaseBoss {
  constructor(bounds) {
    super({
      name: "DARK OVERLORD",
      title: "Final • Sovereign of Shadows",
      maxHp: 520,
      w: 72,
      h: 92,
      x: bounds.width / 2 - 36,
      y: 135,
      color: "#1e1b2e",
      accent: "#dc2626",
    });
    this.patterns = ["fireballs", "energyWaves", "areaAttacks"];
    this.spiralAngle = 0;
    this.spiralTicks = 0;
    this.rushVx = 0;
    this.rushVy = 0;
    this.pulseTime = 0;
  }

  update(dt, ctxObj) {
    const { player, bounds, projectiles, particles, sfx } = ctxObj;
    this.hitFlash = Math.max(0, this.hitFlash - dt);
    this.pulseTime += dt;
    this.stateTimer -= dt;

    if (this.state === "idle") {
      const targetX = bounds.width / 2 - this.w / 2 + Math.sin(this.pulseTime * 1.4) * 180;
      const targetY = 155 + Math.cos(this.pulseTime * 2.2) * 30;
      this.x += (targetX - this.x) * 3 * dt;
      this.y += (targetY - this.y) * 3 * dt;

      if (this.stateTimer <= 0) {
        this.currentPattern = this.patterns[this.patternIndex % this.patterns.length];
        this.patternIndex += 1;
        this.startTelegraph(ctxObj);
      }
    } else if (this.state === "telegraph") {
      if (this.stateTimer <= 0) {
        this.startExecute(ctxObj);
      }
    } else if (this.state === "execute") {
      if (this.stateTimer <= 0) {
        this.telegraphLine = null;
        this.state = "recover";
        this.stateTimer = this.phase === 2 ? 0.5 : 0.78;
      }
    } else if (this.state === "recover") {
      const targetX = bounds.width / 2 - this.w / 2;
      const targetY = 145;
      this.x += (targetX - this.x) * 3 * dt;
      this.y += (targetY - this.y) * 3 * dt;
      if (this.stateTimer <= 0) {
        this.state = "idle";
        this.stateTimer = this.phase === 2 ? 0.35 : 0.55;
      }
    }
  }

  startTelegraph({ player, bounds, hazards, sfx }) {
    this.state = "telegraph";
    sfx.telegraph();

    if (this.currentPattern === "fireballs") {
      this.stateTimer = this.phase === 2 ? 0.45 : 0.62;
    } else if (this.currentPattern === "energyWaves") {
      this.stateTimer = this.phase === 2 ? 0.5 : 0.68;
      const waveY = bounds.floorY - 24;
      this.telegraphLine = {
        x1: 24,
        y1: waveY,
        x2: bounds.width - 24,
        y2: waveY,
        color: "#a855f7",
      };
    } else if (this.currentPattern === "areaAttacks") {
      const tTime = this.phase === 2 ? 0.72 : 0.92;
      this.stateTimer = tTime;
      const count = this.phase === 2 ? 4 : 3;
      for (let i = 0; i < count; i++) {
        const px =
          i === 0
            ? clamp(player.x + player.w / 2 - 42, 30, bounds.width - 114)
            : 70 + Math.random() * (bounds.width - 200);
        hazards.push(
          new HazardZone({
            x: px,
            y: 0,
            w: 84,
            h: bounds.floorY,
            telegraphTime: tTime,
            activeTime: 0.36,
            damage: 20,
            color: "#dc2626",
          })
        );
      }
    }
  }

  startExecute({ player, bounds, projectiles, particles, sfx, triggerShake }) {
    this.state = "execute";
    this.telegraphLine = null;
    const c = this.center;

    if (this.currentPattern === "fireballs") {
      this.stateTimer = 0.4;
      sfx.shot();
      const baseAngle = Math.atan2(player.y + player.h / 2 - c.y, player.x + player.w / 2 - c.x);
      const count = this.phase === 2 ? 7 : 5;
      const spread = 0.19;
      for (let i = 0; i < count; i++) {
        const angle = baseAngle + (i - (count - 1) / 2) * spread;
        const speed = this.phase === 2 ? 360 : 300;
        projectiles.push(
          new Projectile({
            x: c.x,
            y: c.y,
            vx: Math.cos(angle) * speed,
            vy: Math.sin(angle) * speed,
            r: 9,
            color: i % 2 === 0 ? "#f97316" : "#ef4444",
            damage: 15,
            owner: "boss",
            life: 3.5,
          })
        );
      }
      particles.emit(c.x, c.y, "#f97316", 14, 180, 0.35, 4);
    } else if (this.currentPattern === "energyWaves") {
      this.stateTimer = 0.45;
      sfx.laser();
      triggerShake(5, 0.16);
      const waveSpeed = this.phase === 2 ? 420 : 340;
      const waveY = bounds.floorY - 22;
      // Twin ground energy waves sweeping from the boss center
      for (const dir of [-1, 1]) {
        projectiles.push(
          new Projectile({
            x: c.x + dir * 20,
            y: waveY,
            vx: dir * waveSpeed,
            vy: 0,
            r: 14,
            color: "#c084fc",
            damage: 16,
            owner: "boss",
            life: 3,
          })
        );
      }
      // Phase 2 adds a high energy wave sweeping across platform height
      if (this.phase === 2) {
        for (const dir of [-1, 1]) {
          projectiles.push(
            new Projectile({
              x: c.x,
              y: bounds.floorY - 140,
              vx: dir * (waveSpeed - 60),
              vy: 0,
              r: 12,
              color: "#38bdf8",
              damage: 15,
              owner: "boss",
              life: 3,
            })
          );
        }
      }
    } else if (this.currentPattern === "areaAttacks") {
      this.stateTimer = 0.42;
      sfx.slam();
      triggerShake(9, 0.26);
    }
  }

  draw(ctx) {
    this.drawTelegraphLine(ctx);
    ctx.save();
    const cx = this.x + this.w / 2;
    const cy = this.y + this.h / 2;
    const isFlash = this.hitFlash > 0;
    const hover = Math.sin(this.pulseTime * 2.8) * 4;
    const drawY = cy + hover;

    // 1. Dark magic aura behind the floating overlord
    const aura = ctx.createRadialGradient(cx, drawY, 16, cx, drawY, 82);
    aura.addColorStop(0, this.phase === 2 ? "rgba(220, 38, 38, 0.42)" : "rgba(124, 58, 237, 0.34)");
    aura.addColorStop(1, "rgba(0, 0, 0, 0)");
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(cx, drawY, 82, 0, Math.PI * 2);
    ctx.fill();

    // 2. Orbiting arcane magic orbs / sigils
    const orbCount = this.phase === 2 ? 4 : 3;
    for (let i = 0; i < orbCount; i++) {
      const a = this.pulseTime * (this.phase === 2 ? 2.6 : 1.7) + (i * Math.PI * 2) / orbCount;
      const ox = cx + Math.cos(a) * 58;
      const oy = drawY + Math.sin(a) * 26;
      ctx.fillStyle = i % 2 === 0 ? "#ef4444" : "#a855f7";
      ctx.shadowColor = ctx.fillStyle;
      ctx.shadowBlur = 12;
      ctx.beginPath();
      ctx.arc(ox, oy, 5.5, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.shadowBlur = 0;

    // 3. Tattered floating shadow cloak
    ctx.fillStyle = isFlash ? "#ffffff" : "#0f0d1a";
    ctx.beginPath();
    ctx.moveTo(cx - 28, drawY - 26);
    ctx.lineTo(cx + 28, drawY - 26);
    ctx.lineTo(cx + 42, drawY + 34);
    ctx.lineTo(cx + 20, drawY + 24);
    ctx.lineTo(cx + 10, drawY + 46);
    ctx.lineTo(cx, drawY + 28);
    ctx.lineTo(cx - 12, drawY + 46);
    ctx.lineTo(cx - 22, drawY + 26);
    ctx.lineTo(cx - 42, drawY + 34);
    ctx.closePath();
    ctx.fill();

    // Armored dark-magic mantle & shoulders
    ctx.fillStyle = isFlash ? "#ffffff" : this.state === "telegraph" ? "#7f1d1d" : "#27203a";
    ctx.beginPath();
    ctx.moveTo(cx - 38, drawY - 12);
    ctx.lineTo(cx - 22, drawY - 28);
    ctx.lineTo(cx + 22, drawY - 28);
    ctx.lineTo(cx + 38, drawY - 12);
    ctx.lineTo(cx + 24, drawY + 6);
    ctx.lineTo(cx - 24, drawY + 6);
    ctx.closePath();
    ctx.fill();

    // 4. Horned dark crown / hood
    ctx.fillStyle = isFlash ? "#ffffff" : "#131020";
    ctx.beginPath();
    ctx.moveTo(cx - 18, drawY - 20);
    ctx.lineTo(cx - 24, drawY - 52); // left horn
    ctx.lineTo(cx - 8, drawY - 34);
    ctx.lineTo(cx, drawY - 46); // center spire
    ctx.lineTo(cx + 8, drawY - 34);
    ctx.lineTo(cx + 24, drawY - 52); // right horn
    ctx.lineTo(cx + 18, drawY - 20);
    ctx.closePath();
    ctx.fill();

    // Dark face shadow inside hood
    ctx.fillStyle = "#05040a";
    ctx.beginPath();
    ctx.arc(cx, drawY - 22, 13, 0, Math.PI * 2);
    ctx.fill();

    // 5. Glowing crimson eyes
    ctx.fillStyle = "#ff2e4c";
    ctx.shadowColor = "#ff2e4c";
    ctx.shadowBlur = 14;
    ctx.fillRect(cx - 9, drawY - 26, 6, 3.5);
    ctx.fillRect(cx + 3, drawY - 26, 6, 3.5);

    // 6. Chest arcane core glowing red/violet
    ctx.fillStyle = this.phase === 2 ? "#ff2e4c" : "#c084fc";
    ctx.shadowColor = ctx.fillStyle;
    ctx.shadowBlur = 16;
    ctx.beginPath();
    ctx.moveTo(cx, drawY - 10);
    ctx.lineTo(cx + 9, drawY + 2);
    ctx.lineTo(cx, drawY + 14);
    ctx.lineTo(cx - 9, drawY + 2);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
    this.drawWarningGlyph(ctx);
  }
}

// FINAL BATTLE: ABYSSAL MONARCH (3 Phases, Toughest Patterns)
class AbyssalMonarch extends AbyssalCore {
  constructor(bounds) {
    super(bounds);
    this.name = "ABYSSAL MONARCH";
    this.title = "Final Battle • 3 Phases • Cataclysm";
    this.maxHp = 750;
    this.hp = 750;
    this.phase = 1;
    this.accent = "#f43f5e";
    this.patterns = ["fireballs", "energyWaves", "areaAttacks", "spiralNova"];
    this.spiralAngle = 0;
    this.spiralTicks = 0;
  }

  takeDamage(amount, particles, sfx) {
    if (this.dead) return;
    this.hp = Math.max(0, this.hp - amount);
    this.hitFlash = 0.08;
    sfx.hitBoss();
    particles.emit(this.x + this.w / 2, this.y + this.h / 2, this.accent, 6, 150, 0.25, 3);
    particles.floatingText(this.x + this.w / 2 + (Math.random() * 24 - 12), this.y - 8, `${amount}`, "#fbbf24");

    const ratio = this.hp / this.maxHp;
    if (this.phase === 1 && ratio <= 0.66 && this.hp > 0) {
      this.phase = 2;
      sfx.phaseShift();
      particles.ring(this.x + this.w / 2, this.y + this.h / 2, "#a855f7", 150, 0.45);
      particles.floatingText(this.x + this.w / 2, this.y - 28, "PHASE 2: OVERDRIVE!", "#a855f7");
    } else if (this.phase === 2 && ratio <= 0.33 && this.hp > 0) {
      this.phase = 3;
      sfx.phaseShift();
      particles.ring(this.x + this.w / 2, this.y + this.h / 2, "#ff2e4c", 180, 0.55);
      particles.floatingText(this.x + this.w / 2, this.y - 28, "PHASE 3: CATACLYSM!", "#ff2e4c");
    }

    if (this.hp <= 0) {
      this.dead = true;
      particles.emit(this.x + this.w / 2, this.y + this.h / 2, "#ff2e4c", 50, 360, 0.9, 5);
      particles.ring(this.x + this.w / 2, this.y + this.h / 2, "#fff", 190, 0.6);
    }
  }

  update(dt, ctxObj) {
    const { projectiles, sfx } = ctxObj;
    if (this.state === "execute" && this.currentPattern === "spiralNova") {
      this.spiralTicks -= dt;
      if (this.spiralTicks <= 0) {
        this.spiralTicks = this.phase === 3 ? 0.11 : 0.15;
        this.spiralAngle += 0.36;
        const arms = this.phase === 3 ? 6 : 5;
        const c = this.center;
        for (let i = 0; i < arms; i++) {
          const a = this.spiralAngle + (i * Math.PI * 2) / arms;
          projectiles.push(
            new Projectile({
              x: c.x,
              y: c.y,
              vx: Math.cos(a) * (this.phase === 3 ? 280 : 240),
              vy: Math.sin(a) * (this.phase === 3 ? 280 : 240),
              r: 7,
              color: i % 2 === 0 ? "#ff2e4c" : "#c084fc",
              damage: 14,
              owner: "boss",
              life: 3.5,
            })
          );
        }
        sfx.shot();
      }
    }
    super.update(dt * (this.phase === 3 ? 1.25 : 1.0), ctxObj);
  }

  startTelegraph(ctxObj) {
    if (this.currentPattern === "spiralNova") {
      this.state = "telegraph";
      this.stateTimer = 0.5;
      ctxObj.sfx.telegraph();
      return;
    }
    super.startTelegraph(ctxObj);
  }

  startExecute(ctxObj) {
    if (this.currentPattern === "spiralNova") {
      this.state = "execute";
      this.telegraphLine = null;
      this.stateTimer = this.phase === 3 ? 1.9 : 1.4;
      this.spiralTicks = 0;
      return;
    }
    super.startExecute(ctxObj);
  }
}

const BOSS_FACTORIES = [
  (bounds) => new IronWarden(bounds),
  (bounds) => new CrimsonSeraph(bounds),
  (bounds) => new AbyssalCore(bounds),
  (bounds) => {
    const b = new AbyssalCore(bounds);
    b.name = "NIGHTMARE OVERLORD";
    b.title = "Level 4 • Strict Energy • Limited Dodges";
    b.maxHp = 580;
    b.hp = 580;
    b.phase = 2;
    b.accent = "#ff2e4c";
    return b;
  },
  (bounds) => new AbyssalMonarch(bounds),
];
