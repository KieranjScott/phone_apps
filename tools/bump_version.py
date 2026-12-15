#!/usr/bin/env python3
"""Bump the app version before each commit.

  python3 tools/bump_version.py patch "summary"   small fix     1.4.2 -> 1.4.3
  python3 tools/bump_version.py minor "summary"   new feature   1.4.2 -> 1.5.0
  python3 tools/bump_version.py major "summary"   big change    1.4.2 -> 2.0.0

The summary (5 to 15 words, plain English) is what changed; tapping the version line
at the bottom of any page shows it for a few seconds.

Updates version.json (read by every page to spot a newer copy on the site) and the same
version inside version.js (the version the page was loaded with). Time is New Zealand time.

Apps with their own separate version number (not shared with the rest of the site):
  python3 tools/bump_version.py --app ebike_charge_timer minor "summary"
updates ebike_charge_timer/version.json and ebike_charge_timer/app_version.js instead.
"""
import json, re, sys, pathlib, datetime
from zoneinfo import ZoneInfo

args = sys.argv[1:]
app = None
if args[:1] == ["--app"]:
    if len(args) < 2: sys.exit("Use: bump_version.py --app FOLDER major|minor|patch \"summary\"")
    app, args = args[1], args[2:]
part = (args[0] if args else "patch").lower()
summary = " ".join(args[1:]).strip()
if part not in ("major", "minor", "patch") or not summary:
    sys.exit('Use: bump_version.py major|minor|patch "5 to 15 word summary of the change"')
words = len(summary.split())
if not 5 <= words <= 15:
    print(f"Note: the summary has {words} words; aim for 5 to 15.")
root = pathlib.Path(__file__).resolve().parent.parent
if app:
    root = root / app
    if not (root / "app_version.js").exists(): sys.exit(f"{app}/app_version.js not found")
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

loaded = json.dumps({"version": data["version"], "built": data["built"], "summary": summary})
if app:
    js = root / "app_version.js"
    s = re.sub(r'loaded: \{[^}]*\}', lambda m: 'loaded: ' + loaded, js.read_text())
else:
    js = root / "version.js"
    s = re.sub(r'const LOADED = \{[^}]*\};', lambda m: 'const LOADED = ' + loaded + ';', js.read_text())
js.write_text(s)
print(f"Version {data['version']} · {data['built']}")
