// Core helpers and game entities: Player, Projectiles, HazardZones, Particles

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function rectsOverlap(a, b) {
  return (
    a.x < b.x + b.w &&
    a.x + a.w > b.x &&
    a.y < b.y + b.h &&
    a.y + a.h > b.y
  );
}

function circleRectOverlap(cx, cy, r, rect) {
  const closestX = clamp(cx, rect.x, rect.x + rect.w);
  const closestY = clamp(cy, rect.y, rect.y + rect.h);
  const dx = cx - closestX;
  const dy = cy - closestY;
  return dx * dx + dy * dy <= r * r;
}

class ParticleSystem {
  constructor() {
    this.particles = [];
    this.texts = [];
    this.rings = [];
  }

  emit(x, y, color, count = 10, speed = 180, life = 0.4, size = 3.5) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2;
      const mag = (0.35 + Math.random() * 0.65) * speed;
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * mag,
        vy: Math.sin(angle) * mag - 25,
        color,
        life,
        maxLife: life,
        size: size * (0.6 + Math.random() * 0.7),
      });
    }
  }

  ring(x, y, color, maxRadius = 60, life = 0.3) {
    this.rings.push({ x, y, color, r: 8, maxRadius, life, maxLife: life });
  }

  explosion(x, y, color = "#f97316", count = 28) {
    this.emit(x, y, color, count, 310, 0.55, 4.5);
    this.emit(x, y, "#fef08a", Math.floor(count * 0.5), 210, 0.35, 3);
    this.ring(x, y, "#ffffff", 90, 0.32);
    this.ring(x, y, color, 130, 0.48);
  }

  floatingText(x, y, text, color = "#fbbf24") {
    this.texts.push({
      x,
      y,
      vy: -48,
      text,
      color,
      life: 0.7,
      maxLife: 0.7,
    });
  }

  update(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life -= dt;
      if (p.life <= 0) {
        this.particles.splice(i, 1);
        continue;
      }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 320 * dt;
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life -= dt;
      if (r.life <= 0) {
        this.rings.splice(i, 1);
        continue;
      }
      const progress = 1 - r.life / r.maxLife;
      r.r = 8 + (r.maxRadius - 8) * progress;
    }

    for (let i = this.texts.length - 1; i >= 0; i--) {
      const t = this.texts[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.texts.splice(i, 1);
        continue;
      }
      t.y += t.vy * dt;
      t.vy *= 0.96;
    }
  }

  draw(ctx) {
    for (const r of this.rings) {
      const alpha = clamp(r.life / r.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha * 0.75;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(r.x, r.y, r.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of this.particles) {
      const alpha = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size * 0.5, p.y - p.size * 0.5, p.size, p.size);
      ctx.restore();
    }

    for (const t of this.texts) {
      const alpha = clamp(t.life / t.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.font = "bold 15px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.fillStyle = "#000";
      ctx.fillText(t.text, t.x + 1, t.y + 1);
      ctx.fillStyle = t.color;
      ctx.fillText(t.text, t.x, t.y);
      ctx.restore();
    }
  }
}

class Projectile {
  constructor({ x, y, vx, vy, r = 7, color = "#38bdf8", damage = 12, owner = "player", gravity = 0, life = 4 }) {
    this.x = x;
    this.y = y;
    this.vx = vx;
    this.vy = vy;
    this.r = r;
    this.color = color;
    this.damage = damage;
    this.owner = owner;
    this.gravity = gravity;
    this.life = life;
    this.dead = false;
  }

  update(dt, bounds) {
    this.life -= dt;
    if (this.life <= 0) {
      this.dead = true;
      return;
    }
    this.vy += this.gravity * dt;
    this.x += this.vx * dt;
    this.y += this.vy * dt;

    if (
      this.x < -60 ||
      this.x > bounds.width + 60 ||
      this.y < -60 ||
      this.y > bounds.floorY + 40
    ) {
      this.dead = true;
    }
  }

  draw(ctx) {
    ctx.save();
    ctx.shadowColor = this.color;
    ctx.shadowBlur = 12;
    ctx.fillStyle = this.color;
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#ffffff";
    ctx.beginPath();
    ctx.arc(this.x, this.y, this.r * 0.45, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// Telegraphed hazard zone (ground slam, laser beam, gravity pillar)
class HazardZone {
  constructor({ x, y, w, h, telegraphTime, activeTime, damage = 18, color = "#f43f5e", label = "" }) {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.telegraphTime = telegraphTime;
    this.maxTelegraph = telegraphTime;
    this.activeTime = activeTime;
    this.maxActive = activeTime;
    this.damage = damage;
    this.color = color;
    this.label = label;
    this.state = "telegraph"; // telegraph -> active -> dead
    this.hitApplied = false;
    this.dead = false;
  }

  update(dt) {
    if (this.state === "telegraph") {
      this.telegraphTime -= dt;
      if (this.telegraphTime <= 0) {
        this.state = "active";
      }
    } else if (this.state === "active") {
      this.activeTime -= dt;
      if (this.activeTime <= 0) {
        this.dead = true;
      }
    }
  }

  isActive() {
    return this.state === "active";
  }

  draw(ctx) {
    ctx.save();
    if (this.state === "telegraph") {
      const progress = 1 - clamp(this.telegraphTime / this.maxTelegraph, 0, 1);
      const pulse = 0.45 + 0.55 * Math.abs(Math.sin(progress * Math.PI * 5));
      ctx.fillStyle = this.color;
      ctx.globalAlpha = 0.14 + pulse * 0.24;
      ctx.fillRect(this.x, this.y, this.w, this.h);

      ctx.globalAlpha = 0.9;
      ctx.shadowColor = this.color;
      ctx.shadowBlur = 16 * pulse + 6;
      ctx.strokeStyle = this.color;
      ctx.lineWidth = 2.5;
      ctx.setLineDash([7, 4]);
      ctx.strokeRect(this.x, this.y, this.w, this.h);

      // Fill bar showing how soon the attack triggers
      ctx.setLineDash([]);
      ctx.globalAlpha = 0.34;
      if (this.w >= this.h) {
        ctx.fillRect(this.x, this.y, this.w * progress, this.h);
      } else {
        const fillH = this.h * progress;
        ctx.fillRect(this.x, this.y + this.h - fillH, this.w, fillH);
      }

      // Centered glowing "!" warning inside hazard zone
      ctx.globalAlpha = 0.6 + 0.4 * pulse;
      ctx.fillStyle = "#ffffff";
      ctx.font = "900 18px 'Segoe UI', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("!", this.x + this.w / 2, this.y + Math.min(this.h / 2, Math.max(20, this.h - 24)));
    } else if (this.state === "active") {
      const alpha = clamp(this.activeTime / this.maxActive, 0, 1);
      ctx.globalAlpha = 0.85 * alpha;
      ctx.shadowColor = this.color;
      ctx.shadowBlur = 18;
      ctx.fillStyle = this.color;
      ctx.fillRect(this.x, this.y, this.w, this.h);

      ctx.globalAlpha = 0.9 * alpha;
      ctx.fillStyle = "#fff";
      ctx.fillRect(this.x + 3, this.y + 3, Math.max(2, this.w - 6), Math.max(2, this.h - 6));
    }
    ctx.restore();
  }
}

class Player {
  constructor(x, y) {
    this.w = 28;
    this.h = 44;
    this.x = x;
    this.y = y;
    this.vx = 0;
    this.vy = 0;
    this.facing = 1; // 1 = right, -1 = left

    this.maxHp = 100;
    this.hp = 100;
    this.maxEnergy = 100;
    this.energy = 100;
    this.onGround = false;
    this.jumpsLeft = 2;
    this.coyoteTimer = 0;
    this.jumpBuffer = 0;

    // Dash (with i-frames)
    this.dashTimer = 0;
    this.dashDuration = 0.2;
    this.dashCooldown = 0;
    this.dashMaxCooldown = 0.58;
    this.dashDir = 1;
    this.afterimages = [];
    this.perfectDodgeAwarded = false;

    // Combat
    this.invulnTimer = 0;
    this.attackTimer = 0;
    this.attackCooldown = 0;
    this.comboStep = 0;
    this.attackHitThisSwing = false;
    this.shotCooldown = 0;
    this.hitsTaken = 0;

    // Pixel-art animation state
    this.animTime = 0;
    this.animState = "idle"; // idle | run | jump | fall | dodge | attack
  }

  get hitbox() {
    // Tighter inner hurtbox matching the hero's body (forgiving around cloak/helmet edges)
    return {
      x: this.x + 5,
      y: this.y + 6,
      w: this.w - 10,
      h: this.h - 8,
    };
  }

  get isDashing() {
    return this.dashTimer > 0;
  }

  get isInvulnerable() {
    return this.invulnTimer > 0 || this.dashTimer > 0;
  }

  getMeleeBox() {
    if (this.attackTimer <= 0) return null;
    const reach = 56;
    return {
      x: this.facing === 1 ? this.x + this.w - 4 : this.x - reach + 4,
      y: this.y - 4,
      w: reach,
      h: this.h + 8,
    };
  }

  update(dt, input, platforms, bounds, particles, projectiles, sfx) {
    // Cooldowns & timers
    this.invulnTimer = Math.max(0, this.invulnTimer - dt);
    this.dashCooldown = Math.max(0, this.dashCooldown - dt);
    this.attackCooldown = Math.max(0, this.attackCooldown - dt);
    this.shotCooldown = Math.max(0, this.shotCooldown - dt);
    this.energy = Math.min(this.maxEnergy, this.energy + 18 * dt);
    this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);

    if (this.attackTimer > 0) {
      this.attackTimer = Math.max(0, this.attackTimer - dt);
    }

    // Update dash afterimages
    for (let i = this.afterimages.length - 1; i >= 0; i--) {
      this.afterimages[i].life -= dt;
      if (this.afterimages[i].life <= 0) this.afterimages.splice(i, 1);
    }

    // Horizontal movement
    const moveDir = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    if (moveDir !== 0 && !this.isDashing) {
      this.facing = moveDir;
    }

    // Jump buffer
    if (input.jumpPressed) {
      this.jumpBuffer = 0.12;
    }

    // Dash trigger
    if (input.dashPressed && this.dashCooldown <= 0 && !this.isDashing) {
      this.dashTimer = this.dashDuration;
      this.dashCooldown = this.dashMaxCooldown;
      this.dashDir = moveDir !== 0 ? moveDir : this.facing;
      this.perfectDodgeAwarded = false;
      this.vy = 0;
      sfx.dash();
      particles.emit(this.x + this.w / 2, this.y + this.h / 2, "#38bdf8", 8, 140, 0.25, 3);
    }

    // Melee slash
    if (input.meleePressed && this.attackCooldown <= 0) {
      this.attackTimer = 0.15;
      this.attackCooldown = 0.26;
      this.attackHitThisSwing = false;
      this.comboStep = (this.comboStep + 1) % 3;
      sfx.slash();
    }

    // Ranged energy shot (costs 18 energy)
    if (input.shotPressed && this.shotCooldown <= 0 && this.energy >= 18) {
      this.energy = Math.max(0, this.energy - 18);
      this.shotCooldown = 0.34;
      projectiles.push(
        new Projectile({
          x: this.x + (this.facing === 1 ? this.w + 4 : -4),
          y: this.y + this.h * 0.42,
          vx: this.facing * 640,
          vy: 0,
          r: 6,
          color: "#38bdf8",
          damage: 11,
          owner: "player",
          life: 1.5,
        })
      );
      sfx.shot();
    }

    // Movement physics (smooth eased dash curve)
    if (this.isDashing) {
      this.dashTimer -= dt;
      const progress = 1 - clamp(this.dashTimer / this.dashDuration, 0, 1);
      const speedCurve = 1 - 0.55 * progress * progress;
      this.vx = this.dashDir * 720 * speedCurve;
      this.vy = 0;
      this.afterimages.push({ x: this.x, y: this.y, life: 0.18, maxLife: 0.18 });
    } else {
      const targetVx = moveDir * 310;
      const accel = this.onGround ? 2600 : 1800;
      if (this.vx < targetVx) {
        this.vx = Math.min(targetVx, this.vx + accel * dt);
      } else if (this.vx > targetVx) {
        this.vx = Math.max(targetVx, this.vx - accel * dt);
      }

      // Gravity
      this.vy += 1550 * dt;
      if (this.vy > 760) this.vy = 760;
    }

    // Execute jump if buffered
    if (this.jumpBuffer > 0) {
      if (this.onGround || this.coyoteTimer > 0) {
        this.vy = -560;
        this.onGround = false;
        this.coyoteTimer = 0;
        this.jumpsLeft = 1;
        this.jumpBuffer = 0;
        sfx.jump();
        particles.emit(this.x + this.w / 2, this.y + this.h, "#94a3b8", 6, 90, 0.25, 2.5);
      } else if (this.jumpsLeft > 0) {
        this.vy = -510;
        this.jumpsLeft -= 1;
        this.jumpBuffer = 0;
        sfx.jump();
        particles.ring(this.x + this.w / 2, this.y + this.h, "#38bdf8", 28, 0.22);
      }
    }

    // Integrate X
    this.x += this.vx * dt;
    this.x = clamp(this.x, 12, bounds.width - this.w - 12);

    // Integrate Y & platform collisions
    const prevBottom = this.y + this.h;
    this.y += this.vy * dt;
    const wasOnGround = this.onGround;
    this.onGround = false;

    // Floor collision
    if (this.y + this.h >= bounds.floorY) {
      this.y = bounds.floorY - this.h;
      this.vy = 0;
      this.onGround = true;
      this.jumpsLeft = 2;
    } else if (!input.down) {
      // One-way elevated platforms (drop through if holding Down)
      for (const plat of platforms) {
        if (
          this.vy >= 0 &&
          prevBottom <= plat.y + 8 &&
          this.y + this.h >= plat.y &&
          this.x + this.w > plat.x + 4 &&
          this.x < plat.x + plat.w - 4
        ) {
          this.y = plat.y - this.h;
          this.vy = 0;
          this.onGround = true;
          this.jumpsLeft = 2;
          break;
        }
      }
    }

    if (wasOnGround && !this.onGround && this.vy >= 0) {
      this.coyoteTimer = 0.1;
    }

    // Update animation state & timer
    this.animTime += dt;
    if (this.isDashing) {
      this.animState = "dodge";
    } else if (this.attackTimer > 0) {
      this.animState = "attack";
    } else if (!this.onGround) {
      this.animState = this.vy < 0 ? "jump" : "fall";
    } else if (Math.abs(this.vx) > 25) {
      this.animState = "run";
    } else {
      this.animState = "idle";
    }
  }

  takeDamage(amount, particles, sfx) {
    if (this.isInvulnerable || this.hp <= 0) return false;
    this.hp = Math.max(0, this.hp - amount);
    this.invulnTimer = 0.85;
    this.hitsTaken += 1;
    sfx.hitPlayer();
    particles.emit(this.x + this.w / 2, this.y + this.h / 2, "#f43f5e", 16, 220, 0.4, 4);
    particles.floatingText(this.x + this.w / 2, this.y - 10, `-${amount}`, "#f43f5e");
    return true;
  }

  drawPixelSprite(ctx, grid, palette, pixelSize, offsetX, offsetY) {
    for (let r = 0; r < grid.length; r++) {
      const row = grid[r];
      for (let c = 0; c < row.length; c++) {
        const ch = row[c];
        const color = palette[ch];
        if (!color) continue;
        ctx.fillStyle = color;
        ctx.fillRect(offsetX + c * pixelSize, offsetY + r * pixelSize, pixelSize, pixelSize);
      }
    }
  }

  getHeroSprite() {
    // 10x13 pixel-art dark-fantasy knight/hunter sprites
    const IDLE_1 = [
      "...HHHH...",
      "..HSSSSHH.",
      "..HSEEESH.",
      "...HHHH...",
      ".CCAAAAAC.",
      ".CCAAAACC.",
      ".CCAAAAAC.",
      "...BBBB...",
      "...B..B...",
      "...B..B...",
      "...B..B...",
      "..BB..BB..",
      "..........",
    ];
    const IDLE_2 = [
      "..........",
      "...HHHH...",
      "..HSSSSHH.",
      "..HSEEESH.",
      "...HHHH...",
      "CCCAAAAAC.",
      ".CCAAAACC.",
      ".CCAAAAAC.",
      "...BBBB...",
      "...B..B...",
      "...B..B...",
      "..BB..BB..",
      "..........",
    ];
    const RUN_1 = [
      "...HHHH...",
      "..HSSSSHH.",
      "..HSEEESH.",
      "...HHHH...",
      "CCCAAAAAC.",
      "CCCAAAACC.",
      ".CCAAAAAC.",
      "...BBBB...",
      "..B...B...",
      ".B.....B..",
      "BB.....BB.",
      "..........",
      "..........",
    ];
    const RUN_2 = [
      "..........",
      "...HHHH...",
      "..HSSSSHH.",
      "..HSEEESH.",
      "...HHHH...",
      ".CCAAAAAC.",
      "CCCAAAACC.",
      "..CAAAAAC.",
      "...BBBB...",
      "...BB.B...",
      "...B..BB..",
      "..BB......",
      "..........",
    ];
    const RUN_3 = [
      "...HHHH...",
      "..HSSSSHH.",
      "..HSEEESH.",
      "...HHHH...",
      "CCCAAAAAC.",
      ".CCAAAACC.",
      ".CCAAAAAC.",
      "...BBBB...",
      "..B..B....",
      ".B....B...",
      ".BB...BB..",
      "..........",
      "..........",
    ];
    const RUN_4 = [
      "..........",
      "...HHHH...",
      "..HSSSSHH.",
      "..HSEEESH.",
      "...HHHH...",
      ".CCAAAAAC.",
      "CCCAAAACC.",
      "..CAAAAAC.",
      "...BBBB...",
      "...B.BB...",
      "..BB..B...",
      "......BB..",
      "..........",
    ];
    const JUMP = [
      "...HHHH...",
      "..HSSSSHH.",
      "..HSEEESH.",
      "...HHHH...",
      ".CCAAAAAC.",
      "CCCAAAACC.",
      "..CAAAAAC.",
      "..BBBBB...",
      ".B....B...",
      ".BB..BB...",
      "..........",
      "..........",
      "..........",
    ];
    const FALL = [
      "...HHHH...",
      "..HSSSSHH.",
      "..HSEEESH.",
      "...HHHH...",
      "CCCAAAAAC.",
      "CCCAAAACC.",
      ".CCAAAAAC.",
      "...BBBB...",
      "..B...B...",
      "..B...B...",
      "...B..B...",
      "...BB.BB..",
      "..........",
    ];
    const DODGE = [
      "..........",
      "..........",
      "..........",
      "..CCCCCC..",
      ".CCHHHHCC.",
      ".CCHSEESC.",
      "CCCAAAACC.",
      ".CCBBBBCC.",
      "..BB..BB..",
      "..........",
      "..........",
      "..........",
      "..........",
    ];
    const ATTACK = [
      "...HHHH...",
      "..HSSSSHH.",
      "..HSEEESH.",
      "...HHHH...",
      ".CCAAAAACW",
      ".CCAAAACWW",
      ".CCAAAAAC.",
      "...BBBB...",
      "..B...B...",
      ".B.....B..",
      "BB.....BB.",
      "..........",
      "..........",
    ];

    if (this.animState === "dodge") return DODGE;
    if (this.animState === "attack") return ATTACK;
    if (this.animState === "jump") return JUMP;
    if (this.animState === "fall") return FALL;
    if (this.animState === "run") {
      const frames = [RUN_1, RUN_2, RUN_3, RUN_4];
      return frames[Math.floor(this.animTime * 11) % frames.length];
    }
    return Math.floor(this.animTime * 2.4) % 2 === 0 ? IDLE_1 : IDLE_2;
  }

  draw(ctx) {
    const pixelSize = 3.5;
    const sprite = this.getHeroSprite();
    const palette = {
      H: this.isDashing ? "#7dd3fc" : "#475569", // helmet/hair
      S: "#e2e8f0", // steel mask
      E: this.isDashing ? "#ffffff" : "#38bdf8", // glowing eye
      A: this.isDashing ? "#38bdf8" : "#cbd5e1", // armor
      C: this.isDashing ? "#0ea5e9" : "#991b1b", // crimson cloak
      B: "#334155", // boots/greaves
      W: "#f8fafc", // blade glint
    };

    // Dash afterimages
    for (const img of this.afterimages) {
      ctx.save();
      ctx.globalAlpha = (img.life / img.maxLife) * 0.4;
      ctx.fillStyle = "#38bdf8";
      ctx.fillRect(img.x, img.y + 8, this.w, this.h - 10);
      ctx.restore();
    }

    // Blink during invulnerability
    if (this.invulnTimer > 0 && Math.floor(this.invulnTimer * 20) % 2 === 0 && !this.isDashing) {
      return;
    }

    ctx.save();
    ctx.imageSmoothingEnabled = false;
    const cx = this.x + this.w / 2;
    const drawY = this.y + this.h - sprite.length * pixelSize + 2;

    ctx.translate(cx, 0);
    ctx.scale(this.facing, 1);
    this.drawPixelSprite(ctx, sprite, palette, pixelSize, -(sprite[0].length * pixelSize) / 2, drawY);
    ctx.restore();

    // Melee slash arc
    if (this.attackTimer > 0) {
      ctx.save();
      const box = this.getMeleeBox();
      const progress = 1 - this.attackTimer / 0.15;
      ctx.globalAlpha = 0.88 * (1 - progress * 0.35);
      ctx.fillStyle = "#e0f2fe";
      ctx.strokeStyle = "#38bdf8";
      ctx.lineWidth = 3;
      ctx.beginPath();
      const sx = this.x + this.w / 2;
      const sy = this.y + this.h / 2;
      const startAngle = this.facing === 1 ? -0.95 : Math.PI - 0.95;
      const endAngle = this.facing === 1 ? 0.95 : Math.PI + 0.95;
      ctx.arc(sx, sy, box.w * 0.92, startAngle, endAngle);
      ctx.lineTo(sx, sy);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
  }
}
