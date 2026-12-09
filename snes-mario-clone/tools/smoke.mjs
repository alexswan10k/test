/* Dev-only smoke test: drives the game in headless Chrome via CDP, steps the simulation
   manually and grabs screenshots. Not part of the prototype runtime.

   Usage: node tools/smoke.mjs [url] [outPrefix] */

import { spawn } from 'node:child_process';
import { writeFileSync } from 'node:fs';

const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const URL_TO_CHECK = process.argv[2] || 'http://localhost:8123/index.html';
const OUT = process.argv[3] || '/tmp/mario';
const PORT = 9333;

const chrome = spawn(CHROME, [
  '--headless=new',
  `--remote-debugging-port=${PORT}`,
  `--user-data-dir=/tmp/cdp-profile-${Date.now()}`,
  '--no-first-run',
  '--no-default-browser-check',
  '--hide-scrollbars',
  '--disable-background-timer-throttling',
  '--disable-backgrounding-occluded-windows',
  '--disable-renderer-backgrounding',
  '--window-size=1280,900',
  'about:blank',
], { stdio: 'ignore' });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function getJson(path) {
  const response = await fetch(`http://localhost:${PORT}${path}`);
  return response.json();
}

let ws;
let messageId = 0;
const pending = new Map();
const problems = [];

function send(method, params = {}) {
  return new Promise((resolve, reject) => {
    const id = ++messageId;
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
  if (result.exceptionDetails) {
    return { error: result.exceptionDetails.text, detail: result.exceptionDetails.exception?.description };
  }
  return result.result.value;
}

async function step(frames = 1) {
  return evaluate(`__step(${frames})`);
}

async function screenshot(name) {
  const shot = await send('Page.captureScreenshot', { format: 'png' });
  const path = `${OUT}-${name}.png`;
  writeFileSync(path, Buffer.from(shot.data, 'base64'));
  return path;
}

async function key(type, code, keyName, vk) {
  await send('Input.dispatchKeyEvent', { type, code, key: keyName, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
}

async function press(code, keyName, vk) {
  await key('keyDown', code, keyName, vk);
  await key('keyUp', code, keyName, vk);
}

try {
  let version = null;
  for (let i = 0; i < 60; i++) {
    try { version = await getJson('/json/version'); break; } catch { await sleep(250); }
  }
  if (!version) throw new Error('Chrome did not expose a debugging port');

  const targets = await getJson('/json/list');
  const page = targets.find((t) => t.type === 'page');
  ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = reject; });
  ws.onmessage = (event) => {
    const message = JSON.parse(event.data);
    if (message.id) {
      const waiter = pending.get(message.id);
      if (!waiter) return;
      pending.delete(message.id);
      if (message.error) waiter.reject(new Error(message.error.message));
      else waiter.resolve(message.result);
      return;
    }
    if (message.method === 'Runtime.exceptionThrown') {
      problems.push('EXCEPTION: ' + (message.params.exceptionDetails.exception?.description || message.params.exceptionDetails.text));
    }
    if (message.method === 'Runtime.consoleAPICalled' && message.params.type === 'error') {
      problems.push('CONSOLE: ' + message.params.args.map((a) => a.value ?? a.description).join(' '));
    }
    if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') {
      problems.push('LOG: ' + message.params.entry.text);
    }
  };

  await send('Page.enable');
  await send('Runtime.enable');
  await send('Log.enable');
  await send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await send('Page.navigate', { url: URL_TO_CHECK });
  await sleep(900);

  const shim = await evaluate(`
    window.requestAnimationFrame = () => 0;
    window.__errors = [];
    window.addEventListener('error', (e) => window.__errors.push(String((e.error && e.error.stack) || e.message)));
    window.__step = (n = 1) => {
      for (let i = 0; i < n; i++) game.update();
      game.renderer.draw();
      return { frame: game.frame, state: game.state };
    };
    'ok'
  `);
  if (shim !== 'ok') throw new Error('shim failed: ' + JSON.stringify(shim));

  const shots = [];
  const report = {};

  await evaluate('__step(2)');
  shots.push(await screenshot('title'));
  report.title = await evaluate(`({ state: game.state, levelW: game.level.w, entities: game.entities.length, frame: game.frame })`);

  await press('Enter', 'Enter', 13);
  await evaluate('__step(2)');
  shots.push(await screenshot('start'));
  report.started = await evaluate(`({ state: game.state, time: +game.time.toFixed(1), x: Math.round(game.player.x) })`);

  // run + jump
  await evaluate(`game.entities = game.entities.filter((e) => e.x > game.player.x + 600); 'ok'`);
  await key('keyDown', 'ArrowRight', 'ArrowRight', 39);
  await evaluate('__step(70)');
  await key('keyDown', 'KeyZ', 'z', 90);
  await evaluate('__step(10)');
  shots.push(await screenshot('run'));
  report.run = await evaluate(`({ x: Math.round(game.player.x), y: Math.round(game.player.y), vx: +game.player.vx.toFixed(2), onGround: game.player.onGround })`);
  await key('keyUp', 'KeyZ', 'z', 90);
  await key('keyUp', 'ArrowRight', 'ArrowRight', 39);
  await evaluate('__step(40)');

  // spin jump
  await evaluate(`(() => { game.player.x = 24 * 16; game.player.y = 178; game.player.vx = 0; game.player.vy = 0; game.camera.x = 280; __step(2); return 'ok'; })()`);
  await key('keyDown', 'KeyC', 'c', 67);
  await evaluate('__step(6)');
  shots.push(await screenshot('spin'));
  report.spin = await evaluate(`({ spinning: game.player.spinJumping, angle: +game.player.spinAngle.toFixed(2), vy: +game.player.vy.toFixed(2) })`);
  await key('keyUp', 'KeyC', 'c', 67);
  await evaluate('__step(40)');

  // question block bump
  await evaluate(`(() => { game.loadLevel(); const p = game.player; p.x = 8 * 16 + 3; p.y = 178; p.vx = 0; p.vy = 0; game.camera.x = 0; game.coins = 0; game.score = 0; __step(2); return 'ok'; })()`);
  await press('KeyZ', 'z', 90);
  await evaluate('__step(45)');
  report.block = await evaluate(`({ tile: game.level.tileAt(8, 9), coins: game.coins, score: game.score, popups: game.popups.length })`);

  // stomp a goomba
  await evaluate(`(() => { game.entities = []; const p = game.player; p.x = 40 * 16; p.y = 140; p.vy = 2.5; p.prevBottom = 150; p.vx = 0; const g = new Goomba(40 * 16 + 2, 178); game.entities.push(g); game.__goomba = g; __step(30); return { state: game.state, squash: g.squash }; })()`);
  report.stomp = await evaluate(`({ squash: game.__goomba ? game.__goomba.squash : null, score: game.score, playerVy: +game.player.vy.toFixed(2), state: game.state })`);

  // mushroom + grow
  await evaluate(`(() => { game.loadLevel(); const p = game.player; p.x = 13 * 16 + 3; p.y = 178; game.camera.x = 0; __step(2); return 'ok'; })()`);
  await press('KeyZ', 'z', 90);
  await evaluate('__step(50)');
  report.mushroom = await evaluate(`(() => {
    const m = game.entities.find((e) => e instanceof Mushroom);
    if (m) { game.player.x = m.x + 1; game.player.y = m.y - 2; }
    return { tile: game.level.tileAt(13, 9), mushroom: !!m, mx: m ? Math.round(m.x) : null, my: m ? Math.round(m.y) : null };
  })()`);
  await evaluate('__step(10)');
  report.grow = await evaluate(`({ big: game.player.big, h: game.player.h, score: game.score })`);
  shots.push(await screenshot('big'));

  // level tour
  const tour = [
    [64, 58, 'tour-pipe'],
    [96, 90, 'tour-stairs'],
    [120, 114, 'tour-mid'],
    [143, 138, 'tour-platform'],
    [178, 172, 'tour-final'],
  ];
  for (const [tx, camm, name] of tour) {
    await evaluate(`(() => {
      game.loadLevel();
      game.state = 'play';
      const p = game.player;
      p.x = ${tx} * 16;
      p.y = 178;
      p.vx = 0; p.vy = 0;
      game.camera.x = ${camm} * 16;
      __step(35);
      return 'ok';
    })()`);
    shots.push(await screenshot(name));
  }

  // piranha plant out of the pipe
  await evaluate(`(() => {
    game.loadLevel();
    game.state = 'play';
    const p = game.player;
    p.x = 64 * 16;
    p.y = 178;
    p.vx = 0; p.vy = 0;
    game.camera.x = 60 * 16;
    __step(130);
    return 'ok';
  })()`);
  shots.push(await screenshot('piranha'));

  // damage: big mario hit from the side shrinks
  report.damage = await evaluate(`(() => {
    game.loadLevel();
    game.state = 'play';
    const p = game.player;
    p.grow(game);
    __step(2);
    p.invincible = 0;
    const g = new Goomba(p.x + 2, p.y + 10);
    game.entities.push(g);
    __step(2);
    return { big: p.big, invincible: p.invincible, h: p.h };
  })()`);

  // koopa shell: stomp, kick, then shell defeats a goomba
  report.shell = await evaluate(`(() => {
    game.loadLevel();
    game.state = 'play';
    const p = game.player;
    game.entities = [];
    p.x = 40 * 16; p.y = 120; p.vy = 2.2; p.prevBottom = 130; p.vx = 0;
    const k = new Koopa(40 * 16 + 2, 170);
    game.entities.push(k);
    __step(20);
    const afterStomp = { isShell: k.isShell, y: Math.round(k.y), h: k.h };
    p.x = k.x - 6; p.y = 178; p.vx = 0; p.vy = 0;
    __step(1);
    const afterKick = { moving: k.shellMoving, vx: k.vx };
    const target = new Goomba(k.x + 40, 178);
    game.entities.push(target);
    __step(30);
    return { afterStomp, afterKick, goombaGone: !game.entities.includes(target), targetSquash: target.squash };
  })()`);

  // flag + clear
  await evaluate(`(() => { game.loadLevel(); const p = game.player; p.x = game.level.flagX - 60; p.y = 178; p.vx = 0; p.vy = 0; game.camera.x = game.level.flagX - 240; game.entities = []; __step(2); return { state: game.state }; })()`);
  await key('keyDown', 'ArrowRight', 'ArrowRight', 39);
  await evaluate('__step(55)');
  shots.push(await screenshot('flag'));
  report.flag = await evaluate(`({ state: game.state, phase: game.clearPhase, flagY: Math.round(game.flagY), playerX: Math.round(game.player.x) })`);
  await key('keyUp', 'ArrowRight', 'ArrowRight', 39);
  await evaluate('__step(340)');
  shots.push(await screenshot('clear'));
  report.clear = await evaluate(`({ state: game.state, phase: game.clearPhase, score: game.score, bonus: game.bonus, errors: window.__errors })`);

  // game over
  await evaluate(`game.state = 'play'; game.lives = 1; game.killPlayer(); __step(200); 'ok'`);
  shots.push(await screenshot('gameover'));
  report.gameover = await evaluate(`({ state: game.state, lives: game.lives })`);

  console.log(JSON.stringify({ shots, report, problems, pageErrors: await evaluate('window.__errors') }, null, 2));
} catch (error) {
  console.log(JSON.stringify({ fatal: String(error), problems }, null, 2));
} finally {
  try { ws?.close(); } catch {}
  chrome.kill('SIGKILL');
}
