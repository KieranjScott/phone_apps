# Organizer

A place to dump everything you've got to do, then sort it out later. Runs in Chrome on a phone or laptop.

Address once it's on `main`: `https://kieranjscott.github.io/phone_apps/organizer/`

To install it on Android as its own app: open the address in Chrome, tap ⋮, **Add to Home screen**, **Install**. If Phone Apps is already
installed, Chrome treats this page as part of it and says it's already installed, so uninstall Phone Apps, install Organizer, then install Phone Apps again.

## Using it

- **New activity**: type jobs, one per line. The **New activity** button at the top becomes **Add to list** once there's something to add; tap it. Nothing else is asked for, but you can open **Priority, duration and time** first to put those on every line you're adding. They go back to blank after each Add. Drag ≡ to reorder, tick to finish, tap the words to open the job.
- **Microphone**, in the box's top right corner: tap it, say a job, pause, then say the next. Each one becomes a line you can fix before tapping **Add to list**. It listens until you tap the square, leave the page, or go quiet for a while.
- **List activities**: tap a job to say how much it matters and roughly when you'll do it. Either can be left out.

| Choice | What it means |
|---|---|
| Must be done | Goes first in its section. With a start or finish-by time, it's flagged 2 hours before, when the time has passed, and if it's planned for later than its time |
| Nice to get done | Goes last in its section. Never warns |
| Duration | From 5 minutes to 8 hours, or none. New jobs start at half an hour; ⚙ **Settings** changes that, on each device. Each List heading shows its total. Without one, a job counts as zero |
| Pencil it in… | Tap the chevron to open the choices. A rough time, such as Tonight or Tomorrow morning. Not a deadline |
| ASAP | Goes to the top of List and stays there until it's done or moved |
| Start | When you'll do it. Tapping it while empty fills in the next half hour. Shows in the calendar. Replaces a rough time, and the other way round |
| Due by | A deadline. Also places the job if you haven't pencilled it in anywhere |

- **Calendar** shows jobs with a start time as blocks as tall as their duration, side by side if they overlap. ⚙ **Settings** chooses 1 day, 3 days, a 5-day or 7-day week from Monday, or a month; each device remembers its own. At the weekend the 5-day week is the coming one. Swipe sideways to change the day, week or month (on a computer: drag, a trackpad swipe or the ← → keys); tapping **Calendar** comes back to today. Tapping a day in the month opens it; **‹ Month** returns. To place a job, open **Jobs without a start time**, tap it, then tap a time. Drag ≡ to move it in steps of 15 minutes. Dashed lines are deadlines.
- **Auto schedule**, beside **Roughly when** as you add jobs and also inside each job, gives a job the first gap it fits, between 8 am and 9 pm, within its rough time and before its deadline. No duration takes a 30-minute gap. It never moves or overlaps other jobs. While adding, tap it on or off; it takes effect at **Add to list**, and several lines each get their own gap.
- An open job's name and a **Close** button stay at the top while you scroll. **Edit wording** changes it.
- ⚙ **Settings** has a **Compact view**, with one line per job: long ones are cut short, and a must shows only Must, Soon, Passed or Too late (planned after its time). Each device remembers its own.
- ⚙ **Settings** also has a **Page style**: Original, or Compact (on trial), which puts labels beside their boxes and closes the gaps, so more fits on the screen. Text size and button height stay the same. Each device remembers its own.
- **Page style** also has **GitHub Styles** (on trial): a plain look like GitHub's pages, with tabs along the top and jobs in thin-bordered boxes.
- **Page style** also has **Family calendar** (on trial), laid out like the calendar app the family already uses:
  - **Home** shows today's and tomorrow's events, then the jobs to do. The ☰ menu has Settings and Help.
  - **Calendar** has an agenda, a day, 3 days, a 5-day and 7-day week, and a month. Swipe sideways to move on or back. **+** or a day's heading makes an event; tap one to look at it, then **Edit** to change it.
  - The month shows up to four events a day, with dots for who they're for; three small dots mean there are more. Tapping a day slides up its list. **Copy** starts a new event with the same details.
  - An event can be all day, run over several days, repeat, and have people, a place and a note. Each part of a repeat, such as **4th** and **Sunday**, is changed by tapping it; the first date moves to fit. Changing or deleting a repeating one asks: just this one, or all of them.
  - The family name, the people with their colours and optional email addresses, and the colour for All are in Settings. An envelope marks each person with an address. The addresses are only stored so far; nothing is emailed. The list syncs with everything else.
  - Set a start and an end; the duration is worked out from them. Moving the start moves the end too. A new event or job takes as long as Settings says, half an hour to begin with.
  - The date is the only difference between an event and a task. With one, it's an event on the calendar; without one, it's a task in **To do**, to be ticked off. Removing the date (which also ends any repeat) turns an event into a task. In the other styles, events made in the family calendar stay out of List while they have a date.
  - **Priority, deadline and more** is closed whenever an event or task is opened for changing. Anything already set in it is named underneath.
  - **Reminders are saved but don't go off yet.** That needs the Google Calendar connection.
- **Public holidays** show by name on the calendar in every page style. ⚙ **Settings** has: don't show, New Zealand, or New Zealand and Canterbury (Christchurch's Show Day); each device remembers its own. They're worked out in `core.js`, not fetched, and aren't events, so they never sync. Matariki's dates come from the 2022 Act and run to 2052. One at a weekend also shows on the weekday it moves to, marked "observed".
- **Times** are plain clock times with no time zone, so a 4 pm event stays at 4 pm when daylight saving starts or ends. Today and now come from the device's own clock.
- **?** opens the help. Keep it in step with this file when something changes.
- **Let it go** is for a job you've decided not to do. It leaves the list, and can be put back from **Show finished**.
- **On hold** jobs sit in their own group at the end of List and stay off the calendar, keeping any times they had.
- When a rough time goes by, its jobs move to **From earlier**. One button moves all but the "must" jobs to the next rough time.
- If the wording has a day or time in it ("drop the gear off at 7 tonight"), opening the job offers to use it.
- Mornings end at 12 noon, afternoons at 5 pm and weeks on Sunday.

## Where the list is kept

In Chrome on each device. Clearing Chrome's site data deletes that device's copy.

**Sync my devices…** at the bottom of the page, or ⚙ at the top, keeps them the same through one file, `organizer_sync.json`, in the app's own hidden Google Drive folder. It uses the Gmail cleaner's Google project and client ID, with this app's address added to the client ID's authorised redirect URIs.

- It syncs on opening or coming back to the page, a few seconds after a change, each minute while on screen, and with **Sync now**.
- If the same job was changed on two devices, the newest change wins. Deleted jobs stay deleted.
- Google's sign-in lasts about an hour. The app renews it when you come back to the page, or shows **Sign in to sync**. Changes made meanwhile are kept and sent later.
- It won't sync with a different Google account without asking.

This repo is public: never commit real jobs, names or email addresses, including in the tests.

The microphone uses Chrome's own speech recognition, which is free but normally sends the sound to Google to turn into words. It's only on while the button shows a square.

## Parked for later

Reminders through Google Calendar (approved, not built), sharing between family members' own Google accounts, loading events from another calendar, trips and checklists.

## Files

| File | Purpose |
|---|---|
| `core.js` | The jobs and the sorting rules; no screen code |
| `sync.js` | Google sign-in and the Drive file |
| `speak.js` | Listening through Chrome's speech recognition |
| `app.js`, `organizer.css`, `index.html` | The screens |
| `style.js`, `compact.css` | The Compact page style. It uses the copy of Bootstrap's stylesheet in `../vendor/bootstrap/`; Original loads nothing extra |
| `family.js`, `family.css` | The Family calendar page style: its screens and its look |
| `../github_styles.css`, `github.css` | The GitHub Styles page style: the look every app can share, then the Organizer's own parts (tabs, job lists, calendar) |
| `tests/` | `node organizer/tests/test_core.js` and `python3 organizer/tests/test_browser.py [screenshot folder]`, and the same for `test_style.py` (Original, Compact and GitHub Styles), `test_family.py` (Family calendar) and `test_sync.py` (a pretend Google) |
