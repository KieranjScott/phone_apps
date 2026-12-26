# phone_apps

Small web apps for Kieran's Android phone, served by GitHub Pages from the `main` branch (single branch, no extra branches).

## What belongs here

This repo is public. Only phone web apps and harmless sample data belong here. Never add passwords, API keys,
calendar or other personal data, or company information. If a task needs any of these, or isn't a phone web app,
stop and tell me before writing anything.

## Standards

Before any coding, GUI or documentation work, read `docs/standards/std21.11_standards_progress.md` in the
`repo_shared` repo (`C:\GitHub\repo_shared` on the laptop) and follow it.
If you can't open it, stop and tell me. Don't guess or work from memory.

## Before every commit

Run `python3 tools/bump_version.py patch|minor|major "summary"` — patch = small fix, minor = new feature,
major = big change — and commit `version.json` and `version.js` with your change. Versions are three numbers, e.g. 1.4.2.
The summary is 5 to 15 plain-English words saying what changed; tapping the version line on any page shows it for ~3 seconds.
Every page shows "Version N · date time" at the bottom and offers to reload when the site has a newer version,
so the number must go up with each change that is pushed.

## Every app has its own version number

Each app folder (android_gmail_cleaner, brewing, captis_pulse_lite_led_reader, ebike_charge_timer, security, sensus_hri,
sensus_hri_register, serial_checker, template_maker) has its own version, separate from the site's: its own
`version.json` and `app_version.js`, loaded just before `../version.js`. When a commit changes an app, bump that app with
`python3 tools/bump_version.py --app FOLDER patch|minor|major "summary"` and commit its `version.json` and `app_version.js`.
The site version (root `version.json` / `version.js`) is only for the home page and shared files (version.js, sw.js,
camera.js, files.js etc.); bump it as above when those change. A new app gets its own version, starting at 1.1.1.

## Chart legends

Only charts that need a key get a legend (e.g. colours or line styles that aren't obvious); plain charts don't.
When a chart has one, use the standard pop-up legend: a small "Legend ▸" tab in the chart's bottom-right corner;
tapping it pops the key up just above the tab, drawn solid over the chart (covering data is fine — you read it and
close it again); tapping the tab again hides it. The key shows the actual mark styles (lines, dots, dashes), lists
only what's in the current view, and the open/closed state is remembered. Reference: `legendSvg()` in
`ebike_charge_timer/index.html`.
