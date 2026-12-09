'use strict';

/* Tile metadata + the hand-built level. */

const SOLID_TILES = new Set(['#', 'g', 'X', 'b', '?', '!', 'u', '=', 'T', 'Y', 'P', 'Q', 'F']);
const COIN_TILE = 'c';
const FLAG_TILE = 'f';

class Level {
  constructor(grid, spawns, options) {
    this.grid = grid;
    this.h = grid.length;
    this.w = grid[0].length;
    this.pixelW = this.w * TILE_SIZE;
    this.pixelH = this.h * TILE_SIZE;
    this.spawns = spawns;
    this.flagX = options.flagX;
    this.castleX = options.castleX;
    this.decor = options.decor;
    this.bumps = new Map();
    this.name = options.name || '1-1';
    this.flagY = 0;
  }

  tileAt(tx, ty) {
    if (ty < 0 || ty >= this.h || tx < 0 || tx >= this.w) return '.';
    return this.grid[ty][tx];
  }

  setTile(tx, ty, tile) {
    if (ty < 0 || ty >= this.h || tx < 0 || tx >= this.w) return;
    this.grid[ty][tx] = tile;
  }

  isSolid(tx, ty) {
    if (ty < 0) return false;
    if (ty >= this.h) return false;
    if (tx < 0) return true;
    if (tx >= this.w) return false;
    return SOLID_TILES.has(this.grid[ty][tx]);
  }

  bump(tx, ty) {
    this.bumps.set(`${tx},${ty}`, 0);
  }

  update() {
    for (const [key, value] of this.bumps) {
      const next = value + 1 / 12;
      if (next >= 1) this.bumps.delete(key);
      else this.bumps.set(key, next);
    }
  }

  bumpOffset(tx, ty) {
    const value = this.bumps.get(`${tx},${ty}`);
    if (value === undefined) return 0;
    return -Math.sin(Math.min(1, value) * Math.PI) * 5;
  }

  static create() {
    const W = 244;
    const H = 15;
    const grid = Array.from({ length: H }, () => new Array(W).fill('.'));
    const spawns = [];
    const decor = [];
    const set = (x, y, tile) => {
      if (y >= 0 && y < H && x >= 0 && x < W) grid[y][x] = tile;
    };
    const fill = (x0, y0, x1, y1, tile) => {
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, tile);
    };
    const ground = (x0, x1) => {
      fill(x0, 12, x1, 14, '#');
      for (let x = x0; x <= x1; x++) set(x, 12, 'g');
    };
    const pipe = (x, topRow) => {
      set(x, topRow, 'T');
      set(x + 1, topRow, 'Y');
      for (let y = topRow + 1; y <= 11; y++) {
        set(x, y, 'P');
        set(x + 1, y, 'Q');
      }
    };
    const coins = (x0, x1, y) => {
      for (let x = x0; x <= x1; x++) set(x, y, 'c');
    };
    const bush = (x) => decor.push({ type: 'bush', x: x * TILE_SIZE, y: 12 * TILE_SIZE - 18 });

    /* --- terrain: four pits punctuate the run --- */
    ground(0, 44);
    ground(48, 86);
    ground(90, 128);
    ground(132, 186);
    ground(190, 243);

    /* --- opening meadows --- */
    spawns.push({ type: 'player', x: 2, row: 12 });
    set(8, 9, '?');
    set(10, 9, 'b');
    set(11, 9, '?');
    set(12, 9, 'b');
    set(13, 9, '!');
    coins(10, 13, 8);
    spawns.push({ type: 'goomba', x: 16, row: 12 });
    pipe(20, 10);
    spawns.push({ type: 'piranha', x: 20, row: 10 });
    spawns.push({ type: 'goomba', x: 26, row: 12 });
    spawns.push({ type: 'goomba', x: 27, row: 12 });
    fill(31, 9, 35, 9, '=');
    coins(31, 35, 8);
    spawns.push({ type: 'koopa', x: 38, row: 12 });
    set(45, 10, 'c');
    set(46, 9, 'c');
    set(47, 10, 'c');

    /* --- brick flats --- */
    for (let x = 52; x <= 57; x++) {
      set(x, 9, x === 54 ? '?' : x === 56 ? '!' : 'b');
    }
    coins(52, 57, 8);
    spawns.push({ type: 'goomba', x: 60, row: 12 });
    set(64, 6, 'b');
    set(65, 6, '?');
    set(66, 6, 'b');
    pipe(70, 9);
    spawns.push({ type: 'piranha', x: 70, row: 9 });
    spawns.push({ type: 'goomba', x: 77, row: 12 });
    spawns.push({ type: 'goomba', x: 79, row: 12 });
    fill(78, 8, 83, 8, '=');
    coins(78, 83, 7);
    spawns.push({ type: 'koopa', x: 84, row: 12 });
    set(87, 10, 'c');
    set(88, 9, 'c');
    set(89, 10, 'c');

    /* --- staircase and pipes --- */
    for (let x = 94; x <= 99; x++) {
      set(x, 9, x === 96 || x === 98 ? '?' : 'b');
    }
    for (let i = 0; i < 4; i++) {
      for (let y = 11 - i; y <= 11; y++) set(102 + i, y, 'X');
    }
    coins(102, 105, 7);
    spawns.push({ type: 'goomba', x: 110, row: 12 });
    spawns.push({ type: 'goomba', x: 111, row: 12 });
    fill(114, 9, 118, 9, '=');
    coins(114, 118, 8);
    spawns.push({ type: 'koopa', x: 122, row: 12 });
    pipe(126, 10);
    spawns.push({ type: 'piranha', x: 126, row: 10 });
    fill(129, 9, 131, 9, '=');

    /* --- the long flat --- */
    for (let x = 136; x <= 142; x++) {
      set(x, 9, x === 139 ? '?' : x === 141 ? '!' : 'b');
    }
    coins(136, 142, 8);
    spawns.push({ type: 'koopa', x: 146, row: 12 });
    set(150, 10, '=');
    set(152, 9, '=');
    set(154, 8, '=');
    set(150, 9, 'c');
    set(152, 8, 'c');
    set(154, 7, 'c');
    spawns.push({ type: 'goomba', x: 158, row: 12 });
    spawns.push({ type: 'goomba', x: 160, row: 12 });
    pipe(166, 9);
    spawns.push({ type: 'piranha', x: 166, row: 9 });
    for (let x = 172; x <= 177; x++) {
      set(x, 6, x === 174 ? '?' : x === 176 ? '!' : 'b');
    }
    coins(172, 177, 5);
    spawns.push({ type: 'goomba', x: 181, row: 12 });
    set(187, 10, 'c');
    set(188, 9, 'c');
    set(189, 10, 'c');

    /* --- final stairs, flagpole, castle --- */
    for (let i = 0; i < 5; i++) {
      for (let y = 11 - i; y <= 11; y++) set(192 + i, y, 'X');
    }
    coins(192, 196, 6);
    coins(204, 210, 11);
    for (let y = 3; y <= 11; y++) set(212, y, FLAG_TILE);

    for (const x of [5, 24, 33, 55, 66, 93, 107, 138, 162, 178, 198, 218]) bush(x);

    return new Level(grid, spawns, {
      flagX: 212 * TILE_SIZE,
      castleX: 226 * TILE_SIZE,
      decor,
      name: '1-1',
    });
  }
}
