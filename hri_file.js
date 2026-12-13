// The HRI CSV file, shared by the Serial No./Barcode/QR Code Reader and the Sensus HRI SNo. Reader,
// so both pages add rows to the same file in exactly the same way (same columns, TrackingId, duplicate check).
// Needs settings.js and files.js loaded first.
//
//   HriFile.COLS, GUIDELINES, emptyRow()   the tracker's columns and guidelines note
//   HriFile.loadRows() / saveRows(rows)    the rows kept on this phone
//   HriFile.nextItem(rows)                 next TrackingId
//   HriFile.findDups(rows, serial)         rows already holding this serial (capitals and spaces ignored)
//   HriFile.currentValues()                the values picked for new rows (Contract, Device Type, ...)
//   HriFile.toCSV(rows)                    the whole file as text, laid out like the tracker
//   HriFile.fileName() / setUnsaved(v)     the CSV's name, and the "not saved yet" flag
//   HriFile.addRow(serial)                 add a row and write the file → { row, dups, saved, where }
(function () {
  "use strict";
  // Same headings, in the same order, as row 5 of the fleet tracker spreadsheet.
  const COLS = [
    { key: "item", head: "TrackingId" }, { key: "contract", head: "Contract" },
    { key: "serial", head: "Device SN or ICCID" }, { key: "type", head: "Device Type" },
    { key: "location", head: "Current Location" }, { key: "status", head: "Current Status" },
    { key: "date", head: "Current Status Date" }, { key: "by", head: "Updated By" },
    { key: "comment", head: "Notes" }
  ];
  // The tracker's layout: the table starts in column B, its headings are in row 5, and row 3 holds the guidelines note.
  const GUIDELINES = ["Guidelines", "1. DO NOT ADD any extra columns | 2. Create a new row for every change in tracking status of the device to keep historical log | 3. Keep Notes targeted and concise"];
  const emptyRow = () => ({ item: "", contract: "", serial: "", type: "", location: "", status: "", date: "", by: "", comment: "" });
  const STORE = "sensusHri.rows.v2", NAME_KEY = "sensusHri.fileName", DIRTY_KEY = "sensusHri.unsaved";
  // Drop-down fields for new rows: row key → setting holding the value currently picked.
  const FIELD_CUR = { contract: "contract", type: "equipmentType", location: "location", status: "status", by: "assessedBy", comment: "comment" };

  function loadRows() {
    let r = null;
    try { r = JSON.parse(localStorage.getItem(STORE) || "null"); } catch (e) { r = null; }
    return Array.isArray(r) ? r : [];
  }
  function saveRows(rows) { try { localStorage.setItem(STORE, JSON.stringify(rows)); } catch (e) {} }
  function today() {
    const d = new Date(), p = (x) => String(x).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function nextItem(rows) {
    let n = 0;
    for (const r of rows) { const k = parseInt(r.item, 10); if (k > n) n = k; }
    return String(n + 1);
  }
  const norm = (v) => String(v || "").replace(/\s+/g, "").toUpperCase();
  const findDups = (rows, v) => { const n = norm(v); return n ? rows.filter(r => norm(r.serial) === n) : []; };
  function currentValues() {
    const o = window.PhoneSettings ? PhoneSettings.get("sensusHri") : {}, out = {};
    for (const [k, cur] of Object.entries(FIELD_CUR)) out[k] = o[cur] || "";
    return out;
  }
  // Cells starting with = + - @ get a ' in front so a spreadsheet never runs them as formulas.
  function csvField(v) { v = String(v ?? ""); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }
  function toCSV(rows) {
    // Rows 1-2 empty, row 3 the guidelines note, row 4 empty, row 5 the headings; column A left empty.
    const line = (cells) => [""].concat(cells).map(csvField).join(",");
    return [line([]), line([]), line(GUIDELINES), line([]), line(COLS.map(c => c.head))]
      .concat(rows.map(r => line(COLS.map(c => r[c.key])))).join("\r\n") + "\r\n";
  }
  function fileName() { try { return localStorage.getItem(NAME_KEY) || "hri_serial_numbers.csv"; } catch (e) { return "hri_serial_numbers.csv"; } }
  function setUnsaved(v) { try { localStorage.setItem(DIRTY_KEY, v ? "1" : "0"); } catch (e) {} }

  // Write the whole file to the CSV in use (or create it in the save folder). Never opens a picker.
  // Returns where it went (e.g. "hri_serial_numbers.csv in Documents"), or "" if it couldn't be written.
  async function writeFile(rows) {
    const F = window.PhoneFiles, name = fileName();
    if (!F) return "";
    try {
      let fh = await F.recall("file");
      if (fh && fh.name !== name) fh = null;
      const dir = await F.recall("folder");
      if (!fh && dir && await F.ensurePerm(dir)) { fh = await dir.getFileHandle(name, { create: true }); await F.remember("file", fh); }
      if (!fh || !(await F.ensurePerm(fh))) return "";
      await F.write(fh, toCSV(rows), "text/csv");
      setUnsaved(false);
      return dir ? `${name} in ${dir.name}` : name;
    } catch (e) { return ""; }
  }

  // Add a row for this serial number with the values currently picked, keep it on the phone, and write the file.
  async function addRow(serial) {
    const rows = loadRows(), dups = findDups(rows, serial), cv = currentValues();
    const row = { ...emptyRow(), ...cv, item: nextItem(rows), serial: String(serial).slice(0, 100), date: today(),
      comment: dups.length ? (cv.comment + " [duplicate]").trim() : cv.comment };
    rows.push(row); saveRows(rows); setUnsaved(true);
    const where = await writeFile(rows);
    return { row, dups, saved: !!where, where };
  }

  window.HriFile = { COLS, GUIDELINES, emptyRow, loadRows, saveRows, today, nextItem, norm, findDups, currentValues,
    csvField, toCSV, fileName, setUnsaved, writeFile, addRow };
})();
