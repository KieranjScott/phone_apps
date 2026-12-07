# phone_apps

Small web apps for my phone, run in Android Chrome and hosted on GitHub Pages.

| App | Folder | What it does |
| --- | --- | --- |
| Sensus HRI Serial Reader | `sensus_hri/` | Take a photo of a nameplate, pinch to zoom and twist to rotate, tap the top-left and bottom-right corners of the serial number, read it with text recognition (Tesseract.js 5.1.1, loaded from jsDelivr). Up to four readings of the same serial (Text 1, Text 2, Barcode, QR code) are compared, with differences in red; the number most readings agree on is filled in to save. Saves to `hri_serial_numbers.csv` with the date and time, which readings agreed, and all four readings. |
| Serial Checker | `serial_checker/` | Loads a CSV of serial numbers, scans a QR code or barcode (or takes a typed number), says whether it's on the list, marks it in a Status column, and saves an updated CSV. |

The home page (`index.html`) links to each app. Install it from Chrome's menu to get a Phone Apps icon.

Settings (`settings.js`) are kept in Chrome on the phone. The home page can export them to `phone_apps_settings.json` and import them back. CSV downloads put a `'` in front of any cell that starts with `= + - @` so Excel won't run it as a formula.

Rules: no passwords, tokens or personal data in this repo, since it's public. App data stays on the phone.
