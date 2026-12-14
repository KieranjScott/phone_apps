# Good Music

A filtered way to watch music on YouTube from the phone: Shorts kept out and ad volume turned down.

## Proof of concept (v0.1.0): a Firefox add-on

Files in `extension/`; the ready-to-install package is `good_music.xpi`
(on the site: https://kieranjscott.github.io/phone_apps/good_music/good_music.xpi).

What it does, only on youtube.com pages:
- Hides Shorts shelves, Shorts tiles, the Shorts tab and the Shorts filter chip.
- Any Shorts link opens in the normal player instead (no swipe to the next Short).
- While an ad plays, turns the video down to 10% (`AD_VOLUME` in `good_music.js`; 0 = mute), then puts it back.
- Shows a small "Good Music v0.1.0" badge for 3 seconds so you can see it's running.

It makes no network requests, stores nothing, and uses no outside code.

## Installing on Android (unsigned test copy)

Regular Firefox only installs add-ons signed by Mozilla, so for testing use **Firefox Nightly** (Play Store):
1. In Nightly, go to `about:config`, search `xpinstall.signatures.required`, set it to **false**.
2. Download `good_music.xpi` from the link above.
3. Settings → About Firefox Nightly → tap the Firefox logo 5 times (turns on the debug menu).
4. Settings → **Install extension from file** → pick `good_music.xpi`.
5. Open m.youtube.com — the blue badge appears bottom-left.

Later, to use ordinary Firefox: get it signed (free) on addons.mozilla.org as an unlisted add-on.
