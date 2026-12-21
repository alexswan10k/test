// Node generation-harness for Robot Programmer (run: node invariants.js [path-to-repo-root])
var fs = require("fs"), vm = require("vm"), path = require("path");
var root = process.argv[2] || path.join(__dirname, "..", "..");
var sb = { console: console }; sb.window = sb; vm.createContext(sb);
vm.runInContext(fs.readFileSync(path.join(root, "kids-robot-programmer/procgen.js"), "utf8"), sb);
var G = sb.window.RBGen, fails = [], total = {};
function ok(c, m) { if (!c) fails.push(m); }
function uniqCells(a) {
  var s = {}, i, k;
  for (i = 0; i < a.length; i++) { k = a[i].x + "." + a[i].y; if (s[k]) return false; s[k] = 1; }
  return true;
}
[0, 1, 2, 7].forEach(function (succ) {
  var prevKey = null, i, keys = {};
  for (i = 0; i < 300; i++) {
    var lv = G.genLevel(Math.random, succ, prevKey);
    var tag = "succ" + succ + " #" + i + " " + lv.key;
    ok(lv.key !== prevKey, "back-to-back identical level " + tag);
    prevKey = lv.key;
    keys[lv.key] = 1;
    total["succ" + succ] = (total["succ" + succ] || 0) + 1;
    ok(lv.size === (succ >= 2 ? 6 : 5), "size for succ " + succ + " got " + lv.size + " " + tag);
    ok(lv.loopUnlocked === (succ >= 2), "loopUnlocked succ " + succ + " " + tag);
    ok(lv.walls.length >= 2 && lv.walls.length <= 4, "wall count 2-4 got " + lv.walls.length + " " + tag);
    ok(uniqCells(lv.walls), "walls unique " + tag);
    ok(lv.start.x >= 0 && lv.start.x < lv.size && lv.start.y >= 0 && lv.start.y < lv.size, "start in bounds " + tag);
    ok(lv.star.x >= 0 && lv.star.x < lv.size && lv.star.y >= 0 && lv.star.y < lv.size, "star in bounds " + tag);
    ok(!(lv.start.x === lv.star.x && lv.start.y === lv.star.y), "start != star " + tag);
    ok(lv.start.dir >= 0 && lv.start.dir <= 3, "start dir " + tag);
    ok(!G.isWall(lv.walls, lv.start.x, lv.start.y), "no wall on start " + tag);
    ok(!G.isWall(lv.walls, lv.star.x, lv.star.y), "no wall on star " + tag);
    var w;
    for (w = 0; w < lv.walls.length; w++) {
      ok(lv.walls[w].x >= 0 && lv.walls[w].x < lv.size && lv.walls[w].y >= 0 && lv.walls[w].y < lv.size, "wall in bounds " + tag);
    }
    // Generator guarantee: a solution exists, and replaying it lands on
    // the star with no bump, never leaving the board.
    var sol = G.solve(lv);
    ok(!!sol, "solvable (BFS pose search) " + tag);
    if (sol) {
      ok(sol.commands.join(",") === lv.solution.join(","), "stored solution matches solver " + tag);
      ok(sol.moves >= 2 && sol.moves <= 6, "solution moves 2-6 got " + sol.moves + " " + tag);
      ok(sol.commands.length >= 3 && sol.commands.length <= 12, "solution length 3-12 got " + sol.commands.length + " " + tag);
      var sim = G.simulate(lv, lv.solution);
      ok(sim.bumpAt === -1, "solution has no bump (bumpAt " + sim.bumpAt + ") " + tag);
      ok(sim.onStar === true, "solution ends on star " + tag);
    }
    // Every single command stays inside the board or is a turn (no hidden exits).
    var pose = { x: lv.start.x, y: lv.start.y, dir: lv.start.dir }, ci, nxt;
    for (ci = 0; ci < lv.solution.length; ci++) {
      nxt = G.applyCommand(lv.size, lv.walls, pose.x, pose.y, pose.dir, lv.solution[ci]);
      ok(!!nxt, "step " + ci + " legal " + tag);
      if (nxt) pose = nxt;
    }
  }
  var distinct = Object.keys(keys).length;
  console.log("succ=" + succ + ": 300 levels, distinct keys " + distinct);
  ok(distinct >= 250, "strong randomization: >=250 distinct of 300 for succ " + succ + " got " + distinct);
});
// Deterministic replay: a fixed command list on a hand-built level.
var hand = { size: 5, start: { x: 0, y: 4, dir: 0 }, star: { x: 4, y: 0 }, walls: [{ x: 1, y: 1 }, { x: 3, y: 2 }] };
var handSol = G.solve(hand);
ok(!!handSol, "hand-built level solvable");
ok(G.simulate(hand, handSol.commands).onStar === true, "hand-built solution lands star");
var blocked = { size: 5, start: { x: 0, y: 0, dir: 1 }, star: { x: 4, y: 4 }, walls: [{ x: 1, y: 0 }, { x: 0, y: 1 }] };
ok(G.solve(blocked) === null, "walled-in start is reported unsolvable (generator would reject it)");
console.log("counts:", JSON.stringify(total));
console.log("FAILURES:", fails.length);
fails.slice(0, 20).forEach(function (f) { console.log("FAIL:", f); });
process.exit(fails.length ? 1 : 0);
