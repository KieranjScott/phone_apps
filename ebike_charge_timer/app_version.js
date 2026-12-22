// The E-bike app has its own version number, separate from the rest of phone_apps.
// ../version.js shows this version and checks this folder's version.json for updates.
// Bump it with: python3 tools/bump_version.py --app ebike_charge_timer patch|minor|major "summary"
window.APP_VERSION = { loaded: {"version": "1.27.0", "built": "2026-12-22 20:01", "summary": "Trips with GPS gaps are marked incomplete, not used in graphs"}, base: new URL(".", document.currentScript.src).href };
