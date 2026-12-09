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
// Lower-level pieces, for pages that keep working on one file (like the HRI CSV):
//   PhoneFiles.remember(key, handle) / recall(key)   keep a file or folder handle on this phone between visits
//   PhoneFiles.ensurePerm(handle)                     ask Chrome (once per visit) for permission to write
//   PhoneFiles.write(handle, text, type)              write a whole file
//   PhoneFiles.pickSave(name, type)                   Chrome's "save as" picker → handle (throws AbortError if cancelled)
//   PhoneFiles.pickOpen(accept)                       pick a file → { file, handle } (handle null on older Chrome), or null
//   PhoneFiles.listFiles(dir, ext)                    names of the files in a folder ending in ext (e.g. ".csv"), A to Z
//   PhoneFiles.removeFile(dir, name)                  delete a file from a folder, for good (there's no recycle bin)
//   PhoneFiles.removeHandle(handle)                   delete a file picked with pickOpen, for good; PhoneFiles.canRemoveHandle says if Chrome can
//   PhoneFiles.copyFile(dir, name, newName)           duplicate a file in a folder → the copy's handle (refuses if the new name is taken)
//   PhoneFiles.renameFile(dir, oldName, newName)      rename a file in a folder → its new handle (refuses if the new name is taken)
//   PhoneFiles.renameHandle(handle, newName)          rename a file picked with pickOpen → the same handle; PhoneFiles.canRenameHandle says if Chrome can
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

  const recall = (k) => idb("readonly", (st) => st.get(k)).then(v => v || null).catch(() => null);
  const remember = (k, v) => idb("readwrite", (st) => v ? st.put(v, k) : st.delete(k)).catch(() => {});
  async function write(h, text, type) {
    const w = await h.createWritable();
    await w.write(new Blob([text], { type: typeFor(h.name || "", type) })); await w.close();
  }
  function pickSave(name, type) {
    const ext = name.slice(name.lastIndexOf(".")), t = typeFor(name, type);
    return window.showSaveFilePicker({ suggestedName: name, types: [{ description: ext.slice(1).toUpperCase() + " file", accept: { [t]: [ext] } }] });
  }
  async function pickOpen(accept) {
    if (canOpenPick) {
      try { const dir = await recall(KEY); const [h] = await window.showOpenFilePicker({ multiple: false, ...(dir ? { startIn: dir } : {}) }); return { file: await h.getFile(), handle: h }; }
      catch (e) { if (e && e.name === "AbortError") return null; }   // other errors: fall back to the plain file chooser
    }
    const file = await new Promise((res) => {
      const inp = document.createElement("input"); inp.type = "file"; if (accept) inp.accept = accept;
      inp.onchange = () => res(inp.files[0] || null);
      inp.addEventListener("cancel", () => res(null));
      inp.click();
    });
    return file ? { file, handle: null } : null;
  }

  const PhoneFiles = {
    canFolder, canSavePick, canOpenPick, recall, remember, ensurePerm, write, pickSave, pickOpen,
    canRemoveHandle: typeof window.FileSystemFileHandle === "function" && typeof window.FileSystemFileHandle.prototype.remove === "function",
    canRenameHandle: typeof window.FileSystemFileHandle === "function" && typeof window.FileSystemFileHandle.prototype.move === "function",
    async copyFile(dir, name, newName) {
      if (!(await ensurePerm(dir))) throw new Error("Chrome wasn't allowed to change that folder.");
      let taken = false; try { await dir.getFileHandle(newName); taken = true; } catch (e) {}
      if (taken) throw new Error(`There's already a file called ${newName} there.`);
      const blob = await (await dir.getFileHandle(name)).getFile(), nh = await dir.getFileHandle(newName, { create: true });
      const w = await nh.createWritable(); await w.write(blob); await w.close();
      return nh;
    },
    async renameFile(dir, oldName, newName) {
      if (!(await ensurePerm(dir))) throw new Error("Chrome wasn't allowed to change that folder.");
      if (oldName === newName) return dir.getFileHandle(oldName);
      let taken = false; try { await dir.getFileHandle(newName); taken = true; } catch (e) {}
      if (taken) throw new Error(`There's already a file called ${newName} there.`);
      const h = await dir.getFileHandle(oldName);
      // Chrome's own rename where it has one; otherwise copy to the new name, check the copy, then delete the old file.
      if (typeof h.move === "function") { try { await h.move(newName); return h; } catch (e) { /* fall back to copying */ } }
      const blob = await h.getFile(), nh = await dir.getFileHandle(newName, { create: true });
      const w = await nh.createWritable(); await w.write(blob); await w.close();
      if ((await nh.getFile()).size !== blob.size) { try { await dir.removeEntry(newName); } catch (e) {} throw new Error("The copy didn't come out the same size, so nothing was changed."); }
      await dir.removeEntry(oldName);
      return nh;
    },
    async renameHandle(h, newName) {
      if (!h || typeof h.move !== "function") throw new Error("Chrome on this phone can't rename files from the app.");
      if (!(await ensurePerm(h))) throw new Error("Chrome wasn't allowed to change that file.");
      await h.move(newName); return h;
    },
    async listFiles(dir, ext) {
      const out = [], e = String(ext || "").toLowerCase();
      for await (const [name, h] of dir.entries()) if (h.kind === "file" && name.toLowerCase().endsWith(e)) out.push(name);
      return out.sort((a, b) => a.localeCompare(b));
    },
    async removeFile(dir, name) {
      if (!(await ensurePerm(dir))) throw new Error("Chrome wasn't allowed to change that folder.");
      await dir.removeEntry(name);
    },
    async removeHandle(h) {
      if (!h || typeof h.remove !== "function") throw new Error("Chrome on this phone can't delete files from the app.");
      if (!(await ensurePerm(h))) throw new Error("Chrome wasn't allowed to change that file.");
      await h.remove();
    },
    async folder() { return recall(KEY); },
    async chooseFolder() {
      if (!canFolder) throw new Error("This browser can't choose a folder. Files will go to your Downloads.");
      const h = await window.showDirectoryPicker({ id: "hriCsv", mode: "readwrite" });   // same id as the reader page
      await remember(KEY, h);
      return h;
    },
    // Returns a plain-English line saying where it went, or "" if you cancelled.
    async save(name, text, type) {
      name = cleanName(name);
      const dir = await PhoneFiles.folder();
      if (dir && await ensurePerm(dir)) {
        await write(await dir.getFileHandle(name, { create: true }), text, type);
        return `Saved ${name} in ${dir.name}.`;
      }
      if (canSavePick) {
        try { const fh = await pickSave(name, type); await write(fh, text, type); return `Saved ${fh.name}.`; }
        catch (e) { if (e && e.name === "AbortError") return ""; }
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
      const r = await pickOpen(accept); if (!r) return null;
      if (r.file.size > 5 * 1024 * 1024) throw new Error("That file is too big.");
      return { name: r.file.name, text: await r.file.text() };
    },
    cleanName, download
  };
  window.PhoneFiles = PhoneFiles;
})();
