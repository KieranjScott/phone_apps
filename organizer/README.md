# Organizer

A place to dump everything you've got to do, then sort it out later. Runs in Chrome on a phone or laptop.

Address once it's on `main`: `https://kieranjscott.github.io/phone_apps/organizer/`

## Using it

- **Dump**: type jobs, one per line, and tap **Add**. Nothing else is asked for. Drag ≡ to reorder, tick to finish, tap the words to change them.
- **Speak**: tap it, say a job, pause, then say the next. Each one becomes a line you can fix before tapping **Add**. It listens until you tap **Stop**, leave the page, or go quiet for a while.
- **Plan**: tap a job to say how much it matters and roughly when you'll do it. Either can be left out.

| Choice | What it means |
|---|---|
| Must be done | Goes first in its section. With a set time, it's flagged 2 hours before, when the time has passed, and if it's planned for later than its time |
| Nice to get done | Goes last in its section. Never warns |
| Push it to roughly… | A rough time, such as Tonight or Tomorrow morning. Not a deadline |
| By a set time | A real date and time. Also places the job if you haven't pushed it anywhere |

- **Let it go** is for a job you've decided not to do. It leaves the list, and can be put back from **Show finished**.
- When a rough time goes by, its jobs move to **From earlier**. One button moves all but the "must" jobs to the next rough time.
- If the wording has a day or time in it ("drop the gear off at 7 tonight"), opening the job offers to use it.
- Mornings end at 12 noon, afternoons at 5 pm and weeks on Sunday.

## Where the list is kept

In Chrome on that device only. The list is never uploaded, the phone and laptop have separate lists, and clearing Chrome's site data deletes the list. This repo is public: never commit real jobs, including in the tests.

Speak uses Chrome's own speech recognition, which is free but normally sends the sound to Google to turn into words. The microphone is only on while the button says **Stop**.

## Parked for later

Google Drive sync, Google Calendar, notes, time estimates, trips and checklists, repeating jobs.

## Files

| File | Purpose |
|---|---|
| `core.js` | The jobs and the sorting rules; no screen code |
| `speak.js` | Listening through Chrome's speech recognition |
| `app.js`, `organizer.css`, `index.html` | The screens |
| `tests/` | `node organizer/tests/test_core.js` and `python3 organizer/tests/test_browser.py [screenshot folder]` |
