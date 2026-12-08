#!/usr/bin/env python3
"""Bump the app version before each commit: python3 tools/bump_version.py

Updates version.json (read by every page to spot a newer copy on the site) and the same
number inside version.js (the version the page was loaded with). Time is New Zealand time.
"""
import json, re, pathlib, datetime
from zoneinfo import ZoneInfo

root = pathlib.Path(__file__).resolve().parent.parent
vj = root / "version.json"
data = json.loads(vj.read_text()) if vj.exists() else {"version": 0}
data["version"] = int(data.get("version", 0)) + 1
now = datetime.datetime.now(ZoneInfo("Pacific/Auckland"))
data["built"] = now.strftime("%Y-%m-%d %H:%M")
vj.write_text(json.dumps(data, indent=2) + "\n")

js = root / "version.js"
s = js.read_text()
s = re.sub(r'const LOADED = \{[^}]*\};', 'const LOADED = ' + json.dumps({"version": data["version"], "built": data["built"]}) + ';', s)
js.write_text(s)
print(f"Version {data['version']} · {data['built']}")
