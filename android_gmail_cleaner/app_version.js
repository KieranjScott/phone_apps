// Android Gmail cleaner has its own version number, separate from the rest of phone_apps.
// ../version.js shows this version and checks this folder's version.json for updates.
// Bump it with: python3 tools/bump_version.py --app android_gmail_cleaner patch|minor|major "summary"
window.APP_VERSION = { loaded: {"version": "1.22.0", "built": "2026-12-25 09:20", "summary": "Show or hide flagged emails, and see why each one is flagged"}, base: new URL(".", document.currentScript.src).href };
