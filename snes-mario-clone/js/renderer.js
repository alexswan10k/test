'use strict';

/* Draws the world, the HUD and the state overlays. */

class Renderer {
  constructor(game) {
    this.game = game;
    this.ctx = game.ctx;
    this.ctx.imageSmoothingEnabled = false;
    this.sky = null;
    this.background = null;
  }

  buildBackground(level) {
    const rand = seededRandom(20260224);
    const clouds = [];
    for (let i = 0; i < 9; i++) {
      clouds.push({ x: rand() * 760, y: 12 + rand() * 76, scale: 0.7 + rand() * 0.65, drift: rand() * 2 });
    }
    const farHills = [];
    const nearHills = [];
    for (let i = 0; i < 7; i++) {
      farHills.push({ x: rand() * 760, scale: 0.8 + rand() * 0.5 });
      nearHills.push({ x: rand() * 760 + 40, scale: 0.9 + rand() * 0.4, variant: i % 2 });
    }
    this.background = { clouds, farHills, nearHills, period: 760 };

    const gradient = this.ctx.createLinearGradient(0, 0, 0, VIEW_H);
    gradient.addColorStop(0, '#3f8fe8');
    gradient.addColorStop(0.55, '#7cc8f8');
    gradient.addColorStop(1, '#a8d8f6');
    this.sky = gradient;
    this.levelRef = level;
  }

  draw() {
    const { ctx } = this;
    const game = this.game;
    const level = game.level;
    const camX = Math.round(game.camera.x);

    if (!this.background || this.levelRef !== level) this.buildBackground(level);

    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = this.sky;
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);

    this.drawClouds(camX);
    this.drawHills(camX);
    this.drawCastle(camX, level);
    this.drawDecor(camX, level);
    this.drawPits(camX, level);

    this.drawTiles(camX, level);    this.drawFlag(camX, level);

    for (const entity of game.entities) entity.draw(ctx, camX);
    if (game.player) game.player.draw(ctx, camX);
    for (const particle of game.particles) particle.draw(ctx, camX);
    for (const popup of game.popups) popup.draw(ctx, camX);

    this.drawHud();
    this.drawOverlay();
  }

  drawClouds(camX) {
    const { ctx } = this;
    const bg = this.background;
    for (const cloud of bg.clouds) {
      let screenX = cloud.x - camX * 0.18;
      screenX = ((screenX % bg.period) + bg.period) % bg.period;
      if (screenX > VIEW_W + 60) continue;
      ctx.save();
      ctx.globalAlpha = 0.92;
      ctx.translate(screenX - 30, cloud.y);
      ctx.scale(cloud.scale, cloud.scale);
      ctx.drawImage(Sprites.cloud, 0, 0);
      ctx.restore();
    }
  }

  drawHills(camX) {
    const { ctx } = this;
    const bg = this.background;
    // far, hazy ridge
    for (const hill of bg.farHills) {
      let screenX = hill.x - camX * 0.28;
      screenX = ((screenX % bg.period) + bg.period) % bg.period;
      if (screenX > VIEW_W + 120) continue;
      ctx.save();
      ctx.globalAlpha = 0.55;
      ctx.translate(screenX - 52, 192 - 62 * hill.scale);
      ctx.scale(hill.scale, hill.scale);
      ctx.drawImage(Sprites.hill[1], 0, 0);
      ctx.restore();
    }
    // near ridge
    for (const hill of bg.nearHills) {
      let screenX = hill.x - camX * 0.5;
      screenX = ((screenX % bg.period) + bg.period) % bg.period;
      if (screenX > VIEW_W + 140) continue;
      ctx.save();
      ctx.globalAlpha = 0.9;
      ctx.translate(screenX - 52, 192 - 62 * hill.scale);
      ctx.scale(hill.scale, hill.scale);
      ctx.drawImage(Sprites.hill[hill.variant], 0, 0);
      ctx.restore();
    }
  }

  drawCastle(camX, level) {
    const x = level.castleX - camX;
    if (x < -120 || x > VIEW_W + 60) return;
    this.ctx.drawImage(Sprites.castle, Math.round(x), 12 * TILE_SIZE - 104);
  }

  drawDecor(camX, level) {
    for (const item of level.decor) {
      if (item.type !== 'bush') continue;
      const x = item.x - camX;
      if (x < -60 || x > VIEW_W + 60) continue;
      this.ctx.drawImage(Sprites.bush, Math.round(x), item.y);
    }
  }

  drawPits(camX, level) {
    const { ctx } = this;
    const first = Math.max(0, Math.floor(camX / TILE_SIZE) - 1);
    const last = Math.min(level.w - 1, Math.ceil((camX + VIEW_W) / TILE_SIZE) + 1);
    const groundRow = 12;
    const top = groundRow * TILE_SIZE;
    let runStart = null;
    for (let tx = first; tx <= last + 1; tx++) {
      const isPit = tx <= last
        && level.tileAt(tx, groundRow) === '.'
        && level.tileAt(tx, level.h - 1) === '.';
      if (isPit && runStart === null) runStart = tx;
      if (!isPit && runStart !== null) {
        const x0 = runStart * TILE_SIZE - camX;
        const x1 = tx * TILE_SIZE - camX;
        const grad = ctx.createLinearGradient(0, top, 0, VIEW_H);
        grad.addColorStop(0, 'rgba(16,32,64,0.10)');
        grad.addColorStop(0.55, 'rgba(10,20,44,0.34)');
        grad.addColorStop(1, 'rgba(5,10,26,0.62)');
        ctx.fillStyle = grad;
        ctx.fillRect(x0, top, x1 - x0, VIEW_H - top);
        runStart = null;
      }
    }
  }

  drawTiles(camX, level) {
    const { ctx } = this;
    const first = Math.max(0, Math.floor(camX / TILE_SIZE) - 1);
    const last = Math.min(level.w - 1, Math.ceil((camX + VIEW_W) / TILE_SIZE) + 1);
    const coinFrame = Math.floor(this.game.frame / 8) % 4;
    const questionFrame = Math.floor(this.game.frame / 28) % 2;

    for (let ty = 0; ty < level.h; ty++) {
      for (let tx = first; tx <= last; tx++) {
        const tile = level.tileAt(tx, ty);
        if (tile === '.' || tile === ' ') continue;
        const sx = Math.round(tx * TILE_SIZE - camX);
        const sy = ty * TILE_SIZE + level.bumpOffset(tx, ty);

        if (tile === 'c') {
          ctx.drawImage(Sprites.coin[coinFrame], sx, sy);
        } else if (tile === '?') {
          ctx.drawImage(Sprites.tiles[questionFrame ? '?2' : '?'], sx, sy);
        } else if (tile === '!') {
          ctx.drawImage(Sprites.tiles[questionFrame ? '?2' : '?'], sx, sy);
        } else if (tile === 'f') {
          ctx.fillStyle = '#d8d8d8';
          ctx.fillRect(sx + 7, sy, 2, 16);
          ctx.fillStyle = '#8a8a8a';
          ctx.fillRect(sx + 9, sy, 1, 16);
        } else {
          const sprite = Sprites.tiles[tile];
          if (sprite) ctx.drawImage(sprite, sx, sy);
          if (tile === '#' || tile === 'g') {
            if (!level.isSolid(tx - 1, ty)) {
              ctx.fillStyle = 'rgba(60,28,8,0.38)';
              ctx.fillRect(sx, sy, 3, 16);
              ctx.fillStyle = 'rgba(60,28,8,0.22)';
              ctx.fillRect(sx + 3, sy, 3, 16);
            }
            if (!level.isSolid(tx + 1, ty)) {
              ctx.fillStyle = 'rgba(60,28,8,0.38)';
              ctx.fillRect(sx + 13, sy, 3, 16);
              ctx.fillStyle = 'rgba(60,28,8,0.22)';
              ctx.fillRect(sx + 10, sy, 3, 16);
            }
          }
        }
      }
    }
  }

  drawFlag(camX, level) {
    const { ctx } = this;
    const x = level.flagX - camX;
    if (x < -40 || x > VIEW_W + 40) return;
    // base plate
    ctx.fillStyle = '#8a8a8a';
    ctx.fillRect(Math.round(x) - 4, 12 * TILE_SIZE - 6, 24, 6);
    ctx.fillStyle = '#c8c8c8';
    ctx.fillRect(Math.round(x) - 4, 12 * TILE_SIZE - 6, 24, 2);
    ctx.fillStyle = '#5e5e5e';
    ctx.fillRect(Math.round(x) - 4, 12 * TILE_SIZE - 2, 24, 2);

    ctx.drawImage(Sprites.poleTop, Math.round(x) + 4, 3 * TILE_SIZE - 8);
    const flagY = this.game.flagY;
    ctx.drawImage(Sprites.flag, Math.round(x) - 9, Math.round(flagY));
  }

  drawHud() {
    const { ctx } = this;
    const game = this.game;
    const veil = ctx.createLinearGradient(0, 0, 0, 30);
    veil.addColorStop(0, 'rgba(0,0,0,0.35)');
    veil.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, VIEW_W, 30);

    drawText(ctx, 'MARIO', 8, 5, { color: '#fff8f0' });
    drawText(ctx, padNumber(game.score, 6), 8, 15, { color: '#fff8f0' });

    ctx.drawImage(Sprites.coinIcon, 106, 5);
    drawText(ctx, 'x' + padNumber(game.coins, 2), 118, 5, { color: '#ffe98a' });
    ctx.drawImage(Sprites.lifeIcon, 106, 15);
    drawText(ctx, 'x' + padNumber(game.lives, 2), 118, 15, { color: '#fff8f0' });

    drawText(ctx, 'WORLD', 190, 5, { color: '#fff8f0' });
    drawText(ctx, game.level.name, 190, 15, { color: '#fff8f0' });

    drawText(ctx, 'TIME', 268, 5, { color: '#fff8f0' });
    drawText(ctx, padNumber(Math.ceil(game.time), 3), 268, 15,
      { color: game.time < 50 ? '#ff8f8f' : '#fff8f0' });

    drawText(ctx, 'BEST', 336, 5, { color: '#fff8f0' });
    drawText(ctx, padNumber(game.best, 6), 336, 15, { color: '#c9f0ff' });
  }

  centerText(text, y, scale, color, shadow) {
    drawText(this.ctx, text, VIEW_W / 2, y, {
      scale, color, align: 'center', shadow: shadow === undefined ? 'rgba(0,0,0,0.7)' : shadow,
    });
  }

  drawOverlay() {
    const { ctx } = this;
    const game = this.game;

    if (game.state === 'title') {
      ctx.fillStyle = 'rgba(8,18,38,0.55)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);

      this.centerText('SUPER', 46, 2, '#ffe98a');
      this.centerText('MARIO', 64, 4, '#ffffff');
      this.centerText('WORLD', 104, 3, '#e02b20');
      drawText(ctx, 'FAN-MADE / ORIGINAL PIXELS', VIEW_W / 2, 128,
        { scale: 1, align: 'center', color: '#bfe8ff' });

      if (Math.floor(game.frame / 36) % 2 === 0) {
        this.centerText('PRESS ENTER OR JUMP', 172, 1, '#ffffff');
      }
      drawText(ctx, 'ARROWS MOVE   Z JUMP   X RUN   C SPIN', VIEW_W / 2, 200,
        { scale: 1, align: 'center', color: '#d8ecff' });
      drawText(ctx, 'ENTER PAUSE   M MUTE', VIEW_W / 2, 214,
        { scale: 1, align: 'center', color: '#9fc6e8' });
      return;
    }

    if (game.paused) {
      ctx.fillStyle = 'rgba(8,18,38,0.55)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      this.centerText('PAUSED', 104, 3, '#ffffff');
      this.centerText('PRESS ENTER TO RESUME', 146, 1, '#bfe8ff');
      return;
    }

    if (game.state === 'clear') {
      if (game.clearPhase !== 'tally') return;
      ctx.fillStyle = 'rgba(8,18,38,0.45)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      this.centerText('COURSE CLEAR', 62, 3, '#ffe98a');
      this.centerText(`TIME BONUS  ${padNumber(game.bonus, 5)}`, 112, 1, '#ffffff');
      this.centerText(`SCORE  ${padNumber(game.score, 6)}`, 128, 1, '#ffffff');
      if (game.clearTimer > 150) {
        this.centerText('PRESS ENTER', 202, 1, '#bfe8ff');
      }
      return;
    }

    if (game.state === 'gameover') {
      ctx.fillStyle = 'rgba(8,18,38,0.7)';
      ctx.fillRect(0, 0, VIEW_W, VIEW_H);
      this.centerText('GAME OVER', 100, 4, '#ffffff');
      this.centerText(`SCORE ${padNumber(game.score, 6)}`, 146, 1, '#ffe98a');
      if (Math.floor(game.frame / 36) % 2 === 0) {
        this.centerText('PRESS ENTER TO TRY AGAIN', 178, 1, '#bfe8ff');
      }
    }
  }
}
