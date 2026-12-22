// security notes page has its own version number, separate from the rest of phone_apps.
// ../version.js shows this version and checks this folder's version.json for updates.
// Bump it with: python3 tools/bump_version.py --app security patch|minor|major "summary"
window.APP_VERSION = { loaded: {"version": "1.1.12", "built": "2026-12-22 23:51", "summary": "Good Music approval record now covers location for saved places"}, base: new URL(".", document.currentScript.src).href };
