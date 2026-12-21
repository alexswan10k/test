#!/usr/bin/env python3
"""Headless-Chrome (Playwright) verification for Sorting Machine over file://.

Environment forces the hard baseline: PointerEvent deleted, speechSynthesis
replaced by a spy. All game taps are synthetic touch sequences handled only
by the page touch bridge (wander / hold / leaf variants), except one real
CDP touchscreen tap on Play. Correct and wrong sorts are exercised on the
colour (L1), eyes (L2), head (L3) and AND (L4) rules by playing through
levels organically (5 correct sorts per level).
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
    return String(el.className || '');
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

STATE_JS = """(() => { const s = window.__SM.state; const r = s.rule; const m = s.monster;
  let correctSide = null;
  if (r && m) {
    let pos;
    if (r.kind === 'and') pos = (m[r.dims[0]] === r.values[r.dims[0]] && m[r.dims[1]] === r.values[r.dims[1]]);
    else pos = (m[r.dim] === r.value);
    correctSide = pos ? r.posSide : 1 - r.posSide;
  }
  return { screen: s.screen, level: s.level, dots: s.dots, totalCorrect: s.totalCorrect,
    busy: s.busy, celebrating: s.celebrating, correctSide: correctSide,
    monster: m ? { colour: m.colour, eyes: m.eyes, head: m.head, antennae: m.antennae,
      feet: m.feet, spots: m.spots, mouth: m.mouth, arms: m.arms, belly: m.belly } : null,
    rule: r ? { kind: r.kind, posSide: r.posSide, dim: r.dim || null, value: r.value || null,
      dims: r.dims || null, values: r.values || null, key: r.key } : null,
    lastSpeech: s.lastSpeech, promptSpeech: s.promptSpeech, gestured: s.gestured,
    audioCreated: s.audioCreated,
    hintLeft: document.getElementById('binLeft').classList.contains('hint-pulse'),
    hintRight: document.getElementById('binRight').classList.contains('hint-pulse'),
    hintPulse: document.querySelectorAll('.hint-pulse').length,
    promptText: document.getElementById('promptText').textContent,
    celebrateHidden: document.getElementById('celebrateBtn').hidden,
    dotsDone: document.querySelectorAll('#dotsRow .dot.done').length,
    binLeftLabel: document.getElementById('binLeft').getAttribute('aria-label'),
    binRightLabel: document.getElementById('binRight').getAttribute('aria-label') }; })()"""

MEASURE_JS = """(() => {
  const app = document.getElementById('app'); const ar = app.getBoundingClientRect();
  const bad = [];
  document.querySelectorAll('button').forEach(el => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return;
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return;
    const tag = el.id || el.className || el.tagName;
    if (r.height < 59.5 || r.width < 59.5) bad.push({ kind: 'small-target', el: String(tag), w: r.width, h: r.height });
    if (r.bottom > ar.bottom + 2 || r.right > window.innerWidth + 2 || r.left < ar.left - 2 || r.top < ar.top - 2)
      bad.push({ kind: 'overflow', el: String(tag), rect: [r.left, r.top, r.right, r.bottom], appBottom: ar.bottom });
  });
  return { bad, appBottom: ar.bottom, inner: [window.innerWidth, window.innerHeight],
           scrollW: document.documentElement.scrollWidth, scrollH: document.documentElement.scrollHeight,
           appH: ar.height }; })()"""

matrix = []
failures = []
errors = []
shots = {}
seen_monsters = []
seen_rules = []
seen_sides = []
seen_cosmetics = []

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
    page.wait_for_timeout(260)
    after = page.evaluate("(k) => window.__clickCounts[k] || 0", key)
    delta = after - before
    matrix.append({"target": label or selector, "selector": selector, "variant": variant, "leaf": leaf, "fires": delta})
    print(f"  tap {variant:13s} leaf={leaf} {label or selector}: fires={delta}")
    expect(delta == 1, f"exactly once: {label or selector} {variant} fires={delta}")
    return delta

def st(page):
    s = page.evaluate(STATE_JS)
    if s.get("monster"):
        m = s["monster"]
        key = "%s|%s|%s" % (m["colour"], m["eyes"], m["head"])
        if not seen_monsters or seen_monsters[-1] != key:
            seen_monsters.append(key)
            seen_sides.append(s["correctSide"])
            seen_cosmetics.append("%s|%s|%s|%s|%s" % (m["antennae"], m["feet"], m["spots"], m["mouth"], m["arms"]))
    if s.get("rule"):
        rk = s["rule"]["key"]
        if not seen_rules or seen_rules[-1] != rk:
            seen_rules.append(rk)
    return s

def wait_idle(page):
    # Settled means: not mid-animation, OR parked on the celebration
    # overlay (busy stays true there until the auto-advance fires).
    for _ in range(60):
        s = st(page)
        if not s["busy"] or s["celebrating"]:
            return s
        page.wait_for_timeout(150)
    raise AssertionError(f"never idle: {st(page)}")

def bin_sel(side):
    return "#binLeft" if side == 0 else "#binRight"

def play_correct(page, variant="plain", leaf=False, label=None):
    s = wait_idle(page)
    expect(not s["celebrating"], "play_correct not called during celebration")
    before = s["totalCorrect"]
    sloppy(page, bin_sel(s["correctSide"]), variant, leaf=leaf, label=label or f"correct bin L{s['level']}")
    page.wait_for_timeout(950)
    s2 = wait_idle(page)
    expect(s2["totalCorrect"] == before + 1, f"correct sort counts once (total {before}->{s2['totalCorrect']})")
    return s2

def play_wrong(page, variant="plain", label=None):
    s = wait_idle(page)
    wrong_side = 1 - s["correctSide"]
    mkey = (s["monster"]["colour"], s["monster"]["eyes"], s["monster"]["head"])
    dots_before = s["dots"]
    total_before = s["totalCorrect"]
    sloppy(page, bin_sel(wrong_side), variant, label=label or f"wrong bin L{s['level']}")
    page.wait_for_timeout(650)
    s2 = st(page)
    expect((s2["monster"]["colour"], s2["monster"]["eyes"], s2["monster"]["head"]) == mkey, "wrong sort: monster stays")
    expect(s2["dots"] == dots_before and s2["totalCorrect"] == total_before, "wrong sort: no dot, no count")
    expect("other bin" in s2["lastSpeech"].lower(), f"wrong sort narrates retry: {s2['lastSpeech']!r}")
    expect(("picture" in s2["lastSpeech"].lower() or "plus" in s2["lastSpeech"].lower() or "with the x" in s2["lastSpeech"].lower()),
           f"wrong sort names the target bin picture: {s2['lastSpeech']!r}")
    expect(s2["hintPulse"] == 1 and (s2["hintLeft"] if s["correctSide"] == 0 else s2["hintRight"]),
           "wrong sort pulses the correct bin")
    return s2

def finish_level(page, shot_name=None):
    """Play correct sorts until celebration, tap through it, return new state."""
    for _ in range(8):
        s = wait_idle(page)
        if s["celebrating"]:
            break
        s = play_correct(page, "wander" if s["dots"] == 0 else "plain")
        if s["celebrating"]:
            break
    else:
        raise AssertionError("level never celebrated")
    s = st(page)
    expect(s["celebrating"] and not s["celebrateHidden"], "celebration shows at 5 dots")
    expect(s["dotsDone"] == 5, "5 dots filled at celebration")
    if shot_name:
        page.screenshot(path=str(EV / shot_name)); shots["celebrate"] = shot_name
    lvl = s["level"]
    sloppy(page, "#celebrateBtn", "plain", label="celebration tap-through")
    page.wait_for_timeout(400)
    s2 = wait_idle(page)
    expect(s2["level"] == lvl + 1, f"level advances {lvl}->{s2['level']}")
    expect(s2["dots"] == 0, "dots reset on new level")
    expect(s2["lastSpeech"] == s2["promptSpeech"], "new level narrates its rule")
    return s2

def real_tap(page, selector):
    box = page.locator(selector).bounding_box()
    page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)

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
        page.wait_for_timeout(600)
        print("URL:", URL)
        print("PointerEvent typeof:", page.evaluate("typeof window.PointerEvent"))
        expect(page.evaluate("typeof window.PointerEvent") == "undefined", "PointerEvent deleted")
        page.screenshot(path=str(EV / "01-home-1024x768.png")); shots["home"] = "01-home-1024x768.png"
        s = st(page)
        expect(s["screen"] == "home" and s["monster"] is None, "starts on home, no rule dealt yet")
        expect(s["audioCreated"] is False, "no AudioContext created before first tap")

        # home monster narration (wander touch through the bridge)
        sp_before = len(page.evaluate("window.__speech"))
        sloppy(page, "#homeMonsterBtn", "wander", label="home monster")
        sp = page.evaluate("window.__speech")
        expect(len(sp) == sp_before + 1 and sp[-1].startswith("I am "), f"home monster narrates traits: {sp[-1] if sp else ''!r}")
        s = st(page)
        expect(s["audioCreated"] is True, "AudioContext created lazily on first tap")
        hm = page.evaluate("window.__SM.state.homeMonster")
        expect(COLOURS_WORD[hm["colour"]] in sp[-1] and hm["head"] in sp[-1], "home monster speech matches its SVG traits")

        # real touchscreen tap on Play (CDP touch path)
        box = page.locator("#playBtn").bounding_box()
        page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.wait_for_timeout(500)
        s = wait_idle(page)
        expect(s["screen"] == "game" and s["level"] == 1, "real touchscreen tap starts game")
        expect(s["rule"]["kind"] == "colour", f"L1 is colour rule: {s['rule']}")
        sp = page.evaluate("window.__speech")
        expect(sp and sp[-1] == s["promptSpeech"], f"play narrates the first rule: {sp[-1] if sp else ''!r}")
        page.screenshot(path=str(EV / "02-level1-colour-1024x768.png")); shots["l1"] = "02-level1-colour-1024x768.png"
        m = page.evaluate(MEASURE_JS)
        print("  fit L1:", m)
        expect(not m["bad"], f"L1 fit clean: {m['bad'][:3]}")

        # prompt re-narration
        sp_before = len(page.evaluate("window.__speech"))
        sloppy(page, "#promptBtn", "corner", label="prompt bubble")
        sp = page.evaluate("window.__speech")
        s = st(page)
        expect(len(sp) == sp_before + 1 and sp[-1] == s["promptSpeech"], "prompt tap re-speaks rule exactly once")

        # monster self-description
        sp_before = len(page.evaluate("window.__speech"))
        sloppy(page, "#monsterBtn", "wander", leaf=True, label="monster (SVG leaf)")
        sp = page.evaluate("window.__speech")
        s = st(page)
        expect(len(sp) == sp_before + 1 and sp[-1].startswith("I am "), f"monster narrates traits: {sp[-1] if sp else ''!r}")
        mm = s["monster"]
        expect(COLOURS_WORD[mm["colour"]] in sp[-1] and mm["head"] in sp[-1], "monster speech matches dealt traits")

        # L1 colour: wrong, then correct
        print("== L1 colour ==")
        play_wrong(page, "wander", label="L1 wrong bin (colour)")
        page.screenshot(path=str(EV / "03-level1-wrong-1024x768.png")); shots["l1wrong"] = "03-level1-wrong-1024x768.png"
        s = play_correct(page, "plain", leaf=True, label="L1 correct bin (colour, SVG leaf)")
        expect(s["dots"] == 1 and s["dotsDone"] == 1, "correct colour sort fills one dot")
        expect(s["hintPulse"] == 0, "hint pulse cleared after correct sort")
        low = s["lastSpeech"].lower()
        expect("go in the bin with the" in low and ("red" in low or "blue" in low),
               f"correct sort names colour rule: {s['lastSpeech']!r}")
        s = finish_level(page, "04-celebration-1024x768.png")
        expect(s["rule"]["kind"] == "eyes", f"L2 is eyes rule: {s['rule']}")
        expect(s["hintPulse"] == 0, "no stale hint pulse on new level")

        # L2 eyes: wrong, then correct; new monster differs (cosmetic or trait)
        print("== L2 eyes ==")
        page.screenshot(path=str(EV / "05-level2-eyes-1024x768.png")); shots["l2"] = "05-level2-eyes-1024x768.png"
        prev_key = json.dumps(s["monster"], sort_keys=True)
        s = play_wrong(page, "hold", label="L2 wrong bin (eyes, hold)")
        expect(s["rule"]["kind"] == "eyes", "still L2 eyes after wrong tap")
        s = play_correct(page, "edge", label="L2 correct bin (eyes, edge)")
        expect(json.dumps(s["monster"], sort_keys=True) != prev_key, "new monster differs after sort")
        low = s["lastSpeech"].lower()
        expect("eye" in low and "in the bin with the" in low, f"correct sort names eyes rule: {s['lastSpeech']!r}")
        s = finish_level(page)
        expect(s["rule"]["kind"] == "head", f"L3 is head rule: {s['rule']}")

        # L3 head: wrong + correct, finish
        print("== L3 head ==")
        page.screenshot(path=str(EV / "06-level3-head-1024x768.png")); shots["l3"] = "06-level3-head-1024x768.png"
        play_wrong(page, "plain", label="L3 wrong bin (head)")
        s = play_correct(page, "wander", label="L3 correct bin (head)")
        low = s["lastSpeech"].lower()
        expect("head" in low and "go in the bin with the" in low, f"correct sort names head rule: {s['lastSpeech']!r}")
        s = finish_level(page)
        expect(s["rule"]["kind"] == "and", f"L4 is AND rule: {s['rule']}")
        expect(len(s["rule"]["dims"]) == 2 and s["rule"]["dims"][0] != s["rule"]["dims"][1], "AND rule has two distinct traits")

        # L4 AND: wrong + correct
        print("== L4 AND ==")
        page.screenshot(path=str(EV / "07-level4-and-1024x768.png")); shots["l4"] = "07-level4-and-1024x768.png"
        play_wrong(page, "wander", label="L4 wrong bin (AND)")
        s = play_correct(page, "plain", label="L4 correct bin (AND)")
        low = s["lastSpeech"].lower()
        expect("bin with the plus" in low or "bin with the x" in low, f"correct AND sort names plus/X bin: {s['lastSpeech']!r}")

        # grown-ups panel + toggles
        print("== Grown-ups ==")
        sloppy(page, "#parentsBtn", "hold", label="grown-ups open")
        expect(page.evaluate("!document.getElementById('parentsPanel').hidden"), "parents panel opens")
        sloppy(page, "#talkBtn", "wander", label="talk toggle off")
        expect(page.evaluate("window.__SM.state.talkOn") is False, "talk toggled off")
        sloppy(page, "#talkBtn", "corner", label="talk toggle on")
        expect(page.evaluate("window.__SM.state.talkOn") is True, "talk toggled on")
        sloppy(page, "#soundBtn", "plain", label="sound toggle off")
        sloppy(page, "#soundBtn", "edge", label="sound toggle on")
        expect(page.evaluate("window.__SM.state.soundOn") is True, "sound toggled back on")
        sloppy(page, "#closeParentsBtn", "plain", label="grown-ups close")
        expect(page.evaluate("document.getElementById('parentsPanel').hidden"), "parents panel closes")

        # home and restart
        sloppy(page, "#homeBtn", "wanderhold", label="home button")
        page.wait_for_timeout(300)
        expect(st(page)["screen"] == "home", "home return")
        page.screenshot(path=str(EV / "08-home-again-1024x768.png")); shots["home2"] = "08-home-again-1024x768.png"

        # viewport fits: game screen at several sizes (iPad UA reserve applies)
        print("== Viewport fits ==")
        for (w, h) in [(1024, 768), (1024, 600), (960, 540), (800, 480)]:
            page.set_viewport_size({"width": w, "height": h})
            page.goto(URL)
            page.wait_for_timeout(500)
            mh = page.evaluate(MEASURE_JS)
            sloppy(page, "#playBtn", "plain", label=f"play at {w}x{h}")
            page.wait_for_timeout(500)
            mg = page.evaluate(MEASURE_JS)
            print(f"  {w}x{h}: home bad={len(mh['bad'])} game bad={len(mg['bad'])} appH={mg['appH']} inner={mg['inner']}")
            expect(not mh["bad"], f"fit {w}x{h} home: {mh['bad'][:3]}")
            expect(not mg["bad"], f"fit {w}x{h} game: {mg['bad'][:3]}")
            if (w, h) == (800, 480):
                page.screenshot(path=str(EV / "09-small-800x480.png")); shots["small"] = "09-small-800x480.png"

        print("== Randomization ==")
        print("  monsters seen:", seen_monsters)
        print("  rules seen:", seen_rules)
        print("  correct sides:", seen_sides)
        print("  cosmetics seen:", sorted(set(seen_cosmetics)))
        expect(len(seen_rules) >= 4 and len(set(seen_rules)) == len(seen_rules), "every level dealt a different rule")
        expect(all(seen_rules[i] != seen_rules[i + 1] for i in range(len(seen_rules) - 1)), "consecutive rules differ")
        expect(all(seen_monsters[i] != seen_monsters[i + 1] for i in range(len(seen_monsters) - 1)),
               "consecutive monsters differ")
        expect(len(seen_monsters) >= 12, f"many monsters dealt across levels ({len(seen_monsters)})")
        cols = set(k.split("|")[0] for k in seen_monsters)
        eyes = set(k.split("|")[1] for k in seen_monsters)
        heads = set(k.split("|")[2] for k in seen_monsters)
        expect(cols == {"red", "blue"} and eyes == {"1", "2"} and heads == {"round", "square"},
               f"all trait values appeared: colour={cols} eyes={eyes} head={heads}")
        expect(set(seen_sides) == {0, 1}, f"both bins used as correct side: {set(seen_sides)}")
        expect(len(set(seen_cosmetics)) >= 4, "cosmetic variation present")

        # silent fallback: no speechSynthesis and no AudioContext at all
        print("== Silent fallback (no speechSynthesis, no AudioContext) ==")
        errors2 = []
        ctx2 = browser.new_context(
            viewport={"width": 1024, "height": 768}, has_touch=True,
            user_agent=("Mozilla/5.0 (iPad; CPU OS 10_0 like Mac OS X) AppleWebKit/602.1.50 "
                        "(KHTML, like Gecko) Version/10.0 Mobile/14A345 Safari/602.1"))
        ctx2.add_init_script(r"""
          (function () {
            try { delete window.speechSynthesis; } catch (e) {}
            try { delete Window.prototype.speechSynthesis; } catch (e) {}
            try {
              if ('speechSynthesis' in window) {
                Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: function () { return undefined; } });
              }
            } catch (e) {}
            try { Object.defineProperty(window, 'AudioContext', { configurable: true, value: undefined }); } catch (e) {}
            try { Object.defineProperty(window, 'webkitAudioContext', { configurable: true, value: undefined }); } catch (e) {}
          })();
        """)
        page2 = ctx2.new_page()
        page2.on("pageerror", lambda e: errors2.append(f"pageerror: {e}"))
        page2.on("console", lambda m: errors2.append(f"console.{m.type}: {m.text}") if m.type == "error" else None)
        page2.goto(URL)
        page2.wait_for_timeout(500)
        print("  speechSynthesis in window:", page2.evaluate("'speechSynthesis' in window"),
              "typeof speechSynthesis:", page2.evaluate("typeof window.speechSynthesis"))
        print("  AudioContext typeof:", page2.evaluate("typeof window.AudioContext"))
        real_tap(page2, "#playBtn")
        page2.wait_for_timeout(500)
        s2 = st(page2)
        expect(s2["screen"] == "game" and s2["audioCreated"] is False, "plays without AudioContext or speech")
        m2 = page2.evaluate(MEASURE_JS)
        expect(not m2["bad"], f"silent fallback fit clean: {m2['bad'][:3]}")
        wrong_sel = bin_sel(1 - s2["correctSide"])
        real_tap(page2, wrong_sel)
        page2.wait_for_timeout(600)
        s2 = st(page2)
        expect(s2["dots"] == 0 and s2["monster"] is not None, "silent fallback wrong tap keeps monster")
        real_tap(page2, bin_sel(s2["correctSide"]))
        page2.wait_for_timeout(1000)
        s2 = st(page2)
        expect(s2["dots"] == 1 and s2["totalCorrect"] == 1, "silent fallback correct tap still sorts")
        print("  silent fallback errors:", errors2 if errors2 else "(none)")
        expect(not errors2, f"zero errors without speech/audio (got {errors2[:3]})")
        ctx2.close()

        print("== Console/page errors ==")
        print(errors if errors else "(none)")
        expect(not errors, f"zero console/page errors (got {errors[:5]})")

        print("== Tap matrix summary ==")
        from collections import Counter
        var_count = Counter(rw["variant"] for rw in matrix)
        leaf_count = sum(1 for rw in matrix if rw["leaf"])
        print(f"total synthetic taps: {len(matrix)}; by variant: {dict(var_count)}; SVG-leaf taps: {leaf_count}")
        print("all taps fired exactly once:", all(rw["fires"] == 1 for rw in matrix))
        print("FAILURES:", failures)
        print("SHOTS:", json.dumps(shots))
        print("FINAL STATE:", json.dumps(st(page)))
        browser.close()
    if failures:
        sys.exit(1)

COLOURS_WORD = {"red": "red", "blue": "blue"}

if __name__ == "__main__":
    main()
