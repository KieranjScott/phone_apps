# phone_apps

Small web apps for my phone, run in Android Chrome and hosted on GitHub Pages.

| App | Folder | What it does |
| --- | --- | --- |
| Sensus HRI Serial Reader | `sensus_hri/` | Take up to four photos of a nameplate and mark Text 1, Text 2, the barcode and the QR code (text recognition uses the Tesseract 5 engine stored in this repo under `vendor/tesseract/`, so nothing is downloaded from other sites). The best estimate (barcode first, then QR code, then the clearer text reading) fills an editable box; tap any reading to use it instead. **Add to file** writes a row in the fleet tracker's layout: guidelines note in row 3, headings in row 5 from column B — TrackingId, Contract, Device SN or ICCID, Device Type, Current Location, Current Status, Current Status Date, Updated By, Notes. The File screen holds drop-down lists for the row values (add, rename, delete), a duplicate-warning switch (repeated serials are always tagged `[duplicate]` in Notes), a preview table, and Save CSV / Share / New CSV (name it and choose the folder, where Chrome allows; rows then save straight into it) / Open a CSV. Saves as `hri_serial_numbers.csv`. |
| Check Against List | `serial_checker/` | Loads a CSV of serial numbers, scans a QR code or barcode (or takes a typed number), says whether it's on the list, marks it in a Status column, and saves an updated CSV. |
| Android Gmail cleaner | `android_gmail_cleaner/` | Clears out a personal Gmail account by sender, by voice or by touch: ranks senders (most emails, most unread and so on), filters, reads out Gmail's own previews, and moves emails to Gmail's Bin with undo. Shows each sender's estimated size, marks senders (current target, partly processed, parked for laptop, hold), protects or flags emails by subject phrase, tracks progress from the starting point with plots, active time and emails per hour, and keeps a searchable history from which anything binned in the last 30 days can be restored. Lists, marks and history sync between devices through the app's own hidden Google Drive folder. Senders on the never-touch list are left out of every search. Needs a Google client ID, pasted into its Settings. Tests: `node android_gmail_cleaner/tests/test_core.js` and `python3 android_gmail_cleaner/tests/test_browser.py`. |
| Brew Planner | `brewing/` | Turns a Brewfather recipe export into a calendar of brewing activities, with a default and an adjusted plan shown alongside personal and work events. See `brewing/README.md`. |
| Organizer | `organizer/` | Dump everything you've got to do, one job per line, then sort it later: must be done or nice to get done, and roughly when. Kept in Chrome on the device, and synced through the app's own hidden Google Drive folder if you turn that on. See `organizer/README.md`. |

The home page (`index.html`) links to each app. Install it from Chrome's menu to get a Phone Apps icon.

Settings (`settings.js`) are kept in Chrome on the phone. The home page can export them to `phone_apps_settings.json` and import them back. CSV downloads put a `'` in front of any cell that starts with `= + - @` so Excel won't run it as a formula.

Text recognition files in `vendor/tesseract/`: `tesseract-core-simd-lstm.wasm.js` and `tesseract-core-lstm.wasm.js` from tesseract.js-core 5.1.1 (Apache 2.0, licence included), `eng.traineddata.gz` (4.0.0_best_int, the English data Tesseract.js 5 uses by default), and `ocr-worker.js`, a small script that runs them the same way Tesseract.js 5.1.1 does. Reading happens on the phone; the photo is never sent anywhere.

Page style: Check Against List (Settings > Check Against List > Page style) and the Organizer (its own ⚙ > Page style) have an optional Compact style, on trial. It uses `vendor/bootstrap/bootstrap.min.css`, the stylesheet only from Bootstrap 5.3.9 (MIT, licence included), plus each app's own `compact.css`. Original stays the default. Tests: `python3 serial_checker/tests/test_style.py` and `python3 organizer/tests/test_style.py`.

Rules: no passwords, tokens or personal data in this repo, since it's public. App data stays on the phone.
