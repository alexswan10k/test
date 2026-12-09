'use strict';

/* Every sprite is drawn procedurally at 1x into an offscreen canvas, then blitted. */

const PAL = {
  cap: '#e02b20', capDark: '#9e120c', capLight: '#ff7a62',
  skin: '#ffc08a', skinDark: '#d98a55',
  hair: '#5b2a11', hairDark: '#3a1908',
  shirt: '#e02b20', shirtDark: '#9e120c',
  overall: '#2b52d8', overallDark: '#17318f', overallLight: '#5a7df0',
  shoe: '#4a2409', shoeLight: '#7a4a18',
  glove: '#fff7ea',
  eye: '#151515',
  gold: '#f8c81c', goldDark: '#a87400', goldLight: '#ffe98a',
  green: '#39a93a', greenDark: '#1d6b23', greenLight: '#8ce88a',
  dirt: '#b26a35', dirtDark: '#8a4a1e', dirtLight: '#d18f55',
  brick: '#c26a2e', brickDark: '#7d3c12', brickLight: '#e59a58',
  brown: '#9a6224', brownDark: '#6a3d12', brownLight: '#c9924a',
  gray: '#9b9b9b', grayDark: '#5e5e5e', grayLight: '#d8d8d8',
  white: '#fff8f0', black: '#101010',
  pipe: '#2fa83a', pipeDark: '#176b22', pipeLight: '#8fe88a',
};

function makeCanvas(w, h) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  return canvas;
}

function px(ctx, x, y, w, h, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, w, h);
}

const Sprites = {
  ready: false,

  init() {
    if (this.ready) return;
    this.tiles = {
      '#': this.dirtTile(),
      g: this.grassTile(),
      X: this.stoneTile(),
      b: this.brickTile(),
      '?': this.questionTile(PAL.gold),
      '?2': this.questionTile('#ffdf4a'),
      u: this.usedTile(),
      '=': this.platformTile(),
      T: this.pipeTile('topL'),
      Y: this.pipeTile('topR'),
      P: this.pipeTile('bodyL'),
      Q: this.pipeTile('bodyR'),
    };
    this.player = {
      small: this.playerSet(false),
      big: this.playerSet(true),
    };
    this.goomba = [this.goombaSprite(0), this.goombaSprite(1)];
    this.goombaFlat = this.goombaFlatSprite();
    this.koopa = [this.koopaSprite(0), this.koopaSprite(1)];
    this.shell = this.shellSprite();
    this.mushroom = this.mushroomSprite();
    this.piranha = [this.piranhaSprite(0), this.piranhaSprite(1)];
    this.coin = [8, 6, 3, 6].map((width) => this.coinSprite(width));
    this.coinIcon = this.coinSprite(5, true);
    this.lifeIcon = this.lifeIconSprite();
    this.cloud = this.cloudSprite();
    this.hill = [this.hillSprite(0), this.hillSprite(1)];
    this.bush = this.bushSprite();
    this.castle = this.castleSprite();
    this.flag = this.flagSprite();
    this.poleTop = this.poleTopSprite();
    this.ready = true;
  },

  /* ---------- tiles ---------- */

  dirtTile() {
    const c = makeCanvas(16, 16);
    const g = c.getContext('2d');
    px(g, 0, 0, 16, 16, PAL.dirt);
    const dots = [[3, 3], [10, 6], [6, 12]];
    for (const [x, y] of dots) px(g, x, y, 2, 2, PAL.dirtDark);
    px(g, 0, 15, 16, 1, PAL.dirtDark);
    px(g, 2, 1, 3, 1, PAL.dirtLight);
    return c;
  },

  grassTile() {
    const c = makeCanvas(16, 16);
    const g = c.getContext('2d');
    px(g, 0, 0, 16, 16, PAL.dirt);
    const dots = [[3, 10], [10, 13]];
    for (const [x, y] of dots) px(g, x, y, 2, 2, PAL.dirtDark);
    px(g, 0, 6, 16, 10, PAL.dirt);
    px(g, 0, 0, 16, 6, PAL.green);
    px(g, 0, 0, 16, 2, PAL.greenLight);
    px(g, 0, 5, 16, 1, PAL.greenDark);
    for (let x = 0; x < 16; x += 5) px(g, x + 2, 6, 2, 2, PAL.greenDark);
    return c;
  },

  stoneTile() {
    const c = makeCanvas(16, 16);
    const g = c.getContext('2d');
    px(g, 0, 0, 16, 16, PAL.gray);
    px(g, 0, 0, 16, 2, PAL.grayLight);
    px(g, 0, 0, 2, 16, PAL.grayLight);
    px(g, 0, 14, 16, 2, PAL.grayDark);
    px(g, 14, 0, 2, 16, PAL.grayDark);
    px(g, 4, 4, 8, 8, '#8a8a8a');
    px(g, 4, 4, 8, 1, PAL.grayLight);
    px(g, 4, 11, 8, 1, PAL.grayDark);
    px(g, 7, 2, 2, 2, PAL.grayDark);
    px(g, 7, 12, 2, 2, PAL.grayLight);
    return c;
  },

  brickTile() {
    const c = makeCanvas(16, 16);
    const g = c.getContext('2d');
    px(g, 0, 0, 16, 16, PAL.brick);
    for (let row = 0; row < 4; row++) {
      const y = row * 4;
      px(g, 0, y + 3, 16, 1, PAL.brickDark);
      const offset = row % 2 === 0 ? 4 : 0;
      px(g, offset, y, 1, 3, PAL.brickDark);
      px(g, (offset + 8) % 16, y, 1, 3, PAL.brickDark);
      px(g, 0, y, 16, 1, PAL.brickLight);
    }
    px(g, 0, 0, 1, 16, PAL.brickLight);
    px(g, 15, 0, 1, 16, PAL.brickDark);
    return c;
  },

  questionTile(base) {
    const c = makeCanvas(16, 16);
    const g = c.getContext('2d');
    px(g, 0, 0, 16, 16, base);
    px(g, 0, 0, 16, 1, '#fff6c0');
    px(g, 0, 0, 1, 16, '#fff6c0');
    px(g, 0, 15, 16, 1, PAL.goldDark);
    px(g, 15, 0, 1, 16, PAL.goldDark);
    px(g, 1, 1, 2, 2, PAL.goldDark);
    px(g, 13, 1, 2, 2, PAL.goldDark);
    px(g, 1, 13, 2, 2, PAL.goldDark);
    px(g, 13, 13, 2, 2, PAL.goldDark);
    px(g, 7, 14, 2, 1, PAL.goldDark);
    drawGlyph(g, '?', 5, 4, 1, '#6b3c00');
    return c;
  },

  usedTile() {
    const c = makeCanvas(16, 16);
    const g = c.getContext('2d');
    px(g, 0, 0, 16, 16, '#a87038');
    px(g, 0, 0, 16, 1, '#c9924a');
    px(g, 0, 0, 1, 16, '#c9924a');
    px(g, 0, 15, 16, 1, '#6a3d12');
    px(g, 15, 0, 1, 16, '#6a3d12');
    px(g, 3, 3, 2, 2, '#6a3d12');
    px(g, 11, 3, 2, 2, '#6a3d12');
    px(g, 3, 11, 2, 2, '#6a3d12');
    px(g, 11, 11, 2, 2, '#6a3d12');
    return c;
  },

  platformTile() {
    const c = makeCanvas(16, 16);
    const g = c.getContext('2d');
    px(g, 0, 0, 16, 16, PAL.brown);
    px(g, 0, 0, 16, 3, PAL.brownLight);
    px(g, 0, 0, 16, 1, '#e8b873');
    px(g, 0, 3, 16, 1, PAL.brownDark);
    px(g, 0, 8, 16, 1, PAL.brownDark);
    px(g, 0, 15, 16, 1, PAL.brownDark);
    px(g, 7, 4, 1, 4, PAL.brownDark);
    px(g, 7, 9, 1, 6, PAL.brownDark);
    px(g, 2, 5, 1, 1, PAL.brownLight);
    px(g, 12, 11, 1, 1, PAL.brownLight);
    px(g, 0, 0, 1, 16, PAL.brownDark);
    px(g, 15, 0, 1, 16, PAL.brownDark);
    return c;
  },

  pipeTile(kind) {
    const c = makeCanvas(16, 16);
    const g = c.getContext('2d');
    const left = kind === 'topL' || kind === 'bodyL';

    if (kind === 'topL' || kind === 'topR') {
      // body below the rim, inset two pixels on the outer edge
      const bodyX = left ? 2 : 0;
      px(g, bodyX, 6, 14, 10, PAL.pipe);
      px(g, bodyX, 6, 14, 3, '#1b7626');
      if (left) {
        px(g, 0, 6, 2, 10, PAL.pipeDark);
        px(g, 2, 6, 3, 10, '#7fdc79');
      } else {
        px(g, 14, 6, 2, 10, PAL.pipeDark);
        px(g, 11, 6, 3, 10, '#25922f');
      }
      // rim
      px(g, 0, 0, 16, 6, '#43c94f');
      px(g, 0, 0, 16, 2, '#b8f7b0');
      px(g, 0, 5, 16, 1, '#12561a');
      if (left) px(g, 0, 0, 2, 6, PAL.pipeDark);
      else px(g, 14, 0, 2, 6, PAL.pipeDark);
    } else {
      px(g, 0, 0, 16, 16, PAL.pipe);
      px(g, 0, 4, 16, 1, '#2b9c35');
      px(g, 0, 11, 16, 1, '#2b9c35');
      if (left) {
        px(g, 0, 0, 2, 16, PAL.pipeDark);
        px(g, 2, 0, 3, 16, '#7fdc79');
      } else {
        px(g, 14, 0, 2, 16, PAL.pipeDark);
        px(g, 11, 0, 3, 16, '#25922f');
      }
    }
    return c;
  },

  /* ---------- player ---------- */

  playerSet(big) {
    const poses = ['idle', 'run0', 'run1', 'run2', 'jump', 'skid', 'dead'];
    const set = {};
    for (const pose of poses) set[pose] = this.playerSprite(big, pose);
    return set;
  },

  playerSprite(big, pose) {
    const height = big ? 26 : 16;
    const c = makeCanvas(16, height);
    const g = c.getContext('2d');
    const base = big ? 0 : 0;

    if (big) {
      // head
      px(g, 5, 0, 7, 3, PAL.cap);
      px(g, 4, 1, 2, 2, PAL.cap);
      px(g, 6, 0, 4, 1, PAL.capLight);
      px(g, 2, 3, 11, 2, PAL.cap);
      px(g, 2, 4, 11, 1, PAL.capDark);
      px(g, 5, 5, 7, 5, PAL.skin);
      px(g, 4, 4, 2, 6, PAL.hair);
      px(g, 4, 10, 2, 1, PAL.skinDark);
      px(g, 6, 10, 6, 1, PAL.skin);
      px(g, 9, 5, 1, 3, PAL.eye);
      px(g, 9, 4, 2, 1, PAL.hair);
      px(g, 11, 6, 2, 3, PAL.skin);
      px(g, 12, 6, 1, 2, PAL.skinDark);
      px(g, 6, 8, 6, 2, PAL.hair);
      px(g, 12, 8, 1, 2, PAL.hair);
      // neck + shirt
      px(g, 5, 11, 6, 1, PAL.skinDark);
      px(g, 4, 11, 8, 3, PAL.shirt);
      px(g, 3, 12, 2, 4, PAL.shirt);
      px(g, 12, 12, 2, 4, PAL.shirt);
      // overalls
      px(g, 5, 13, 6, 5, PAL.overall);
      px(g, 5, 11, 1, 2, PAL.overall);
      px(g, 10, 11, 1, 2, PAL.overall);
      px(g, 5, 14, 1, 1, PAL.gold);
      px(g, 10, 14, 1, 1, PAL.gold);
      px(g, 4, 17, 8, 1, PAL.overallDark);
      px(g, 5, 17, 6, 1, PAL.overall);

      const shoeFront = (x, y) => {
        px(g, x, y, 5, 2, PAL.shoe);
        px(g, x, y + 2, 5, 1, PAL.shoeLight);
        px(g, x + 3, y + 1, 2, 1, PAL.shoe);
      };
      const shoeBack = (x, y) => {
        px(g, x, y, 4, 2, PAL.shoe);
        px(g, x, y + 2, 4, 1, PAL.shoeLight);
      };

      if (pose === 'jump') {
        px(g, 4, 17, 3, 5, PAL.overall);
        px(g, 9, 17, 3, 4, PAL.overall);
        shoeBack(1, 21);
        shoeFront(9, 21);
        px(g, 2, 15, 2, 4, PAL.shirt);
        px(g, 1, 18, 2, 2, PAL.glove);
        px(g, 12, 10, 2, 4, PAL.shirt);
        px(g, 12, 8, 3, 2, PAL.skin);
      } else if (pose === 'skid') {
        px(g, 5, 17, 3, 5, PAL.overall);
        px(g, 9, 17, 3, 4, PAL.overall);
        shoeBack(2, 22);
        shoeFront(9, 22);
        px(g, 13, 11, 2, 3, PAL.shirt);
        px(g, 13, 13, 2, 2, PAL.glove);
        px(g, 2, 12, 2, 4, PAL.shirt);
        px(g, 1, 15, 2, 2, PAL.glove);
      } else if (pose === 'dead') {
        px(g, 4, 17, 3, 4, PAL.overall);
        px(g, 9, 17, 3, 4, PAL.overall);
        shoeBack(2, 20);
        shoeFront(9, 20);
        px(g, 2, 10, 2, 5, PAL.shirt);
        px(g, 13, 10, 2, 5, PAL.shirt);
        px(g, 1, 8, 2, 2, PAL.glove);
        px(g, 14, 8, 2, 2, PAL.glove);
      } else if (pose === 'run0') {
        px(g, 8, 17, 3, 4, PAL.overall);
        shoeFront(10, 21);
        px(g, 4, 17, 3, 4, PAL.overall);
        shoeBack(1, 22);
        px(g, 2, 12, 2, 4, PAL.shirt);
        px(g, 1, 15, 2, 2, PAL.glove);
        px(g, 13, 11, 2, 3, PAL.shirt);
        px(g, 13, 13, 2, 2, PAL.glove);
      } else if (pose === 'run1') {
        px(g, 5, 17, 3, 5, PAL.overall);
        px(g, 9, 17, 3, 4, PAL.overall);
        shoeBack(4, 23);
        shoeFront(9, 23);
        px(g, 3, 12, 2, 3, PAL.shirt);
        px(g, 2, 14, 2, 2, PAL.glove);
        px(g, 12, 12, 2, 3, PAL.shirt);
        px(g, 12, 14, 2, 2, PAL.glove);
      } else if (pose === 'run2') {
        px(g, 5, 17, 3, 4, PAL.overall);
        shoeBack(2, 21);
        px(g, 9, 17, 3, 4, PAL.overall);
        shoeFront(9, 22);
        px(g, 2, 11, 2, 3, PAL.shirt);
        px(g, 1, 13, 2, 2, PAL.glove);
        px(g, 13, 12, 2, 4, PAL.shirt);
        px(g, 13, 15, 2, 2, PAL.glove);
      } else {
        // idle
        px(g, 5, 17, 3, 6, PAL.overall);
        px(g, 9, 17, 3, 6, PAL.overall);
        shoeBack(3, 23);
        shoeFront(9, 23);
        px(g, 3, 12, 2, 4, PAL.shirt);
        px(g, 3, 16, 2, 2, PAL.glove);
        px(g, 12, 12, 2, 4, PAL.shirt);
        px(g, 12, 16, 2, 2, PAL.glove);
      }
      px(g, 11, 3, 2, 1, PAL.cap);
    } else {
      // small player, 16x16
      px(g, 5, 0, 7, 2, PAL.cap);
      px(g, 4, 1, 1, 1, PAL.cap);
      px(g, 6, 0, 4, 1, PAL.capLight);
      px(g, 3, 2, 10, 2, PAL.cap);
      px(g, 3, 3, 10, 1, PAL.capDark);
      px(g, 5, 4, 7, 4, PAL.skin);
      px(g, 4, 3, 1, 5, PAL.hair);
      px(g, 5, 4, 1, 2, PAL.hair);
      px(g, 9, 4, 1, 2, PAL.eye);
      px(g, 11, 5, 2, 2, PAL.skin);
      px(g, 12, 5, 1, 1, PAL.skinDark);
      px(g, 6, 6, 6, 1, PAL.hair);
      px(g, 12, 6, 1, 1, PAL.hair);
      px(g, 5, 8, 6, 1, PAL.shirt);
      px(g, 4, 8, 7, 2, PAL.shirt);
      px(g, 5, 9, 6, 3, PAL.overall);
      px(g, 4, 10, 8, 1, PAL.overallDark);
      px(g, 5, 10, 1, 1, PAL.gold);
      px(g, 10, 10, 1, 1, PAL.gold);

      if (pose === 'jump') {
        px(g, 3, 9, 2, 3, PAL.shirt);
        px(g, 2, 11, 2, 2, PAL.glove);
        px(g, 12, 8, 2, 3, PAL.shirt);
        px(g, 12, 6, 2, 2, PAL.skin);
        px(g, 5, 12, 2, 2, PAL.overall);
        px(g, 9, 12, 3, 2, PAL.overall);
        px(g, 2, 13, 4, 2, PAL.shoe);
        px(g, 9, 13, 5, 2, PAL.shoe);
      } else if (pose === 'skid') {
        px(g, 13, 8, 2, 3, PAL.shirt);
        px(g, 13, 10, 2, 2, PAL.glove);
        px(g, 2, 9, 2, 3, PAL.shirt);
        px(g, 1, 11, 2, 2, PAL.glove);
        px(g, 5, 12, 2, 3, PAL.overall);
        px(g, 9, 12, 2, 2, PAL.overall);
        px(g, 3, 14, 4, 2, PAL.shoe);
        px(g, 9, 14, 5, 2, PAL.shoe);
      } else if (pose === 'dead') {
        px(g, 2, 8, 2, 4, PAL.shirt);
        px(g, 12, 8, 2, 4, PAL.shirt);
        px(g, 1, 6, 2, 2, PAL.glove);
        px(g, 13, 6, 2, 2, PAL.glove);
        px(g, 4, 12, 3, 2, PAL.overall);
        px(g, 9, 12, 3, 2, PAL.overall);
        px(g, 2, 14, 4, 2, PAL.shoe);
        px(g, 9, 14, 4, 2, PAL.shoe);
      } else if (pose === 'run0') {
        px(g, 2, 8, 2, 3, PAL.shirt);
        px(g, 1, 10, 2, 2, PAL.glove);
        px(g, 13, 8, 2, 3, PAL.shirt);
        px(g, 13, 10, 2, 2, PAL.glove);
        px(g, 4, 12, 2, 2, PAL.overall);
        px(g, 8, 12, 3, 2, PAL.overall);
        px(g, 2, 14, 4, 2, PAL.shoe);
        px(g, 9, 13, 5, 2, PAL.shoe);
      } else if (pose === 'run1') {
        px(g, 3, 8, 2, 3, PAL.shirt);
        px(g, 2, 10, 2, 2, PAL.glove);
        px(g, 12, 8, 2, 3, PAL.shirt);
        px(g, 12, 10, 2, 2, PAL.glove);
        px(g, 5, 12, 2, 3, PAL.overall);
        px(g, 9, 12, 2, 2, PAL.overall);
        px(g, 4, 14, 4, 2, PAL.shoe);
        px(g, 9, 14, 4, 2, PAL.shoe);
      } else if (pose === 'run2') {
        px(g, 3, 8, 2, 3, PAL.shirt);
        px(g, 2, 10, 2, 2, PAL.glove);
        px(g, 12, 8, 2, 3, PAL.shirt);
        px(g, 12, 10, 2, 2, PAL.glove);
        px(g, 5, 12, 2, 2, PAL.overall);
        px(g, 9, 12, 3, 2, PAL.overall);
        px(g, 2, 13, 4, 2, PAL.shoe);
        px(g, 9, 14, 4, 2, PAL.shoe);
      } else {
        px(g, 4, 8, 2, 3, PAL.shirt);
        px(g, 3, 10, 2, 2, PAL.glove);
        px(g, 11, 8, 2, 3, PAL.shirt);
        px(g, 11, 10, 2, 2, PAL.glove);
        px(g, 5, 12, 2, 3, PAL.overall);
        px(g, 9, 12, 2, 3, PAL.overall);
        px(g, 4, 14, 4, 2, PAL.shoe);
        px(g, 9, 14, 4, 2, PAL.shoe);
      }
    }
    return c;
  },

  /* ---------- enemies ---------- */

  goombaSprite(frame) {
    const c = makeCanvas(16, 16);
    const g = c.getContext('2d');
    px(g, 4, 1, 8, 2, '#8a4a1e');
    px(g, 3, 3, 10, 2, '#b06a2a');
    px(g, 2, 5, 12, 6, '#b06a2a');
    px(g, 3, 4, 8, 1, '#d18f55');
    px(g, 2, 10, 12, 1, '#7a3d12');
    px(g, 3, 5, 2, 3, '#fff8f0');
    px(g, 11, 5, 2, 3, '#fff8f0');
    px(g, 4, 6, 1, 2, PAL.eye);
    px(g, 11, 6, 1, 2, PAL.eye);
    px(g, 3, 4, 3, 1, '#7a3d12');
    px(g, 10, 4, 3, 1, '#7a3d12');
    px(g, 5, 8, 6, 1, '#7a3d12');
    if (frame === 0) {
      px(g, 2, 11, 4, 4, '#6a3d12');
      px(g, 10, 11, 4, 4, '#6a3d12');
      px(g, 1, 13, 6, 2, '#4a2409');
      px(g, 9, 13, 6, 2, '#4a2409');
    } else {
      px(g, 1, 11, 5, 4, '#6a3d12');
      px(g, 9, 11, 5, 4, '#6a3d12');
      px(g, 1, 14, 5, 2, '#4a2409');
      px(g, 10, 14, 5, 2, '#4a2409');
    }
    return c;
  },

  goombaFlatSprite() {
    const c = makeCanvas(16, 16);
    const g = c.getContext('2d');
    px(g, 2, 11, 12, 3, '#b06a2a');
    px(g, 1, 13, 14, 2, '#8a4a1e');
    px(g, 4, 12, 2, 1, PAL.eye);
    px(g, 10, 12, 2, 1, PAL.eye);
    return c;
  },

  koopaSprite(frame) {
    const c = makeCanvas(16, 22);
    const g = c.getContext('2d');
    // head
    px(g, 9, 2, 5, 6, '#f2d04a');
    px(g, 10, 1, 4, 2, '#f2d04a');
    px(g, 12, 3, 3, 3, '#f2d04a');
    px(g, 10, 4, 2, 2, '#fff8f0');
    px(g, 11, 4, 1, 2, PAL.eye);
    px(g, 13, 5, 1, 1, '#c98f46');
    // shell
    px(g, 2, 6, 11, 10, PAL.greenDark);
    px(g, 3, 5, 9, 10, PAL.green);
    px(g, 4, 4, 7, 2, PAL.green);
    px(g, 3, 8, 1, 6, PAL.greenLight);
    px(g, 5, 6, 6, 1, '#f2d04a');
    px(g, 5, 10, 6, 1, '#f2d04a');
    px(g, 4, 7, 1, 3, '#f2d04a');
    px(g, 11, 7, 1, 3, '#f2d04a');
    px(g, 6, 12, 4, 2, '#f2d04a');
    // arms
    px(g, 12, 9, 2, 3, '#f2d04a');
    px(g, 1, 9, 2, 3, '#f2d04a');
    // feet
    if (frame === 0) {
      px(g, 2, 16, 5, 4, '#f2d04a');
      px(g, 9, 17, 5, 3, '#f2d04a');
      px(g, 1, 19, 6, 2, '#c98f46');
      px(g, 9, 19, 5, 2, '#c98f46');
    } else {
      px(g, 1, 17, 5, 3, '#f2d04a');
      px(g, 8, 18, 5, 3, '#f2d04a');
      px(g, 1, 19, 5, 2, '#c98f46');
      px(g, 8, 20, 6, 2, '#c98f46');
    }
    return c;
  },

  shellSprite() {
    const c = makeCanvas(16, 16);
    const g = c.getContext('2d');
    px(g, 2, 3, 12, 9, PAL.greenDark);
    px(g, 3, 2, 10, 3, PAL.green);
    px(g, 2, 5, 12, 7, PAL.green);
    px(g, 4, 4, 8, 1, PAL.greenLight);
    px(g, 3, 6, 10, 1, '#f2d04a');
    px(g, 3, 10, 10, 1, '#f2d04a');
    px(g, 6, 7, 4, 3, '#f2d04a');
    px(g, 2, 12, 12, 2, '#c98f46');
    px(g, 2, 14, 12, 1, '#8a5a18');
    return c;
  },

  mushroomSprite() {
    const c = makeCanvas(16, 16);
    const g = c.getContext('2d');
    px(g, 3, 1, 10, 2, '#e02b20');
    px(g, 1, 3, 14, 2, '#e02b20');
    px(g, 1, 5, 14, 4, '#e02b20');
    px(g, 3, 2, 3, 1, '#ff7a62');
    px(g, 4, 4, 3, 3, '#fff8f0');
    px(g, 10, 3, 2, 2, '#fff8f0');
    px(g, 10, 6, 2, 2, '#fff8f0');
    px(g, 2, 9, 12, 2, '#f6e0c0');
    px(g, 3, 11, 10, 4, '#f6e0c0');
    px(g, 2, 10, 12, 1, '#c9a878');
    px(g, 4, 10, 2, 3, PAL.eye);
    px(g, 10, 10, 2, 3, PAL.eye);
    px(g, 3, 15, 10, 1, '#c9a878');
    return c;
  },

  piranhaSprite(open) {
    const c = makeCanvas(16, 24);
    const g = c.getContext('2d');
    // stem
    px(g, 5, 8, 6, 16, '#3fae3f');
    px(g, 6, 8, 2, 16, '#8ce88a');
    px(g, 10, 8, 1, 16, '#1d6b23');
    // leaves
    px(g, 1, 15, 5, 2, '#2c8a2c');
    px(g, 10, 18, 5, 2, '#2c8a2c');
    // head
    px(g, 2, 1, 12, 2, '#c02020');
    px(g, 1, 3, 14, 4, '#e02b20');
    px(g, 2, 3, 4, 2, '#ff7a62');
    if (open) {
      px(g, 1, 6, 14, 2, '#fff8f0');
      px(g, 2, 6, 2, 2, '#e02b20');
      px(g, 6, 6, 2, 2, '#e02b20');
      px(g, 10, 6, 2, 2, '#e02b20');
      px(g, 2, 8, 12, 1, '#a01414');
    } else {
      px(g, 2, 6, 12, 1, '#fff8f0');
      px(g, 4, 5, 1, 2, '#fff8f0');
      px(g, 8, 5, 1, 2, '#fff8f0');
      px(g, 12, 5, 1, 2, '#fff8f0');
    }
    return c;
  },

  /* ---------- items / props ---------- */

  coinSprite(width, icon = false) {
    const size = icon ? 8 : 16;
    const c = makeCanvas(size, size);
    const g = c.getContext('2d');
    const cx = Math.round(size / 2);
    const top = icon ? 1 : 3;
    const h = icon ? 6 : 10;
    const w = Math.max(2, Math.round(width * (icon ? 0.7 : 1)));
    const x0 = Math.round(cx - w / 2);

    px(g, x0 + 1, top, Math.max(1, w - 2), h, PAL.gold);
    px(g, x0, top + 1, w, h - 2, PAL.gold);
    px(g, x0, top + 2, 1, h - 4, PAL.goldDark);
    px(g, x0 + w - 1, top + 2, 1, h - 4, PAL.goldDark);
    px(g, x0 + 1, top + 1, Math.max(1, w - 2), 1, PAL.goldLight);
    if (w >= 5) {
      px(g, x0 + 2, top + 2, Math.max(1, w - 4), h - 4, PAL.goldLight);
      px(g, x0 + 2, top + 2, 1, h - 4, PAL.gold);
      px(g, x0 + w - 2, top + 2, 1, h - 4, PAL.goldDark);
    }
    if (w >= 7) px(g, cx, top + 3, 1, h - 6, PAL.goldDark);
    return c;
  },

  lifeIconSprite() {
    const c = makeCanvas(8, 8);
    const g = c.getContext('2d');
    px(g, 1, 0, 5, 1, PAL.cap);
    px(g, 0, 1, 7, 1, PAL.cap);
    px(g, 1, 2, 6, 1, PAL.skin);
    px(g, 0, 3, 8, 3, PAL.skin);
    px(g, 0, 3, 2, 1, PAL.hair);
    px(g, 5, 3, 1, 2, PAL.eye);
    px(g, 3, 5, 4, 1, PAL.hair);
    px(g, 1, 6, 6, 1, PAL.skinDark);
    return c;
  },

  flagSprite() {
    const c = makeCanvas(16, 12);
    const g = c.getContext('2d');
    for (let y = 0; y < 12; y++) {
      const span = Math.round(14 - Math.abs(y - 5.5) * 2);
      const width = Math.max(2, span);
      px(g, 2, y, width, 1, '#e02b20');
      px(g, 2, y, Math.min(2, width), 1, '#a01414');
    }
    px(g, 0, 0, 2, 12, '#8a5a18');
    px(g, 0, 0, 2, 2, '#c9924a');
    // white roundel
    px(g, 6, 4, 5, 4, '#fff8f0');
    px(g, 7, 3, 3, 6, '#fff8f0');
    px(g, 6, 5, 6, 2, '#fff8f0');
    return c;
  },

  poleTopSprite() {
    const c = makeCanvas(8, 8);
    const g = c.getContext('2d');
    px(g, 1, 1, 6, 6, '#3fae3f');
    px(g, 2, 2, 3, 2, '#8ce88a');
    px(g, 1, 6, 6, 1, '#1d6b23');
    return c;
  },

  cloudSprite() {
    const c = makeCanvas(56, 26);
    const g = c.getContext('2d');
    const white = '#ffffff';
    const shade = '#d6ecff';
    px(g, 6, 12, 44, 10, shade);
    px(g, 10, 8, 36, 12, white);
    px(g, 6, 12, 44, 8, white);
    px(g, 16, 4, 12, 12, white);
    px(g, 28, 2, 14, 14, white);
    px(g, 38, 8, 10, 10, white);
    px(g, 8, 18, 40, 4, shade);
    px(g, 14, 6, 6, 4, white);
    px(g, 30, 4, 6, 4, white);
    return c;
  },

  hillSprite(variant) {
    const c = makeCanvas(104, 62);
    const g = c.getContext('2d');
    const height = variant === 0 ? 54 : 40;
    const start = 62 - height;

    for (let y = 0; y < height; y++) {
      const t = y / height;
      const half = Math.round(6 + Math.pow(t, 0.62) * 44);
      const left = 52 - half;
      px(g, left, start + y, half * 2, 1, '#4bb84b');
      px(g, left, start + y, 1, 1, PAL.greenDark);
      px(g, left + half * 2 - 1, start + y, 1, 1, PAL.greenDark);
      if (y > 2 && y < height * 0.72) {
        const shine = Math.max(2, Math.round(4 * (1 - t)));
        px(g, left + 3, start + y, shine, 1, '#7ede7e');
      }
    }
    px(g, 0, 60, 104, 2, PAL.greenDark);

    const spots = variant === 0
      ? [[40, 22, 3, 5], [62, 34, 4, 4], [28, 38, 3, 4]]
      : [[44, 12, 3, 4], [58, 20, 3, 3]];
    for (const [x, y, w, h] of spots) px(g, x, start + y, w, h, '#2c8a2c');
    return c;
  },

  bushSprite() {
    const c = makeCanvas(48, 18);
    const g = c.getContext('2d');
    const blob = (cx, cy, rx, ry, color) => {
      for (let y = -ry; y <= ry; y++) {
        const span = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry))));
        if (span > 0) px(g, cx - span, cy + y, span * 2, 1, color);
      }
    };
    // dark silhouette
    blob(11, 10, 9, 7, PAL.greenDark);
    blob(24, 9, 12, 9, PAL.greenDark);
    blob(37, 11, 9, 6, PAL.greenDark);
    px(g, 0, 15, 48, 3, PAL.greenDark);
    // body
    blob(11, 9, 7, 5, '#3fae3f');
    blob(24, 8, 10, 7, '#3fae3f');
    blob(37, 10, 7, 4, '#3fae3f');
    // highlights
    blob(8, 7, 2, 2, '#7ede7e');
    blob(20, 5, 3, 2, '#7ede7e');
    blob(34, 8, 2, 1, '#7ede7e');
    return c;
  },

  castleSprite() {
    const c = makeCanvas(96, 104);
    const g = c.getContext('2d');
    const base = '#c8b8a8';
    const dark = '#8a7a6a';
    const shadow = '#a89888';
    // main keep
    px(g, 20, 40, 56, 64, base);
    px(g, 24, 28, 48, 16, base);
    px(g, 32, 18, 32, 14, base);
    // battlements
    for (let i = 0; i < 6; i++) {
      px(g, 20 + i * 10, 34, 6, 8, base);
      px(g, 20 + i * 10, 34, 6, 2, shadow);
    }
    for (let i = 0; i < 4; i++) px(g, 32 + i * 10, 12, 6, 8, base);
    // towers
    px(g, 6, 52, 18, 52, base);
    px(g, 2, 44, 26, 10, base);
    px(g, 72, 52, 18, 52, base);
    px(g, 68, 44, 26, 10, base);
    for (let i = 0; i < 3; i++) {
      px(g, 2 + i * 9, 38, 6, 8, base);
      px(g, 68 + i * 9, 38, 6, 8, base);
    }
    // brick lines
    for (let y = 44; y < 104; y += 6) px(g, 20, y, 56, 1, shadow);
    for (let y = 52; y < 104; y += 6) {
      px(g, 6, y, 18, 1, shadow);
      px(g, 72, y, 18, 1, shadow);
    }
    for (let y = 44; y < 104; y += 6) {
      for (let x = 26; x < 76; x += 12) px(g, x, y, 1, 6, shadow);
    }
    // door
    px(g, 40, 68, 16, 36, '#2a1a10');
    px(g, 42, 64, 12, 4, '#2a1a10');
    px(g, 42, 72, 4, 24, '#402818');
    px(g, 40, 68, 2, 36, '#1a0f08');
    px(g, 55, 68, 1, 36, '#1a0f08');
    // windows
    px(g, 28, 54, 6, 8, '#2a1a10');
    px(g, 62, 54, 6, 8, '#2a1a10');
    px(g, 44, 36, 8, 10, '#2a1a10');
    // flag
    px(g, 47, 2, 2, 16, '#6a5a4a');
    px(g, 49, 2, 10, 6, '#e02b20');
    px(g, 49, 2, 10, 2, '#ff7a62');
    // base shadow
    px(g, 0, 100, 96, 4, '#5a4a3a');
    px(g, 20, 100, 56, 4, '#4a3a2a');
    return c;
  },
};
