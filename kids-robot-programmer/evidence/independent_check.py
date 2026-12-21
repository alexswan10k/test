#!/usr/bin/env python3
"""Independent file:// check for Robot Programmer (real touchscreen taps).

Separate from harness.py: no init-script patching of PointerEvent or
speechSynthesis, no synthetic TouchEvents. Uses Playwright's real
touchscreen.tap on the visible buttons, records console/page errors and
network requests, and measures layout at several old-tablet viewports.
"""
import json, sys, time
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent
URL = (ROOT / "index.html").resolve().as_uri()
EV = ROOT / "evidence"

IPAD_UA = ("Mozilla/5.0 (iPad; CPU OS 10_0 like Mac OS X) AppleWebKit/602.1.50 "
           "(KHTML, like Gecko) Version/10.0 Mobile/14A345 Safari/602.1")
ANDROID_UA = ("Mozilla/5.0 (Linux; Android 4.4.2; Nexus 7 Build/KOT49H) AppleWebKit/537.36 "
              "(KHTML, like Gecko) Chrome/34.0.1847.114 Safari/537.36")

failures, errors, requests = [], [], []

def expect(cond, label):
    print(("  ok: " if cond else "  FAIL: ") + label)
    if not cond:
        failures.append(label)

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
  return { bad, small, app: [Math.round(ar.left), Math.round(ar.top), Math.round(ar.width), Math.round(ar.height)], inner: [window.innerWidth, window.innerHeight] };
})()"""

def st(page):
    return page.evaluate("""(() => { const s = window.__RB.state;
      return { queue: s.queue, running: s.running, celebrating: s.celebrating, robot: s.robot,
               successes: s.successes, execLog: s.execLog.slice(), lastSpeech: s.lastSpeech,
               audioCreated: s.audioCreated, gestured: s.gestured,
               level: s.level && { size: s.level.size, start: s.level.start, star: s.level.star, solution: s.level.solution, key: s.level.key, loopUnlocked: s.level.loopUnlocked } };
    })()""")

def tap(page, selector, wait=260):
    box = page.locator(selector).bounding_box()
    if not box:
        raise AssertionError("no bounding box for " + selector)
    page.touchscreen.tap(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
    page.wait_for_timeout(wait)

def wait_until(page, js, label, timeout_s=25):
    deadline = time.time() + timeout_s
    last = None
    while time.time() < deadline:
        last = page.evaluate(js)
        if last:
            return last
        page.wait_for_timeout(150)
    raise AssertionError("timeout: " + label + " last=" + repr(last))

def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True)
        ctx = browser.new_context(viewport={"width": 1024, "height": 768}, has_touch=True, user_agent=IPAD_UA)
        page = ctx.new_page()
        page.on("pageerror", lambda e: errors.append("pageerror: " + str(e)))
        page.on("console", lambda m: errors.append("console." + m.type + ": " + m.text) if m.type == "error" else None)
        page.on("request", lambda r: requests.append(r.url))
        page.goto(URL)
        page.wait_for_timeout(800)
        print("URL:", URL)
        print("loaded with iPad UA at 1024x768; requests:", json.dumps(requests))
        expect(all(u.startswith("file://") for u in requests), "only file:// requests (no network)")
        cur = st(page)
        expect(cur["audioCreated"] is False and cur["gestured"] is False, "no AudioContext before first tap")
        expect(cur["queue"] == [] and cur["successes"] == 0, "starts with empty queue, 0 successes")
        expect(cur["level"]["size"] == 5 and cur["level"]["loopUnlocked"] is False, "board 1 is 5x5, loop locked")
        expect(page.evaluate("typeof window.AudioContext === 'function' || typeof window.webkitAudioContext === 'function'"), "AudioContext available in test browser")
        page.screenshot(path=str(EV / "07-independent-first-board-ipad-1024x768.png"))

        print("== real touchscreen taps: queue, chip remove, clear ==")
        tap(page, "#turnLeftBtn"); tap(page, "#forwardBtn"); tap(page, "#turnRightBtn")
        cur = st(page)
        expect(cur["audioCreated"] is True, "AudioContext created lazily on first real touch")
        expect([(c["cmd"], c["repeat"]) for c in cur["queue"]] == [("L", 1), ("F", 1), ("R", 1)],
               "three real taps queue exactly one chip each: " + json.dumps(cur["queue"]))
        expect("Turn left" in cur["lastSpeech"], "tap narrates the command: " + repr(cur["lastSpeech"]))
        before = page.evaluate("window.__speech ? window.__speech.length : -1")
        tap(page, '.cmd-chip[data-chip="1"]')
        cur = st(page)
        expect([c["cmd"] for c in cur["queue"]] == ["L", "R"], "real tap on middle chip removes exactly that chip: " + json.dumps(cur["queue"]))
        expect("Took out forward" in cur["lastSpeech"], "chip removal narrates: " + repr(cur["lastSpeech"]))
        page.screenshot(path=str(EV / "08-independent-chips-1024x768.png"))
        tap(page, "#clearBtn")
        cur = st(page)
        expect(cur["queue"] == [] and cur["robot"] == cur["level"]["start"], "real tap Clear empties queue and resets robot")
        expect("All clear" in cur["lastSpeech"], "Clear narrates: " + repr(cur["lastSpeech"]))

        print("== real touchscreen taps: bump failure keeps queue ==")
        for i in range(6):
            tap(page, "#forwardBtn", 140)
        expect(len(st(page)["queue"]) == 6, "six real taps queue six forwards")
        tap(page, "#runBtn", 200)
        wait_until(page, "(() => window.__RB.state.execLog.indexOf('BUMP') >= 0)()", "bump", 15)
        wait_until(page, "(() => { const s = window.__RB.state; return !s.running && s.robot.x === s.level.start.x && s.robot.y === s.level.start.y && s.robot.dir === s.level.start.dir; })()", "robot back at start", 12)
        cur = st(page)
        expect(len(cur["queue"]) == 6 and cur["successes"] == 0, "bump keeps queue, no success")
        expect("bumped" in cur["lastSpeech"] or "bumped" in cur["promptSpeech"], "bump prompts gentle retry")

        print("== real touchscreen taps: solve board 1 -> auto new randomized board ==")
        cur = st(page)
        sol = cur["level"]["solution"]; before_succ = cur["successes"]; before_key = cur["level"]["key"]
        print("  board 1 key:", before_key, "solution:", "".join(sol))
        tap(page, "#clearBtn")
        sel = {"F": "#forwardBtn", "L": "#turnLeftBtn", "R": "#turnRightBtn"}
        for c in sol:
            tap(page, sel[c], 160)
        cur = st(page)
        expect([c["cmd"] for c in cur["queue"]] == sol, "real taps build generator solution in queue")
        tap(page, "#runBtn", 200)
        wait_until(page, "(() => window.__RB.state.successes > %d)()" % before_succ, "success counted", 30)
        cur = st(page)
        expect(cur["execLog"] == sol, "executed steps equal solution: " + json.dumps(cur["execLog"]))
        expect(cur["celebrating"] is True, "celebration state active on success")
        page.screenshot(path=str(EV / "09-independent-success-1024x768.png"))
        wait_until(page, "(() => { const s = window.__RB.state; return s.level && s.level.key !== %r && !s.celebrating && !s.running; })()" % before_key, "new level", 12)
        cur = st(page)
        expect(cur["queue"] == [] and cur["successes"] == 1, "new board auto-loaded, queue empty")
        print("  board 2 key:", cur["level"]["key"], "size:", cur["level"]["size"])

        print("== real touchscreen taps: solve board 2 -> board 3 is 6x6 with 2x loop unlocked ==")
        sol = cur["level"]["solution"]; before_key = cur["level"]["key"]
        print("  board 2 solution:", "".join(sol))
        for c in sol:
            tap(page, sel[c], 160)
        tap(page, "#runBtn", 200)
        wait_until(page, "(() => window.__RB.state.successes >= 2)()", "second success", 30)
        wait_until(page, "(() => { const s = window.__RB.state; return s.level && s.level.key !== %r && !s.celebrating && !s.running; })()" % before_key, "board 3", 12)
        cur = st(page)
        expect(cur["level"]["size"] == 6 and cur["level"]["loopUnlocked"] is True, "board 3 is 6x6 and loopUnlocked")
        expect(page.evaluate("document.getElementById('loopBtn').getAttribute('data-locked')") == "0", "loop button unlocked in DOM")
        page.screenshot(path=str(EV / "10-independent-loop-board-1024x768.png"))

        print("== real touchscreen taps: 2x loop arms next command and RUN executes it twice ==")
        tap(page, "#clearBtn")
        tap(page, "#loopBtn")
        cur = st(page)
        expect(cur["loopArmed"] is True, "loop armed by real tap")
        expect("two times" in cur["lastSpeech"].lower(), "loop narrates: " + repr(cur["lastSpeech"]))
        tap(page, "#forwardBtn")
        cur = st(page)
        expect(cur["queue"] == [{"cmd": "F", "repeat": 2}], "next command becomes a single 2x chip: " + json.dumps(cur["queue"]))
        expect(cur["loopArmed"] is False, "loop disarmed after grouping that command")
        expect("looped" in page.evaluate("document.querySelector('.cmd-chip').className"), "chip carries looped grouping class")
        page.screenshot(path=str(EV / "11-independent-loop-chip-1024x768.png"))
        tap(page, "#runBtn", 200)
        wait_until(page, "(() => !window.__RB.state.running && !window.__RB.state.celebrating)()", "loop run finished", 15)
        cur = st(page)
        expect(cur["execLog"] == ["F", "F"] or cur["execLog"] == ["F", "BUMP"], "loop chip executed its command twice: " + json.dumps(cur["execLog"]))
        print("  loop run execLog:", json.dumps(cur["execLog"]), "speech tail:", repr(cur["lastSpeech"]))

        print("== layout fits (real UA, no init patching) ==")
        for (w, h, ua, name, strict) in [
            (1024, 768, IPAD_UA, "iPad UA 1024x768 (app 624 tall)", True),
            (1024, 600, ANDROID_UA, "old Android tablet 1024x600", True),
            (960, 600, ANDROID_UA, "small tablet 960x600", True),
            (1280, 800, ANDROID_UA, "1280x800", True),
        ]:
            c2 = browser.new_context(viewport={"width": w, "height": h}, has_touch=True, user_agent=ua)
            pg = c2.new_page()
            pg.goto(URL); pg.wait_for_timeout(600)
            m = pg.evaluate(MEASURE_JS)
            print("  %s: app=%s overflow=%d small=%d %s" % (name, m["app"], len(m["bad"]), len(m["small"]), json.dumps(m["bad"][:2] + m["small"][:4])))
            expect(m["bad"] == [], name + ": nothing off bottom/sides")
            if strict:
                expect(m["small"] == [], name + ": every target >= 60px tall")
            if w == 1024 and ua == ANDROID_UA:
                pg.screenshot(path=str(EV / "12-independent-android-1024x600.png"))
            c2.close()

        print("== console/page errors ==")
        print(json.dumps(errors))
        expect(errors == [], "zero console/page errors")
        browser.close()
    print("FAILURES:", json.dumps(failures))
    if failures:
        sys.exit(1)

if __name__ == "__main__":
    main()
