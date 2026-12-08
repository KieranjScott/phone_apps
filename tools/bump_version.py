#!/usr/bin/env python3
"""Bump the app version before each commit.

  python3 tools/bump_version.py patch "summary"   small fix     1.4.2 -> 1.4.3
  python3 tools/bump_version.py minor "summary"   new feature   1.4.2 -> 1.5.0
  python3 tools/bump_version.py major "summary"   big change    1.4.2 -> 2.0.0

The summary (5 to 15 words, plain English) is what changed; tapping the version line
at the bottom of any page shows it for a few seconds.

Updates version.json (read by every page to spot a newer copy on the site) and the same
version inside version.js (the version the page was loaded with). Time is New Zealand time.
"""
import json, re, sys, pathlib, datetime
from zoneinfo import ZoneInfo

part = (sys.argv[1] if len(sys.argv) > 1 else "patch").lower()
summary = " ".join(sys.argv[2:]).strip()
if part not in ("major", "minor", "patch") or not summary:
    sys.exit('Use: bump_version.py major|minor|patch "5 to 15 word summary of the change"')
words = len(summary.split())
if not 5 <= words <= 15:
    print(f"Note: the summary has {words} words; aim for 5 to 15.")
root = pathlib.Path(__file__).resolve().parent.parent
vj = root / "version.json"
data = json.loads(vj.read_text()) if vj.exists() else {}
m = re.fullmatch(r"(\d+)\.(\d+)\.(\d+)", str(data.get("version", "")))
a, b, c = map(int, m.groups()) if m else (1, 0, -1)   # first run gives 1.0.0
if part == "major": a, b, c = a + 1, 0, 0
elif part == "minor": b, c = b + 1, 0
else: c += 1
data["version"] = f"{a}.{b}.{c}"
data["summary"] = summary
data["built"] = datetime.datetime.now(ZoneInfo("Pacific/Auckland")).strftime("%Y-%m-%d %H:%M")
vj.write_text(json.dumps(data, indent=2) + "\n")

js = root / "version.js"
s = js.read_text()
s = re.sub(r'const LOADED = \{[^}]*\};', 'const LOADED = ' + json.dumps({"version": data["version"], "built": data["built"], "summary": summary}) + ';', s)
js.write_text(s)
print(f"Version {data['version']} · {data['built']}")
