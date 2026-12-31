# Good Music

Music on YouTube from the phone, without the endless scrolling. A Firefox add-on, for Firefox on Android (and on a computer).
Everything it stores stays on the phone, it makes no outside connections and it uses no outside code.

**Version 0.10.1** drops the large "Tap to play" button; YouTube's own play button starts a song that doesn't start by itself. Version 0.10.0 adds votes, searching within your own songs and a slider for what autoplay picks, and lets whole albums past the longest video limit, as a PIN setting. Version 0.9.0 lights up a message when a dark screen is touched: that it's dark, for how much longer, and a slider to the PIN.
Version 0.8.1 closes the settings as soon as a style is tapped; it was installed on 27 December 2026. Version 0.8.0 was installed on the phone on 27 December 2026, the first
one signed automatically. It changes user from the main screen, with a password for each person,
makes the settings icons small and plain like the other phone apps, and turns the Classic theme into YouTube style, and fits screens as narrow as 270 (a phone with its display
size turned up). Version 0.7.0 added signing with a finger after the PIN, and starts the search clock at the first touch. Version 0.6.1 was signed and installed on the phone on 23 December 2026.

## What it does

**On YouTube's pages**
- Hides Shorts, and opens any Shorts link as a normal video.
- Turns ads down to 5% volume, speeds them up 16x and taps Skip, with a soft chime when one is caught.
- Hides videos that aren't allowed (below), and hides suggestions, comments and the search box around a song.
- Shows a bar along the bottom: the countdown while searching; add to playlist, game mode, black screen and home while playing.

**Searching** (each number is a setting)
- 60 seconds to pick a song, counted from the first touch on the results, so a phone that's been put down doesn't use up the time.
  Nothing picked: a 2.5 minute wait.
- What's picked is what's heard. Searching opens again when the song finishes. Leaving early means waiting out the rest of it,
  and skipping ahead or speeding up doesn't work.
- Playlists and favourites work during a wait.

- The buttons under the search box choose where to look: all of YouTube, your playlists, songs played before (favourites and the last
  60 days), rated songs, or songs you both like. All but the first work during a wait, and don't use up search time.

**Votes**
- Tap the face while a song plays, or in a song list: Love it, Like it, Meh, Don't like it much, Don't like it at all. No PIN. Each person has
  one vote for each song and can change it or take it back. Everyone can see everyone's votes. They stay on this phone.
- "We both like" means at least two people voted it up and nobody voted it down.
- A low vote doesn't block a song or stop YouTube suggesting it.

**What can't be played**
- Videos over 6 minutes, unless they're whole albums (**Albums can be any length** in the PIN settings, on to start with), live streams, and compilations: a word such as "compilation" or "mix" in the title (a single song's
  "Radio Mix" is fine), or 3 or more timestamps in the description averaging 30 seconds or less each.
- An album is one opened from an album on YouTube, or with words such as "full album" in the title (the words are a setting too).
  The other checks still apply to it. It counts as one song, so searching stays closed until it ends, and bedtime waits for its end.
- Channels on the AI slop list. Single channels can be allowed in Settings.

**Playing**
- Autoplay: up to 5 songs from YouTube's suggestions, each passing the same checks. Then the music stops.
  A slider in the PIN settings sets how many of them are songs you both like, from none (as it starts) to nothing else. At halfway it's
  every second song. They're picked at random without repeats. If one kind runs out, the other fills in, except at the far right, where the music stops.
- Playlists: named, editable, and play right through even with autoplay off. Stored with song, artist and video link.
- Favourites: songs that were searched for and played to the end collect by themselves. Sort by most played, artist, song or
  latest, or type to filter.
- Game mode: 15 seconds bright, then nearly black until the music ends. Anyone can switch it on; only the PIN switches it off.
  While it's dark, any touch or swipe lights up "Dark mode is on" at full brightness for 6 seconds, with the time left, a pause button and a
  slider. The rest stays black. Sliding opens the main PIN (then signing), which brightens the picture until the music ends.
  The time left covers the playlist songs still to come. Autoplay songs aren't chosen yet, so it says how many more there may be.
- Black screen: the half-filled circle. A touch lights up a similar message. Slide to wake, no PIN.
- Bedtime: at 9 pm the song finishes and everything closes until 7 am, with clock-face warnings 30, 15 and 5 minutes before.

**Keeping the screen awake, only at saved places**
- With a playlist, autoplay or game mode, Good Music stops the phone locking between songs only within 100 m of a saved place.
  Places are added in the PIN settings while standing there ("Add where I am now"), and are shared by all profiles.
- Anywhere else, the music stops after a song if nobody has touched the phone for 2 minutes, so a lost phone locks. Firefox keeps
  the screen on by itself while a video plays, so stopping the music is the only way. The longest it can stay open untouched
  is the rest of the song (6 minutes at most, or the rest of a whole album) plus the phone's own screen timeout.
- Up to 50 m extra is allowed for the phone's position being rough. If the position is unknown or very rough, it counts as away.

**Profiles**: three to start with, more can be added. Each has its own playlists, favourites, listening summary, log, settings,
picture (either camera, a photo, or one of 20 icons) and theme. Tap the picture or
name at the top of the main screen to change user. Each person has their own password, of any length and any characters. They choose it,
with a hint, the first time someone changes to them, so whoever gets there first chooses it: each person should set their own straight
after installing (tap your own name; in YouTube style it's settings icon → Change user). The hint shows after a wrong try, and five wrong tries mean a wait. A forgotten password is
cleared in the PIN settings, where changing user doesn't need passwords. Adding, renaming and deleting profiles needs the PIN.

**Themes**: Cherry blossom, Blueprint, YouTube style (`classic` in the code: laid out like YouTube's mobile site, without its logo; just one settings icon at the top, with changing user and the cog inside it, and the search box in the top row), Starry night, Summer sky, Neon city, Lo-fi rainy window, Concert lights, Vampire
dusk, Armageddon, My room. All artwork is original and drawn by `art_source/make_art.py`.

**Listening**: time each day, longest time in a row, how much was with the screen dark, and the week's most played songs.

**Firefox itself**: any other website goes back to Good Music, and private tabs close. Both can be switched off for a profile.

**Signing for the PIN**: after the right PIN, a name or initials are written with a finger before anything opens. Settings → Who used
the PIN shows each signature with the time, the profile and what was changed, for 7 days. They cover all profiles and can't be cleared
sooner. It can't tell whose writing it is: it's for looking back at, not a lock. An empty box or a dot is refused.

**The log** (PIN): searches, songs, blocks, wrong PINs, setting changes. If Good Music starts without Firefox starting, it notes
that it may have been switched off and on again: a clue, not proof.

## Signing, then installing on the phone

Regular Firefox only installs add-ons signed by Mozilla. GitHub gets that done by itself (`.github/workflows/sign_good_music.yml`)
whenever a push to `main` changes `extension/manifest.json`, so raise the version there for each release.
1. Push the new version. GitHub tests the rules, packs it and sends it to Mozilla. If anything stops it, the reason is under the repo's
   **Actions** tab, where **Run workflow** tries again.
2. When it's signed, it appears at https://github.com/KieranjScott/phone_apps/releases
3. On the phone, open that page **in Chrome** (Good Music sends Firefox back from other websites) and download the `_signed.xpi` file.
4. Firefox on the phone → Settings → About Firefox → tap the logo 5 times. Then Settings → **Install extension from file** → pick
   it → allow it to **access browser tabs** (needed for YouTube only and for closing
   private tabs) and **access your location** (needed for the saved places).
5. Settings → Extensions → Good Music → switch on **Run in private browsing**. Without it, private tabs can't be closed.
6. Settings → Site permissions → Autoplay → **Allow audio and video**. Without it, songs may need a tap on YouTube's own play button to start.
7. Open YouTube. Good Music asks for the names and a PIN. Write the PIN down: if it's forgotten, the add-on has to be removed, and
   that deletes the playlists and everything else.

8. At home, open the PIN settings (cog) → Keeping the screen awake → **Add where I am now**, and allow location for Firefox.
   Until a place is saved, everywhere counts as away, so a playlist stops after a song nobody has touched.

Until step 7 is finished it only hides Shorts and handles ads, as before.

**If Firefox is used for anything else on this phone:** switch "YouTube only" off in that person's profile, or other websites won't open.

## Locking the phone to Firefox (app pinning, in the phone's own settings)
- Once: Settings → Security and privacy → More security settings → **Pin app** on, and turn on asking for the PIN to unpin.
- Each time: open YouTube in Firefox → recent apps → tap the Firefox icon → **Pin this app**. To unpin, hold Back and Recents together.
- The screen still locks as normal while pinned. Pinning may stop the camera or photo picker, so choose profile pictures first.

## To test on the phone
The rules and screens pass their tests, but those use a stand-in for YouTube. These depend on YouTube's real pages:
- Too-long and blocked videos disappear from the results, and the add button sits in a sensible place.
- Suggestions are hidden around a song, and the song's title and length are read correctly.
- The next song starts by itself (autoplay and playlists), including with the screen dimmed.
- Signing with a finger feels right, on Good Music's own screens and when brightening a dimmed picture.
- Touching or swiping a dark screen lights up the message, and its time left is right.
- The search clock waits for the first touch.
- An hour-long playlist runs without a touch: the screen stays awake, and "Continue watching?" is answered.
- Other websites and private tabs are caught.
- Away from saved places, the phone locks after the music stops. At home, the saved place is recognised indoors.

## Known gaps
- A full album whose title doesn't say so still counts as too long. Anyone can put "full album" in a title, so other long videos can get through.
- Good Music can't stop itself being switched off in Firefox's extensions menu.
- A song added to a playlist from the search results is checked by title, length and channel only. Its description is checked when
  it plays, and it's skipped if it turns out to be a compilation.
- Compilations with clips a little over 30 seconds get through if they're under 6 minutes and the title doesn't give them away.
- It sees only YouTube's own volume, not the phone's. The log notes it, but Samsung's Settings → Digital Wellbeing → **Volume
  monitor** is a real measure.
- The AI slop list only gets newer with a new version.

## Planned for the next update (not built yet)
**Themes.** All artwork is original: no logos, characters, names, quotes or cover art from any real event, film or book.
- **Order of the list:** Armageddon first, Cherry blossom second, Steampunk third, then the rest as now.
- **Armageddon, redrawn** as a pop culture convention instead of the end of the world. A big expo hall at night with a city
  skyline, spotlights, comic dots and speed lines, in purple and navy with hot pink, electric blue and yellow. Invented anime-style
  characters: a girl in homemade robot armour, a space pilot with a panda sidekick, a caped hero and a friendly swamp monster.
  The bottom bar looks like a lanyard pass, the search countdown is a shrinking comic burst, and bedtime warnings read like hall
  announcements ("Doors close in 15 minutes").
- **Steampunk, new.** An airship over a gaslit city at sunset, a clock tower, brass gears and copper pipes, and an invented girl
  inventor with goggles and a clockwork bird. The search countdown is a pressure gauge.
- **Vampire dusk, renamed Wolves and redrawn** as a vampire romance in a rainy forest town. Misty evergreens, light rain and a mossy road, in cold
  blue-green and silver with one deep red. An invented pale boy with amber eyes, a girl in a red raincoat, and a pack of wolves.
  A faint shimmer crosses the bar when a song starts, the search countdown is a moon going behind clouds, and bedtime warnings
  darken as 9 pm nears. Avoid hands holding an apple, chess pieces, a red ribbon and thin spiky lettering.

Draft drawings of all three: `art_source/planned_themes.py`.

**Request a theme.** Anyone can ask for a new theme with a description, typed or recorded as spoken words. It doesn't make the
theme: requests are kept in a list to approve or turn down later. Recordings stay on the phone.

## Ideas for later
- Approved videos only, with searching off.
- Filtering by a community list of compilation channels, if one turns up.

## Files
- `extension/`: `core.js` (the rules), `background.js` (decides and stores), `good_music.js` and `.css` (YouTube's pages),
  `app.html`, `.js` and `.css` (Good Music's own screens), `themes.js`, `sign.js` (the signing box), `art/`, `icons/`, `data/slop_channels.txt`.
- `python3 good_music/build.py` makes `good_music.xpi`.
- `node good_music/tests/test_rules.js` and `python3 good_music/tests/test_browser.py` run the tests.
- `sign_release.py` gets Mozilla's signature, using two keys kept as GitHub secrets (`AMO_JWT_ISSUER`, `AMO_JWT_SECRET`), never in the files.
  `python3 good_music/tests/test_sign.py` tests it against a pretend Mozilla.

**AI slop list:** AiSList community blocklist, https://aisloplist.com, licence CC BY-NC 4.0 (non-commercial, with credit), copied
22 December 2026 with comments removed. The other list considered, bokblock-lists, has no licence, so it isn't included.
