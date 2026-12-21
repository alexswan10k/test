#!/usr/bin/env python3
"""Headless-Chrome verification for Balance Scale over file:// (no server).

Forces the old-Safari baseline: PointerEvent deleted, speechSynthesis
replaced by a spy, AudioContext wrapped to count constructions. Every tap is
a synthetic touchstart/touchend pair handled only by the page's touch bridge
(no native click is relied on except in the explicit mouse-fallback test).

Exercises: silent load, every narratable control, left-block narration, add,
remove, CLEAR (before balancing), drag-across no-fire, touch guards, a full
balance-to-equal cycle into a fresh puzzle, level growth over three solves,
sloppy taps, mouse fallback, layout fit at 1024x768 / 800x600 / 1024x600 /
800x480 / 960x540 / 1280x800, and an iPad-Safari-UA height-reserve pass.
Console errors and screenshots are captured.
"""
import itertools
import json
import re
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "index.html").resolve().as_uri()
EV = ROOT / "evidence"
EV.mkdir(exist_ok=True)

RESULTS = []


def check(name, cond, detail=""):
    RESULTS.append((name, bool(cond), str(detail)))
    print(("PASS " if cond else "FAIL ") + name + ((" :: " + str(detail)[:400]) if detail != "" else ""))


INIT_JS = r"""
(function () {
  try { delete window.PointerEvent; } catch (e) {}
  try { Object.defineProperty(window, 'PointerEvent', { value: undefined, configurable: true }); } catch (e) {}

  window.__speech = [];
  window.__speakCancels = 0;
  window.SpeechSynthesisUtterance = function (text) { this.text = text; };
  var synth = {
    speak: function (u) { window.__speech.push(String(u.text)); },
    cancel: function () { window.__speakCancels++; },
    getVoices: function () { return []; }
  };
  try { Object.defineProperty(window, 'speechSynthesis', { configurable: true, value: synth }); }
  catch (e) { window.speechSynthesis = synth; }

  window.__audioCtxCreated = 0;
  var OrigAC = window.AudioContext || window.webkitAudioContext;
  if (OrigAC) {
    var SpyAC = function () { window.__audioCtxCreated++; return new OrigAC(); };
    window.AudioContext = SpyAC;
    window.webkitAudioContext = SpyAC;
  }

  function ni(el) {
    while (el && el.nodeType === 1) {
      var tag = (el.tagName || '').toUpperCase();
      if (tag === 'BUTTON' || (el.hasAttribute && el.hasAttribute('data-narrate'))) return el;
      el = el.parentNode;
    }
    return null;
  }
  function fireTouch(type, target, x, y) {
    var t = new Touch({ identifier: 777, target: target, clientX: x, clientY: y,
                        pageX: x, pageY: y, radiusX: 10, radiusY: 10 });
    var ev = new TouchEvent(type, {
      bubbles: true, cancelable: true,
      touches: type === 'touchend' ? [] : [t],
      targetTouches: type === 'touchend' ? [] : [t],
      changedTouches: [t]
    });
    target.dispatchEvent(ev);
    return ev;
  }
  window.__tapPoints = function (el, x0, y0, x1, y1) {
    if (!el) return { error: 'no el' };
    var startTarget = document.elementFromPoint(x0, y0) || el;
    var endTarget = document.elementFromPoint(x1, y1) || el;
    fireTouch('touchstart', startTarget, x0, y0);
    var ev = fireTouch('touchend', endTarget, x1, y1);
    return { resolvedStart: ni(startTarget) === ni(el), resolvedEnd: ni(endTarget) === ni(el),
             prevented: ev.defaultPrevented };
  };
  window.__tapEl = function (el, mode) {
    if (!el) return { error: 'no el' };
    var r = el.getBoundingClientRect();
    var x0 = r.left + r.width / 2, y0 = r.top + r.height / 2;
    var x1 = x0, y1 = y0;
    if (mode === 'sloppy') {
      x0 = r.left + r.width * 0.28; y0 = r.top + r.height * 0.30;
      x1 = r.left + r.width * 0.74; y1 = r.top + r.height * 0.78;
    }
    return window.__tapPoints(el, x0, y0, x1, y1);
  };
  window.__tapSel = function (sel, mode) { return window.__tapEl(document.querySelector(sel), mode); };
  window.__tapSelAt = function (sel, fx, fy) {
    var el = document.querySelector(sel);
    if (!el) return { error: 'no el' };
    var r = el.getBoundingClientRect();
    var x = r.left + r.width * fx, y = r.top + r.height * fy;
    return window.__tapPoints(el, x, y, x, y);
  };
  window.__tapFromTo = function (selA, selB) {
    var a = document.querySelector(selA), b = document.querySelector(selB);
    if (!a || !b) return { error: 'missing' };
    var ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
    var ax = ra.left + ra.width / 2, ay = ra.top + ra.height / 2;
    var bx = rb.left + rb.width / 2, by = rb.top + rb.height / 2;
    var ta = document.elementFromPoint(ax, ay) || a;
    var tb = document.elementFromPoint(bx, by) || b;
    fireTouch('touchstart', ta, ax, ay);
    var ev = fireTouch('touchend', tb, bx, by);
    return { prevented: ev.defaultPrevented };
  };
  window.__touchGuards = function () {
    var t = new Touch({ identifier: 778, target: document.body, clientX: 100, clientY: 100,
                        pageX: 100, pageY: 100, radiusX: 10, radiusY: 10 });
    var mv = new TouchEvent('touchmove', { bubbles: true, cancelable: true,
      touches: [t], targetTouches: [t], changedTouches: [t] });
    document.body.dispatchEvent(mv);
    var gs = new Event('gesturestart', { bubbles: true, cancelable: true });
    document.body.dispatchEvent(gs);
    return { touchmovePrevented: mv.defaultPrevented, gesturePrevented: gs.defaultPrevented };
  };
})();
"""


def state(page):
    return page.evaluate("""function () {
      var s = window.__BS.state;
      var p = s.puzzle;
      return {
        serial: s.puzzleSerial, key: p.key, level: s.level, total: p.total,
        left: s.leftBlocks.map(function (b) { return { id: b.id, pips: b.pips, shape: b.shape, color: b.color }; }),
        leftPips: s.leftBlocks.map(function (b) { return b.pips; }),
        inv: s.inventoryBlocks.map(function (b) { return { id: b.id, pips: b.pips, shape: b.shape, color: b.color }; }),
        solutionPips: p.solutionPips.slice(), decoyPips: p.decoyPips.slice(),
        placedIds: s.placed.map(function (b) { return b.id; }),
        placedPips: s.placed.map(function (b) { return b.pips; }),
        leftWeight: s.leftWeight, rightWeight: s.rightWeight,
        busy: s.busy, balanced: s.balanced, completed: s.completed,
        gestured: s.gestured, audioCreated: s.audioCreated, muted: s.muted,
        promptText: document.getElementById('promptText').textContent,
        promptSpeech: s.promptSpeech,
        bannerShown: document.getElementById('equalBanner').classList.contains('show'),
        bannerText: document.querySelector('#equalBanner .equal-sign').textContent,
        beamTransform: document.getElementById('beamWrap').style.transform || '',
        speechCount: window.__speech.length,
        audioCtxCreated: window.__audioCtxCreated,
        stars: document.querySelectorAll('#burstLayer .burst-star').length,
        leftMeter: document.querySelectorAll('#leftMeter i:not(.meter-none)').length,
        rightMeter: document.querySelectorAll('#rightMeter i:not(.meter-none)').length,
        rightPlaceholder: document.querySelectorAll('#rightMeter i.meter-none').length,
        shelfCount: document.querySelectorAll('#shelfInner .block-btn').length,
        rightCount: document.querySelectorAll('#rightTray .block-btn').length,
        leftCount: document.querySelectorAll('#leftTray .block-btn').length,
        trayEmpty: document.querySelectorAll('#rightTray .tray-empty').length,
        shelfHint: document.querySelectorAll('#shelfInner .shelf-hint').length,
        promptPics: document.querySelectorAll('#promptPics svg').length,
        promptEq: document.querySelectorAll('#promptPics .prompt-eq').length,
        promptQ: document.querySelectorAll('#promptPics .prompt-q').length,
        bodyText: document.body.innerText || '',
        soundPressed: document.getElementById('soundBtn').getAttribute('aria-pressed')
      };
    }""")


def speech(page):
    return page.evaluate("function () { return window.__speech.slice(); }")


def tap(page, sel, mode=None, wait=150):
    r = page.evaluate("function (a) { return window.__tapSel(a[0], a[1]); }", [sel, mode])
    page.wait_for_timeout(wait)
    return r


def tap_at(page, sel, fx, fy, wait=150):
    r = page.evaluate("function (a) { return window.__tapSelAt(a[0], a[1], a[2]); }", [sel, fx, fy])
    page.wait_for_timeout(wait)
    return r


def tap_block(page, container, block_id, mode=None, wait=150):
    return tap(page, '%s [data-block-id="%s"]' % (container, block_id), mode, wait)


def block_sel(container, block_id):
    return '%s [data-block-id="%s"]' % (container, block_id)


def solvable_subset(inv_pips, total):
    for r in range(1, len(inv_pips) + 1):
        for combo in itertools.combinations(range(len(inv_pips)), r):
            if sum(inv_pips[i] for i in combo) == total:
                return list(combo)
    return None


def lt_subset(inv_pips, total, want=2):
    """Non-empty subset of at most `want` blocks whose sum is strictly below total."""
    n = len(inv_pips)
    for r in range(min(want, n), 0, -1):
        for combo in itertools.combinations(range(n), r):
            if sum(inv_pips[i] for i in combo) < total:
                return list(combo)
    return None


def tilt_for(total, right, max_angle=9):
    a = (total - right) * -2.0
    if a > max_angle:
        a = float(max_angle)
    if a < -max_angle:
        a = float(-max_angle)
    # JS numbers: avoid "-0"
    if a == 0:
        a = 0.0
    return a


def parse_angle(transform):
    m = re.search(r"rotate\((-?[0-9.]+)deg\)", transform or "")
    return float(m.group(1)) if m else None


def layout_report(page):
    return page.evaluate("""function () {
      var W = window.innerWidth, H = window.innerHeight;
      var app = document.getElementById('app');
      var appRect = app.getBoundingClientRect();
      function rect(el) {
        var r = el.getBoundingClientRect();
        return { l: r.left, t: r.top, r: r.right, b: r.bottom, w: r.width, h: r.height };
      }
      var sels = ['#app', '#topbar', '#speakerBtn', '#stationTitle', '#soundBtn',
                  '#promptBtn', '#scaleStage', '#shelf', '#clearBtn'];
      var rects = {}, clipped = [];
      sels.forEach(function (sel) {
        var el = document.querySelector(sel);
        if (!el) return;
        var q = rect(el);
        rects[sel] = q;
        if (q.l < -1 || q.t < -1 || q.r > W + 1 || q.b > appRect.bottom + 1) clipped.push(sel);
      });
      var stage = rect(document.querySelector('#scaleStage'));
      var trayOut = [];
      ['#leftTray', '#rightTray'].forEach(function (sel) {
        var q = rect(document.querySelector(sel));
        if (q.l < stage.l - 1 || q.t < stage.t - 1 || q.r > stage.r + 1 || q.b > stage.b + 1) {
          trayOut.push(sel + ' ' + JSON.stringify(q) + ' vs stage ' + JSON.stringify(stage));
        }
      });
      var stageBtns = document.querySelectorAll('#leftTray .block-btn, #rightTray .block-btn');
      Array.prototype.forEach.call(stageBtns, function (b) {
        var q = rect(b);
        if (q.l < stage.l - 1 || q.t < stage.t - 1 || q.r > stage.r + 1 || q.b > stage.b + 1) {
          trayOut.push('block ' + b.getAttribute('data-block-id') + ' ' + JSON.stringify(q));
        }
      });
      var btns = Array.prototype.slice.call(document.querySelectorAll(
        '#speakerBtn,#stationTitle,#soundBtn,#promptBtn,#clearBtn,#shelfInner .block-btn,#rightTray .block-btn,#leftTray .block-btn'));
      var minT = 9999, small = [];
      btns.forEach(function (b) {
        var r = b.getBoundingClientRect();
        if (r.width > 0 && r.height > 0) {
          var m = Math.min(r.width, r.height);
          if (m < minT) minT = m;
          if (m < 59.5) small.push((b.id || b.getAttribute('aria-label')) + ':' + Math.round(m));
        }
      });
      var overflow = [];
      var all = document.querySelectorAll('#app *');
      function clippedByHiddenAncestor(node) {
        var p = node.parentNode;
        while (p && p.nodeType === 1) {
          try {
            var ov = window.getComputedStyle(p).overflow;
            if (ov === 'hidden' || ov === 'auto' || ov === 'scroll') {
              var pr = p.getBoundingClientRect();
              if (pr.width > 0 && pr.height > 0) return true;
            }
          } catch (e) {}
          p = p.parentNode;
        }
        return false;
      }
      Array.prototype.forEach.call(all, function (el) {
        var r = el.getBoundingClientRect();
        if (r.width > 0 && r.height > 0 && (r.left < -1 || r.right > W + 1)) {
          if (!clippedByHiddenAncestor(el)) overflow.push(el.id || el.getAttribute('class') || el.tagName);
        }
      });
      return {
        W: W, H: H, appBottom: appRect.bottom, appHeight: appRect.height,
        rects: rects, clipped: clipped, trayOut: trayOut,
        scrollW: document.documentElement.scrollWidth,
        scrollH: document.documentElement.scrollHeight,
        minTarget: minT === 9999 ? null : Math.round(minT * 10) / 10,
        smallButtons: small, buttonCount: btns.length,
        overflow: overflow.slice(0, 10), rootClass: document.documentElement.className
      };
    }""")


def wait_new_puzzle(page, serial_before, timeout=6.0):
    deadline = time.time() + timeout
    st = state(page)
    while time.time() < deadline and not (st["serial"] > serial_before and not st["busy"]):
        page.wait_for_timeout(120)
        st = state(page)
    return st


def solve_and_wait(page, timeout=6.0):
    """Assumes a fresh, non-busy puzzle. Places a solving subset and waits for the next puzzle."""
    st = state(page)
    serial_before = st["serial"]
    combo = solvable_subset([b["pips"] for b in st["inv"]], st["total"])
    if combo is None:
        return None, st
    for i, idx in enumerate(combo):
        tap_block(page, "#shelfInner", st["inv"][idx]["id"], wait=140)
    after = state(page)
    if not after["balanced"]:
        return after, after
    nxt = wait_new_puzzle(page, serial_before, timeout)
    return after, nxt


def narrate(page, sel, mode=None, at=None, wait=150):
    before = len(speech(page))
    if at is not None:
        tap_at(page, sel, at[0], at[1], wait)
    else:
        tap(page, sel, mode, wait)
    sp = speech(page)
    return len(sp) == before + 1, (sp[-1] if sp else "")


def open_page(browser, w=1024, h=768, ua=None):
    ctx_args = {"viewport": {"width": w, "height": h}}
    if ua:
        ctx_args["user_agent"] = ua
    ctx = browser.new_context(**ctx_args)
    page = ctx.new_page()
    errors, warnings = [], []
    page.on("console", lambda msg: (errors if msg.type == "error" else warnings).append(msg.text)
            if msg.type in ("error", "warning") else None)
    page.on("pageerror", lambda exc: errors.append(str(exc)))
    page.add_init_script(INIT_JS)
    page.goto(URL)
    page.wait_for_timeout(500)
    return ctx, page, errors, warnings


def main():
    all_errors, all_warnings = [], []

    with sync_playwright() as p:
        browser = p.chromium.launch()
        ctx, page, errors, warnings = open_page(browser, 1024, 768)

        # ---------------- initial puzzle (silent) ----------------
        st = state(page)
        check("loads with a level-0 puzzle", st["serial"] == 1 and 3 <= st["total"] <= 5 and st["level"] == 0,
              (st["serial"], st["total"], st["level"]))
        check("left blocks: 1-4 blocks, 1-3 pips each, sum to total",
              len(st["left"]) >= 1 and len(st["left"]) <= 4
              and all(1 <= b["pips"] <= 3 for b in st["left"])
              and sum(st["leftPips"]) == st["total"] == st["leftWeight"],
              (st["leftPips"], st["total"]))
        inv_pips = [b["pips"] for b in st["inv"]]
        decoys = sorted(inv_pips)[:]
        for v in st["solutionPips"]:
            decoys.remove(v)
        check("inventory: solution blocks + 1-2 decoys, all 1-3 pips",
              len(st["inv"]) == len(st["solutionPips"]) + len(st["decoyPips"])
              and 1 <= len(st["decoyPips"]) <= 2
              and sorted(decoys) == sorted(st["decoyPips"])
              and sum(st["solutionPips"]) == st["total"]
              and all(1 <= v <= 3 for v in inv_pips)
              and 2 <= len(st["inv"]) <= 6,
              (inv_pips, st["solutionPips"], st["decoyPips"]))
        sol = solvable_subset(inv_pips, st["total"])
        check("initial puzzle solvable with offered inventory", sol is not None, (inv_pips, st["total"], sol))
        check("silent before first tap: no speech", st["speechCount"] == 0, st["speechCount"])
        check("no AudioContext before first tap", st["audioCtxCreated"] == 0 and st["audioCreated"] is False
              and st["gestured"] is False, (st["audioCtxCreated"], st["audioCreated"], st["gestured"]))
        check("initial tilt: left down (negative rotate, proportional clamped)",
              parse_angle(st["beamTransform"]) == tilt_for(st["total"], 0), st["beamTransform"])
        check("dot meters: left shows total dots, right shows one empty placeholder",
              st["leftMeter"] == st["total"] and st["rightMeter"] == 0 and st["rightPlaceholder"] == 1,
              (st["leftMeter"], st["rightMeter"], st["rightPlaceholder"]))
        check("prompt pictures: one per left block plus = and ?",
              st["promptPics"] == len(st["left"]) and st["promptEq"] == 1 and st["promptQ"] == 1,
              (st["promptPics"], st["promptEq"], st["promptQ"]))
        check("no numerals in visible text", re.search(r"\d", st["bodyText"]) is None,
              repr(st["bodyText"][:120]))
        lay = layout_report(page)
        check("1024x768 nothing clipped / no overflow",
              lay["clipped"] == [] and lay["overflow"] == [] and lay["scrollW"] <= lay["W"] and lay["scrollH"] <= lay["H"],
              (lay["clipped"], lay["overflow"], lay["scrollW"], lay["scrollH"]))
        check("1024x768 trays inside stage (initial tilt)", lay["trayOut"] == [], lay["trayOut"])
        check("1024x768 min touch target >= 60px", lay["minTarget"] >= 60, (lay["minTarget"], lay["smallButtons"], lay["buttonCount"]))
        page.screenshot(path=str(EV / "01-initial-1024x768.png"))

        # Make sure this puzzle can test add/remove/CLEAR without an accidental balance.
        reloads = 0
        while lt_subset([b["pips"] for b in state(page)["inv"]], state(page)["total"], 2) is None and reloads < 25:
            page.reload()
            page.wait_for_timeout(450)
            reloads += 1
        st = state(page)
        check("testable puzzle available (non-balancing subset exists)", lt_subset([b["pips"] for b in st["inv"]], st["total"], 2) is not None,
              (st["total"], [b["pips"] for b in st["inv"]], "reloads=%d" % reloads))

        # ---------------- every control narrates on tap ----------------
        before = state(page)
        ok, last = narrate(page, "#promptBtn")
        check("prompt button narrates the clue", ok and "equal" in last.lower(), last)
        ok, last = narrate(page, "#stationTitle")
        check("station title narrates the game + state", ok and "balance scale" in last.lower(), last)
        ok, last = narrate(page, "#speakerBtn")
        check("big speaker button replays the clue", ok and "equal" in last.lower(), last)
        ok, last = narrate(page, "#scaleStage", at=(0.5, 0.06))
        check("scale stage narrates both sides", ok and ("dots" in last.lower() and "left" in last.lower()), last)
        ok, last = narrate(page, "#leftTray", at=(0.5, 0.15))
        check("left tray narrates its dot breakdown", ok and "left tray has" in last.lower(), last)
        ok, last = narrate(page, "#rightTray", at=(0.5, 0.2))
        check("empty right tray narrates an invitation", ok and "right tray is empty" in last.lower(), last)
        ok, last = narrate(page, "#shelf", at=(0.02, 0.5))
        check("shelf background narrates the state + instruction", ok and "tap a block" in last.lower(), last)
        ok, last = narrate(page, "#clearBtn")
        check("CLEAR on an empty tray narrates 'already empty'", ok and "already empty" in last.lower(), last)
        mid = state(page)
        check("narrating never changes the puzzle or tray",
              mid["placedIds"] == [] and mid["serial"] == before["serial"] and mid["rightWeight"] == 0)
        check("AudioContext created lazily on the first tap, exactly once",
              mid["audioCtxCreated"] == 1 and mid["audioCreated"] is True, (mid["audioCtxCreated"], mid["audioCreated"]))

        icon_on = page.evaluate("function () { return document.getElementById('soundBtn').innerHTML; }")
        ok, last = narrate(page, "#soundBtn")
        off = state(page)
        check("sound button: first tap speaks 'Sound off!' then mutes",
              ok and "sound off" in last.lower() and off["muted"] is True and off["soundPressed"] == "true",
              (last, off["muted"], off["soundPressed"]))
        icon_off = page.evaluate("function () { return document.getElementById('soundBtn').innerHTML; }")
        check("sound button icon changes when muted", icon_off != icon_on)
        ok, last = narrate(page, "#soundBtn")
        on = state(page)
        icon_back = page.evaluate("function () { return document.getElementById('soundBtn').innerHTML; }")
        check("sound button: second tap speaks 'Sound on!' and unmutes",
              ok and "sound on" in last.lower() and on["muted"] is False and on["soundPressed"] == "false"
              and icon_back != icon_off and "#22c55e" in icon_back, (last, on["muted"], on["soundPressed"]))

        # ---------------- left block tap ----------------
        st = state(page)
        lb = st["left"][0]
        before_count = len(speech(page))
        tap_block(page, "#leftTray", lb["id"], mode="sloppy")
        sp = speech(page)
        last = sp[-1] if sp else ""
        check("left block tap (sloppy, SVG leaf) narrates colour/shape/pips + left total",
              len(sp) == before_count + 1 and lb["color"] in last.lower() and lb["shape"] in last.lower()
              and ("one dot" in last.lower() or "two dots" in last.lower() or "three dots" in last.lower())
              and "left side has" in last.lower(), last)
        st2 = state(page)
        check("left block tap removes nothing and adds nothing",
              st2["leftCount"] == len(st["left"]) and st2["placedIds"] == [] and st2["rightWeight"] == 0,
              (st2["leftCount"], st2["placedIds"]))

        # ---------------- add one block (sloppy tap) ----------------
        st = state(page)
        b1 = None
        for b in st["inv"]:
            if b["pips"] < st["total"]:
                b1 = b
                break
        before_count = len(speech(page))
        tap_block(page, "#shelfInner", b1["id"], mode="sloppy")
        st2 = state(page)
        sp = speech(page)
        last = sp[-1] if sp else ""
        pips_word = {1: "one", 2: "two", 3: "three"}[b1["pips"]]
        check("sloppy tap adds exactly one block to the right tray",
              st2["placedIds"] == [b1["id"]] and st2["rightWeight"] == b1["pips"] and st2["rightCount"] == 1
              and st2["shelfCount"] == len(st["inv"]) - 1,
              (st2["placedIds"], st2["rightWeight"], st2["shelfCount"]))
        check("add fires once and narrates pips, block count, and heavier side",
              len(sp) == before_count + 1 and (pips_word + " dot") in last.lower() and "one block" in last.lower()
              and "left side is heavier" in last.lower(), last)
        check("tilt reduces in proportion to the difference",
              parse_angle(st2["beamTransform"]) == tilt_for(st2["total"], b1["pips"]),
              (st["beamTransform"], st2["beamTransform"]))
        check("dot meters follow the right tray weight",
              st2["rightMeter"] == b1["pips"] and st2["leftMeter"] == st2["total"],
              (st2["leftMeter"], st2["rightMeter"]))
        page.screenshot(path=str(EV / "02-added-one-1024x768.png"))

        # ---------------- remove placed block (sloppy tap) ----------------
        before_count = len(speech(page))
        tap_block(page, "#rightTray", b1["id"], mode="sloppy")
        st3 = state(page)
        sp = speech(page)
        last = sp[-1] if sp else ""
        check("sloppy tap on a placed block removes it and fires once",
              st3["placedIds"] == [] and st3["rightWeight"] == 0 and st3["rightCount"] == 0
              and st3["shelfCount"] == len(st3["inv"]) and len(sp) == before_count + 1,
              (st3["placedIds"], st3["shelfCount"], len(sp) - before_count))
        check("remove narrates empty tray + heavier side and restores the tilt",
              "right tray is empty" in last.lower() and "left side is heavier" in last.lower()
              and parse_angle(st3["beamTransform"]) == tilt_for(st3["total"], 0)
              and st3["rightMeter"] == 0 and st3["trayEmpty"] == 1,
              (last, st3["beamTransform"]))

        # ---------------- drag across two blocks must not fire ----------------
        st = state(page)
        a, b = st["inv"][0], st["inv"][1]
        before_count = len(speech(page))
        page.evaluate("function (a) { return window.__tapFromTo(a[0], a[1]); }",
                      [block_sel("#shelfInner", a["id"]), block_sel("#shelfInner", b["id"])])
        page.wait_for_timeout(180)
        st_after = state(page)
        check("touch starting on one block and ending on another does not fire",
              st_after["placedIds"] == [] and len(speech(page)) == before_count,
              (st_after["placedIds"], len(speech(page)) - before_count))

        # ---------------- touch guards ----------------
        guards = page.evaluate("function () { return window.__touchGuards(); }")
        check("touchmove and gesturestart are preventDefault-ed (no scroll/bounce/zoom)",
              guards["touchmovePrevented"] is True and guards["gesturePrevented"] is True, guards)

        # ---------------- add two blocks, then CLEAR (before balancing) ----------------
        st = state(page)
        combo = lt_subset([x["pips"] for x in st["inv"]], st["total"], 2)
        chosen = [st["inv"][i] for i in combo]
        for i, blk in enumerate(chosen):
            before_count = len(speech(page))
            tap_block(page, "#shelfInner", blk["id"])
            cur = state(page)
            last = speech(page)[-1]
            nword = {1: "one block", 2: "two blocks", 3: "three blocks"}[i + 1]
            check("add #%d: placed %d, narrates '%s' + heavier side" % (i + 1, i + 1, nword),
                  cur["placedIds"] == [c["id"] for c in chosen[:i + 1]] and len(speech(page)) == before_count + 1
                  and nword in last.lower() and "left side is heavier" in last.lower()
                  and cur["balanced"] is False and cur["busy"] is False,
                  (cur["placedPips"], last))
        st_before_clear = state(page)
        before_count = len(speech(page))
        tap(page, "#clearBtn", mode="sloppy")
        st5 = state(page)
        sp = speech(page)
        last = sp[-1] if sp else ""
        check("CLEAR (sloppy tap) empties the right tray and fires once",
              st5["placedIds"] == [] and st5["rightWeight"] == 0 and st5["rightCount"] == 0
              and len(sp) == before_count + 1 and st5["trayEmpty"] == 1,
              (st5["placedPips"], st5["rightCount"], len(sp) - before_count))
        check("CLEAR narrates 'All blocks away' + heavier side and resets the prompt",
              "all blocks away" in last.lower() and "right tray is empty" in last.lower()
              and "left side is heavier" in last.lower() and st5["promptText"] == "Make both sides equal!",
              (last, st5["promptText"]))
        check("CLEAR restocks the shelf and levels the tilt back",
              st5["shelfCount"] == len(st5["inv"]) and st5["rightMeter"] == 0
              and parse_angle(st5["beamTransform"]) == tilt_for(st5["total"], 0),
              (st5["shelfCount"], len(st5["inv"]), st5["beamTransform"]))
        page.screenshot(path=str(EV / "03-after-clear-1024x768.png"))

        # ---------------- full balance-to-equal cycle ----------------
        st = state(page)
        inv = st["inv"]
        combo = solvable_subset([x["pips"] for x in inv], st["total"])
        check("puzzle solvable before the solve cycle", combo is not None, ([x["pips"] for x in inv], st["total"], combo))
        serial_before, key_before = st["serial"], st["key"]
        completed_before = st["completed"]
        running = 0
        balanced_ok = False
        for i, idx in enumerate(combo):
            blk = inv[idx]
            running += blk["pips"]
            before_count = len(speech(page))
            tap_block(page, "#shelfInner", blk["id"], wait=160)
            cur = state(page)
            last = speech(page)[-1]
            if i < len(combo) - 1:
                nword = {1: "one block", 2: "two blocks", 3: "three blocks", 4: "four blocks"}[i + 1]
                check("solve add #%d: not balanced yet, narrates '%s' + heavier side" % (i + 1, nword),
                      cur["balanced"] is False and cur["busy"] is False and cur["rightWeight"] == running
                      and nword in last.lower() and "heavier" in last.lower()
                      and parse_angle(cur["beamTransform"]) == tilt_for(cur["total"], running)
                      and len(speech(page)) == before_count + 1,
                      (cur["rightWeight"], last, cur["beamTransform"]))
            else:
                balanced_ok = True
                check("last add reaches equal weight", cur["rightWeight"] == cur["leftWeight"] == cur["total"],
                      (cur["leftWeight"], cur["rightWeight"], cur["total"]))
                check("celebration state: balanced, busy, banner '=', 16 stars, completed + 1",
                      cur["balanced"] is True and cur["busy"] is True and cur["bannerShown"] is True
                      and cur["bannerText"] == "=" and cur["stars"] == 16
                      and cur["completed"] == completed_before + 1,
                      (cur["balanced"], cur["busy"], cur["bannerShown"], cur["bannerText"], cur["stars"], cur["completed"]))
                check("beam level at balance (rotate(0deg))", cur["beamTransform"] == "rotate(0deg)", cur["beamTransform"])
                check("both dot meters show the equal total",
                      cur["leftMeter"] == cur["total"] and cur["rightMeter"] == cur["total"] and cur["rightPlaceholder"] == 0,
                      (cur["leftMeter"], cur["rightMeter"], cur["rightPlaceholder"]))
                check("happy narration + prompt at balance",
                      len(speech(page)) == before_count + 1
                      and any(k in last.lower() for k in ("equal", "balanced", "same", "balance"))
                      and cur["promptText"] == last and cur["promptSpeech"] == last, last)
        check("solve cycle completed", balanced_ok is True)
        page.screenshot(path=str(EV / "04-balanced-1024x768.png"))

        # busy guard while celebrating
        placed_during = state(page)["placedIds"]
        before_count = len(speech(page))
        tap(page, "#clearBtn")
        tap(page, "#leftTray [data-block-id]")
        st_busy = state(page)
        sp = speech(page)
        check("taps during celebration are guarded (no state change, praise re-spoken)",
              st_busy["placedIds"] == placed_during and st_busy["balanced"] is True and st_busy["busy"] is True
              and len(sp) >= before_count + 1 and sp[-1] == st_busy["promptSpeech"],
              (st_busy["placedIds"], sp[-2:]))

        # ---------------- a NEW procedural puzzle follows ----------------
        st7 = wait_new_puzzle(page, serial_before, 6.0)
        check("new puzzle auto-advances after celebration",
              st7["serial"] == serial_before + 1 and st7["busy"] is False and st7["balanced"] is False,
              (serial_before, st7["serial"], st7["busy"], st7["balanced"]))
        check("new puzzle differs from the previous one (new key)",
              st7["key"] != key_before and st7["placedIds"] == [] and st7["rightCount"] == 0 and st7["trayEmpty"] == 1,
              (key_before, st7["key"]))
        check("new puzzle resets banner/stars/prompt and announces itself",
              st7["bannerShown"] is False and st7["stars"] == 0 and st7["promptText"] == "Make both sides equal!"
              and st7["promptSpeech"].lower().startswith("new one")
              and "new one" in speech(page)[-1].lower(), (st7["promptSpeech"], speech(page)[-1:]))
        inv7 = [x["pips"] for x in st7["inv"]]
        check("new puzzle is solvable with its offered inventory",
              solvable_subset(inv7, st7["total"]) is not None, (inv7, st7["total"]))
        check("new puzzle rendered: meters, pictures, shelf, tilt",
              st7["leftMeter"] == st7["total"] and st7["rightMeter"] == 0 and st7["rightPlaceholder"] == 1
              and st7["promptPics"] == len(st7["left"]) and st7["shelfCount"] == len(st7["inv"])
              and st7["leftCount"] == len(st7["left"])
              and parse_angle(st7["beamTransform"]) == tilt_for(st7["total"], 0),
              (st7["beamTransform"], st7["leftMeter"], st7["shelfCount"]))
        page.screenshot(path=str(EV / "05-next-puzzle-1024x768.png"))

        # ---------------- two more solves: level grows 0 -> 1 ----------------
        after2, nxt2 = solve_and_wait(page)
        check("second solve completes and advances (level still 0)",
              after2 is not None and after2["balanced"] is True and nxt2 is not None and not nxt2["busy"]
              and nxt2["serial"] == st7["serial"] + 1 and nxt2["completed"] == 2 and nxt2["level"] == 0
              and solvable_subset([x["pips"] for x in nxt2["inv"]], nxt2["total"]) is not None,
              (None if after2 is None else after2["balanced"], nxt2 and (nxt2["serial"], nxt2["completed"], nxt2["level"], nxt2["total"])))
        after3, nxt3 = solve_and_wait(page)
        check("third solve raises level to 1 and the new puzzle uses totals 4-7",
              after3 is not None and after3["balanced"] is True and nxt3 is not None and not nxt3["busy"]
              and nxt3["completed"] == 3 and nxt3["level"] == 1 and 4 <= nxt3["total"] <= 7
              and solvable_subset([x["pips"] for x in nxt3["inv"]], nxt3["total"]) is not None,
              (None if after3 is None else after3["balanced"], nxt3 and (nxt3["serial"], nxt3["completed"], nxt3["level"], nxt3["total"])))

        # ---------------- sloppy taps on narration buttons fire once each ----------------
        sloppy_ok = True
        sloppy_detail = []
        for i in range(5):
            before_count = len(speech(page))
            tap(page, "#promptBtn", mode="sloppy")
            delta = len(speech(page)) - before_count
            sloppy_detail.append(delta)
            if delta != 1:
                sloppy_ok = False
        check("five sloppy taps on the prompt each fire exactly once", sloppy_ok, sloppy_detail)

        # ---------------- mouse fallback (desktop) ----------------
        page.wait_for_timeout(1150)  # let the touch bridge's synthetic-click guard expire
        st = state(page)
        mb = None
        for x in st["inv"]:
            if x["pips"] < st["total"]:
                mb = x
                break
        before_count = len(speech(page))
        page.click(block_sel("#shelfInner", mb["id"]))
        page.wait_for_timeout(160)
        stm = state(page)
        check("mouse click adds a block (desktop fallback)",
              stm["placedIds"] == [mb["id"]] and stm["rightWeight"] == mb["pips"] and len(speech(page)) == before_count + 1,
              (stm["placedIds"], len(speech(page)) - before_count))
        before_count = len(speech(page))
        page.click(block_sel("#rightTray", mb["id"]))
        page.wait_for_timeout(160)
        stm2 = state(page)
        check("mouse click on the placed block removes it",
              stm2["placedIds"] == [] and stm2["rightWeight"] == 0 and len(speech(page)) == before_count + 1,
              (stm2["placedIds"], len(speech(page)) - before_count))

        # ---------------- layout at other landscape sizes ----------------
        sizes = [
            (800, 600, "06-small-800x600.png", "vp-short"),
            (1024, 600, "07-short-1024x600.png", "vp-short"),
            (800, 480, "08-veryshort-800x480.png", "vp-short vp-veryshort"),
            (960, 540, "09-960x540.png", "vp-short vp-veryshort"),
            (1280, 800, "10-1280x800.png", ""),
        ]
        for w, h, shot, root_cls in sizes:
            page.set_viewport_size({"width": w, "height": h})
            page.wait_for_timeout(650)
            lay = layout_report(page)
            check("%dx%d nothing clipped / no overflow" % (w, h),
                  lay["clipped"] == [] and lay["overflow"] == [] and lay["scrollW"] <= w and lay["scrollH"] <= h,
                  (lay["clipped"], lay["overflow"], lay["scrollW"], lay["scrollH"]))
            check("%dx%d trays inside stage" % (w, h), lay["trayOut"] == [], lay["trayOut"])
            check("%dx%d min touch target >= 60px" % (w, h), lay["minTarget"] >= 60,
                  (lay["minTarget"], lay["smallButtons"], lay["buttonCount"]))
            check("%dx%d height class '%s'" % (w, h, root_cls), lay["rootClass"].strip() == root_cls, lay["rootClass"])
            page.screenshot(path=str(EV / shot))
            if (w, h) == (800, 480):
                st = state(page)
                combo = lt_subset([x["pips"] for x in st["inv"]], st["total"], 2)
                if combo:
                    for idx in combo:
                        tap_block(page, "#shelfInner", st["inv"][idx]["id"], mode="sloppy", wait=180)
                    page.wait_for_timeout(650)
                    lay2 = layout_report(page)
                    stt = state(page)
                    ang = parse_angle(stt["beamTransform"])
                    check("800x480 with blocks on right tray: blocks/trays stay inside stage",
                          lay2["trayOut"] == [] and stt["rightCount"] == len(combo), lay2["trayOut"])
                    check("800x480 tilt is clamped to 7 degrees and proportional below that",
                          ang is not None and abs(ang) <= 7.001 and ang == tilt_for(stt["total"], stt["rightWeight"], 7),
                          (stt["total"], stt["rightWeight"], stt["beamTransform"]))
                    page.screenshot(path=str(EV / "11-veryshort-with-blocks-800x480.png"))
                    tap(page, "#clearBtn")
                    check("800x480 CLEAR empties the tray", state(page)["placedIds"] == [])
            if (w, h) == (1280, 800):
                lay3 = layout_report(page)
                app_h = lay3["appHeight"]
                cap = 7 if app_h <= 560 else 9
                stt = state(page)
                check("1280x800 tilt cap is %d degrees (appH=%d)" % (cap, app_h),
                      parse_angle(stt["beamTransform"]) == tilt_for(stt["total"], 0, cap),
                      (stt["beamTransform"], stt["total"]))

        all_errors.extend(errors)
        all_warnings.extend(warnings)
        ctx.close()

        # ---------------- iPad Safari UA: 144px toolbar reserve ----------------
        IPAD_UA = ("Mozilla/5.0 (iPad; CPU OS 10_3_3 like Mac OS X) AppleWebKit/603.3.8 "
                   "(KHTML, like Gecko) Version/10.0 Mobile/15E148 Safari/604.1")
        ctx2, page2, errors2, warnings2 = open_page(browser, 1024, 768, ua=IPAD_UA)
        stp = state(page2)
        layp = layout_report(page2)
        check("iPad UA: silent load with a puzzle, no AudioContext yet",
              stp["serial"] == 1 and stp["speechCount"] == 0 and stp["audioCtxCreated"] == 0
              and solvable_subset([x["pips"] for x in stp["inv"]], stp["total"]) is not None,
              (stp["serial"], stp["speechCount"], stp["audioCtxCreated"]))
        check("iPad UA: app height reserves 144px for Safari bars (768 -> 624)",
              abs(layp["appHeight"] - 624) <= 1 and abs(layp["appBottom"] - 624) <= 1
              and "vp-short" in layp["rootClass"], (layp["appHeight"], layp["appBottom"], layp["rootClass"]))
        check("iPad UA: all controls fit inside the reserved 624px, no overflow",
              layp["clipped"] == [] and layp["overflow"] == [] and layp["scrollW"] <= 1024 and layp["scrollH"] <= 768,
              (layp["clipped"], layp["overflow"]))
        check("iPad UA: trays inside stage, min touch target >= 60px",
              layp["trayOut"] == [] and layp["minTarget"] >= 60, (layp["trayOut"], layp["minTarget"], layp["smallButtons"]))
        page2.screenshot(path=str(EV / "12-ipad-ua-1024x768.png"))
        # one real touch tap under the iPad UA
        b0 = None
        for x in stp["inv"]:
            if x["pips"] < stp["total"]:
                b0 = x
                break
        if b0 is None:
            b0 = stp["inv"][0]
        tap_block(page2, "#shelfInner", b0["id"], mode="sloppy", wait=200)
        stp2 = state(page2)
        check("iPad UA: touch tap works, audio unlocks, and app height stays 624",
              stp2["placedIds"] == [b0["id"]] and stp2["audioCreated"] is True and stp2["audioCtxCreated"] == 1
              and abs(layout_report(page2)["appHeight"] - 624) <= 1,
              (stp2["placedIds"], stp2["audioCreated"], stp2["audioCtxCreated"], layout_report(page2)["appHeight"]))
        all_errors.extend(errors2)
        all_warnings.extend(warnings2)
        ctx2.close()

        browser.close()

    check("zero console/page errors across all pages", all_errors == [], all_errors[:5])
    print("console warnings (count):", len(all_warnings))
    failed = [r for r in RESULTS if not r[1]]
    print("RESULT: %d/%d passed" % (len(RESULTS) - len(failed), len(RESULTS)))
    if failed:
        for name, _, detail in failed:
            print("FAILED:", name, "::", detail[:300])
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
