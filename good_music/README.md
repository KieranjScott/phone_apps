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

## Ideas for the next version (listed 22 Dec 2026 — nothing here is built yet)

The numbers are agreed starting values, each with its own setting behind the PIN.

### 1. Lock the phone to Good Music (phone settings, no programming)
- **App pinning** keeps the phone on Firefox until the phone's PIN is entered.
  - Once: Settings → Security and privacy → More security settings → **Pin app** on, and turn on asking for the PIN to unpin.
  - Each time: open YouTube in Firefox → recent apps → tap the Firefox icon → **Pin this app**.
  - To unpin: hold Back and Recents together, then enter the PIN.
- **Screen lock** still works as normal while pinned. A longer screen timeout helps; a playing video usually keeps the
  screen on. To test: does it return to Firefox, still pinned, after unlocking?
- A guest profile was considered, but is probably not available on a work phone.

### 2. Lock Firefox to YouTube
- **YouTube only:** any other website goes straight back to m.youtube.com.
- **No private tabs:** close a private tab as soon as it opens. Needs "Run in private browsing" switched on for Good Music
  (Firefox → Settings → Add-ons → Good Music).
- Both need the add-on to ask Firefox for more access than it has now (it currently runs only on YouTube pages).
- **Known gap:** Good Music can't stop itself being switched off in Firefox's add-ons menu.

### 3. Limits on searching
- **Search window:** 60 seconds to find a song. If none is picked, a countdown shows until searching is allowed again.
- **Wait after picking a song:** until that song finishes, then searching opens again straight away.
- **Wrong song:** a 20 second grace period. Backing out within the first 20 seconds of the song (ads not counted) returns
  to searching with whatever was left of the 60 seconds, so it gives no extra search time.
- **Three strikes within an hour:** each song backed out of is a strike, and strikes carry over from one search to the
  next, even if songs are played to the end in between. Each strike drops off 60 minutes after it happened (real time,
  whether or not the phone is in use). Three strikes in any 60 minutes start the 2.5 minute wait, and the count goes
  back to zero after that wait.
  - Each strike shows a message on the screen: "Strike one, two to go", "Strike two, one to go", "Strike three, no more"
    (then the countdown). The count shown is the strikes still standing from the last hour.
- **Wait after a failed search:** 2.5 minutes, as its own setting.
- **Suggested videos** are locked during the wait too, otherwise they are a way around it.

### 4. Better content
- **Block "compilation shorts":** long videos made of 30-second clips of many songs.
  - Longest video allowed: 6 minutes (big hits average about 3.5). The odd long song will be blocked too.
  - Words in the title, such as "compilation", "mix" or "shorts".
  - Average time per chapter: video length ÷ number of chapters (or timestamps in the description). An average of
    30 seconds or less is blocked, e.g. 12 chapters in 6 minutes = 30 seconds each. Only checked with 3 or more chapters.
    Set low so a single song with its verses and choruses marked as chapters isn't blocked by mistake. To watch for:
    compilations with clips a little over 30 seconds get through; raise the number if that happens.
  - Listening to the audio for song changes was considered, but is too heavy for a phone add-on.
- **Community block lists:** none found just for compilations, but there are lists for AI-made videos and content farms
  (AiSList, bokblock-lists). A copy built into the add-on would avoid any outside connection. Left out for now.
- **Favourites list**, so a known song doesn't need a search (like "Watch it again" in YouTube Kids).
- **Approved videos only** mode, with searching off (also from YouTube Kids).

### 5. Record of use
- **Log** each search and song with its time, kept on the phone only.
- **Was it switched off?** Good Music can't record while it's off, so compare its log afterwards with Firefox's history, or
  with YouTube's own history if signed in. Videos missing from the log suggest it was off.
- Limits: private tabs leave no history, and history can be deleted, so this is a clue rather than proof.

### 6. Settings and Help menu
- A small **cog button** on the page opens one panel.
- **Settings**, behind a PIN, so they can be changed without a new version or signing: search window, wait after a failed
  search, grace period, number of strikes, how long a strike lasts, longest video, shortest average chapter, compilation blocking on/off, and viewing
  the log.
- **Help**, open to anyone: a short explanation of each rule.

### Before building
- Build these together where possible, so there is only one new round of Mozilla signing.
- Settings, favourites and the log would be the first things Good Music stores; the "stores nothing" and "runs only on
  YouTube pages" wording above and in `manifest.json` must be updated when that changes.
