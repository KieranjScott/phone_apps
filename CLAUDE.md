# phone_apps

Small web apps for Kieran's Android phone, served by GitHub Pages from the `main` branch (single branch, no extra branches).

## Before every commit

Run `python3 tools/bump_version.py patch|minor|major "summary"` — patch = small fix, minor = new feature,
major = big change — and commit `version.json` and `version.js` with your change. Versions are three numbers, e.g. 1.4.2.
The summary is 5 to 15 plain-English words saying what changed; tapping the version line on any page shows it for ~3 seconds.
Every page shows "Version N · date time" at the bottom and offers to reload when the site has a newer version,
so the number must go up with each change that is pushed.
