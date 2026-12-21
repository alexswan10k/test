#!/usr/bin/env python3
"""Static iOS 10 / Safari 10.1 compatibility audit for Sorting Machine.

Checks the single-file demo for:
  - self-contained delivery (no network / external assets / modules)
  - strict ES5 script syntax (token scan + `node --check`)
  - 2016-era CSS only (no grid/gap/vars/modern selectors/functions)
  - presence of the legacy tap bridge, lazy audio and guarded speech hooks
Exits non-zero if any check fails.
"""
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
HTML = ROOT / "index.html"
html = HTML.read_text(encoding="utf-8")

script_m = re.search(r"<script>(.*?)</script>", html, re.S)
style_m = re.search(r"<style>(.*?)</style>", html, re.S)
fails = []


def check(label, hits, detail=""):
    ok = not hits
    print(("  ok: " if ok else "  FAIL: ") + label + ("" if ok else f" -> {hits[:6]}"))
    if not ok:
        fails.append(label)


print("== Self-contained delivery ==")
check("no external URLs (http/https)", re.findall(r"https?://[^\s\"'<>]+", html))
check("no <link> tags", re.findall(r"<link\b[^>]*>", html, re.I))
check("no external <script src>", re.findall(r"<script\b[^>]*\bsrc\s*=", html, re.I))
check("no <img>/<iframe>/<object>/<embed>", re.findall(r"<(?:img|iframe|object|embed)\b", html, re.I))
check("no @import / url()", re.findall(r"@import|url\s*\(", html, re.I))
check("no module scripts / import / export", re.findall(r'type\s*=\s*["\']module["\']|\bimport\s|\bexport\s', html))
check("single inline script + single inline style", [] if (len(re.findall(r"<script\b", html)) == 1 and len(re.findall(r"<style\b", html)) == 1) else ["count mismatch"])

print("== Strict ES5 JavaScript scan ==")
es6_patterns = {
    "const/let declarations": r"\b(?:const|let)\b",
    "arrow functions": r"=>",
    "template literals": r"`",
    "class declarations": r"\bclass\s+[A-Za-z_$]",
    "spread/rest": r"\.\.\.",
    "async/await": r"\b(?:async|await)\b",
    "Promise": r"\bPromise\b",
    "Object.assign": r"Object\.assign",
    "Array.from": r"Array\.from",
    "includes/startsWith/endsWith": r"\.(?:includes|startsWith|endsWith)\s*\(",
    "padStart/padEnd": r"\.(?:padStart|padEnd)\s*\(",
    "fetch/XHR": r"\bfetch\s*\(|XMLHttpRequest",
    "OffscreenCanvas/createImageBitmap": r"OffscreenCanvas|createImageBitmap",
    "import/export/require": r"\b(?:import|export|require)\b",
    "Symbol/Map/Set/Number.is": r"\bSymbol\b|\bnew\s+(?:Map|Set|WeakMap|WeakSet)\b|Number\.is",
    "for..of": r"for\s*\([^)]*\bof\b",
    "optional chaining/nullish": r"\?\.|\?\?",
    "default/rest params": r"function\s*[A-Za-z_$\w]*\s*\([^)]*=",
    "modules / workers": r"type\s*=\s*[\"']module[\"']|serviceWorker|importScripts",
}
for name, pat in es6_patterns.items():
    hits = [m.group(0) for m in re.finditer(pat, script_m.group(1))]
    check(f"no {name}", hits)

js_tmp = Path(tempfile.gettempdir()) / "kid-sort-static-audit.js"
js_tmp.write_text(script_m.group(1), encoding="utf-8")
r = subprocess.run(["node", "--check", str(js_tmp)], capture_output=True, text=True)
print("  ok: node --check passes" if r.returncode == 0 else f"  FAIL: node --check -> {r.stderr.strip()}")
if r.returncode != 0:
    fails.append("node --check")
js_tmp.unlink(missing_ok=True)

check("strict mode directive present", [] if '"use strict"' in script_m.group(1) else ["missing"])
for needed in ["touchstart", "touchend", "touchcancel", "touchmove", "preventDefault",
               "elementFromPoint", "speechSynthesis", "SpeechSynthesisUtterance",
               "AudioContext", "webkitAudioContext", "Math.random", "addEventListener(\"click\""]:
    check(f"uses {needed}", [] if needed in script_m.group(1) else ["missing"])

print("== iOS 10 Safari-safe CSS scan ==")
css = style_m.group(1)
css_patterns = {
    "CSS Grid": r"display\s*:\s*(?:inline-)?grid\b|grid-template|grid-area|grid-column|grid-row",
    "flex gap / gap": r"(?:^|[;{\s])(?:row-|column-)?gap\s*:",
    "CSS variables": r"var\s*\(\s*--|--[a-zA-Z0-9-]+\s*:",
    "backdrop-filter": r"backdrop-filter",
    "aspect-ratio": r"aspect-ratio",
    ":has/:is/:where": r":(?:has|is|where)\s*\(",
    "clamp/min/max functions": r"\b(?:clamp|min|max)\s*\(",
    "inset shorthand": r"(?:^|[;{\s])inset\s*:",
    "env()/safe-area": r"env\s*\(",
    "dynamic viewport units": r"\b(?:dvh|svh|lvh|dvw|svw|lvw)\b",
    "@container/@layer": r"@(?:container|layer)\b",
    "color-mix / light-dark": r"color-mix|light-dark\s*\(",
    "scroll-behavior": r"scroll-behavior",
    "position: sticky": r"position\s*:\s*sticky",
}
for name, pat in css_patterns.items():
    hits = [m.group(0).strip() for m in re.finditer(pat, css)]
    check(f"no {name}", hits)
check("has -webkit-keyframes + -webkit-transform fallbacks", [] if ("@-webkit-keyframes" in css and "-webkit-transform" in css) else ["missing"])
check("has -webkit-animation fallbacks", [] if "-webkit-animation" in css else ["missing"])
check("flexbox used without grid", [] if "display: flex" in css else ["no flex"])

print("== File stats ==")
print(f"  index.html: {len(html)} bytes, {html.count(chr(10)) + 1} lines")
print(f"  inline script: {len(script_m.group(1))} chars; inline style: {len(css)} chars")

print("== RESULT ==")
if fails:
    print("FAILED:", fails)
    sys.exit(1)
print("ALL STATIC CHECKS PASSED")
