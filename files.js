// Shared file handling for all the phone apps: one save folder, saving, exporting, importing and sharing.
// Every page uses this, so improving it here improves file handling everywhere.
//
//   PhoneFiles.folder()                       the save folder chosen before (or null)
//   PhoneFiles.chooseFolder()                 pick the save folder; remembered on this phone
//   PhoneFiles.save(name, text, type)         save into the save folder (asks once for permission);
//                                             no folder: asks where to save, or falls back to Downloads
//   PhoneFiles.share(name, text, type)        hand the file to another app (email, Drive, …)
//   PhoneFiles.open(accept)                   pick a file to read → { name, text }, or null if cancelled
//   PhoneFiles.cleanName(name, ext)           a safe file name: letters, digits, spaces and . _ - only
//
// The save folder is the same one the Serial No./Barcode/QR Code Reader uses for its CSV file.
(function () {
  "use strict";
  const DB = "sensusHri", STORE = "handles", KEY = "folder";
  const canFolder = typeof window.showDirectoryPicker === "function";
  const canSavePick = typeof window.showSaveFilePicker === "function";
  const canOpenPick = typeof window.showOpenFilePicker === "function";

  function idb(mode, fn) {
    return new Promise((res, rej) => {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE);
      open.onerror = () => rej(open.error);
      open.onsuccess = () => {
        const tx = open.result.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => { open.result.close(); res(req && req.result); };
        tx.onerror = () => { open.result.close(); rej(tx.error); };
      };
    });
  }
  // Ask Chrome for permission to write, if it hasn't already been given this visit.
  async function ensurePerm(h) {
    if (!h || typeof h.queryPermission !== "function") return true;
    try {
      if (await h.queryPermission({ mode: "readwrite" }) === "granted") return true;
      return await h.requestPermission({ mode: "readwrite" }) === "granted";
    } catch (e) { return false; }
  }
  function cleanName(n, ext) {
    let s = String(n || "").replace(/[^\p{L}\p{N} ._-]/gu, "").replace(/\s+/g, " ").trim().slice(0, 80) || "file";
    if (ext && !s.toLowerCase().endsWith(ext)) s += ext;
    return s;
  }
  const typeFor = (name, type) => type || (name.toLowerCase().endsWith(".csv") ? "text/csv" : "application/json");
  function download(name, text, type) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([text], { type: typeFor(name, type) }));
    a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  }

  const PhoneFiles = {
    canFolder,
    async folder() { try { return (await idb("readonly", (st) => st.get(KEY))) || null; } catch (e) { return null; } },
    async chooseFolder() {
      if (!canFolder) throw new Error("This browser can't choose a folder. Files will go to your Downloads.");
      const h = await window.showDirectoryPicker({ id: "hriCsv", mode: "readwrite" });   // same id as the reader page
      await idb("readwrite", (st) => st.put(h, KEY)).catch(() => {});
      return h;
    },
    // Returns a plain-English line saying where it went, or "" if you cancelled.
    async save(name, text, type) {
      name = cleanName(name);
      const dir = await PhoneFiles.folder();
      if (dir && await ensurePerm(dir)) {
        const fh = await dir.getFileHandle(name, { create: true }), w = await fh.createWritable();
        await w.write(text); await w.close();
        return `Saved ${name} in ${dir.name}.`;
      }
      if (canSavePick) {
        try {
          const ext = name.slice(name.lastIndexOf("."));
          const fh = await window.showSaveFilePicker({ suggestedName: name, types: [{ description: ext.slice(1).toUpperCase() + " file", accept: { [typeFor(name, type)]: [ext] } }] });
          const w = await fh.createWritable(); await w.write(text); await w.close();
          return `Saved ${fh.name}.`;
        } catch (e) { if (e && e.name === "AbortError") return ""; }
      }
      download(name, text, type);
      return `Saved ${name} to your Downloads.`;
    },
    canShare(name) {
      try { return !!(navigator.canShare && navigator.canShare({ files: [new File(["x"], name || "x.json", { type: typeFor(name || "x.json") })] })); } catch (e) { return false; }
    },
    async share(name, text, type) {
      name = cleanName(name);
      await navigator.share({ files: [new File([text], name, { type: typeFor(name, type) })], title: name });
    },
    // accept: e.g. ".json" or ".csv" (only a hint: Android greys out files with odd types, so nothing is filtered out).
    async open(accept) {
      let file = null;
      if (canOpenPick) {
        try { const dir = await PhoneFiles.folder(); const [h] = await window.showOpenFilePicker({ multiple: false, ...(dir ? { startIn: dir } : {}) }); file = await h.getFile(); }
        catch (e) { if (e && e.name === "AbortError") return null; file = null; }
      }
      if (!file) {
        file = await new Promise((res) => {
          const inp = document.createElement("input"); inp.type = "file"; if (accept) inp.accept = accept;
          inp.onchange = () => res(inp.files[0] || null);
          inp.addEventListener("cancel", () => res(null));
          inp.click();
        });
      }
      if (!file) return null;
      if (file.size > 5 * 1024 * 1024) throw new Error("That file is too big.");
      return { name: file.name, text: await file.text() };
    },
    cleanName, download
  };
  window.PhoneFiles = PhoneFiles;
})();
