#!/usr/bin/env python3
"""Headless-Chrome (Playwright) verification for Robot Programmer over file://.

Forces the hard baseline: PointerEvent deleted, legacy-gap class forced,
speechSynthesis replaced by a spy. Core controls are driven with synthetic
sloppy touch sequences handled only by the page touch bridge (wander,
hold, corner, edge, SVG-leaf starts). Queue -> RUN -> clear, a wall bump,
two auto-solved boards, the locked-then-unlocked 2-times loop chip, and
the grown-ups panel are all exercised. Screenshot + console evidence in
this evidence/ folder.
"""
import json, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "index.html").resolve().as_uri()
EV = ROOT / "evidence"
EV.mkdir(exist_ok=True)

INIT_JS = r"""
(function () {
  try { delete window.PointerEvent; } catch (e) {}
  try { Object.defineProperty(window, 'PointerEvent', { value: undefined, configurable: true }); } catch (e) {}
  try {
    if (document.documentElement) document.documentElement.classList.add('legacy-gap');
    document.addEventListener('DOMContentLoaded', function () {
      document.documentElement.classList.add('legacy-gap');
    });
  } catch (e) {}
  window.__speech = [];
  window.__clickCounts = {};
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  try {
    Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: {
      speak: function (u) { window.__speech.push(u.text); },
      cancel: function () {},
      getVoices: function () { return []; }
    } });
  } catch (e) {
    window.speechSynthesis = {
      speak: function (u) { window.__speech.push(u.text); },
      cancel: function () {},
      getVoices: function () { return []; }
    };
  }
  function ni(el) {
    while (el && el.nodeType === 1) {
      var tag = (el.tagName || '').toUpperCase();
      if (tag === 'BUTTON' || (el.hasAttribute && el.hasAttribute('data-narrate'))) return el;
      el = el.parentNode;
    }
    return null;
  }
  function keyFor(el) {
    if (!el) return '';
    if (el.id) return '#' + el.id;
    if (el.getAttribute && el.getAttribute('data-kind')) {
      return 'tile:' + el.getAttribute('data-kind') + ':' + el.getAttribute('data-x') + ':' + el.getAttribute('data-y');
    }
    if (el.getAttribute && el.getAttribute('data-chip') !== null) return 'chip:' + el.getAttribute('data-chip');
    var cls = String(el.className || '').replace(/hint-pulse/g, '').replace(/wiggle/g, '').replace(/running|done-run/g, '').replace(/\s+/g, ' ').replace(/^\s+|\s+$/g, '');
    return cls + '|' + (el.textContent || '').trim().slice(0, 24);
  }
  window.__ni = ni; window.__keyFor = keyFor;
  document.addEventListener('click', function (e) {
    var b = ni(e.target);
    if (b) { var k = keyFor(b); window.__clickCounts[k] = (window.__clickCounts[k] || 0) + 1; }
  }, false);
  window.__sloppyStart = function (sel, opts) {
    var el = document.querySelector(sel);
    if (!el) return { error: 'no el ' + sel };
    var r = el.getBoundingClientRect();
    var x, y;
    if (opts.corner) { x = r.left + 14; y = r.top + 14; }
    else if (opts.edge) { x = r.right - 6; y = r.top + r.height / 2; }
    else { x = r.left + r.width / 2; y = r.top + r.height / 2; }
    var sx = x, sy = y, ex = x, ey = y;
    if (opts.wander) {
      sx = Math.max(r.left + 6, x - 18); sy = Math.max(r.top + 6, y - 14);
      ex = Math.min(r.right - 8, x + 30); ey = Math.min(r.bottom - 8, y + 20);
    }
    var startTarget;
    if (opts.leaf) {
      var n = el.querySelector('svg');
      if (n) { while (n.firstElementChild) n = n.firstElementChild; startTarget = n; }
      else startTarget = el;
    } else {
      startTarget = document.elementFromPoint(sx, sy) || el;
    }
    function mkT(cx, cy) {
      return new Touch({ identifier: 12345, target: startTarget, clientX: cx, clientY: cy,
                         pageX: cx, pageY: cy, radiusX: 10, radiusY: 10 });
    }
    function fire(type, cx, cy, touches) {
      var ev = new TouchEvent(type, { bubbles: true, cancelable: true,
        touches: touches, targetTouches: touches, changedTouches: touches });
      startTarget.dispatchEvent(ev);
    }
    var t0 = mkT(sx, sy);
    fire('touchstart', sx, sy, [t0]);
    if (opts.wander) {
      var tm = mkT((sx + ex) / 2, (sy + ey) / 2); fire('touchmove', (sx + ex) / 2, (sy + ey) / 2, [tm]);
      var tm2 = mkT(ex, ey); fire('touchmove', ex, ey, [tm2]);
    }
    window.__pendingTap = { target: startTarget, ex: ex, ey: ey };
    return { elKey: keyFor(el) };
  };
  window.__sloppyEnd = function () {
    var p = window.__pendingTap;
    if (!p) return { error: 'no pending tap' };
    var t = new Touch({ identifier: 12345, target: p.target, clientX: p.ex, clientY: p.ey,
                        pageX: p.ex, pageY: p.ey, radiusX: 10, radiusY: 10 });
    var ev = new TouchEvent('touchend', { bubbles: true, cancelable: true,
      touches: [], targetTouches: [], changedTouches: [t] });
    p.target.dispatchEvent(ev);
    window.__pendingTap = null;
    return { ok: true };
  };
})();
"""

STATE_JS = """(() => { const s = window.__RB.state; if (!s) return null;
  const o = { successes: s.successes, queue: s.queue, loopArmed: s.loopArmed,
    running: s.running, celebrating: s.celebrating, robot: s.robot,
    promptSpeech: s.promptSpeech, lastSpeech: s.lastSpeech,
    talkOn: s.talkOn, soundOn: s.soundOn, muted: s.muted, execLog: s.execLog.slice() };
  if (s.level) o.level = { size: s.level.size, start: s.level.start, star: s.level.star,
    walls: s.level.walls, solution: s.level.solution, loopUnlocked: s.level.loopUnlocked, key: s.level.key };
  return o; })()"""

MEASURE_JS = """(() => {
  const app = document.getElementById('app'); const ar = app.getBoundingClientRect();
  const bad = [], small = [];
  document.querySelectorAll('button, [data-narrate]').forEach(el => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const tag = el.id || el.className || el.tagName;
    if (r.height < 59.5 || r.width < 40) small.push({ el: String(tag), w: Math.round(r.width), h: Math.round(r.height) });
    if (r.bottom > ar.bottom + 2 || r.right > window.innerWidth + 2 || r.left < ar.left - 2 || r.top < ar.top - 2)
      bad.push({ el: String(tag), rect: [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)], appBottom: Math.round(ar.bottom) });
  });
  return { bad, small, appBottom: ar.bottom, inner: [window.innerWidth, window.innerHeight] }; })()"""

matrix = []
failures = []
errors = []
shots = {}

def expect(cond, label):
    if not cond:
        failures.append(label)
        raise AssertionError(label)
    print("  ok:", label)

def sloppy(page, selector, variant="plain", leaf=False, label=None):
    opts = {"wander": "wander" in variant, "corner": variant == "corner",
            "edge": variant == "edge", "leaf": leaf}
    start = page.evaluate("([s, o]) => window.__sloppyStart(s, o)", [selector, opts])
    expect("error" not in start, f"sloppy start {label or selector}: {start}")
    key = start["elKey"]
    before = page.evaluate("(k) => window.__clickCounts[k] || 0", key)
    if "hold" in variant:
        time.sleep(1.25)
    page.evaluate("() => window.__sloppyEnd()")
    page.wait_for_timeout(300)
    after = page.evaluate("(k) => window.__clickCounts[k] || 0", key)
    delta = after - before
    matrix.append({"target": label or selector, "variant": variant, "leaf": leaf, "fires": delta})
    print(f"  tap {variant:13s} leaf={leaf} {label or selector}: fires={delta}")
    expect(delta == 1, f"exactly once: {label or selector} {variant} fires={delta}")
    return delta

def st(page):
    return page.evaluate(STATE_JS)

def click_js(page, selector):
    # JS .click() within 1s of a bridge tap on the SAME element is eaten by
    # the duplicate-suppression window; wait it out (harness artefact only).
    page.wait_for_timeout(1050)
    page.evaluate("(s) => { const e = document.querySelector(s); if (!e) throw new Error('missing ' + s); e.click(); }", selector)
    page.wait_for_timeout(180)

def wait_until(page, pred_js, label, timeout_s=15):
    deadline = time.time() + timeout_s
    last = None
    while time.time() < deadline:
        last = page.evaluate(pred_js)
        if last:
            return last
        page.wait_for_timeout(150)
    raise AssertionError(f"timeout waiting: {label}; last={last}")

def solve_current(page, label, use_loop=False, success_shot=None):
    """Drive the on-screen buttons with the generator solution. Returns
    True if a board was solved, False if use_loop found no doubled step."""
    cur = st(page)
    sol = cur["level"]["solution"]
    before_succ = cur["successes"]
    before_key = cur["level"]["key"]
    plan = []  # list of (cmd, loop_first)
    used_loop = False
    i = 0
    while i < len(sol):
        if use_loop and not used_loop and i + 1 < len(sol) and sol[i + 1] == sol[i]:
            plan.append((sol[i], True))
            used_loop = True
            i += 2
        else:
            plan.append((sol[i], False))
            i += 1
    if use_loop and not used_loop:
        print(f"  note: {label}: solution {sol} has no doubled step; loop-solve skipped")
        return False
    click_js(page, "#clearBtn")
    sel = {"F": "#forwardBtn", "L": "#turnLeftBtn", "R": "#turnRightBtn"}
    for cmd, loop_first in plan:
        if loop_first:
            click_js(page, "#loopBtn")
            expect(st(page)["loopArmed"] is True, f"{label}: loop armed before {cmd}")
        click_js(page, sel[cmd])
    q = st(page)["queue"]
    expanded = []
    for c in q:
        expanded += [c["cmd"]] * c["repeat"]
    expect(expanded == sol, f"{label}: queued plan expands to generator solution {sol} (got {expanded})")
    if use_loop:
        expect(len(q) == len(sol) - 1, f"{label}: loop chip groups the doubled step ({len(q)} chips for {len(sol)} steps)")
    click_js(page, "#runBtn")
    exec_snapshot = None
    deadline = time.time() + 30
    while time.time() < deadline:
        cur = st(page)
        if cur["successes"] > before_succ:
            exec_snapshot = cur["execLog"]
            if success_shot:
                page.screenshot(path=str(EV / success_shot))
                shots["success"] = success_shot
            break
        page.wait_for_timeout(120)
    expect(exec_snapshot is not None, f"{label}: run succeeded (successes {before_succ} -> {st(page)['successes']})")
    expect(exec_snapshot == sol, f"{label}: executed steps equal solution {sol} (got {exec_snapshot})")
    wait_until(page, "(() => { const s = window.__RB.state; return s.level && s.level.key !== %r && !s.running; })()" % before_key,
               f"{label}: automatic new level after success", 12)
    cur = st(page)
    expect(cur["queue"] == [], f"{label}: new level starts with an empty plan")
    print(f"  ok: {label}: solved, new level {cur['level']['key']} size={cur['level']['size']} loop={cur['level']['loopUnlocked']}")
    return True

def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(
            viewport={"width": 1024, "height": 768}, has_touch=True,
            user_agent=("Mozilla/5.0 (iPad; CPU OS 10_0 like Mac OS X) AppleWebKit/602.1.50 "
                        "(KHTML, like Gecko) Version/10.0 Mobile/14A345 Safari/602.1"))
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))
        page.on("console", lambda m: errors.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page.add_init_script(INIT_JS)
        page.goto(URL)
        page.wait_for_timeout(700)
        print("URL:", URL)
        print("PointerEvent typeof:", page.evaluate("typeof window.PointerEvent"))
        print("legacy-gap:", page.evaluate("document.documentElement.classList.contains('legacy-gap')"))
        expect(page.evaluate("typeof window.PointerEvent") == "undefined", "PointerEvent deleted")
        expect(page.evaluate("document.documentElement.classList.contains('legacy-gap')"), "legacy-gap forced")
        expect(page.evaluate("window.__speech.length") == 0, "no speech before first tap (autoplay guard)")
        cur = st(page)
        expect(cur["level"]["size"] == 5 and cur["level"]["loopUnlocked"] is False, "first board is 5x5 with loop locked")
        expect(cur["queue"] == [] and cur["successes"] == 0, "starts empty, zero successes")
        page.screenshot(path=str(EV / "01-first-board-1024x768.png")); shots["first"] = "01-first-board-1024x768.png"

        # ---------- procgen invariants in page ----------
        print("== procgen invariants (in page, 450 boards) ==")
        inv = page.evaluate("""(() => {
          const G = window.__RB.gen; let checked = 0, distinct = {}, prev = null, bad = [];
          [0, 1, 2].forEach(succ => {
            let p2 = null;
            for (let i = 0; i < 150; i++) {
              const lv = G.genLevel(Math.random, succ, p2); p2 = lv.key; distinct[lv.key] = 1; checked++;
              const sol = G.solve(lv);
              if (!sol) { bad.push('unsolvable ' + lv.key); continue; }
              const sim = G.simulate(lv, lv.solution);
              if (!sim.onStar || sim.bumpAt !== -1) bad.push('bad replay ' + lv.key);
              if (lv.walls.length < 2 || lv.walls.length > 4) bad.push('walls ' + lv.key);
              if (succ >= 2 && lv.size !== 6) bad.push('size ' + lv.key);
              if (succ < 2 && lv.size !== 5) bad.push('size ' + lv.key);
            }
          });
          return { checked, distinct: Object.keys(distinct).length, bad: bad.slice(0, 5) };
        })()""")
        print("  invariants:", inv)
        expect(inv["checked"] == 450 and inv["bad"] == [], "450 generated boards solvable, replay lands on star, no bump")
        expect(inv["distinct"] >= 430, f"strong randomization in page ({inv['distinct']}/450 distinct keys)")

        # ---------- real touchscreen tap ----------
        print("== real touchscreen tap ==")
        box = page.locator("#forwardBtn").bounding_box()
        page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.wait_for_timeout(400)
        expect(st(page)["queue"] == [{"cmd": "F", "repeat": 1}], "real touchscreen tap queues Forward")
        expect(page.evaluate("window.__speech.length") >= 1, "speech fires after first real tap")

        # ---------- sloppy matrix on controls / tiles ----------
        print("== sloppy taps: build a plan ==")
        sloppy(page, "#clearBtn", "plain", label="clear after real tap")
        expect(st(page)["queue"] == [], "clear empties the plan")
        sloppy(page, "#forwardBtn", "wander", label="forward (wander)")
        sloppy(page, "#turnLeftBtn", "leaf", leaf=True, label="turn left (SVG leaf)")
        sloppy(page, "#turnRightBtn", "hold", label="turn right (hold)")
        q = st(page)["queue"]
        expect([c["cmd"] for c in q] == ["F", "L", "R"], f"plan chips in tapped order: {q}")
        s_before = len(page.evaluate("window.__speech"))
        sloppy(page, "#promptBtn", "corner", label="prompt bubble (corner)")
        sp = page.evaluate("window.__speech")
        expect(len(sp) == s_before + 1 and sp[-1] == st(page)["promptSpeech"], "prompt tap re-speaks prompt exactly once")
        sloppy(page, "#robotBtn", "edge", label="robot (edge)")
        expect("Robot looks" in st(page)["lastSpeech"], f"robot tap narrates facing + star: {st(page)['lastSpeech']!r}")
        sloppy(page, '[data-kind="star"]', "wander", label="star tile")
        expect(st(page)["lastSpeech"].startswith("Star!"), "star tile narrates the star goal")
        sloppy(page, '[data-kind="wall"]', "plain", label="wall tile")
        expect("wall" in st(page)["lastSpeech"].lower(), "wall tile narrates the wall")
        click_js(page, '[data-kind="start"]')
        expect("Start square" in st(page)["lastSpeech"], "start tile narrates (JS click under robot overlay)")
        click_js(page, "#queuePanel")
        expect(st(page)["lastSpeech"].startswith("Your plan:"), f"plan panel narrates the queue: {st(page)['lastSpeech']!r}")
        sloppy(page, "#loopBtn", "plain", label="locked loop button")
        expect("locked" in st(page)["lastSpeech"].lower(), "locked loop button explains itself")
        expect(st(page)["loopArmed"] is False and len(st(page)["queue"]) == 3, "locked loop tap changes nothing")
        page.screenshot(path=str(EV / "02-plan-chips-1024x768.png")); shots["plan"] = "02-plan-chips-1024x768.png"
        m = page.evaluate(MEASURE_JS)
        print("  measure with plan at 1024x768:", m["small"][:4], "overflow:", m["bad"][:3])
        expect(m["bad"] == [] and m["small"] == [], "1024x768: nothing off-screen, every target >=60px tall")
        sloppy(page, '.cmd-chip[data-chip="0"]', "plain", label="first chip (tap to remove)")
        q = st(page)["queue"]
        expect([c["cmd"] for c in q] == ["L", "R"], f"tapping a chip removes exactly that chip: {q}")
        expect("Took out forward" in st(page)["lastSpeech"], "chip removal narrates what was taken out")

        # ---------- clear + empty run ----------
        print("== clear + empty GO ==")
        sloppy(page, "#clearBtn", "wander", label="clear button (wander)")
        cur = st(page)
        expect(cur["queue"] == [] and cur["robot"] == cur["level"]["start"], "clear resets robot to start pose")
        sloppy(page, "#runBtn", "plain", label="GO with empty plan")
        expect(st(page)["running"] is False and "No arrows" in st(page)["lastSpeech"], "empty GO asks for arrows, does not run")

        # ---------- gentle bump failure ----------
        print("== wall/edge bump keeps the plan ==")
        for i in range(6):
            sloppy(page, "#forwardBtn", "plain", label=f"forward x6 (#{i+1})")
        expect(len(st(page)["queue"]) == 6, "six forwards queued")
        sloppy(page, "#runBtn", "plain", label="GO into trouble")
        wait_until(page, "(() => window.__RB.state.execLog.indexOf('BUMP') >= 0)()", "bump executed", 15)
        page.screenshot(path=str(EV / "03-bump-stop-1024x768.png")); shots["bump"] = "03-bump-stop-1024x768.png"
        wait_until(page, "(() => !window.__RB.state.running && window.__RB.state.robot.x === window.__RB.state.level.start.x && window.__RB.state.robot.y === window.__RB.state.level.start.y && window.__RB.state.robot.dir === window.__RB.state.level.start.dir)()",
                   "robot returned to start after bump", 12)
        cur = st(page)
        expect(len(cur["queue"]) == 6, "queue kept after bump (one-tap clear still available)")
        expect(cur["successes"] == 0, "bump is not a success")
        expect("bumped" in cur["promptSpeech"], f"bump prompts a gentle retry: {cur['promptSpeech']!r}")

        # ---------- solve two boards; loop unlocks at board 3 ----------
        print("== auto-solve board 1 ==")
        solve_current(page, "board 1", success_shot="04-star-success-1024x768.png")
        expect(st(page)["successes"] == 1, "one success after board 1")
        print("== auto-solve board 2 ==")
        solve_current(page, "board 2")
        cur = st(page)
        expect(cur["successes"] == 2, "two successes")
        expect(cur["level"]["size"] == 6 and cur["level"]["loopUnlocked"] is True,
               f"board 3 is 6x6 with loop unlocked (size={cur['level']['size']})")
        loop_cls = page.evaluate("document.getElementById('loopBtn').className + '|' + document.getElementById('loopBtn').getAttribute('data-locked')")
        expect("locked" not in loop_cls and "|0" in loop_cls, f"loop button revealed unlocked: {loop_cls}")
        page.screenshot(path=str(EV / "05-loop-board-6x6-1024x768.png")); shots["loopboard"] = "05-loop-board-6x6-1024x768.png"
        m = page.evaluate(MEASURE_JS)
        print("  measure 6x6 board at 1024x768:", m["small"][:4], "overflow:", m["bad"][:3])
        expect(m["bad"] == [] and m["small"] == [], "6x6 board at 1024x768: nothing off-screen, targets >=60px")

        # ---------- loop semantics: next command goes twice ----------
        print("== 2-times loop chip ==")
        click_js(page, "#clearBtn")
        sloppy(page, "#loopBtn", "wander", label="loop button (wander)")
        expect(st(page)["loopArmed"] is True, "loop armed")
        expect("go two times" in st(page)["lastSpeech"], "loop tap narrates the deal")
        sloppy(page, "#turnLeftBtn", "leaf", leaf=True, label="turn left after loop (SVG leaf)")
        cur = st(page)
        expect(cur["queue"] == [{"cmd": "L", "repeat": 2}], f"next command grouped as a 2x chip: {cur['queue']}")
        expect(cur["loopArmed"] is False, "loop consumed by that one command")
        chip_cls = page.evaluate("document.querySelector('.cmd-chip').className")
        badge = page.evaluate("document.querySelector('.cmd-chip .chip-badge').textContent")
        expect("looped" in chip_cls and "2" in badge, f"chip shows the 2x badge/grouping ({chip_cls!r}, badge {badge!r})")
        page.screenshot(path=str(EV / "06-loop-chip-1024x768.png")); shots["loopchip"] = "06-loop-chip-1024x768.png"
        sloppy(page, "#runBtn", "hold", label="GO with loop chip (hold)")
        wait_until(page, "(() => { const e = window.__RB.state.execLog; return e.length >= 2 && e[0] === 'L' && e[1] === 'L'; })()",
                   "loop executed L,L", 12)
        wait_until(page, "(() => !window.__RB.state.running)()", "loop run finished", 12)
        expect(st(page)["execLog"] == ["L", "L"], f"loop chip ran its command exactly twice: {st(page)['execLog']}")
        wait_until(page, "(() => window.__RB.state.robot.x === window.__RB.state.level.start.x && window.__RB.state.robot.dir === window.__RB.state.level.start.dir)()",
                   "robot back at start after off-star loop run", 12)
        expect(st(page)["queue"] == [{"cmd": "L", "repeat": 2}], "loop chip kept after the run for fixing")

        # ---------- solve a board using the loop when the solution doubles ----------
        print("== loop-assisted solve (if the board doubles a step) ==")
        solved_loop = solve_current(page, "board 3 with loop", use_loop=True)
        if solved_loop:
            expect(st(page)["successes"] == 3, "loop-assisted solve counted a success")

        # ---------- new board button randomizes ----------
        print("== new board button ==")
        before_key = st(page)["level"]["key"]
        succ_before = st(page)["successes"]
        click_js(page, "#newBtn")
        cur = st(page)
        expect(cur["level"]["key"] != before_key and cur["successes"] == succ_before and cur["queue"] == [],
               "new-board button deals a different board, same progress")
        expect("New board" in cur["lastSpeech"], "new-board button narrates itself")

        # ---------- grown-ups + mute ----------
        print("== grown-ups ==")
        sloppy(page, "#parentsBtn", "hold", label="grown-ups open")
        expect(page.evaluate("!document.getElementById('parentsPanel').hidden"), "parents panel opens")
        sloppy(page, "#parentsCaption", "plain", label="parents caption tap")
        expect("Tap arrows" in st(page)["lastSpeech"], "even the grown-ups note is narratable")
        sloppy(page, "#talkBtn", "wander", label="talk toggle off")
        expect(st(page)["talkOn"] is False, "talk toggled off")
        sloppy(page, "#soundBtn", "plain", label="sound toggle off")
        expect(st(page)["soundOn"] is False, "sound toggled off")
        sloppy(page, "#talkBtn", "corner", label="talk toggle on")
        sloppy(page, "#soundBtn", "edge", label="sound toggle on")
        expect(st(page)["talkOn"] is True and st(page)["soundOn"] is True, "toggles restored")
        sloppy(page, "#closeParentsBtn", "hold", label="grown-ups close")
        expect(page.evaluate("document.getElementById('parentsPanel').hidden"), "parents panel closes")
        sloppy(page, "#speakBtn", "wander", label="top speaker button")
        sloppy(page, "#muteBtn", "plain", label="mute button")
        expect(st(page)["muted"] is True, "muted")
        sloppy(page, "#muteBtn", "plain", label="unmute button")
        expect(st(page)["muted"] is False, "unmuted")

        # ---------- viewport fits ----------
        print("== viewport fits ==")
        for (w, h, strict_small) in [(1024, 768, True), (1280, 800, True), (1024, 600, False)]:
            page.set_viewport_size({"width": w, "height": h})
            page.goto(URL)
            page.wait_for_timeout(700)
            m = page.evaluate(MEASURE_JS)
            print(f"  {w}x{h}: overflow={len(m['bad'])} small={len(m['small'])} appBottom={m['appBottom']}")
            if m["small"]:
                print("    small targets:", m["small"][:6])
            expect(m["bad"] == [], f"fit {w}x{h}: nothing off bottom/sides {m['bad'][:3]}")
            if strict_small:
                expect(m["small"] == [], f"fit {w}x{h}: all targets >=60px tall {m['small'][:3]}")
        page.set_viewport_size({"width": 1024, "height": 768})
        page.goto(URL); page.wait_for_timeout(400)

        print("== Console/page errors ==")
        print(errors if errors else "(none)")
        expect(not errors, f"zero console/page errors (got {errors[:5]})")

        print("== Sloppy matrix summary ==")
        from collections import Counter
        print(f"total synthetic taps: {len(matrix)}; by variant: {dict(Counter(r['variant'] for r in matrix))}; SVG-leaf taps: {sum(1 for r in matrix if r['leaf'])}")
        print("all taps fired exactly once:", all(r["fires"] == 1 for r in matrix))
        print("FAILURES:", failures)
        print("SHOTS:", json.dumps(shots))
        browser.close()
    if failures:
        sys.exit(1)

if __name__ == "__main__":
    main()
