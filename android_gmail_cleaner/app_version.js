// Android Gmail cleaner has its own version number, separate from the rest of phone_apps.
// ../version.js shows this version and checks this folder's version.json for updates.
// Bump it with: python3 tools/bump_version.py --app android_gmail_cleaner patch|minor|major "summary"
window.APP_VERSION = { loaded: {"version": "1.1.1", "built": "2026-12-24 11:37", "summary": "First version: clear Gmail by sender, with voice, ranking and filters"}, base: new URL(".", document.currentScript.src).href };
