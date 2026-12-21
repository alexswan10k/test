"use strict";
/* Pattern Play — a hear-it / see-it / tap-it pattern game for pre-readers.
   Strict ES5 for iOS 10 Safari (iPad 4). No build step, no network, no
   external assets. Audio starts only after the first tap (Web Audio
   guarded, falls back to silent visual play); speechSynthesis is guarded;
   the game is fully playable silently by shape, colour and highlight. */

function $(id) { return document.getElementById(id); }
function randInt(lo, hi) { return lo + Math.floor(Math.random() * (hi - lo + 1)); }
function pickLine(arr) {
  var i = randInt(0, arr.length - 1);
  if (arr.length > 1 && arr[i] === state.lastLine) i = (i + 1) % arr.length;
  state.lastLine = arr[i];
  return arr[i];
}

var SYM = PatGen.SYM;
var PROMPT_TEXT = "What comes next?";
var PROMPT_SPEECH = "What comes next? Tap a shape!";
var HOME_SPEECH = "Listen to the pattern, then tap the shape that comes next!";
var TITLE_SPEECH = "Pattern Play! Listen to the pattern, then tap the shape that comes next.";
var PRAISE_LINES = [
  "Yes! You made a pattern!",
  "Wonderful! That's right!",
  "Super pattern! Well done!",
  "Amazing! You got it!"
];
var WRONG_LINES = [
  "Almost! Listen again.",
  "Good try! Let's hear it again.",
  "Nice try! Listen once more."
];
var TEMPO_LISTEN = { on: 430, gap: 130 };
var TEMPO_CELEBRATE = { on: 340, gap: 90 };
var BEFORE_FIRST = 450, WRONG_PAUSE = 1500, FILL_TO_LOOP = 700, BETWEEN_MS = 650;

var state = {
  screen: "home",
  phase: "home",          /* home | playing | waiting | wrong | celebrating | between */
  audioCreated: false,
  gestured: false,
  talkOn: true, soundOn: true, muted: false,
  trayLive: false,
  successes: 0,
  level: 0,
  roundNo: 0,
  round: null,
  prevKey: null,
  promptPics: "",
  promptSpeech: HOME_SPEECH,
  lastSpeech: "",
  praise: "",
  lastLine: "",
  toneCount: 0,
  lastTone: "",
  lastFx: ""
};
window.__PP = { state: state, gen: PatGen, version: 1 };

/* ---------------- audio (created lazily on the first tap only) ---------------- */
var actx = null, masterGain = null;
function initAudio() {
  if (actx) return;
  try {
    var AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    actx = new AC();
    masterGain = actx.createGain();
    masterGain.gain.value = 0.55;
    masterGain.connect(actx.destination);
    state.audioCreated = true;
  } catch (e) { actx = null; masterGain = null; }
}
function unlockAudio() {
  state.gestured = true;
  initAudio();
  if (actx && (actx.state === "suspended" || actx.state === "interrupted")) {
    try { actx.resume(); } catch (e) {}
  }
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
    if (freqB && freqB !== freqA) osc.frequency.exponentialRampToValueAtTime(Math.max(20, freqB), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.24, t0 + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g); g.connect(masterGain);
    osc.start(t0); osc.stop(t0 + dur + 0.05);
    state.toneCount++;
  } catch (e) {}
}
function playTone(symId, dur, vol) {
  var s = SYM[symId];
  if (!s) return;
  state.lastTone = symId;
  tone(s.freq, s.freq, dur || 0.44, s.wave, vol || 0.26, 0);
}
function sfxPop() { state.lastFx = "pop"; tone(620, 880, 0.11, "sine", 0.18, 0); }
function sfxGentle() {
  /* gentle descending "aww", never a buzzer */
  state.lastFx = "gentle";
  tone(233.08, 196.00, 0.26, "triangle", 0.16, 0);
  tone(196.00, 174.61, 0.32, "triangle", 0.14, 0.22);
}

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
    u.rate = 0.9; u.pitch = 1.12;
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
function bump(el, cls, ms) {
  if (!el) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  setTimeout(function () { el.classList.remove(cls); }, ms || 520);
}
function showScreen(name) {
  state.screen = name;
  $("screen-home").classList.toggle("active", name === "home");
  $("screen-game").classList.toggle("active", name === "game");
}
function setPrompt(pics, text, speech, praise) {
  $("promptPics").textContent = pics;
  $("promptText").textContent = text;
  state.promptPics = pics;
  state.promptSpeech = speech || text;
  $("promptBtn").classList.toggle("praise", !!praise);
  $("patternWrap").classList.toggle("celebrate", !!praise);
}
function setTrayLive(on) {
  state.trayLive = !!on;
  $("trayWrap").classList.toggle("live", !!on);
  $("choiceRow").classList.toggle("live", !!on);
}

/* ---------------- shape icons (inline SVG, white on the symbol colour) ---------------- */
var SHAPE_ART = {
  circle: '<circle cx="50" cy="50" r="38" fill="#fff"/>',
  star: '<path d="M50 7 L60.6 36.4 L91.9 37.4 L67.1 56.6 L75.9 86.6 L50 69 L24.1 86.6 L32.9 56.6 L8.1 37.4 L39.4 36.4 Z" fill="#fff"/>',
  moon: '<path d="M72 19 A38 38 0 1 0 72 81 A32 32 0 1 1 72 19 Z" fill="#fff"/>',
  heart: '<path d="M50 89 C 20 67, 7 47, 7 32 C 7 16, 21 8, 35 8 C 44 8, 50 14, 50 22 C 50 14, 56 8, 65 8 C 79 8, 93 16, 93 32 C 93 47, 80 67, 50 89 Z" fill="#fff"/>',
  diamond: '<path d="M50 5 L93 50 L50 95 L7 50 Z" fill="#fff"/>'
};
function shapeSvg(id) {
  return '<svg viewBox="0 0 100 100" focusable="false" aria-hidden="true">' + (SHAPE_ART[id] || SHAPE_ART.circle) + "</svg>";
}

/* ---------------- rendering ---------------- */
function renderPattern(r) {
  var row = $("patternRow"), i;
  clearEl(row);
  row.setAttribute("data-count", String(r.length));
  for (i = 0; i < r.length; i++) {
    (function (idx) {
      var b = document.createElement("button"), sym;
      b.type = "button";
      b.setAttribute("data-step", String(idx));
      if (idx === r.blank) {
        b.className = "step blank";
        b.setAttribute("data-blank", "1");
        b.setAttribute("aria-label", "Mystery step. Tap to hear the clue");
        b.innerHTML = '<span class="qmark" aria-hidden="true">?</span>';
      } else {
        sym = SYM[r.pattern[idx]];
        b.className = "step sym-" + sym.id;
        b.style.backgroundColor = sym.color;
        b.setAttribute("aria-label", sym.name);
        b.innerHTML = shapeSvg(sym.id);
      }
      b.addEventListener("click", function () { onStepTap(idx, b); });
      row.appendChild(b);
    })(i);
  }
}
function renderChoices(r) {
  var row = $("choiceRow"), i;
  clearEl(row);
  for (i = 0; i < r.choices.length; i++) {
    (function (id) {
      var sym = SYM[id], b = document.createElement("button");
      b.type = "button";
      b.className = "choice-btn sym-" + id;
      b.style.backgroundColor = sym.color;
      b.setAttribute("data-symbol", id);
      b.setAttribute("aria-label", sym.name);
      b.innerHTML = shapeSvg(id) + '<span class="choice-lab">' + sym.name + "</span>";
      b.addEventListener("click", function () { onChoice(id, b); });
      row.appendChild(b);
    })(r.choices[i]);
  }
}
function getStep(i) {
  var row = $("patternRow"), kids = row ? row.children : [], k;
  for (k = 0; k < kids.length; k++) {
    if (kids[k].getAttribute("data-step") === String(i)) return kids[k];
  }
  return null;
}
function clearStepStates() {
  var row = $("patternRow"), kids = row ? row.children : [], k;
  for (k = 0; k < kids.length; k++) kids[k].classList.remove("active", "asking");
}
function setStepState(i, cls) {
  var b = getStep(i);
  if (!b) return;
  b.classList.remove("active", "asking");
  if (cls) b.classList.add(cls);
}
function fillBlank(r, symId) {
  var b = getStep(r.blank), sym = SYM[symId];
  if (!b) return;
  b.className = "step filled sym-" + sym.id;
  b.style.backgroundColor = sym.color;
  b.setAttribute("aria-label", sym.name);
  b.innerHTML = shapeSvg(sym.id);
  bump(b, "pop", 520);
}
function burstConfetti() {
  var layer = $("confettiLayer"), icons = ["⭐", "✨", "🎉", "🌟"], i, s, d;
  clearEl(layer);
  for (i = 0; i < 12; i++) {
    s = mkEl("span", "confetti", icons[i % icons.length]);
    s.style.left = (4 + i * 8 + randInt(0, 5)) + "%";
    d = (Math.random() * 0.35).toFixed(2) + "s";
    s.style.webkitAnimationDelay = d;
    s.style.animationDelay = d;
    s.style.fontSize = (26 + randInt(0, 15)) + "px";
    layer.appendChild(s);
  }
  setTimeout(function () { clearEl(layer); }, 2100);
}

/* ---------------- playback (setTimeout stepping, never a busy loop) ---------------- */
var playTimer = null, playToken = 0;
function cancelPlay() {
  playToken++;
  if (playTimer) { clearTimeout(playTimer); playTimer = null; }
}
function playPattern(r, loops, tempo, onDone) {
  cancelPlay();
  var token = playToken, idx = 0, loop = 0;
  clearStepStates();
  function step() {
    if (token !== playToken) return;
    if (idx >= r.length) {
      loop++;
      if (loop >= loops) { onDone(); return; }
      idx = 0;
      playTimer = setTimeout(step, 280);
      return;
    }
    var i = idx;
    if (i === r.blank && !r.filled) {
      /* pause at the blank slot and wait for the child */
      setStepState(i, "asking");
      onDone();
      return;
    }
    setStepState(i, "active");
    playTone(r.pattern[i], tempo.on / 1000 + 0.02, 0.26);
    idx++;
    playTimer = setTimeout(function () {
      if (token !== playToken) return;
      setStepState(i, "");
      playTimer = setTimeout(step, tempo.gap);
    }, tempo.on);
  }
  playTimer = setTimeout(step, 60);
}

/* ---------------- round flow ---------------- */
function startListen(intro) {
  var r = state.round;
  if (!r || r.filled) return;
  cancelPlay();
  state.phase = "playing";
  setTrayLive(false);
  setPrompt("👂", PROMPT_TEXT, PROMPT_SPEECH, false);
  if (intro) speak(intro);
  playPattern(r, 1, TEMPO_LISTEN, function () {
    if (state.round !== r || state.phase !== "playing") return;
    state.phase = "waiting";
    setTrayLive(true);
    speak(PROMPT_SPEECH);
  });
}
function startRound() {
  cancelPlay();
  stopSpeech();
  state.level = PatGen.levelFor(state.successes);
  var r = PatGen.genRound(Math.random, state.level, state.prevKey);
  state.prevKey = r.key;
  state.round = r;
  state.roundNo++;
  state.praise = "";
  renderPattern(r);
  renderChoices(r);
  setTrayLive(false);
  setPrompt("👂", PROMPT_TEXT, PROMPT_SPEECH, false);
  state.phase = "playing";
  playTimer = setTimeout(function () {
    if (state.round !== r || state.phase !== "playing") return;
    startListen();
  }, BEFORE_FIRST);
}
function startGame() {
  state.successes = 0;
  state.roundNo = 0;
  state.prevKey = null;
  state.round = null;
  state.praise = "";
  $("app").className = "";
  showScreen("game");
  startRound();
}
function goHome() {
  cancelPlay();
  stopSpeech();
  state.round = null;
  state.phase = "home";
  state.praise = "";
  state.lastFx = "";
  clearStepStates();
  clearEl($("patternRow"));
  clearEl($("choiceRow"));
  setTrayLive(false);
  setPrompt("👂", PROMPT_TEXT, PROMPT_SPEECH, false);
  $("app").className = "home-mode";
  showScreen("home");
  speak("Tap the green Play button to start!");
}
function previewChoice(symId, btn) {
  var sym = SYM[symId];
  if (!sym) return;
  playTone(symId, 0.46, 0.28);
  bump(btn, "tap-pop", 360);
  speak(sym.say + "!");
}
function onChoice(symId, btn) {
  var r = state.round;
  unlockAudio();
  if (!r) return;
  if (state.phase === "waiting") {
    if (symId === r.answer) onCorrect(symId, btn);
    else onWrong(symId, btn);
    return;
  }
  /* listening / feedback / celebration: a tap previews that button's tone */
  previewChoice(symId, btn);
}
function onStepTap(i, btn) {
  var r = state.round, sym;
  unlockAudio();
  if (!r) return;
  if (i === r.blank && !r.filled) {
    speak(PROMPT_SPEECH);
    bump(btn, "wiggle", 520);
    return;
  }
  sym = SYM[r.pattern[i]];
  playTone(sym.id, 0.44, 0.24);
  bump(btn, "tap-pop", 360);
  speak(sym.say + "!");
}
function onWrong(symId, btn) {
  var r = state.round, msg;
  cancelPlay();
  state.phase = "wrong";
  setTrayLive(false);
  sfxGentle();
  bump(btn, "wiggle", 520);
  bump(getStep(r.blank), "wiggle", 520);
  msg = pickLine(WRONG_LINES);
  setPrompt("🤔", msg, msg, false);
  speak(msg);
  playTimer = setTimeout(function () {
    if (state.round !== r || state.phase !== "wrong") return;
    startListen();
  }, WRONG_PAUSE);
}
function onCorrect(symId, btn) {
  var r = state.round, praise;
  cancelPlay();
  var token = playToken;
  state.phase = "celebrating";
  setTrayLive(false);
  r.filled = true;
  fillBlank(r, symId);
  playTone(symId, 0.5, 0.3);          /* the right tone plays at once */
  bump(btn, "tap-pop", 360);
  praise = pickLine(PRAISE_LINES);
  state.praise = praise;
  setPrompt("🎉", praise, praise, true);
  burstConfetti();
  speak(praise);
  /* then the completed pattern loops 2-3 times in celebration */
  playTimer = setTimeout(function () {
    if (token !== playToken || state.round !== r) return;
    playPattern(r, r.loops, TEMPO_CELEBRATE, function () {
      state.phase = "between";
      playTimer = setTimeout(function () {
        state.successes++;
        startRound();
      }, BETWEEN_MS);
    });
  }, FILL_TO_LOOP);
}
function doReplay(intro) {
  var r = state.round;
  unlockAudio();
  if (!r) return;
  sfxPop();
  if (r.filled) { speak(state.praise || "You did it!"); return; }
  startListen(intro);
}

/* ---------------- top bar + home + tray label + parents ---------------- */
$("homeBtn").addEventListener("click", function () {
  unlockAudio();
  sfxPop();
  if (state.screen === "home") { bump(this, "tap-pop", 360); speak("Tap the green Play button to start!"); }
  else goHome();
});
$("titleBtn").addEventListener("click", function () {
  unlockAudio();
  sfxPop();
  bump(this, "tap-pop", 360);
  speak(TITLE_SPEECH);
});
$("replayBtn").addEventListener("click", function () {
  bump(this, "tap-pop", 360);
  doReplay("Listen!");
});
$("playBtn").addEventListener("click", function () {
  unlockAudio();
  sfxPop();
  startGame();
});
$("homePrompt").addEventListener("click", function () {
  unlockAudio();
  sfxPop();
  bump(this, "tap-pop", 360);
  speak(HOME_SPEECH);
});
$("promptBtn").addEventListener("click", function () {
  unlockAudio();
  if (state.round && state.round.filled) {
    sfxPop();
    bump(this, "tap-pop", 360);
    speak(state.praise || "You did it!");
  } else {
    doReplay("Listen! What comes next?");
  }
});
$("trayLabel").addEventListener("click", function () {
  unlockAudio();
  sfxPop();
  bump(this, "tap-pop", 360);
  speak(state.trayLive ? "Tap the shape that comes next!" : "Listen to the pattern, then tap the shape that comes next!");
});
$("trayLabel").addEventListener("keydown", function (e) {
  if (e.keyCode === 13 || e.keyCode === 32) { sfxPop(); speak(state.trayLive ? "Tap the shape that comes next!" : "Listen to the pattern, then tap the shape that comes next!"); }
});
$("muteBtn").addEventListener("click", function () {
  unlockAudio();
  state.muted = !state.muted;
  var b = $("muteBtn");
  b.textContent = state.muted ? "\uD83D\uDD07" : "\uD83D\uDD0A";
  b.setAttribute("aria-pressed", state.muted ? "true" : "false");
  b.setAttribute("aria-label", state.muted ? "Sound back on" : "Sound off");
  if (state.muted) stopSpeech();
  else { sfxPop(); speak(state.promptSpeech || HOME_SPEECH); }
});
$("parentsBtn").addEventListener("click", function () {
  unlockAudio();
  sfxPop();
  $("parentsPanel").hidden = false;
});
$("closeParentsBtn").addEventListener("click", function () {
  sfxPop();
  $("parentsPanel").hidden = true;
});
$("talkBtn").addEventListener("click", function () {
  state.talkOn = !state.talkOn;
  this.setAttribute("aria-pressed", state.talkOn ? "true" : "false");
  if (!state.talkOn) stopSpeech(); else speak("Talking on!");
});
$("soundBtn").addEventListener("click", function () {
  state.soundOn = !state.soundOn;
  this.setAttribute("aria-pressed", state.soundOn ? "true" : "false");
  sfxPop();
});
$("parentsTitle").addEventListener("click", function () {
  unlockAudio();
  sfxPop();
  speak("Grown-ups controls.");
});
$("parentsCaption").addEventListener("click", function () {
  unlockAudio();
  sfxPop();
  speak("Each shape has its own colour, shape and gentle note. Talking and sounds can be turned off. Patterns are freshly made every round.");
});

/* init */
try { if ("speechSynthesis" in window) window.speechSynthesis.getVoices(); } catch (e) {}

/* ================================================================
   iOS 10 / Safari 10.1 bridge (adapted from kids-number-line /
   kids-physics-logic pass 2). Sloppy-tap rule: NO distance/duration
   budget. A tap fires iff the touch ENDS (re-hit-tested via
   elementFromPoint, resolved through SVG/text children) on the same
   interactive element it started on. touchmove is blocked on the play
   surface to stop scroll/bounce. Visible height: --app-height =
   innerHeight minus the 144px iPad Safari bar reserve (standalone
   excluded), with vp-short / vp-veryshort classes.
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
