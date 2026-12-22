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
- **No backing out:** whatever is picked is the pick, to encourage choosing with intent. Leaving a song early doesn't open
  searching again; the wait still lasts the rest of that song's length.
- **Wait after a failed search:** 2.5 minutes, as its own setting.
- **Suggested videos** are locked during the wait too, otherwise they are a way around it.
- **Autoplay on/off** (YouTube starting the next song by itself), as a setting. Starts switched on.
  - **Number of songs that can autoplay**, its own setting behind the PIN, because each song leads to the next and they can
    drift into stranger and stranger videos. Starts at 5. The music then stops until another song or playlist is picked,
    which starts the count again. Playlists aren't counted.
  - For: music carries on without anyone looking at the screen; works well with the black screen button.
  - Against: there's no natural end, which research links to longer screen time and harder stopping, and the songs are
    YouTube's choice.
  - When on: the next song must pass the same checks (6 minutes, no compilations, no Shorts), or it's skipped. Searching
    opens once the picked song finishes, and stays open while autoplay carries on.
- **Game mode (auto-dim)**: music while playing games, without a bright phone in view. A setting. Starts switched off.
  - Its normal position (on or off for each profile) is set behind the PIN.
  - **Anyone can switch it on without the PIN**, from the quick settings (section 6). **Switching it off needs the PIN.**
    It stays on until then, even if the page is reloaded or Firefox is closed.
  - A song plays at normal brightness for 15 seconds (its own setting), then the picture fades until almost nothing can be
    seen. The music carries on, and the picture comes back when the music ends. Ads don't count towards the 15 seconds.
  - Done with a nearly black cover over the page, because an add-on can't change the phone's own brightness.
  - Tapping doesn't brighten it, but shows a faint pause button for a few seconds. Unlike the black screen button, there's
    no slide to wake; the PIN brightens it early.
  - Dimmed time counts with black screen time in the listening summary.
  - With a playlist or autoplay, only the first song gets its 15 seconds. It then stays dim until the music stops.
  - **No touching the phone:** a playlist must play from start to end by itself. Keep the screen awake between songs so the
    phone doesn't lock, and answer YouTube's "Continue watching?" pause automatically. To test on the phone with a playlist
    of an hour or more.
- **Bedtime cutoff:** 9 pm, as a setting with an on/off switch. Late phone use, music included, is linked to less sleep.
  - Picture warnings on the screen 30, 15 and 5 minutes before: a clock face with the time left shaded in, shrinking each
    time. Each shows for a few seconds, doesn't stop the music, and also shows over the black screen.
  - At 9 pm the song that's playing finishes, then a good night screen shows. No searching, autoplay, playlists or
    favourites until morning (7 am to start with, also a setting). The PIN opens it early.

### 4. Better content
- **Block "compilation shorts":** long videos made of 30-second clips of many songs.
  - Longest video allowed: 6 minutes (big hits average about 3.5). The odd long song will be blocked too.
  - Words in the title, such as "compilation", "mix" or "shorts".
  - Average time per chapter: video length ÷ number of chapters (or timestamps in the description). An average of
    30 seconds or less is blocked, e.g. 12 chapters in 6 minutes = 30 seconds each. Only checked with 3 or more chapters.
    Set low so a single song with its verses and choruses marked as chapters isn't blocked by mistake. To watch for:
    compilations with clips a little over 30 seconds get through; raise the number if that happens.
  - Listening to the audio for song changes was considered, but is too heavy for a phone add-on.
- **AI slop filter on/off**, as a setting. Starts switched on. Hides videos from channels on a community list of AI-made
  channels and content farms (AiSList, bokblock-lists), in search results, suggestions and autoplay.
  - The list is a copy built into the add-on, so Good Music still makes no outside connections. It only gets newer
    entries with a new version. Check each list's licence before including it.
  - Channels blocked by mistake can be allowed in Settings.
  - Made-by-people virtual singers such as Hatsune Miku aren't AI slop: check their channels aren't on the list.
  - No community list was found just for compilations, so those rely on the checks above.
- **Playlists**, kept on the phone, so a known song doesn't need a search.
  - Several playlists, each with a name; create, rename and delete them, and add, remove and reorder songs.
  - Each entry stores the song name and artist, plus the YouTube video link so exactly the same video plays again.
  - **A playlist plays right through even when autoplay is off**, because the songs were chosen on purpose. It stops at the
    end of the list.
  - Opening, editing or playing a playlist works at any time, including during a search wait.
  - Songs are added with a button on search results and on the song that's playing. Adding from search results uses up the
    same 60 seconds. The usual checks (6 minutes, no compilations, no Shorts) apply before a song can be added.
  - While a playlist plays, searching opens after each song, not only when the whole list ends.
- **Favourites**, a list that builds itself from successful searches: each song found by searching and played to the end is
  added once, with its name, artist, video link and number of plays.
  - Sort by most played, or filter by artist or song name (type a few letters).
  - Play a song straight from the list, add it to a playlist, or remove it.
  - Works during a search wait, like playlists. Looking through it doesn't use the 60 seconds.
  - Each song must finish before another can be started from favourites or a playlist, the same rule as for searches.
- **Approved videos only** mode, with searching off (also from YouTube Kids).

### 5. Record of use
- **Log** each search and song with its time, kept on the phone only.
- **Was it switched off?** Good Music can't record while it's off, so compare its log afterwards with Firefox's history, or
  with YouTube's own history if signed in. Videos missing from the log suggest it was off.
- Limits: private tabs leave no history, and history can be deleted, so this is a clue rather than proof.
- **Listening summary**, one per profile, open to that person without the PIN, so they can keep an eye on it themselves.
  - For each day: total listening time added up, and the longest time in a row. A break of 5 minutes or more ends a run.
  - How much of the day's total was with the black screen on, so music without looking at the screen shows separately.
  - A week at a glance as a simple bar for each day, plus the week's most played songs.
  - Only counts time while music is playing in Good Music, not other apps. Viewing only; it can't be edited or cleared
    without the PIN.
- **Volume tracking** (track only for now, no cap).
  - Good Music can only see the volume of YouTube's own player, not the phone's volume buttons, so its figure would probably
    sit at 100% all the time. It would go in the log, but isn't a real measure of loudness.
  - Better on a Samsung: Settings → Digital Wellbeing → **Volume monitor** → three dots → Use volume monitor. It tracks
    headphone volume by day and week, for the whole phone rather than per profile. No programming needed.

### 6. Settings and Help menu
- Two small buttons on the page: a **cog** for the PIN settings and a second icon (sliders) for the quick settings.
- **Quick settings**, no PIN: switch game mode on (its off position shows a padlock and asks for the PIN), profile picture,
  colour scheme, own listening summary, and Help.
- **Settings**, behind a PIN, so they can be changed without a new version or signing: search window, wait after a failed
  search, longest video, shortest average chapter, compilation blocking on/off, AI slop filter on/off, autoplay on/off,
  number of autoplay songs, game mode on/off and its delay, bedtime and morning
  times, and viewing the log.
- **Profiles**, three to start with and more can be added, each with a name that can be changed. The names are typed in on the phone the first time it's opened,
  so they aren't in this public repository.
  - Each profile keeps its own playlists, favourites, log and settings, so the limits can differ from person to person.
    To begin with every profile has the same settings, with all the limits on.
  - Changing profile needs the PIN, otherwise switching would be a way around the limits.
  - Adding or deleting a profile needs the PIN too. A new profile starts with the limits on.
  - **Profile picture**, kept on the phone only. Three ways to choose one:
    - Take a photo, with the front or back camera.
    - Pick a photo already on the phone.
    - Pick one of 20 built-in icons, all original drawings made for Good Music (no known characters): pair of pandas,
      axolotl, cat in headphones, frog, capybara, fox, bunny, raven on a stack of books, octopus, butterfly, mushroom,
      music note character, moon and stars, ringed planet, rainbow cloud, strawberry, bubble tea, vinyl record, guitar, roller skate.
      Drawn as one set in a playful caricature style, with the raven and the music note as Good Music's own characters.
    - To test: app pinning may stop the camera or photo picker opening, so photos may need choosing before pinning.
  - **Colour scheme:** each profile picks its own colours for Good Music's buttons, menus, playlists, favourites and
    countdown screen. YouTube's own pages keep their normal look.
  - Changing your own picture and colours doesn't need the PIN.
  - The current profile's picture and name show on the page.
- **Help**, open to anyone: a short explanation of each rule.

### 7. Look and feel: anime-inspired
- For Good Music's own screens: menus, playlists, favourites, summary, countdown, bedtime warnings and good night screen.
  YouTube's own pages keep their normal look.
- **Shapes:** soft rounded cards, pill-shaped buttons and speech-bubble messages instead of plain rectangles.
- **Backgrounds:** a colour gradient with a very faint drawn scene behind it, light enough that text stays easy to read.
- **Themes**, chosen as each profile's colour scheme:
  - Cherry blossom: pinks and lilac, drifting petals, a branch in the corner.
  - Starry night: deep blue and violet, shooting stars, rooftops along the bottom.
  - Summer sky: bright blue, huge white clouds, a line of sea.
  - Neon city: dark purple with pink and turquoise signs, wet street reflections.
  - Plain: simple boxes and no pictures.
- **Small touches:** comic-style speed lines behind the countdown, halftone dots on cards, sparkles when a favourite is added,
  and the raven and music note characters with big expressive eyes and exaggerated faces (sleepy raven on the good night
  screen, impatient one on the countdown).
- The 20 icons are drawn in the same style. Everything is original; no characters or artwork from real shows.
- **Kept calm on purpose:** movement is slow and brief, with no rewards, streaks or flashing, so the look is nice to use but
  doesn't pull anyone back to the screen. Game mode and the black screen stay plain and dark.
- All drawn in code inside the add-on: no downloads or outside connections.

### Before building
- Build these together where possible, so there is only one new round of Mozilla signing.
- Settings, playlists, favourites and the log would be the first things Good Music stores; the "stores nothing" and "runs only on
  YouTube pages" wording above and in `manifest.json` must be updated when that changes.
