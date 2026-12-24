// security notes page has its own version number, separate from the rest of phone_apps.
// ../version.js shows this version and checks this folder's version.json for updates.
// Bump it with: python3 tools/bump_version.py --app security patch|minor|major "summary"
window.APP_VERSION = { loaded: {"version": "1.4.1", "built": "2026-12-24 23:48", "summary": "Gmail cleaner approval record now covers automatic Google sign-in"}, base: new URL(".", document.currentScript.src).href };
