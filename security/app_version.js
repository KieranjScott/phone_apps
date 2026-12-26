// security notes page has its own version number, separate from the rest of phone_apps.
// ../version.js shows this version and checks this folder's version.json for updates.
// Bump it with: python3 tools/bump_version.py --app security patch|minor|major "summary"
window.APP_VERSION = { loaded: {"version": "1.4.10", "built": "2026-12-26 21:18", "summary": "Bootstrap stylesheet approval recorded, with its checks and fingerprint"}, base: new URL(".", document.currentScript.src).href };
