// brew_store.js - keeps the settings and the plan in this browser and in two JSON files in a folder you choose. See README.md.
(function () {
  "use strict";
  const FOLDER = "brewSaveFolder", META = "brewPlanner.meta.v1";
  const DOCS = {
    config: { file: "brew_planner_config.json", key: "brewPlanner.config.v1", part: "settings" },
    plan: { file: "brew_planner_plan.json", key: "brewPlanner.plan.v1", part: "plan" }
  };
  let folder = null, timer = 0, chain = Promise.resolve(), handlers = null;
  const blocked = {};   // files with a problem: left alone until you deal with them
  const status = { state: "browser", text: "Saved in this browser only" };

  // What this browser knows: when each document was last changed, which file version it matches, and unsaved changes
  let meta = {};
  try { meta = JSON.parse(localStorage.getItem(META) || "{}") || {}; } catch (e) { meta = {}; }
  for (const n of Object.keys(DOCS)) meta[n] = Object.assign({ saved: null, synced: null, dirty: false }, meta[n]);
  const putMeta = () => localStorage.setItem(META, JSON.stringify(meta));

  function setStatus(state, text) { status.state = state; status.text = text; if (handlers) handlers.status(status); }
  function local(name) {   // null if nothing is stored; throws if it can't be read
    const t = localStorage.getItem(DOCS[name].key);
    if (t === null) return null;
    try { return JSON.parse(t); } catch (e) { throw new Error(`The copy of ${DOCS[name].file} in this browser can't be read (${e.message}).`); }
  }
  const wrap = (name) => JSON.stringify({ app: "brew_planner", document: name, version: 1, saved: meta[name].saved, [DOCS[name].part]: local(name) }, null, 2) + "\n";
  function unwrap(name, text, fileName) {
    let d; try { d = JSON.parse(text); } catch (e) { throw new Error(`${fileName} can't be read (${e.message}).`); }
    if (!d || d.app !== "brew_planner" || d.document !== name || !(DOCS[name].part in d)) throw new Error(`${fileName} isn't a Brew Planner ${name} file.`);
    return d;
  }

  function save(name, data) {
    try {
      localStorage.setItem(DOCS[name].key, JSON.stringify(data));
      meta[name].saved = new Date().toISOString(); meta[name].dirty = true; putMeta();
    } catch (e) { handlers.error(`Couldn't save in this browser (${e.message}). Export your plan from Settings now so nothing is lost.`); return; }
    if (folder) { clearTimeout(timer); timer = setTimeout(sync, 500); }
  }

  async function readFile(name) {
    let h; try { h = await folder.getFileHandle(DOCS[name].file); } catch (e) { if (e.name === "NotFoundError") return null; throw e; }
    return unwrap(name, await (await h.getFile()).text(), DOCS[name].file);
  }
  async function writeFile(name) {
    const stamp = meta[name].saved || (meta[name].saved = new Date().toISOString());
    await PhoneFiles.write(await folder.getFileHandle(DOCS[name].file, { create: true }), wrap(name));
    meta[name].synced = stamp; if (meta[name].saved === stamp) meta[name].dirty = false; putMeta();
  }
  function takeFile(name, d) {
    handlers.check(name, d[DOCS[name].part], DOCS[name].file);   // throws if the file has a bad value
    localStorage.setItem(DOCS[name].key, JSON.stringify(d[DOCS[name].part]));
    meta[name] = { saved: d.saved, synced: d.saved, dirty: false }; putMeta();
    handlers.loaded(name, d[DOCS[name].part]);
  }
  async function syncOne(name) {
    const d = await readFile(name);
    if (!d) { if (local(name) !== null) await writeFile(name); return; }
    if (d.saved === meta[name].synced) { if (meta[name].dirty) await writeFile(name); return; }
    // The file changed somewhere else (another device, or a newly chosen folder)
    if (!meta[name].dirty) { takeFile(name, d); return; }
    handlers.check(name, d[DOCS[name].part], DOCS[name].file);
    const pick = await handlers.conflict(name, d[DOCS[name].part], d.saved, meta[name].saved);
    if (pick === "file") takeFile(name, d);
    else if (pick === "device") await writeFile(name);
    else throw new Error(`${DOCS[name].file} and this device have different changes. Choose which to keep.`);
  }
  function sync() {
    chain = chain.then(async () => {
      if (!folder) return;
      if (await folder.queryPermission({ mode: "readwrite" }) !== "granted") { setStatus("locked", `Tap to reconnect to "${folder.name}"`); return; }
      const problems = [];
      for (const name of Object.keys(DOCS)) {
        if (blocked[name]) { problems.push(blocked[name]); continue; }
        try { await syncOne(name); } catch (e) { blocked[name] = e.message; problems.push(e.message); }
      }
      if (problems.length) { setStatus("problem", "Files not saved: tap for details"); handlers.problem(problems); }
      else setStatus("folder", `Saved in "${folder.name}"`);
    }).catch(e => { setStatus("problem", "Files not saved: tap for details"); handlers.error(`Couldn't use the save folder (${e.message}). Your changes are still in this browser.`); });
    return chain;
  }
  const unblock = () => { for (const k of Object.keys(blocked)) delete blocked[k]; };

  window.BrewStore = {
    DOCS, status, local, save, sync, wrap, unwrap,
    async start(h) {
      handlers = h; folder = await PhoneFiles.recall(FOLDER);
      if (folder) await sync(); else setStatus("browser", "Saved in this browser only");
    },
    async choose() {
      const h = await window.showDirectoryPicker({ id: "brewSave", mode: "readwrite" });
      folder = h; await PhoneFiles.remember(FOLDER, h); unblock();
      for (const n of Object.keys(DOCS)) meta[n].synced = null;
      putMeta(); return sync();
    },
    async reconnect() { unblock(); if (folder && await PhoneFiles.ensurePerm(folder)) return sync(); setStatus("locked", `Tap to reconnect to "${folder ? folder.name : ""}"`); },
    async forget() { folder = null; unblock(); await PhoneFiles.remember(FOLDER, null); setStatus("browser", "Saved in this browser only"); },
    // Put this device's version over a file that has a problem
    async overwrite() { for (const k of Object.keys(blocked)) if (local(k) !== null) await writeFile(k); unblock(); return sync(); },
    get folderName() { return folder ? folder.name : ""; }
  };
})();
