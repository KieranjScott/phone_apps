// gps kgs has its own version number, separate from the rest of phone_apps.
// ../version.js shows this version and checks this folder's version.json for updates.
// Bump it with: python3 tools/bump_version.py --app gps_kgs patch|minor|major "summary"
window.APP_VERSION = { loaded: {"version": "0.4.3", "built": "2026-12-20 21:43", "summary": "Stations reading all zeros are now treated as broken and skipped"}, base: new URL(".", document.currentScript.src).href };
