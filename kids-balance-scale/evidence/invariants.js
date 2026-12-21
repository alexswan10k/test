// Node generation-harness for Balance Scale (run: node invariants.js [root])
// Extracts the pure procgen script block from index.html, runs it in a vm
// sandbox, and verifies every generated puzzle is solvable with the offered
// inventory (subset-sum DP), plus bounds, decoys and variety checks.
var fs = require("fs"), vm = require("vm"), path = require("path");
var root = process.argv[2] || path.join(__dirname, "..", "..");
var html = fs.readFileSync(path.join(root, "kids-balance-scale/index.html"), "utf8");
var m = html.match(/<script>([\s\S]*?)<\/script>/);
if (!m) { console.log("FAIL: no procgen script block found"); process.exit(1); }
var sb = { console: console }; sb.window = sb; vm.createContext(sb);
vm.runInContext(m[1], sb);
var G = sb.window.BSGen;
var fails = [];
function ok(c, msg) { if (!c) fails.push(msg); }
function sum(a) { return a.reduce(function (s, x) { return s + x; }, 0); }
function sortedArr(a) { return a.slice().sort(function (x, y) { return x - y; }); }
function multisetMinus(a, b) {
  var counts = {}, out = [], i;
  b.forEach(function (x) { counts[x] = (counts[x] || 0) + 1; });
  a.forEach(function (x) {
    if (counts[x] > 0) counts[x]--; else out.push(x);
  });
  return out;
}
function subsetSums(vals) {
  var reachable = { 0: true }, i, sums;
  for (i = 0; i < vals.length; i++) {
    sums = Object.keys(reachable).map(Number);
    sums.forEach(function (s) { reachable[s + vals[i]] = true; });
  }
  return reachable;
}
var totalsByLevel = { 0: {}, 1: {}, 2: {} };
var distinctKeys = {};
var shapeSeen = {}, colorSeen = {};
var totalChecked = 0;
[0, 1, 2].forEach(function (level) {
  var prevKey = null, i;
  for (i = 0; i < 1500; i++) {
    var pz = G.genPuzzle(Math.random, level, prevKey);
    totalChecked++;
    ok(pz.key !== prevKey, "lv" + level + " back-to-back identical key " + pz.key);
    prevKey = pz.key;
    distinctKeys[pz.key] = 1;
    totalsByLevel[level][pz.total] = 1;
    ok(pz.left.length >= 1 && pz.left.length <= 4, "lv" + level + " left count " + pz.left.length);
    ok(pz.solutionPips.length >= 1 && pz.solutionPips.length <= 4, "lv" + level + " solution count " + pz.solutionPips.length);
    ok(pz.left.every(function (b) { return b.pips >= 1 && b.pips <= 3; }), "lv" + level + " left pips 1..3");
    ok(pz.inventory.every(function (b) { return b.pips >= 1 && b.pips <= 3; }), "lv" + level + " inv pips 1..3");
    var leftPips = pz.left.map(function (b) { return b.pips; });
    var invPips = pz.inventory.map(function (b) { return b.pips; });
    ok(JSON.stringify(sortedArr(leftPips)) === JSON.stringify(sortedArr(pz.leftPips)), "lv" + level + " leftPips match specs");
    ok(sum(leftPips) === pz.total, "lv" + level + " left sum " + sum(leftPips) + " != total " + pz.total);
    ok(sum(pz.solutionPips) === pz.total, "lv" + level + " solution sum != total");
    ok(sum(invPips) === sum(pz.solutionPips) + sum(pz.decoyPips), "lv" + level + " inventory sum = solution+decoys");
    var decoyRest = multisetMinus(sortedArr(invPips), sortedArr(pz.solutionPips));
    ok(JSON.stringify(decoyRest) === JSON.stringify(sortedArr(pz.decoyPips)), "lv" + level + " inventory minus solution != decoys");
    ok(pz.decoyPips.length >= 1 && pz.decoyPips.length <= 2, "lv" + level + " decoy count " + pz.decoyPips.length);
    ok(pz.inventory.length >= 2 && pz.inventory.length <= 6, "lv" + level + " inventory count " + pz.inventory.length);
    var reach = subsetSums(invPips);
    ok(!!reach[pz.total], "lv" + level + " NOT solvable: total " + pz.total + " inv [" + invPips.join(",") + "]");
    // unique shape+colour combos across the whole puzzle
    var seen = {}, dup = false;
    pz.left.concat(pz.inventory).forEach(function (b) {
      var k = b.shape + ":" + b.color;
      if (seen[k]) dup = true;
      seen[k] = 1;
      shapeSeen[b.shape] = (shapeSeen[b.shape] || 0) + 1;
      colorSeen[b.color] = (colorSeen[b.color] || 0) + 1;
    });
    ok(!dup, "lv" + level + " duplicate shape:colour combo");
    if (level === 0) ok(pz.total >= 3 && pz.total <= 5, "lv0 total " + pz.total);
    if (level === 1) ok(pz.total >= 4 && pz.total <= 7, "lv1 total " + pz.total);
    if (level === 2) ok(pz.total >= 6 && pz.total <= 9, "lv2 total " + pz.total);
  }
});
var expectWords = { 0: "zero", 1: "one", 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine" };
Object.keys(expectWords).forEach(function (k) {
  ok(G.numberWord(+k) === expectWords[k], "word " + k + " got " + G.numberWord(+k));
});
["circle", "square", "triangle", "star", "diamond", "heart", "cat", "fish"].forEach(function (s) {
  ok((shapeSeen[s] || 0) > 100, "shape " + s + " rarely generated: " + (shapeSeen[s] || 0));
});
["red", "orange", "yellow", "green", "blue", "purple", "teal"].forEach(function (c) {
  ok((colorSeen[c] || 0) > 100, "colour " + c + " rarely generated: " + (colorSeen[c] || 0));
});
ok(Object.keys(distinctKeys).length > 300, "low puzzle variety: " + Object.keys(distinctKeys).length);
console.log("puzzles checked:", totalChecked);
console.log("distinct puzzle keys:", Object.keys(distinctKeys).length);
console.log("shape counts:", JSON.stringify(shapeSeen));
console.log("colour counts:", JSON.stringify(colorSeen));
console.log("totals lv0:", Object.keys(totalsByLevel[0]).join(","));
console.log("totals lv1:", Object.keys(totalsByLevel[1]).join(","));
console.log("totals lv2:", Object.keys(totalsByLevel[2]).join(","));
console.log("FAILURES:", fails.length);
fails.slice(0, 20).forEach(function (f) { console.log("FAIL:", f); });
process.exit(fails.length ? 1 : 0);
