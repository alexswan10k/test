'use strict';

/* Game orchestration: fixed-step loop, states, scoring, collisions. */

const START_LIVES = 3;
const LEVEL_TIME = 300;
const TIME_RATE = 1 / 24;

class Game {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;

    this.input = new Input();
    this.audio = new AudioEngine();
    this.renderer = new Renderer(this);

    this.state = 'title';
    this.frame = 0;
    this.paused = false;
    this.score = 0;
    this.coins = 0;
    this.lives = START_LIVES;
    this.time = LEVEL_TIME;
    this.bonus = 0;
    this.timeBonus = 0;
    this.timeLeftToAward = 0;
    try {
      this.best = Number(localStorage.getItem('snes-mario-best') || 0) || 0;
    } catch (error) {
      this.best = 0;
    }
    this.clearTimer = 0;
    this.clearPhase = 'slide';
    this.deathTimer = 0;
    this.flagY = 0;
    this.entities = [];
    this.particles = [];
    this.popups = [];

    this.input.onFirstInput = () => this.audio.unlock();

    this.loadLevel();

    this.lastTime = 0;
    this.accumulator = 0;
    this.loop = this.loop.bind(this);
    requestAnimationFrame(this.loop);
  }

  /* ------------------------------------------------------------- lifecycle */

  loadLevel() {
    this.level = Level.create();
    this.camera = new Camera();
    this.entities = [];
    this.particles = [];
    this.popups = [];
    this.time = LEVEL_TIME;
    this.bonus = 0;
    this.timeBonus = 0;
    this.timeLeftToAward = 0;
    this.clearTimer = 0;
    this.clearPhase = 'slide';
    this.deathTimer = 0;
    this.paused = false;
    this.flagY = 3 * TILE_SIZE;

    const spawn = this.level.spawns.find((item) => item.type === 'player');
    this.player = new Player(spawn.x * TILE_SIZE, spawn.row * TILE_SIZE - 14);
    this.player.dead = false;

    for (const item of this.level.spawns) {
      if (item.type === 'goomba') {
        this.entities.push(new Goomba(item.x * TILE_SIZE + 1, item.row * TILE_SIZE - 14));
      } else if (item.type === 'koopa') {
        this.entities.push(new Koopa(item.x * TILE_SIZE + 1, item.row * TILE_SIZE - 22));
      } else if (item.type === 'piranha') {
        this.entities.push(new Piranha(item.x, item.row));
      }
    }
    this.camera.snap(this.player, this.level);
  }

  startGame() {
    this.score = 0;
    this.coins = 0;
    this.lives = START_LIVES;
    this.loadLevel();
    this.state = 'play';
    this.audio.startMusic();
  }

  toTitle() {
    this.state = 'title';
    this.score = 0;
    this.coins = 0;
    this.lives = START_LIVES;
    this.audio.stopMusic();
    this.loadLevel();
  }

  saveBest() {
    if (this.score > this.best) {
      this.best = this.score;
      try { localStorage.setItem('snes-mario-best', String(this.best)); } catch (error) { /* private mode */ }
    }
  }

  /* ------------------------------------------------------------------ loop */

  loop(timestamp) {
    if (!this.lastTime) this.lastTime = timestamp;
    let delta = (timestamp - this.lastTime) / 1000;
    this.lastTime = timestamp;
    if (delta > 0.25) delta = 0.25;
    this.accumulator += delta;

    let steps = 0;
    while (this.accumulator >= STEP && steps < 6) {
      this.update();
      this.accumulator -= STEP;
      steps++;
    }
    if (steps === 6) this.accumulator = 0;

    this.renderer.draw();
    requestAnimationFrame(this.loop);
  }

  update() {
    this.frame++;
    this.input.poll();

    if (this.input.wasPressed('mute')) this.audio.toggleMute();

    switch (this.state) {
      case 'title':
        if (this.input.wasPressed('start') || this.input.wasPressed('jump')) this.startGame();
        break;
      case 'play':
        if (this.input.wasPressed('pause')) {
          this.paused = !this.paused;
          this.audio.sfx('pause');
        }
        if (this.input.wasPressed('reset')) {
          this.loadLevel();
          this.state = 'play';
          break;
        }
        if (!this.paused) this.updatePlay();
        break;
      case 'dying':
        this.updateDying();
        break;
      case 'clear':
        this.updateClear();
        break;
      case 'gameover':
        if (this.input.wasPressed('start') || this.input.wasPressed('jump')) this.toTitle();
        break;
    }

    this.input.endStep();
  }

  updatePlay() {
    this.time -= TIME_RATE;
    if (this.time <= 0) {
      this.time = 0;
      this.killPlayer();
      return;
    }

    this.player.update(this);
    if (this.state !== 'play') return;

    for (const entity of this.entities) entity.update(this);
    this.entities = this.entities.filter((entity) => !entity.remove);

    this.handleCollisions();
    this.collectCoinTiles();
    this.level.update();
    this.camera.update(this.player, this.level);
    this.updateEffects();
    this.checkFlag();
  }

  updateDying() {
    this.deathTimer++;
    const player = this.player;
    player.vy = Math.min(player.vy + 0.4, 10);
    player.y += player.vy;
    this.updateEffects();

    if (this.deathTimer > 126) {
      if (this.lives > 0) {
        this.loadLevel();
        this.state = 'play';
        this.audio.startMusic();
      } else {
        this.saveBest();
        this.state = 'gameover';
      }
    }
  }

  updateClear() {
    this.clearTimer++;
    const player = this.player;
    const groundY = 12 * TILE_SIZE;

    if (this.clearPhase === 'slide') {
      player.y = Math.min(player.y + 2.2, groundY - player.h);
      player.animPose = 'jump';
      this.flagY = Math.min(this.flagY + 1.6, 10 * TILE_SIZE + 4);
      if (player.y >= groundY - player.h && this.flagY >= 10 * TILE_SIZE + 4) {
        this.clearPhase = 'pause';
        this.clearTimer = 0;
      }
      return;
    }

    if (this.clearPhase === 'pause') {
      if (this.clearTimer > 26) {
        this.clearPhase = 'walk';
        this.clearTimer = 0;
        player.facing = 1;
      }
      return;
    }

    if (this.clearPhase === 'walk') {
      player.x += 1.5;
      player.anim += 1.5 * 0.1;
      player.animPose = ['run0', 'run1', 'run2'][Math.floor(player.anim) % 3];
      this.camera.update(player, this.level);
      if (this.clearTimer > 96) {
        this.clearPhase = 'tally';
        this.clearTimer = 0;
        this.timeBonus = Math.ceil(this.time) * 10;
        this.timeLeftToAward = this.timeBonus;
        this.audio.sfx('clear');
      }
      return;
    }

    // tally
    this.clearTimer++;
    if (this.timeLeftToAward > 0) {
      const slice = Math.min(400, this.timeLeftToAward);
      this.timeLeftToAward -= slice;
      this.bonus += slice;
      this.score += slice;
      if (this.timeLeftToAward <= 0) this.saveBest();
    }
    this.updateEffects();
    if (this.clearTimer > 40 && this.input.wasPressed('start')) this.toTitle();
  }

  /* ------------------------------------------------------------ transitions */

  killPlayer(fell = false) {
    if (this.state !== 'play') return;
    this.state = 'dying';
    this.deathTimer = 0;
    this.lives--;
    this.audio.stopMusic();
    this.audio.sfx('die');
    const player = this.player;
    player.dead = true;
    player.spinJumping = false;
    player.invincible = 0;
    player.vx = 0;
    player.vy = fell ? 0 : -6.4;
  }

  checkFlag() {
    const player = this.player;
    const poleTop = 3 * TILE_SIZE;
    const groundTop = 12 * TILE_SIZE;
    if (player.x + player.w >= this.level.flagX - 6
      && player.x < this.level.flagX + TILE_SIZE
      && player.bottom > poleTop
      && player.y < groundTop - 2) {
      this.startClear();
    }
  }

  startClear() {
    this.state = 'clear';
    this.clearPhase = 'slide';
    this.clearTimer = 0;
    this.audio.stopMusic();
    this.audio.sfx('flag');
    const player = this.player;
    player.x = this.level.flagX - 1;
    player.vx = 0;
    player.vy = 0;
    player.spinJumping = false;
    player.facing = 1;
    this.flagY = 3 * TILE_SIZE;
  }

  /* -------------------------------------------------------------- gameplay */

  handleCollisions() {
    const player = this.player;

    for (const entity of this.entities) {
      if (entity.remove) continue;

      if (entity instanceof Mushroom) {
        if (entity.state === 'walk' && overlaps(player, entity)) entity.collect(this);
        continue;
      }

      if (!(entity instanceof Enemy)) continue;

      if (entity instanceof Koopa && entity.kickCooldown > 0) entity.kickCooldown--;

      if (!overlaps(player, entity)) continue;

      const fallingOnTop = player.vy > 0.35 && (player.prevBottom === undefined || player.prevBottom <= entity.y + 8);
      if (entity.stompable && (fallingOnTop || player.spinJumping)) {
        entity.onStomp(this);
        player.bounce(this.input.down('jump') ? PHYS.bounceHigh : PHYS.bounce);
        this.addDust(entity.cx, entity.y + 4, 3);
        continue;
      }

      if (!entity.harmful) continue;

      if (player.invincible > 0) {
        if (entity.stompable) entity.defeat(this, 100);
        continue;
      }

      entity.onTouch(this);
    }

    // sliding shells mow down anything in their path
    for (const shell of this.entities) {
      if (!(shell instanceof Koopa) || !shell.shellMoving || shell.remove) continue;
      for (const other of this.entities) {
        if (other === shell || other.remove || !(other instanceof Enemy)) continue;
        if (overlaps(shell, other)) {
          other.defeat(this, 200);
          this.audio.sfx('kick');
        }
      }
    }
  }

  collectCoinTiles() {
    const player = this.player;
    const tx0 = Math.floor(player.x / TILE_SIZE);
    const tx1 = Math.floor((player.x + player.w - 1) / TILE_SIZE);
    const ty0 = Math.floor(player.y / TILE_SIZE);
    const ty1 = Math.floor((player.y + player.h - 1) / TILE_SIZE);

    for (let ty = ty0; ty <= ty1; ty++) {
      for (let tx = tx0; tx <= tx1; tx++) {
        if (this.level.tileAt(tx, ty) === 'c') {
          this.level.setTile(tx, ty, '.');
          this.collectCoin(tx * TILE_SIZE + 8, ty * TILE_SIZE + 8);
          this.addParticle(tx * TILE_SIZE + 8, ty * TILE_SIZE + 8, {
            vx: (Math.random() - 0.5) * 2, vy: -1.5, color: '#ffe98a', life: 18, gravity: 0.05,
          });
        }
      }
    }
  }

  collectCoin(x, y) {
    this.coins++;
    this.score += 200;
    this.audio.sfx('coin');
    if (this.coins >= 100) {
      this.coins = 0;
      this.lives++;
      this.audio.sfx('oneup');
      this.popups.push(new PopUp('1UP', x, y - 8));
    }
    if (this.score > this.best) this.best = this.score;
  }

  hitBlock(tx, ty, player) {
    const tile = this.level.tileAt(tx, ty);
    if (tile === '?' || tile === '!') {
      this.level.setTile(tx, ty, 'u');
      this.level.bump(tx, ty);
      if (tile === '?') {
        this.collectCoin(tx * TILE_SIZE + 8, ty * TILE_SIZE);
        this.entities.push(new CoinPop(tx * TILE_SIZE + 4, ty * TILE_SIZE - 12));
        this.addParticle(tx * TILE_SIZE + 8, ty * TILE_SIZE + 4, {
          vx: 0, vy: -1, color: '#ffe98a', life: 20, gravity: 0.08, size: 2,
        });
      } else {
        this.entities.push(new Mushroom(tx * TILE_SIZE + 1, ty * TILE_SIZE, ty * TILE_SIZE));
        this.audio.sfx('powerup');
      }
      return;
    }

    if (tile === 'b') {
      if (player.big || player.spinJumping) {
        this.level.setTile(tx, ty, '.');
        this.audio.sfx('brick');
        this.score += 50;
        const cx = tx * TILE_SIZE + 8;
        const cy = ty * TILE_SIZE + 8;
        for (let i = 0; i < 6; i++) {
          this.entities.push(new Debris(
            cx - 4 + Math.random() * 8,
            cy - 4 + Math.random() * 8,
            (Math.random() - 0.5) * 3.4,
            -2 - Math.random() * 2.4,
            i % 2 ? PAL.brick : PAL.brickLight,
          ));
        }
      } else {
        this.level.bump(tx, ty);
        this.audio.sfx('bump');
      }
      return;
    }

    if (SOLID_TILES.has(tile)) this.audio.sfx('bump');
  }

  /* ---------------------------------------------------------------- effects */

  addScore(points, x, y) {
    this.score += points;
    if (points >= 100) this.popups.push(new PopUp(points, x, y - 4));
    if (this.score > this.best) this.best = this.score;
  }

  addParticle(x, y, options) {
    this.particles.push(new Particle(x, y, options));
  }

  addDust(x, y, count = 2) {
    for (let i = 0; i < count; i++) {
      this.addParticle(x, y, {
        vx: (Math.random() - 0.5) * 1.8,
        vy: -Math.random() * 1.1,
        color: Math.random() < 0.5 ? '#ffffff' : '#f0e0c8',
        life: 16 + Math.random() * 10,
        size: 2,
        gravity: 0.04,
        drag: 0.92,
      });
    }
  }

  addPoof(x, y) {
    for (let i = 0; i < 7; i++) {
      this.addParticle(x, y, {
        vx: (Math.random() - 0.5) * 2.6,
        vy: (Math.random() - 0.5) * 2.6,
        color: i % 2 ? '#ffffff' : '#cfe8ff',
        life: 20 + Math.random() * 12,
        size: 2,
        gravity: 0,
        drag: 0.9,
      });
    }
  }

  updateEffects() {
    for (const particle of this.particles) particle.update(this);
    this.particles = this.particles.filter((particle) => !particle.remove);
    for (const popup of this.popups) popup.update(this);
    this.popups = this.popups.filter((popup) => !popup.remove);
  }
}
