"use strict";
/* Robot Programmer — ES5 only (iOS 10 / Safari 10.1 target).
   No const/let, arrows, template literals, Promises or Pointer Events.
   Sound: WebAudio created only after the first tap. Speech: guarded
   speechSynthesis; the game is fully playable silently by picture.
   The child builds a plan of arrow chips (step / turn left / turn
   right, plus a two-times loop block from board 3), then taps GO and
   the robot runs the plan one step at a time. It always starts a run
   from the board start pose; a failed run keeps the plan for fixing. */

function $(id) { return document.getElementById(id); }
var prefersReduced = false;
try { prefersReduced = !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { prefersReduced = false; }
var RBGen = window.RBGen;
var DIR_WORDS = ["up", "right", "down", "left"];
var NUM_WORDS = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve"];
var MAX_CHIPS = 10;

function numWord(n) { return (n >= 0 && n < NUM_WORDS.length) ? NUM_WORDS[n] : String(n); }
function capWord(s) { return s ? s.charAt(0).toUpperCase() + s.slice(1) : s; }
function cmdWord(cmd) { return cmd === "F" ? "forward" : (cmd === "L" ? "turn left" : "turn right"); }
function isWallAt(x, y) { return RBGen && state.level ? RBGen.isWall(state.level.walls, x, y) : false; }

var ROBOT_SVG = '<svg viewBox="0 0 100 100" focusable="false">' +
  '<rect x="27" y="83" width="15" height="10" rx="3" fill="#334155"/>' +
  '<rect x="58" y="83" width="15" height="10" rx="3" fill="#334155"/>' +
  '<rect x="13" y="46" width="11" height="22" rx="5" fill="#f59e0b" stroke="#92400e" stroke-width="3"/>' +
  '<rect x="76" y="46" width="11" height="22" rx="5" fill="#f59e0b" stroke="#92400e" stroke-width="3"/>' +
  '<circle cx="17" cy="74" r="7" fill="#f59e0b" stroke="#92400e" stroke-width="3"/>' +
  '<circle cx="83" cy="74" r="7" fill="#f59e0b" stroke="#92400e" stroke-width="3"/>' +
  '<rect x="24" y="30" width="52" height="57" rx="12" fill="#38bdf8" stroke="#0369a1" stroke-width="4"/>' +
  '<polygon points="37,31 63,31 50,11" fill="#f59e0b" stroke="#92400e" stroke-width="3" stroke-linejoin="round"/>' +
  '<circle cx="50" cy="11" r="6" fill="#ef476f" stroke="#9f1239" stroke-width="3"/>' +
  '<rect x="34" y="42" width="32" height="26" rx="8" fill="#082f49"/>' +
  '<circle cx="44" cy="54" r="4" fill="#a5f3fc"/><circle cx="57" cy="54" r="4" fill="#a5f3fc"/>' +
  '<path d="M44 62 Q50 66 57 62" fill="none" stroke="#a5f3fc" stroke-width="3" stroke-linecap="round"/>' +
  '<circle cx="42" cy="77" r="3" fill="#ffffff" stroke="#0369a1" stroke-width="2"/>' +
  '<circle cx="50" cy="77" r="3" fill="#ffffff" stroke="#0369a1" stroke-width="2"/>' +
  '<circle cx="58" cy="77" r="3" fill="#ffffff" stroke="#0369a1" stroke-width="2"/></svg>';

var STAR_SVG = '<svg viewBox="0 0 100 100" focusable="false">' +
  '<polygon points="50,7 62,37 94,38 68,58 78,90 50,71 22,90 32,58 6,38 38,37" fill="#facc15" stroke="#b45309" stroke-width="4" stroke-linejoin="round"/>' +
  '<circle cx="50" cy="50" r="8" fill="#fb923c" stroke="#b45309" stroke-width="3"/></svg>';

var WALL_SVG = '<svg viewBox="0 0 100 100" preserveAspectRatio="none" focusable="false">' +
  '<rect x="2" y="2" width="96" height="96" fill="#cd7f52" stroke="#8a4b21" stroke-width="4"/>' +
  '<rect x="6" y="8" width="40" height="24" fill="#e08a5a" stroke="#f5e6d3" stroke-width="3"/>' +
  '<rect x="52" y="8" width="42" height="24" fill="#d2794a" stroke="#f5e6d3" stroke-width="3"/>' +
  '<rect x="6" y="38" width="26" height="24" fill="#d2794a" stroke="#f5e6d3" stroke-width="3"/>' +
  '<rect x="38" y="38" width="40" height="24" fill="#e08a5a" stroke="#f5e6d3" stroke-width="3"/>' +
  '<rect x="84" y="38" width="10" height="24" fill="#d2794a" stroke="#f5e6d3" stroke-width="3"/>' +
  '<rect x="6" y="68" width="44" height="24" fill="#e08a5a" stroke="#f5e6d3" stroke-width="3"/>' +
  '<rect x="56" y="68" width="38" height="24" fill="#d2794a" stroke="#f5e6d3" stroke-width="3"/></svg>';

function chipSvg(cmd) {
  if (cmd === "F") {
    return '<svg viewBox="0 0 80 80" focusable="false"><polygon points="27,72 27,33 13,33 40,8 67,33 53,33 53,72" fill="#22c55e" stroke="#14532d" stroke-width="4" stroke-linejoin="round"/></svg>';
  }
  if (cmd === "L") {
    return '<svg viewBox="0 0 80 80" focusable="false"><path d="M64 50 A24 18 0 0 0 16 50" fill="none" stroke="#2563eb" stroke-width="8" stroke-linecap="round"/><polygon points="3,41 29,41 16,66" fill="#2563eb" stroke="#1e3a8a" stroke-width="3" stroke-linejoin="round"/></svg>';
  }
  return '<svg viewBox="0 0 80 80" focusable="false"><path d="M16 50 A24 18 0 0 1 64 50" fill="none" stroke="#ea580c" stroke-width="8" stroke-linecap="round"/><polygon points="51,41 77,41 64,66" fill="#ea580c" stroke="#7c2d12" stroke-width="3" stroke-linejoin="round"/></svg>';
}

var state = {
  level: null,
  prevKey: null,
  robot: { x: 0, y: 0, dir: 0 },
  queue: [],
  loopArmed: false,
  running: false,
  celebrating: false,
  runToken: 0,
  execLog: [],
  successes: 0,
  muted: false,
  talkOn: true,
  soundOn: true,
  gestured: false,
  audioCreated: false,
  lastSpeech: "",
  promptSpeech: "",
  lastPraise: "",
  lastOpen: "",
  lastRunOpen: "",
  starBtn: null
};
window.__RB = { state: state, gen: RBGen, version: 1 };

/* ---------------- audio (after first tap only) ---------------- */
var actx = null, masterGain = null;
function initAudio() {
  if (actx) return;
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    actx = new AC();
    masterGain = actx.createGain();
    masterGain.gain.value = 0.5;
    masterGain.connect(actx.destination);
    state.audioCreated = true;
  } catch (e) { actx = null; }
}
function unlockAudio() {
  state.gestured = true;
  initAudio();
  if (actx && actx.state === "suspended") { try { actx.resume(); } catch (e) {} }
}
document.addEventListener("touchstart", unlockAudio, false);
document.addEventListener("pointerdown", unlockAudio, false);
document.addEventListener("mousedown", unlockAudio, false);

function tone(freqA, freqB, dur, type, vol, delay) {
  if (!actx || state.muted || !state.soundOn) return;
  try {
    var t0 = actx.currentTime + (delay || 0);
    var osc = actx.createOscillator(), g = actx.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freqA, t0);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqB), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.22, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(masterGain);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
  } catch (e) {}
}
function sfxPop() { tone(520, 880, 0.12, "sine", 0.2, 0); }
function sfxGentle() { tone(392, 330, 0.16, "triangle", 0.15, 0); tone(330, 294, 0.2, "triangle", 0.15, 0.15); }
function sfxCorrect() { var f = [523, 659, 784, 1047], i; for (i = 0; i < f.length; i++) tone(f[i], f[i], 0.22, "triangle", 0.22, i * 0.09); }
function sfxStep(n) { var b = 380 + Math.min(n, 8) * 40; tone(b, b + 180, 0.13, "triangle", 0.2, 0); }
function sfxTurn(left) { if (left) tone(700, 340, 0.16, "sine", 0.18, 0); else tone(340, 700, 0.16, "sine", 0.18, 0); }
function sfxBump() { tone(150, 70, 0.24, "square", 0.16, 0); }
function sfxLoop() { tone(660, 660, 0.1, "triangle", 0.2, 0); tone(880, 880, 0.14, "triangle", 0.2, 0.11); }
function sfxClear() { tone(800, 300, 0.22, "sine", 0.18, 0); }

/* ---------------- speech (guarded; silent play always works) ---------------- */
function cleanSpeech(t) {
  if (!t) return "";
  return String(t).replace(/\s+/g, " ").replace(/\s+([,.!?])/g, "$1").trim();
}
function speak(text) {
  text = cleanSpeech(text);
  if (!text) return;
  state.lastSpeech = text;
  if (state.muted || !state.talkOn) return;
  if (!state.gestured && !state.audioCreated) return;
  if (!("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    var u = new SpeechSynthesisUtterance(text);
    u.rate = 0.92; u.pitch = 1.12;
    try { u.lang = "en-US"; } catch (e1) {}
    var voices = [], v = null, i;
    try { voices = window.speechSynthesis.getVoices() || []; } catch (e2) { voices = []; }
    for (i = 0; i < voices.length; i++) {
      if (/^en/i.test(voices[i].lang || "") && /female|zira|samantha|google us/i.test(voices[i].name || "")) { v = voices[i]; break; }
    }
    if (!v) { for (i = 0; i < voices.length; i++) { if (/^en/i.test(voices[i].lang || "")) { v = voices[i]; break; } } }
    if (v) u.voice = v;
    window.speechSynthesis.speak(u);
  } catch (e) {}
}
function stopSpeech() { try { if ("speechSynthesis" in window) window.speechSynthesis.cancel(); } catch (e) {} }

/* ---------------- small DOM helpers ---------------- */
function mkEl(tag, cls, text) {
  var e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined && text !== null) e.textContent = text;
  return e;
}
function clearEl(el) { while (el && el.firstChild) el.removeChild(el.firstChild); }
function wiggle(el) {
  if (!el || prefersReduced) return;
  el.classList.remove("wiggle");
  void el.offsetWidth;
  el.classList.add("wiggle");
  setTimeout(function () { el.classList.remove("wiggle"); }, 500);
}
function pulseTemp(el, ms) {
  if (!el) return;
  el.classList.add("hint-pulse");
  setTimeout(function () { el.classList.remove("hint-pulse"); }, ms || 1500);
}
function burstStars() {
  if (prefersReduced) return;
  var layer = $("burstLayer");
  if (!layer) return;
  var glyphs = ["\u2B50", "\u2728", "\uD83C\uDF89"], i, s;
  for (i = 0; i < 16; i++) {
    s = mkEl("span", "burst-star", glyphs[i % glyphs.length]);
    s.style.left = (6 + Math.random() * 88) + "%";
    s.style.top = (Math.random() * 55) + "%";
    layer.appendChild(s);
  }
  setTimeout(function () { clearEl(layer); }, 1700);
}
function showPop(text) {
  var p = $("boardPop");
  if (!p) return;
  p.textContent = text;
  p.classList.remove("show");
  void p.offsetWidth;
  p.classList.add("show");
}
function pickLine(lines, last) {
  var idx = Math.floor(Math.random() * lines.length);
  var guard = 0;
  while (lines.length > 1 && lines[idx] === last && guard < 8) {
    idx = Math.floor(Math.random() * lines.length);
    guard++;
  }
  return lines[idx];
}

/* ---------------- prompt ---------------- */
function setPrompt(pics, text, speech) {
  var pp = $("promptPics"), pt = $("promptText");
  if (pp) pp.textContent = pics;
  if (pt) pt.textContent = text;
  state.promptSpeech = speech || text;
  if (speech) speak(speech);
}
function waitSpeech() { speak("Wait! Robot is going!"); }

/* ---------------- board ---------------- */
function fitBoard() {
  var wrap = $("boardWrap"), board = $("board");
  if (!wrap || !board) return;
  var w = wrap.clientWidth - 16, h = wrap.clientHeight - 16;
  if (w < 60 || h < 60) return;
  var s = Math.min(w, h);
  board.style.width = s + "px";
  board.style.height = s + "px";
}
window.__RB.fitBoard = fitBoard;

function starRelativeSpeech() {
  var lvl = state.level, r = state.robot;
  if (!lvl) return "";
  var dx = lvl.star.x - r.x, dy = lvl.star.y - r.y;
  if (dx === 0 && dy === 0) return "Robot is on the star!";
  var where;
  if (Math.abs(dx) >= Math.abs(dy)) where = dx > 0 ? "right" : "left";
  else where = dy > 0 ? "down" : "up";
  return "The star is " + where + " on the board.";
}

function placeRobot() {
  var lvl = state.level;
  if (!lvl) return;
  var r = state.robot, btn = $("robotBtn"), spin = $("robotSpin");
  var pct = 100 / lvl.size;
  btn.style.left = (r.x * pct) + "%";
  btn.style.top = (r.y * pct) + "%";
  btn.style.width = pct + "%";
  btn.style.height = pct + "%";
  spin.style.transform = "rotate(" + (r.dir * 90) + "deg)";
  btn.setAttribute("aria-label", "Robot looks " + DIR_WORDS[r.dir] + ". Tap to hear about the robot");
}
function resetRobotToStart() {
  var s = state.level.start;
  state.robot = { x: s.x, y: s.y, dir: s.dir };
}

function renderBoard() {
  var lvl = state.level;
  var rowsEl = $("tileRows");
  clearEl(rowsEl);
  state.starBtn = null;
  var x, y, row, btn, kind;
  for (y = 0; y < lvl.size; y++) {
    row = mkEl("div", "tile-row", "");
    for (x = 0; x < lvl.size; x++) {
      kind = "empty";
      if (isWallAt(x, y)) kind = "wall";
      else if (lvl.star.x === x && lvl.star.y === y) kind = "star";
      btn = mkEl("button", "tile " + (((x + y) % 2 === 0) ? "light" : "dark") + (kind === "wall" ? " wall-tile" : "") + (kind === "star" ? " star-tile" : ""), "");
      btn.type = "button";
      btn.setAttribute("data-x", String(x));
      btn.setAttribute("data-y", String(y));
      btn.setAttribute("data-kind", kind);
      if (kind === "wall") {
        btn.innerHTML = WALL_SVG;
        btn.setAttribute("aria-label", "Brick wall. Robot cannot go through");
      } else if (kind === "star") {
        btn.innerHTML = STAR_SVG;
        btn.setAttribute("aria-label", "Star. Guide the robot to the star");
        state.starBtn = btn;
      } else {
        btn.appendChild(mkEl("span", "tile-dot", ""));
        btn.setAttribute("aria-label", "Empty square");
      }
      if (lvl.start.x === x && lvl.start.y === y) {
        btn.appendChild(mkEl("span", "start-flag", "\u2691"));
        btn.setAttribute("data-kind", kind === "empty" ? "start" : kind);
      }
      (function (tx, ty, tbtn) {
        tbtn.addEventListener("click", function () { onTileTap(tx, ty, tbtn); });
      })(x, y, btn);
      row.appendChild(btn);
    }
    rowsEl.appendChild(row);
  }
}

function onTileTap(x, y, btn) {
  unlockAudio();
  var lvl = state.level;
  if (!lvl) return;
  if (state.running || state.celebrating) { wiggle(btn); waitSpeech(); return; }
  if (isWallAt(x, y)) {
    sfxGentle(); wiggle(btn);
    speak("Brick wall! Robot cannot go through a wall.");
    return;
  }
  if (lvl.star.x === x && lvl.star.y === y) {
    sfxPop(); wiggle(btn);
    speak("Star! Guide robot to the star. " + starRelativeSpeech());
    pulseTemp($("robotBtn"), 1300);
    return;
  }
  if (lvl.start.x === x && lvl.start.y === y) {
    sfxPop();
    speak("Start square! Robot starts here. " + starRelativeSpeech());
    return;
  }
  tone(440, 520, 0.1, "sine", 0.14, 0);
  speak("Empty square.");
}
function onRobotTap() {
  unlockAudio();
  if (state.running || state.celebrating) { wiggle($("robotBtn")); waitSpeech(); return; }
  sfxPop();
  speak("Robot looks " + DIR_WORDS[state.robot.dir] + ". " + starRelativeSpeech() + " Tap a big arrow below to tell robot where to go!");
}

/* ---------------- queue ---------------- */
function queueSpeech() {
  if (!state.queue.length) return "No arrows yet. Tap a big arrow below!";
  var parts = [], i, c;
  for (i = 0; i < state.queue.length; i++) {
    c = state.queue[i];
    parts.push(cmdWord(c.cmd) + (c.repeat === 2 ? " two times" : ""));
  }
  return "Your plan: " + parts.join(", ") + ". Tap GO!";
}
function renderQueue() {
  var inner = $("queueInner");
  clearEl(inner);
  if (!state.queue.length) {
    var ph = mkEl("div", "queue-empty", "");
    ph.appendChild(mkEl("span", "qe-pics", "\uD83D\uDC46 \u2B06 \u21B0 \u21B1"));
    ph.appendChild(mkEl("span", "", "Tap arrows!"));
    inner.appendChild(ph);
    return;
  }
  var i, chip;
  for (i = 0; i < state.queue.length; i++) {
    (function (idx) {
      var c = state.queue[idx];
      chip = mkEl("button", "cmd-chip chip-" + c.cmd.toLowerCase() + (c.repeat === 2 ? " looped" : ""), "");
      chip.type = "button";
      chip.setAttribute("data-chip", String(idx));
      chip.setAttribute("data-cmd", c.cmd);
      var art = mkEl("span", "chip-art", "");
      art.innerHTML = chipSvg(c.cmd);
      chip.appendChild(art);
      if (c.repeat === 2) chip.appendChild(mkEl("span", "chip-badge", "2\u00D7"));
      chip.setAttribute("aria-label", capWord(cmdWord(c.cmd)) + (c.repeat === 2 ? ", goes two times" : "") + ". Tap to take it out");
      chip.addEventListener("click", function () { onChipTap(idx, chip); });
      inner.appendChild(chip);
    })(i);
  }
}
function clearChipHighlights() {
  var chips = $("queueInner").querySelectorAll(".cmd-chip"), i;
  for (i = 0; i < chips.length; i++) {
    chips[i].classList.remove("running");
    chips[i].classList.remove("done-run");
  }
}
function highlightChip(idx, rep, reps) {
  var chips = $("queueInner").querySelectorAll(".cmd-chip"), i;
  for (i = 0; i < chips.length; i++) {
    chips[i].classList.remove("running");
    if (i < idx) chips[i].classList.add("done-run");
    if (i === idx && rep === reps - 1) chips[i].classList.add("done-run");
  }
  var cur = chips[idx];
  if (cur) cur.classList.add("running");
}
function onChipTap(idx, btn) {
  unlockAudio();
  if (state.running || state.celebrating) { wiggle(btn); waitSpeech(); return; }
  if (idx < 0 || idx >= state.queue.length) return;
  var c = state.queue[idx];
  state.queue.splice(idx, 1);
  tone(700, 420, 0.13, "triangle", 0.18, 0);
  renderQueue();
  var n = state.queue.length;
  speak("Took out " + cmdWord(c.cmd) + (c.repeat === 2 ? " two times" : "") + "! Plan has " + numWord(n) + (n === 1 ? " arrow." : " arrows."));
  if (n > 0) pulseTemp($("runBtn"), 1200);
}

/* ---------------- loop + progress ---------------- */
function loopUnlockedNow() { return !!(state.level && state.level.loopUnlocked); }
function updateLoopBtn() {
  var btn = $("loopBtn");
  var unlocked = loopUnlockedNow();
  if (!unlocked) {
    btn.classList.add("locked");
    btn.classList.remove("armed");
    btn.setAttribute("data-locked", "1");
    btn.setAttribute("aria-pressed", "false");
    btn.setAttribute("aria-label", "Two times button, locked. Finish boards to unlock it");
    return;
  }
  btn.classList.remove("locked");
  btn.setAttribute("data-locked", "0");
  if (state.loopArmed) btn.classList.add("armed"); else btn.classList.remove("armed");
  btn.setAttribute("aria-pressed", state.loopArmed ? "true" : "false");
  btn.setAttribute("aria-label", state.loopArmed
    ? "Two times is on. Tap a direction and it will go two times"
    : "Two times. Tap this, then tap a direction and it will go two times");
}
function updateProgress() {
  var filled = Math.min(state.successes, 3), s = "", i;
  for (i = 0; i < 3; i++) s += (i < filled ? "\u2B50" : "\u2606");
  $("titleStars").textContent = s;
  $("titleBtn").setAttribute("aria-label", "Robot Programmer, " + numWord(state.successes) + (state.successes === 1 ? " star" : " stars") + ". Tap to hear again");
}

/* ---------------- commands ---------------- */
function cmdButton(cmd) {
  if (cmd === "F") return $("forwardBtn");
  if (cmd === "L") return $("turnLeftBtn");
  return $("turnRightBtn");
}
function addCommand(cmd) {
  unlockAudio();
  var btn = cmdButton(cmd);
  if (state.running || state.celebrating) { wiggle(btn); waitSpeech(); return; }
  if (state.queue.length >= MAX_CHIPS) {
    wiggle(btn); sfxGentle();
    speak("Plan is full! Tap GO, or tap a chip to take one out, or tap Clear!");
    return;
  }
  var repeat = 1;
  if (state.loopArmed) { repeat = 2; state.loopArmed = false; }
  state.queue.push({ cmd: cmd, repeat: repeat });
  if (cmd === "F") tone(520, 780, 0.12, "triangle", 0.2, 0);
  else sfxTurn(cmd === "L");
  if (repeat === 2) sfxLoop();
  renderQueue();
  updateLoopBtn();
  pulseTemp($("robotBtn"), 700);
  if (state.queue.length === 1) pulseTemp($("runBtn"), 1600);
  var phrase;
  if (cmd === "F") phrase = repeat === 2 ? "Forward two times!" : "Forward! One step.";
  else if (cmd === "L") phrase = repeat === 2 ? "Turn left two times!" : "Turn left!";
  else phrase = repeat === 2 ? "Turn right two times!" : "Turn right!";
  var n = state.queue.length;
  speak(phrase + " Plan has " + numWord(n) + (n === 1 ? " arrow." : " arrows."));
}
function onLoopTap() {
  unlockAudio();
  var btn = $("loopBtn");
  if (state.running || state.celebrating) { wiggle(btn); waitSpeech(); return; }
  if (!loopUnlockedNow()) {
    wiggle(btn); sfxGentle();
    speak("Two times is locked! Finish boards to unlock it!");
    return;
  }
  if (state.loopArmed) {
    state.loopArmed = false;
    sfxPop();
    speak("Two times off.");
  } else {
    state.loopArmed = true;
    sfxLoop();
    speak("Two times! Now tap a direction. It will go two times!");
    pulseTemp($("forwardBtn"), 1800);
  }
  updateLoopBtn();
}
function onClearTap() {
  unlockAudio();
  var wasRunning = state.running;
  state.runToken++;
  state.running = false;
  state.celebrating = false;
  $("controlRow").classList.remove("running");
  $("robotBtn").classList.remove("bump");
  $("robotBtn").classList.remove("celebrate");
  clearEl($("burstLayer"));
  state.queue = [];
  state.loopArmed = false;
  if (state.level) resetRobotToStart();
  placeRobot();
  renderQueue();
  updateLoopBtn();
  sfxClear();
  var speech = wasRunning
    ? "Stopped! All clear! Robot is back at start. Tap a big arrow!"
    : "All clear! Plan empty. Robot is back at start. Tap a big arrow!";
  setPrompt("\uD83E\uDD16 \uD83D\uDC46", "All clear! Make a new plan!", speech);
  pulseTemp($("forwardBtn"), 1800);
}

/* ---------------- running the plan ---------------- */
function bumpRobot() {
  var btn = $("robotBtn");
  btn.classList.remove("bump");
  void btn.offsetWidth;
  btn.classList.add("bump");
  setTimeout(function () { btn.classList.remove("bump"); }, 540);
}
function finishFail(kind, token) {
  clearChipHighlights();
  state.running = false;
  $("controlRow").classList.remove("running");
  sfxGentle();
  if (state.starBtn) pulseTemp(state.starBtn, 2200);
  pulseTemp($("queuePanel"), 1600);
  if (kind === "bump") {
    setPrompt("\uD83E\uDD16 \u270B", "Ouch! Robot stopped!",
      "Ouch! Robot bumped and stopped! Tap a chip to take it out, or tap Clear, then tap GO again!");
  } else {
    setPrompt("\uD83E\uDD16 \u2B50 \u2753", "Not on the star yet!",
      "Robot stopped, but it is not on the star. Look at the star! Fix your plan and tap GO! Robot goes back to start.");
  }
  setTimeout(function () {
    if (token !== state.runToken) return;
    resetRobotToStart();
    placeRobot();
    pulseTemp($("robotBtn"), 1200);
  }, 1300);
}
function finishSuccess(token) {
  clearChipHighlights();
  var chips = $("queueInner").querySelectorAll(".cmd-chip"), i;
  for (i = 0; i < chips.length; i++) chips[i].classList.add("done-run");
  state.running = false;
  state.celebrating = true;
  $("controlRow").classList.remove("running");
  state.successes++;
  updateProgress();
  sfxCorrect();
  burstStars();
  showPop("\u2B50");
  var rb = $("robotBtn");
  rb.classList.remove("celebrate");
  void rb.offsetWidth;
  rb.classList.add("celebrate");
  var praises = [
    "Yay! Robot found the star! Super coding!",
    "Yes! Robot is on the star! Great plan!",
    "Hooray! You coded robot to the star!",
    "Wonderful! Robot got the star!"
  ];
  var praise = pickLine(praises, state.lastPraise);
  state.lastPraise = praise;
  var speech = praise;
  if (state.successes === 2) speech += " The next board opens the two times button!";
  setPrompt("\u2B50 \uD83E\uDD16 \uD83C\uDF89", "Yes! Robot got the star!", speech);
  setTimeout(function () {
    if (token !== state.runToken) return;
    rb.classList.remove("celebrate");
    newLevel("next");
  }, 2400);
}
function startRun() {
  unlockAudio();
  if (state.running || state.celebrating) { wiggle($("runBtn")); waitSpeech(); return; }
  if (!state.queue.length) {
    wiggle($("runBtn")); sfxGentle();
    speak("No arrows yet! Tap a big arrow first!");
    pulseTemp($("forwardBtn"), 1800);
    return;
  }
  if (state.loopArmed) {
    wiggle($("loopBtn")); sfxGentle();
    speak("Tap a direction first! Two times is waiting for the next arrow.");
    pulseTemp($("forwardBtn"), 1600);
    return;
  }
  var lvl = state.level;
  state.runToken++;
  var token = state.runToken;
  resetRobotToStart();
  placeRobot();
  clearChipHighlights();
  state.running = true;
  state.execLog = [];
  $("controlRow").classList.add("running");
  var steps = [], i, j, c;
  for (i = 0; i < state.queue.length; i++) {
    c = state.queue[i];
    for (j = 0; j < c.repeat; j++) steps.push({ cmd: c.cmd, chip: i, rep: j, reps: c.repeat });
  }
  var opens = ["Here we go!", "Robot is moving!", "Watch robot go!"];
  var opening = pickLine(opens, state.lastRunOpen);
  state.lastRunOpen = opening;
  setPrompt("\uD83E\uDD16 \u25B6", "Robot is going!", opening);
  var idx = 0, moveCount = 0;
  function schedule() {
    if (token !== state.runToken) return;
    if (idx >= steps.length) {
      if (state.robot.x === lvl.star.x && state.robot.y === lvl.star.y) finishSuccess(token);
      else finishFail("offstar", token);
      return;
    }
    var stp = steps[idx];
    idx++;
    highlightChip(stp.chip, stp.rep, stp.reps);
    var again = stp.reps > 1 && stp.rep > 0;
    if (stp.cmd === "L" || stp.cmd === "R") {
      if (stp.cmd === "L") state.robot.dir = (state.robot.dir + 3) % 4;
      else state.robot.dir = (state.robot.dir + 1) % 4;
      placeRobot();
      sfxTurn(stp.cmd === "L");
      state.execLog.push(stp.cmd);
      speak((stp.cmd === "L" ? "Turn left!" : "Turn right!") + (again ? " Again!" : ""));
      setTimeout(schedule, 720);
      return;
    }
    var nx = state.robot.x + RBGen.DX[state.robot.dir];
    var ny = state.robot.y + RBGen.DY[state.robot.dir];
    if (!RBGen.inBounds(lvl.size, nx, ny) || isWallAt(nx, ny)) {
      state.execLog.push("BUMP");
      bumpRobot();
      sfxBump();
      speak("Ouch! Bump!");
      setTimeout(function () {
        if (token !== state.runToken) return;
        finishFail("bump", token);
      }, 850);
      return;
    }
    state.robot.x = nx;
    state.robot.y = ny;
    placeRobot();
    moveCount++;
    sfxStep(moveCount);
    state.execLog.push("F");
    speak("Forward!" + (again ? " Again!" : ""));
    setTimeout(schedule, 780);
  }
  setTimeout(schedule, 380);
}

/* ---------------- levels ---------------- */
var OPEN_LINES = [
  "New board! Guide robot to the star! Tap arrows, then tap GO!",
  "A new puzzle! Robot wants that star. Make a plan with the arrows!",
  "Here is a new board! Tap arrows to tell robot where to go!"
];
function newLevel(reason) {
  var gen = RBGen.genLevel(Math.random, state.successes, state.prevKey);
  state.prevKey = gen.key;
  state.level = gen;
  state.runToken++;
  var token = state.runToken;
  state.queue = [];
  state.loopArmed = false;
  state.running = false;
  state.celebrating = false;
  state.execLog = [];
  $("controlRow").classList.remove("running");
  $("robotBtn").classList.remove("bump");
  $("robotBtn").classList.remove("celebrate");
  clearEl($("burstLayer"));
  resetRobotToStart();
  renderBoard();
  renderQueue();
  updateLoopBtn();
  updateProgress();
  placeRobot();
  fitBoard();
  setTimeout(fitBoard, 120);
  setTimeout(fitBoard, 450);
  window.setTimeout(function () { if (token === state.runToken) fitBoard(); }, 900);

  var justUnlocked = gen.loopUnlocked && reason === "next" && state.successes === 2;
  var pics, text, speech;
  if (reason === "start") {
    pics = "\uD83E\uDD16 \u2B50 \uD83D\uDC46";
    text = "Guide robot to the star!";
    speech = "Robot wants the star! Tap a big arrow to make a plan. Then tap GO!";
  } else if (justUnlocked) {
    pics = "\uD83E\uDD16 \uD83D\uDD01 \u2B50";
    text = "New! 2 times button!";
    speech = "New button! Two times! Tap two times, then tap a direction. That one goes two times!";
    pulseTemp($("loopBtn"), 3000);
  } else if (reason === "new") {
    pics = "\uD83C\uDFB2 \uD83E\uDD16 \u2B50";
    text = "New board! Find the star!";
    speech = "New board! New star and new walls! Guide robot to the star!";
  } else {
    var line = pickLine(OPEN_LINES, state.lastOpen);
    state.lastOpen = line;
    pics = "\uD83E\uDD16 \u2B50 \uD83D\uDC46";
    text = "Guide robot to the star!";
    speech = line;
    if (gen.loopUnlocked && Math.random() < 0.45) speech += " Remember the two times button!";
  }
  setPrompt(pics, text, speech);
  pulseTemp($("forwardBtn"), 1800);
}
function onNewBoardTap() {
  unlockAudio();
  if (state.running || state.celebrating) { wiggle($("newBtn")); waitSpeech(); return; }
  sfxPop();
  newLevel("new");
}

/* ---------------- controls ---------------- */
$("forwardBtn").addEventListener("click", function () { addCommand("F"); });
$("turnLeftBtn").addEventListener("click", function () { addCommand("L"); });
$("turnRightBtn").addEventListener("click", function () { addCommand("R"); });
$("loopBtn").addEventListener("click", function () { onLoopTap(); });
$("clearBtn").addEventListener("click", function () { onClearTap(); });
$("runBtn").addEventListener("click", function () { startRun(); });
$("newBtn").addEventListener("click", function () { onNewBoardTap(); });
$("robotBtn").addEventListener("click", function () { onRobotTap(); });
$("promptBtn").addEventListener("click", function () { unlockAudio(); sfxPop(); speak(state.promptSpeech || state.lastSpeech); });
$("titleBtn").addEventListener("click", function () { unlockAudio(); sfxPop(); speak(state.promptSpeech || state.lastSpeech); });
$("speakBtn").addEventListener("click", function () { unlockAudio(); sfxPop(); speak(state.promptSpeech || state.lastSpeech); });
$("queuePanel").addEventListener("click", function (e) {
  unlockAudio();
  var t = e.target;
  while (t && t !== this) {
    if (t.tagName && t.tagName.toUpperCase() === "BUTTON") return;
    t = t.parentNode;
  }
  sfxPop();
  speak(queueSpeech());
});
$("queuePanel").addEventListener("keydown", function (e) {
  if (e.keyCode === 13 || e.keyCode === 32) { unlockAudio(); sfxPop(); speak(queueSpeech()); }
});
$("muteBtn").addEventListener("click", function () {
  unlockAudio();
  state.muted = !state.muted;
  var b = $("muteBtn");
  b.textContent = state.muted ? "\uD83D\uDD07" : "\uD83D\uDD0A";
  b.setAttribute("aria-pressed", state.muted ? "true" : "false");
  b.setAttribute("aria-label", state.muted ? "Sound back on" : "Sound off");
  if (state.muted) stopSpeech();
  else { sfxPop(); speak(state.promptSpeech || state.lastSpeech); }
});
$("parentsBtn").addEventListener("click", function () {
  unlockAudio(); sfxPop();
  $("parentsPanel").hidden = false;
});
$("closeParentsBtn").addEventListener("click", function () {
  unlockAudio(); sfxPop();
  $("parentsPanel").hidden = true;
});
$("talkBtn").addEventListener("click", function () {
  unlockAudio();
  var b = $("talkBtn");
  state.talkOn = !state.talkOn;
  b.setAttribute("aria-pressed", state.talkOn ? "true" : "false");
  if (!state.talkOn) stopSpeech(); else speak("Talking on!");
});
$("soundBtn").addEventListener("click", function () {
  unlockAudio();
  var b = $("soundBtn");
  state.soundOn = !state.soundOn;
  b.setAttribute("aria-pressed", state.soundOn ? "true" : "false");
  sfxPop();
});
$("parentsCaption").addEventListener("click", function () {
  unlockAudio(); sfxPop();
  speak(this.textContent);
});
$("parentsCaption").addEventListener("keydown", function (e) {
  if (e.keyCode === 13 || e.keyCode === 32) { unlockAudio(); sfxPop(); speak(this.textContent); }
});

/* init */
$("robotArt").innerHTML = ROBOT_SVG;
try { if ("speechSynthesis" in window) window.speechSynthesis.getVoices(); } catch (e) {}
newLevel("start");
window.addEventListener("resize", fitBoard, false);
window.addEventListener("orientationchange", function () {
  window.setTimeout(fitBoard, 60);
  window.setTimeout(fitBoard, 350);
  window.setTimeout(fitBoard, 900);
}, false);

/* ================================================================
   iOS 10 / Safari 10.1 bridge (adapted from kids-number-line).
   Sloppy-tap rule: NO distance/duration budget. A tap fires iff the
   touch ENDS (re-hit-tested via elementFromPoint, resolved through
   SVG/text children) on the same interactive element it started on.
   touchmove is blocked on the play surface to stop scroll/bounce.
   Visible height: app height = innerHeight minus the 144px iPad
   Safari bar reserve (standalone excluded), with vp-short classes.
   ================================================================ */
(function () {
  function manualMatch(el, sel) {
    try {
      if (!sel) return false;
      var c = sel.charAt(0);
      if (c === "#") return el.id === sel.slice(1);
      if (c === ".") {
        if (el.classList && el.classList.contains) return el.classList.contains(sel.slice(1));
        var cls = (el.className && el.className.baseVal !== undefined) ? el.className.baseVal : (el.className || "");
        return (" " + String(cls) + " ").indexOf(" " + sel.slice(1) + " ") >= 0;
      }
      if (c === "[") {
        var attr = sel.slice(1, sel.length - 1).split("=")[0];
        return !!(el.hasAttribute && el.hasAttribute(attr));
      }
      return ((el.tagName || el.localName || "") + "").toLowerCase() === sel.toLowerCase();
    } catch (err) { return false; }
  }
  function elMatches(el, sel) {
    if (!el || el.nodeType !== 1) return false;
    var m = null;
    try { m = el.matches || el.webkitMatchesSelector; } catch (err) { m = null; }
    if (m) {
      try { return !!m.call(el, sel); } catch (err) { return manualMatch(el, sel); }
    }
    return manualMatch(el, sel);
  }
  function nearestInteractive(el) {
    var narratable = null;
    while (el && el.nodeType === 1) {
      if (elMatches(el, "button")) return el;
      if (!narratable && (elMatches(el, "[data-narrate]"))) narratable = el;
      el = el.parentNode;
    }
    return narratable;
  }
  var supEl = null, supUntil = 0, supManualDone = false;
  document.addEventListener("click", function (e) {
    if (!supEl) return;
    if (Date.now() > supUntil) { supEl = null; return; }
    if (nearestInteractive(e.target) === supEl) {
      if (!supManualDone) { supManualDone = true; return; }
      supEl = null;
      if (e.stopPropagation) e.stopPropagation();
      if (e.preventDefault) e.preventDefault();
    }
  }, true);
  function dispatchClick(el) {
    if (el.click) { el.click(); return; }
    try {
      var ev = document.createEvent("MouseEvents");
      ev.initMouseEvent("click", true, true, window, 0, 0, 0, 0, 0, false, false, false, false, 0, null);
      el.dispatchEvent(ev);
    } catch (err) {}
  }
  function fireTap(el) {
    supEl = el; supUntil = Date.now() + 1000; supManualDone = false;
    try { dispatchClick(el); } catch (err) {}
    supManualDone = true;
    window.setTimeout(function () { if (Date.now() > supUntil) supEl = null; }, 1100);
  }
  var touchStart = null;
  document.addEventListener("touchstart", function (e) {
    try {
      var t = e.touches && e.touches[0];
      touchStart = t ? { x: t.clientX, y: t.clientY, time: Date.now(), el: nearestInteractive(e.target) } : null;
    } catch (err) { touchStart = null; }
  }, false);
  document.addEventListener("touchcancel", function () { touchStart = null; }, false);
  document.addEventListener("touchend", function (e) {
    if (!touchStart) return;
    var t = e.changedTouches && e.changedTouches[0];
    var start = touchStart;
    touchStart = null;
    if (!start.el || start.el.disabled) return;
    var endEl = null, probed = false;
    if (t) {
      try {
        var ptEl = document.elementFromPoint(t.clientX, t.clientY);
        if (ptEl) { probed = true; endEl = nearestInteractive(ptEl); }
      } catch (err) { endEl = null; }
    }
    if (!probed) {
      try { endEl = nearestInteractive((t && t.target) || e.target); } catch (err) { endEl = null; }
    }
    if (endEl !== start.el) return;
    if (e.preventDefault) e.preventDefault();
    fireTap(start.el);
  }, false);
  document.addEventListener("touchmove", function (e) {
    if (e.preventDefault) e.preventDefault();
  }, false);
  document.addEventListener("gesturestart", function (e) { if (e.preventDefault) e.preventDefault(); });
  function visibleHeight() {
    var h = window.innerHeight || (document.documentElement && document.documentElement.clientHeight) || 0;
    if (!h) return 0;
    var ua = navigator.userAgent || "";
    var isIPadSafari = /iPad/.test(ua) && /Safari\//.test(ua) && !/CriOS|FxiOS/.test(ua) && !navigator.standalone;
    if (isIPadSafari) h -= 144;
    return h > 200 ? h : window.innerHeight || h;
  }
  function setAppHeight() {
    var h = visibleHeight();
    if (!h) return;
    var app = document.getElementById("app");
    if (app) app.style.height = h + "px";
    var cls = document.documentElement.classList;
    if (cls) {
      if (h <= 700) cls.add("vp-short"); else cls.remove("vp-short");
      if (h <= 560) cls.add("vp-veryshort"); else cls.remove("vp-veryshort");
    }
    try { if (window.__RB && window.__RB.fitBoard) window.__RB.fitBoard(); } catch (err) {}
  }
  setAppHeight();
  window.addEventListener("resize", setAppHeight, false);
  window.addEventListener("orientationchange", function () {
    window.setTimeout(setAppHeight, 60);
    window.setTimeout(setAppHeight, 350);
    window.setTimeout(setAppHeight, 900);
  }, false);
  window.addEventListener("load", setAppHeight, false);
  document.addEventListener("DOMContentLoaded", setAppHeight, false);
  window.setTimeout(setAppHeight, 400);
  window.setTimeout(setAppHeight, 1000);
})();
