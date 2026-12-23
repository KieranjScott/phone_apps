// security notes page has its own version number, separate from the rest of phone_apps.
// ../version.js shows this version and checks this folder's version.json for updates.
// Bump it with: python3 tools/bump_version.py --app security patch|minor|major "summary"
window.APP_VERSION = { loaded: {"version": "1.2.0", "built": "2026-12-24 11:37", "summary": "Added the Gmail connection approval record and microphone use"}, base: new URL(".", document.currentScript.src).href };
