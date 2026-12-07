# phone_apps

Small web apps for my phone, run in Android Chrome and hosted on GitHub Pages.

| App | Folder | What it does |
| --- | --- | --- |
| Sensus HRI Serial Reader | `sensus_hri/` | Take a photo of a nameplate, pinch to zoom and twist to rotate, tap the top-left and bottom-right corners of the serial number, read it with text recognition (the Tesseract 5 engine, stored in this repo under `vendor/tesseract/`, so nothing is downloaded from other sites). Up to four readings of the same serial (Text 1, Text 2, Barcode, QR code) are compared, with differences in red; the number most readings agree on is filled in to save. Saves to `hri_serial_numbers.csv` with the date and time, which readings agreed, and all four readings. |
| Serial Checker | `serial_checker/` | Loads a CSV of serial numbers, scans a QR code or barcode (or takes a typed number), says whether it's on the list, marks it in a Status column, and saves an updated CSV. |

The home page (`index.html`) links to each app. Install it from Chrome's menu to get a Phone Apps icon.

Settings (`settings.js`) are kept in Chrome on the phone. The home page can export them to `phone_apps_settings.json` and import them back. CSV downloads put a `'` in front of any cell that starts with `= + - @` so Excel won't run it as a formula.

Text recognition files in `vendor/tesseract/`: `tesseract-core-simd-lstm.wasm.js` and `tesseract-core-lstm.wasm.js` from tesseract.js-core 5.1.1 (Apache 2.0, licence included), `eng.traineddata.gz` (4.0.0_best_int, the English data Tesseract.js 5 uses by default), and `ocr-worker.js`, a small script that runs them the same way Tesseract.js 5.1.1 does. Reading happens on the phone; the photo is never sent anywhere.

Rules: no passwords, tokens or personal data in this repo, since it's public. App data stays on the phone.
