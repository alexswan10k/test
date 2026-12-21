'use strict';

/* Player, enemies, items and effects. */

const PHYS = {
  gravity: 0.42,
  gravityHold: 0.24,
  gravitySpin: 0.3,
  gravitySpinFall: 0.34,
  maxFall: 7.4,
  walkAccel: 0.16,
  runAccel: 0.23,
  airAccel: 0.11,
  friction: 0.18,
  maxWalk: 1.55,
  maxRun: 2.75,
  jump: 5.3,
  spinJump: 5.05,
  bounce: 3.9,
  bounceHigh: 5.1,
  coyote: 6,
  jumpBuffer: 8,
};

function moveWithTiles(entity, level, game) {
  entity.hitWall = 0;
  entity.onGround = false;

  const stepsX = Math.max(1, Math.ceil(Math.abs(entity.vx) / 6));
  for (let i = 0; i < stepsX; i++) {
    const step = entity.vx / stepsX;
    if (step === 0) break;
    entity.x += step;
    const tx = step > 0 ? Math.floor((entity.x + entity.w - 1) / TILE_SIZE) : Math.floor(entity.x / TILE_SIZE);
    const y0 = Math.floor((entity.y + 1) / TILE_SIZE);
    const y1 = Math.floor((entity.y + entity.h - 1) / TILE_SIZE);
    let blocked = false;
    for (let ty = y0; ty <= y1; ty++) {
      if (level.isSolid(tx, ty)) { blocked = true; break; }
    }
    if (blocked) {
      if (step > 0) { entity.x = tx * TILE_SIZE - entity.w; entity.hitWall = 1; }
      else { entity.x = (tx + 1) * TILE_SIZE; entity.hitWall = -1; }
      entity.vx = 0;
      break;
    }
  }

  const stepsY = Math.max(1, Math.ceil(Math.abs(entity.vy) / 6));
  for (let i = 0; i < stepsY; i++) {
    const step = entity.vy / stepsY;
    if (step === 0) break;
    entity.y += step;
    const ty = step > 0 ? Math.floor((entity.y + entity.h - 1) / TILE_SIZE) : Math.floor(entity.y / TILE_SIZE);
    const x0 = Math.floor((entity.x + 1) / TILE_SIZE);
    const x1 = Math.floor((entity.x + entity.w - 1) / TILE_SIZE);
    let hit = null;
    for (let tx = x0; tx <= x1; tx++) {
      if (level.isSolid(tx, ty)) {
        const distance = Math.abs((tx + 0.5) * TILE_SIZE - (entity.x + entity.w / 2));
        if (!hit || distance < hit.distance) hit = { tx, distance };
      }
    }
    if (hit) {
      if (step > 0) {
        entity.y = ty * TILE_SIZE - entity.h;
        entity.onGround = true;
      } else {
        entity.y = (ty + 1) * TILE_SIZE;
        if (entity.onHeadBump) entity.onHeadBump(game, hit.tx, ty);
      }
      entity.vy = 0;
      break;
    }
  }
}

class Entity {
  constructor(x, y, w, h) {
    this.x = x;
    this.y = y;
    this.w = w;
    this.h = h;
    this.vx = 0;
    this.vy = 0;
    this.onGround = false;
    this.hitWall = 0;
    this.remove = false;
    this.facing = -1;
  }

  get cx() { return this.x + this.w / 2; }
  get bottom() { return this.y + this.h; }

  update() {}
  draw() {}
}

/* ------------------------------------------------------------------ player */

class Player extends Entity {
  constructor(x, y) {
    super(x, y, 10, 14);
    this.big = false;
    this.facing = 1;
    this.coyote = 0;
    this.jumpBuffer = 0;
    this.jumping = false;
    this.spinJumping = false;
    this.spinAngle = 0;
    this.skidding = false;
    this.invincible = 0;
    this.anim = 0;
    this.animPose = 'run0';
    this.ducking = false;
    this.dead = false;
  }

  setBig(big) {
    const bottom = this.bottom;
    this.big = big;
    this.w = big ? 12 : 10;
    this.h = big ? 26 : 14;
    this.y = bottom - this.h;
    this.x -= big ? 1 : -1;
  }

  grow(game) {
    if (this.big) return;
    this.setBig(true);
    this.invincible = Math.max(this.invincible, 30);
    game.audio.sfx('powerup');
    game.addScore(1000, this.cx, this.y - 4);
  }

  hurt(game) {
    if (this.invincible > 0) return;
    if (this.big) {
      this.setBig(false);
      this.invincible = 120;
      this.vy = -2.2;
      game.audio.sfx('powerdown');
    } else {
      game.killPlayer();
    }
  }

  bounce(strength) {
    const spinning = this.spinJumping;
    this.vy = -strength;
    this.jumping = true;
    this.spinJumping = spinning;
    this.onGround = false;
  }

  onHeadBump(game, tx, ty) {
    game.hitBlock(tx, ty, this);
  }

  update(game) {
    const input = game.input;
    if (this.invincible > 0) this.invincible--;
    this.prevBottom = this.bottom;

    const dir = (input.down('right') ? 1 : 0) - (input.down('left') ? 1 : 0);
    const running = input.down('run');
    const maxSpeed = running ? PHYS.maxRun : PHYS.maxWalk;

    if (dir !== 0) {
      this.facing = dir;
      if (this.onGround && this.vx * dir < 0) {
        this.vx += dir * PHYS.walkAccel * 2.4;
        this.skidding = true;
        if (Math.random() < 0.4) game.addDust(this.cx, this.bottom);
      } else {
        const accel = this.onGround ? (running ? PHYS.runAccel : PHYS.walkAccel) : PHYS.airAccel;
        this.vx += dir * accel;
        this.skidding = false;
      }
      if (Math.abs(this.vx) > maxSpeed) this.vx = approach(this.vx, dir * maxSpeed, 0.1);
    } else {
      this.skidding = false;
      this.vx = approach(this.vx, 0, this.onGround ? PHYS.friction : 0.02);
    }
    this.vx = clamp(this.vx, -PHYS.maxRun * 1.12, PHYS.maxRun * 1.12);

    if (input.wasPressed('jump')) this.jumpBuffer = PHYS.jumpBuffer;
    if (this.jumpBuffer > 0) this.jumpBuffer--;
    if (this.onGround) this.coyote = PHYS.coyote;
    else if (this.coyote > 0) this.coyote--;

    const spinPressed = input.wasPressed('spin');
    const canJump = this.onGround || this.coyote > 0;
    if (canJump && (this.jumpBuffer > 0 || spinPressed)) {
      const spinning = input.down('spin') || spinPressed;
      this.vy = -(spinning ? PHYS.spinJump : PHYS.jump);
      this.jumping = true;
      this.spinJumping = spinning;
      this.spinAngle = 0;
      this.onGround = false;
      this.coyote = 0;
      this.jumpBuffer = 0;
      game.audio.sfx(spinning ? 'spin' : 'jump');
      if (spinning) game.addDust(this.cx, this.bottom, 4);
    }

    let gravity = PHYS.gravity;
    if (this.spinJumping && !this.onGround) {
      gravity = this.vy < 0 ? PHYS.gravitySpin : PHYS.gravitySpinFall;
    } else if (input.down('jump') && this.vy < 0) {
      gravity = PHYS.gravityHold;
    }
    this.vy = Math.min(this.vy + gravity, PHYS.maxFall);

    if (this.spinJumping) this.spinAngle += Math.PI / 13;

    moveWithTiles(this, game.level, game);

    if (this.onGround) {
      if (this.spinJumping) {
        this.spinJumping = false;
        this.spinAngle = 0;
      }
      this.jumping = false;
      this.coyote = PHYS.coyote;
    }

    // animation
    if (Math.abs(this.vx) > 0.15 && this.onGround) {
      this.anim += Math.abs(this.vx) * 0.1;
      this.animPose = ['run0', 'run1', 'run2'][Math.floor(this.anim) % 3];
    } else if (this.onGround) {
      this.anim = 0;
      this.animPose = 'idle';
    }

    if (this.y > game.level.pixelH + 32) game.killPlayer(true);
    if (this.x < 0) { this.x = 0; this.vx = 0; }
  }

  draw(ctx, camX) {
    if (this.invincible > 0 && Math.floor(this.invincible / 4) % 2 === 0) return;

    let pose = this.animPose;
    if (this.dead) pose = 'dead';
    else if (this.skidding && this.onGround && Math.abs(this.vx) > 0.2) pose = 'skid';
    else if (!this.onGround) pose = 'jump';
    else if (Math.abs(this.vx) < 0.15) pose = 'idle';

    const sprite = Sprites.player[this.big ? 'big' : 'small'][pose];
    const cx = Math.round(this.x + this.w / 2 - camX);
    const cy = Math.round(this.y + this.h / 2);
    const sy = this.h / 2 - sprite.height;

    ctx.save();
    ctx.translate(cx, cy);
    if (this.spinJumping) {
      const quarter = Math.PI / 2;
      ctx.rotate(Math.round(this.spinAngle / quarter) * quarter);
    }
    if (this.facing < 0) ctx.scale(-1, 1);
    ctx.drawImage(sprite, -8, sy);
    ctx.restore();
  }
}

/* ----------------------------------------------------------------- enemies */

class Enemy extends Entity {
  constructor(x, y, w, h) {
    super(x, y, w, h);
    this.stompable = true;
    this.harmful = true;
    this.active = true;
  }

  onStomp(game) {
    this.remove = true;
    game.audio.sfx('stomp');
    game.addScore(100, this.cx, this.y);
  }

  onTouch(game) {
    if (game.player.invincible > 0) this.defeat(game);
    else game.player.hurt(game);
  }

  defeat(game, points = 100) {
    this.remove = true;
    game.addScore(points, this.cx, this.y);
    game.addPoof(this.cx, this.y + this.h / 2);
  }

  updateFallOff(game) {
    if (this.y > game.level.pixelH + 48) this.remove = true;
  }
}

class Goomba extends Enemy {
  constructor(x, y) {
    super(x, y, 14, 14);
    this.vx = -0.55;
    this.squash = 0;
    this.frame = 0;
    this.animTimer = 0;
  }

  update(game) {
    if (this.squash > 0) {
      this.squash--;
      if (this.squash === 0) this.remove = true;
      return;
    }
    this.vy = Math.min(this.vy + 0.4, PHYS.maxFall);
    moveWithTiles(this, game.level, game);
    if (this.hitWall) this.vx = -this.vx * 0.6 + this.hitWall * 0.25;
    if (Math.abs(this.vx) < 0.05) this.vx = this.facing * 0.55;
    this.facing = signOf(this.vx) || this.facing;
    this.animTimer++;
    this.frame = Math.floor(this.animTimer / 12) % 2;
    this.updateFallOff(game);
  }

  onStomp(game) {
    this.squash = 26;
    this.vx = 0;
    this.stompable = false;
    this.harmful = false;
    game.audio.sfx('stomp');
    game.addScore(100, this.cx, this.y);
  }

  draw(ctx, camX) {
    const sprite = this.squash > 0 ? Sprites.goombaFlat : Sprites.goomba[this.frame];
    const sx = Math.round(this.x - camX) - 1;
    const sy = this.y + this.h - 16;
    if (this.facing > 0) {
      ctx.save();
      ctx.translate(sx + 16, sy);
      ctx.scale(-1, 1);
      ctx.drawImage(sprite, 0, 0);
      ctx.restore();
    } else {
      ctx.drawImage(sprite, sx, sy);
    }
  }
}

class Koopa extends Enemy {
  constructor(x, y) {
    super(x, y, 13, 22);
    this.vx = -0.45;
    this.facing = -1;
    this.isShell = false;
    this.shellMoving = false;
    this.shellTimer = 0;
    this.kickCooldown = 0;
    this.frame = 0;
    this.animTimer = 0;
  }

  kick(direction, game) {
    this.isShell = true;
    this.shellMoving = true;
    this.shellTimer = 0;
    this.kickCooldown = 10;
    this.vx = direction * 3.4;
    this.facing = direction;
    game.audio.sfx('kick');
    game.addScore(200, this.cx, this.y);
  }

  toShell(game) {
    if (this.isShell) return;
    const bottom = this.bottom;
    this.isShell = true;
    this.shellMoving = false;
    this.shellTimer = 0;
    this.w = 13;
    this.h = 13;
    this.y = bottom - this.h;
    this.vx = 0;
    game.audio.sfx('stomp');
    game.addScore(100, this.cx, this.y);
  }

  wakeUp() {
    this.isShell = false;
    this.shellMoving = false;
    this.w = 13;
    this.h = 22;
    this.y -= 9;
    this.vx = this.facing * 0.45;
  }

  onStomp(game) {
    if (!this.isShell) {
      this.toShell(game);
    } else if (this.shellMoving) {
      this.shellMoving = false;
      this.vx = 0;
      this.shellTimer = 0;
      game.audio.sfx('stomp');
    } else {
      this.kick(game.player.facing || 1, game);
    }
  }

  onTouch(game) {
    if (this.kickCooldown > 0) return;
    if (this.isShell && !this.shellMoving) {
      const direction = game.player.cx < this.cx ? 1 : -1;
      this.kick(direction, game);
      return;
    }
    super.onTouch(game);
  }

  update(game) {
    if (this.isShell && !this.shellMoving) {
      this.shellTimer++;
      if (this.shellTimer > 420) this.wakeUp();
      this.vy = Math.min(this.vy + 0.4, PHYS.maxFall);
      moveWithTiles(this, game.level, game);
      this.updateFallOff(game);
      return;
    }

    this.vy = Math.min(this.vy + 0.4, PHYS.maxFall);
    moveWithTiles(this, game.level, game);
    if (this.hitWall) {
      this.vx = -this.vx;
      this.facing = signOf(this.vx) || this.facing;
    }
    if (!this.isShell) {
      this.animTimer++;
      this.frame = Math.floor(this.animTimer / 12) % 2;
    }
    this.updateFallOff(game);
  }

  draw(ctx, camX) {
    if (this.isShell) {
      const sx = Math.round(this.x - camX) - 2;
      const sy = this.y + this.h - 16;
      ctx.drawImage(Sprites.shell, sx, sy);
      if (this.shellMoving) {
        ctx.globalAlpha = 0.35;
        ctx.drawImage(Sprites.shell, sx - 4, sy);
        ctx.globalAlpha = 1;
      }
      return;
    }
    const sx = Math.round(this.x - camX) - 2;
    const sy = Math.round(this.y);
    ctx.save();
    if (this.facing > 0) {
      ctx.translate(sx + 16, sy);
      ctx.scale(-1, 1);
      ctx.drawImage(Sprites.koopa[this.frame], 0, 0);
    } else {
      ctx.drawImage(Sprites.koopa[this.frame], sx, sy);
    }
    ctx.restore();
  }
}

class Piranha extends Enemy {
  constructor(tileX, pipeTopRow) {
    super(tileX * TILE_SIZE + 2, pipeTopRow * TILE_SIZE, 12, 24);
    this.baseY = pipeTopRow * TILE_SIZE;
    this.state = 'wait';
    this.timer = 60;
    this.stompable = false;
    this.frame = 0;
    this.animTimer = 0;
  }

  update(game) {
    this.animTimer++;
    this.frame = Math.floor(this.animTimer / 18) % 2;
    const playerNear = Math.abs(game.player.cx - this.cx) < 44;
    if (this.state === 'wait') {
      this.timer--;
      if (this.timer <= 0 && !playerNear) this.state = 'rise';
    } else if (this.state === 'rise') {
      this.y -= 0.55;
      if (this.y <= this.baseY - 21) { this.y = this.baseY - 21; this.state = 'out'; this.timer = 95; }
    } else if (this.state === 'out') {
      this.timer--;
      if (this.timer <= 0) this.state = 'lower';
    } else if (this.state === 'lower') {
      this.y += 0.55;
      if (this.y >= this.baseY) { this.y = this.baseY; this.state = 'wait'; this.timer = 55; }
    }
    this.harmful = this.y < this.baseY - 8;
  }

  draw(ctx, camX) {
    const sx = Math.round(this.x - camX) - 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, VIEW_W, this.baseY);
    ctx.clip();
    ctx.drawImage(Sprites.piranha[this.frame], sx, Math.round(this.y));
    ctx.restore();
  }
}

/* ------------------------------------------------------------------- items */

class Mushroom extends Entity {
  constructor(x, y, blockTop) {
    super(x, y, 14, 14);
    this.vx = 0.9;
    this.state = 'emerge';
    this.emergeFrom = blockTop;
    this.emergeTarget = blockTop - 16;
    this.facing = 1;
  }

  update(game) {
    if (this.state === 'emerge') {
      this.y -= 0.8;
      if (this.y <= this.emergeTarget) {
        this.y = this.emergeTarget;
        this.state = 'walk';
      }
      return;
    }
    this.vy = Math.min(this.vy + 0.4, PHYS.maxFall);
    moveWithTiles(this, game.level, game);
    if (this.hitWall) this.vx = -this.vx;
    if (this.y > game.level.pixelH + 48) this.remove = true;
  }

  collect(game) {
    this.remove = true;
    game.player.grow(game);
    for (let i = 0; i < 10; i++) {
      game.addParticle(this.cx, this.y + 6, {
        vx: (Math.random() - 0.5) * 3,
        vy: -Math.random() * 2,
        color: i % 2 ? '#fff8f0' : '#e02b20',
        life: 24, size: 2, gravity: 0.12,
      });
    }
  }

  draw(ctx, camX) {
    ctx.save();
    if (this.state === 'emerge') {
      ctx.beginPath();
      ctx.rect(0, 0, VIEW_W, this.emergeFrom);
      ctx.clip();
    }
    ctx.drawImage(Sprites.mushroom, Math.round(this.x - camX) - 1, Math.round(this.y) - 2);
    ctx.restore();
  }
}

class CoinPop extends Entity {
  constructor(x, y) {
    super(x, y, 8, 12);
    this.vy = -6;
    this.life = 40;
    this.frame = 0;
  }

  update() {
    this.vy += 0.42;
    this.y += this.vy;
    this.life--;
    this.frame = Math.floor(this.life / 3) % 4;
    if (this.life <= 0) this.remove = true;
  }

  draw(ctx, camX) {
    ctx.drawImage(Sprites.coin[this.frame], Math.round(this.x - camX) - 4, Math.round(this.y) - 2);
  }
}

/* --------------------------------------------------------------- particles */

class Particle extends Entity {
  constructor(x, y, options = {}) {
    super(x, y, 2, 2);
    this.vx = options.vx || 0;
    this.vy = options.vy || 0;
    this.color = options.color || '#ffffff';
    this.life = options.life || 30;
    this.maxLife = this.life;
    this.size = options.size || 2;
    this.gravity = options.gravity === undefined ? 0.2 : options.gravity;
    this.drag = options.drag || 1;
  }

  update() {
    this.vy += this.gravity;
    this.vx *= this.drag;
    this.x += this.vx;
    this.y += this.vy;
    this.life--;
    if (this.life <= 0) this.remove = true;
  }

  draw(ctx, camX) {
    ctx.globalAlpha = Math.max(0, this.life / this.maxLife);
    ctx.fillStyle = this.color;
    ctx.fillRect(Math.round(this.x - camX), Math.round(this.y), this.size, this.size);
    ctx.globalAlpha = 1;
  }
}

class PopUp extends Entity {
  constructor(text, x, y) {
    super(x, y, 1, 1);
    this.text = String(text);
    this.life = 48;
  }

  update() {
    this.y -= 0.6;
    this.life--;
    if (this.life <= 0) this.remove = true;
  }

  draw(ctx, camX) {
    ctx.globalAlpha = clamp(this.life / 20, 0, 1);
    drawText(ctx, this.text, Math.round(this.x - camX), Math.round(this.y), { align: 'center', color: '#fff8f0' });
    ctx.globalAlpha = 1;
  }
}

class Debris extends Entity {
  constructor(x, y, vx, vy, color) {
    super(x, y, 5, 5);
    this.vx = vx;
    this.vy = vy;
    this.color = color;
    this.angle = Math.random() * Math.PI;
    this.spin = (Math.random() - 0.5) * 0.4;
    this.life = 90;
  }

  update(game) {
    this.vy += 0.35;
    this.x += this.vx;
    this.y += this.vy;
    this.angle += this.spin;
    this.life--;
    if (this.life <= 0 || this.y > game.level.pixelH + 40) this.remove = true;
  }

  draw(ctx, camX) {
    ctx.save();
    ctx.translate(Math.round(this.x - camX + 2.5), Math.round(this.y + 2.5));
    ctx.rotate(this.angle);
    ctx.fillStyle = this.color;
    ctx.fillRect(-2, -2, 5, 5);
    ctx.fillStyle = 'rgba(0,0,0,0.25)';
    ctx.fillRect(-2, 1, 5, 2);
    ctx.restore();
  }
}
