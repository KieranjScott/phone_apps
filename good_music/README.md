# Good Music

A filtered way to watch music on YouTube from the phone: Shorts kept out and ad volume turned down.

## Proof of concept (v0.5.1): a Firefox add-on

Files in `extension/`; the ready-to-install package is `good_music.xpi`
(on the site: https://kieranjscott.github.io/phone_apps/good_music/good_music.xpi).

What it does, only on youtube.com pages:
- Hides Shorts shelves, Shorts tiles, the Shorts tab and the Shorts filter chip.
- Any Shorts link opens in the normal player instead (no swipe to the next Short).
- While an ad plays, turns the video down to 5% of its normal volume (`AD_SCALE`; 0 = mute), speeds it up 16× (`AD_SPEED`) and taps Skip as soon as it appears, then puts volume and speed back. A soft singing-bowl chime (made by the browser, no sound file) sounds when an ad is caught — `CHIME = false` turns it off.
- A small half-filled circle button (right side) turns the page black while the music keeps playing, for battery saving on an OLED screen; drag the dim knob at the bottom to the right to wake.
- Shows a small "Good Music v0.5.1" badge for 3 seconds so you can see it's running.

It makes no network requests, stores nothing, and uses no outside code.

## Getting it signed by Mozilla (chosen route — no unsigned add-ons)

Regular Firefox only installs add-ons signed by Mozilla. Signing as an unlisted ("On your own") add-on is free,
private (not listed in the add-on store) and usually automatic within minutes.
1. On a computer, download `good_music.xpi` from the link above.
2. Go to https://addons.mozilla.org/developers/ and sign in (create a free Mozilla account if needed).
3. Submit a New Add-on → choose **On your own** → upload `good_music.xpi` → answer the questions (no source code upload needed; the code isn't minified).
4. When signing finishes, download the signed `.xpi` and put it in this folder as `good_music_signed.xpi`.

## Installing the signed copy on Android (regular Firefox)
1. Download `good_music_signed.xpi` on the phone.
2. Firefox → Settings → About Firefox → tap the Firefox logo 5 times (unlocks hidden menu items).
3. Settings → **Install extension from file** → pick the file → **Add**.
4. Open m.youtube.com — the blue badge appears bottom-left for 3 seconds.

Each change to the add-on needs a higher version in `manifest.json` and a fresh signing.
