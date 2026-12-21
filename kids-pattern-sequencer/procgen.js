"use strict";
/* Pattern Play — procedural pattern generation (ES5, no dependencies).
   Pure generation: genRound(rng, level, prevKey) builds a fresh rule-based
   pattern (repeat, pairs, mirror, AAB...), a random length for the level,
   a random blank position (never the first step), a shuffled choice tray
   and 2-3 celebration loops. Never repeats prevKey back-to-back.
   Exposed as window.PatGen for the in-page verification harness. */
(function (global) {
  /* Fixed symbol <-> colour <-> shape <-> tone table. Every cue is
     redundant: colour + shape silhouette + pentatonic pitch. */
  var SYMBOLS = [
    { id: "circle",  name: "Circle",  say: "circle",  color: "#2563eb", freq: 261.63, wave: "sine" },
    { id: "star",    name: "Star",    say: "star",    color: "#d97706", freq: 293.66, wave: "triangle" },
    { id: "moon",    name: "Moon",    say: "moon",    color: "#7c3aed", freq: 329.63, wave: "sine" },
    { id: "heart",   name: "Heart",   say: "heart",   color: "#e11d48", freq: 392.00, wave: "triangle" },
    { id: "diamond", name: "Diamond", say: "diamond", color: "#059669", freq: 440.00, wave: "sine" }
  ];
  var SYM = {}, SYMBOL_IDS = [], si;
  for (si = 0; si < SYMBOLS.length; si++) {
    SYM[SYMBOLS[si].id] = SYMBOLS[si];
    SYMBOL_IDS.push(SYMBOLS[si].id);
  }

  function randInt(rng, lo, hi) {
    return lo + Math.floor(rng() * (hi - lo + 1));
  }
  function shuffle(rng, arr) {
    var a = arr.slice(), i, j, tmp;
    for (i = a.length - 1; i > 0; i--) {
      j = Math.floor(rng() * (i + 1));
      tmp = a[i]; a[i] = a[j]; a[j] = tmp;
    }
    return a;
  }
  function distinct(arr) {
    var out = [], seen = {}, i, v;
    for (i = 0; i < arr.length; i++) {
      v = arr[i];
      if (!seen[v]) { seen[v] = true; out.push(v); }
    }
    return out;
  }

  /* Pattern rules. s = [A, B, C] symbol ids chosen at random.
     Every position of every rule is uniquely determined by the rule. */
  var RULES = [
    { id: "repeat2", label: "AB AB", lens: [4, 5, 6], syms: 2,
      make: function (n, s) { var p = [], i; for (i = 0; i < n; i++) p.push(s[i % 2]); return p; } },
    { id: "pairs", label: "AA BB", lens: [4, 5, 6], syms: 2,
      make: function (n, s) { var p = [], i; for (i = 0; i < n; i++) p.push(s[Math.floor(i / 2) % 2]); return p; } },
    { id: "pairs3", label: "AA BB CC", lens: [6], syms: 3,
      make: function (n, s) { var p = [], i; for (i = 0; i < n; i++) p.push(s[Math.floor(i / 2) % 3]); return p; } },
    { id: "repeat3", label: "ABC ABC", lens: [5, 6], syms: 3,
      make: function (n, s) { var p = [], i; for (i = 0; i < n; i++) p.push(s[i % 3]); return p; } },
    { id: "mirror", label: "ABBA", lens: [4, 5, 6], syms: function (n) { return n === 4 ? 2 : 3; },
      make: function (n, s) {
        var half = Math.ceil(n / 2), p = [], i;
        for (i = 0; i < half; i++) p.push(s[i]);
        for (i = n - half - 1; i >= 0; i--) p.push(p[i]);
        return p;
      } },
    { id: "aab", label: "AAB AAB", lens: [6], syms: 2,
      make: function (n, s) { var p = [], i; for (i = 0; i < n; i++) p.push(s[i % 3 === 2 ? 1 : 0]); return p; } }
  ];
  var RULE_BY_ID = {};
  (function () { for (var i = 0; i < RULES.length; i++) RULE_BY_ID[RULES[i].id] = RULES[i]; })();

  /* Level ladder: row grows 4 -> 6 and choices 3 -> 4 as successes pile up. */
  var LEVELS = [
    { minLen: 4, maxLen: 4, choices: 3, rules: ["repeat2", "pairs", "mirror"] },
    { minLen: 4, maxLen: 5, choices: 3, rules: ["repeat2", "pairs", "mirror"] },
    { minLen: 5, maxLen: 5, choices: 4, rules: ["repeat2", "repeat3", "pairs", "mirror"] },
    { minLen: 5, maxLen: 6, choices: 4, rules: ["repeat2", "repeat3", "pairs", "pairs3", "mirror", "aab"] },
    { minLen: 6, maxLen: 6, choices: 4, rules: ["repeat2", "repeat3", "pairs", "pairs3", "mirror", "aab"] }
  ];

  function levelFor(successes) {
    var lv = Math.max(0, Math.floor(successes || 0));
    return Math.min(lv, LEVELS.length - 1);
  }
  function symsFor(rule, len) {
    return typeof rule.syms === "function" ? rule.syms(len) : rule.syms;
  }
  function applicable(ruleIds, len) {
    var out = [], i, r;
    for (i = 0; i < ruleIds.length; i++) {
      r = RULE_BY_ID[ruleIds[i]];
      if (r && r.lens.indexOf(len) >= 0) out.push(r);
    }
    return out;
  }

  function genRound(rng, level, prevKey) {
    var lv = Math.max(0, Math.min(LEVELS.length - 1, Math.floor(level || 0)));
    var cfg = LEVELS[lv], best = null, attempt, len, cands, rule, symCount, picked, pattern, blank;
    var inPat, extras, choices, key, loops, i;
    for (attempt = 0; attempt < 40; attempt++) {
      len = randInt(rng, cfg.minLen, cfg.maxLen);
      cands = applicable(cfg.rules, len);
      rule = cands[randInt(rng, 0, cands.length - 1)];
      symCount = symsFor(rule, len);
      picked = shuffle(rng, SYMBOL_IDS).slice(0, symCount);
      pattern = rule.make(len, picked);
      blank = randInt(rng, 1, len - 1);
      inPat = distinct(pattern);
      extras = shuffle(rng, SYMBOL_IDS.filter(function (id) { return inPat.indexOf(id) < 0; }));
      choices = shuffle(rng, inPat.concat(extras.slice(0, Math.max(0, cfg.choices - inPat.length))));
      loops = rng() < 0.5 ? 2 : 3;
      key = rule.id + "|" + pattern.join(",") + "|" + blank;
      best = {
        level: lv, length: len, rule: rule.id, ruleLabel: rule.label,
        pattern: pattern, blank: blank, answer: pattern[blank],
        choices: choices, loops: loops, key: key, filled: false
      };
      if (key !== prevKey) break;
    }
    return best;
  }

  global.PatGen = {
    SYMBOLS: SYMBOLS, SYM: SYM, SYMBOL_IDS: SYMBOL_IDS,
    RULES: RULES, RULE_BY_ID: RULE_BY_ID, LEVELS: LEVELS,
    randInt: randInt, shuffle: shuffle, distinct: distinct,
    levelFor: levelFor, symsFor: symsFor, applicable: applicable,
    genRound: genRound
  };
})(window);
