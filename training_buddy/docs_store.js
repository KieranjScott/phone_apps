// Training Buddy: keeps everything in Chrome's storage on this phone. Four kinds of record:
//   references  where pages come from, like a bibliography: { id, title, type, author, edition, kept, notes, created }
//   documents   one page each: { id, title, page, chapter, ref, created, kind, photo, file, address, text, items }
//               kind is "photo" (photo is a JPEG), "pdf" (file is the id of a stored PDF) or "text" (pasted)
//               items are the training points, each with its question, how hard it is and when it's next due (see learn.js)
//   files       PDFs, kept once however many pages came from them: { id, name, blob }
//   answers     one for each time something was taught or asked
// Pages saved by earlier versions lack some of these fields; upgradePage fills them in whenever a page is read.
(function () {
  "use strict";
  const DB = "trainingBuddy", STORE = "documents", REFS = "references", FILES = "files", ANSWERS = "answers", ALL = [STORE, REFS, FILES, ANSWERS];
  const TYPES = ["Book", "PDF", "Web page", "Notes", "Other"], MAX_PDF = 20 * 1024 * 1024;
  // fn gets the store it asks for. Everything it does is saved together, or not at all.
  function run(mode, fn, name = STORE) {
    return new Promise((res, rej) => {
      const open = indexedDB.open(DB, 3);
      open.onupgradeneeded = () => ALL.forEach((n) => { if (!open.result.objectStoreNames.contains(n)) open.result.createObjectStore(n, { keyPath: "id" }); });
      open.onerror = () => rej(open.error);
      open.onsuccess = () => {
        const db = open.result, tx = db.transaction(ALL, mode), req = fn(tx.objectStore(name), tx);
        tx.oncomplete = () => { db.close(); res(req && req.result); };
        tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
      };
    });
  }
  const newItem = (o = {}) => ({ id: crypto.randomUUID(), point: "", question: "", answer: "", accepted: [], wrong: [], topic: "", checked: false, level: 2, streak: 0, asked: 0, misses: 0, due: 0, last: 0, ...o });
  // Older items have no id, so they get one from their place on the page. It becomes permanent the first time the page is saved.
  function upgradePage(d) {
    if (!d) return d;
    const { checked, ...rest } = d;
    return { page: "", chapter: "", ref: "", kind: "photo", photo: null, file: "", address: "", text: "", ...rest,
      items: d.items.map((i, n) => newItem({ id: `${d.id}-${n}`, checked: checked === true, ...i })) };
  }
  const list = async () => (await run("readonly", (s) => s.getAll())).map(upgradePage).sort((a, b) => b.created.localeCompare(a.created));
  const get = async (id) => upgradePage(await run("readonly", (s) => s.get(id)));
  const put = (d) => run("readwrite", (s) => s.put(d));
  const remove = (id) => run("readwrite", (s) => s.delete(id));
  const clear = () => run("readwrite", (s, tx) => { ALL.forEach((n) => tx.objectStore(n).clear()); });
  // Saves several pages, and the PDF they came from, together
  const putAll = (docs, file) => run("readwrite", (s, tx) => { if (file) tx.objectStore(FILES).put(file); docs.forEach((d) => s.put(d)); });

  const refs = async () => (await run("readonly", (s) => s.getAll(), REFS)).sort((a, b) => a.title.localeCompare(b.title, "en", { numeric: true }));
  const getRef = (id) => run("readonly", (s) => s.get(id), REFS);
  const putRef = (r) => run("readwrite", (s) => s.put(r), REFS);
  // Its pages stay, and keep its id, so Undo puts them straight back. Until then they count as having no reference.
  const removeRef = (id) => run("readwrite", (s) => s.delete(id), REFS);

  const getFile = (id) => run("readonly", (s) => s.get(id), FILES);
  // PDFs no page uses any more. Done when the app opens, not on deleting, so Undo still works.
  async function tidyFiles() {
    const used = new Set((await run("readonly", (s) => s.getAll())).map((d) => d.file)), ids = await run("readonly", (s) => s.getAllKeys(), FILES);
    const old = ids.filter((id) => !used.has(id));
    if (old.length) await run("readwrite", (s) => { old.forEach((id) => s.delete(id)); }, FILES);
  }

  // Saves how one question went. Only its progress changes, never its words. record is the entry in answers, saved with it.
  const PROGRESS = ["level", "streak", "asked", "misses", "due", "last"];
  const progress = (docId, it, record) => run("readwrite", (s, tx) => {
    if (it) s.get(docId).onsuccess = (e) => {
      const d = upgradePage(e.target.result), mine = d && d.items.find((x) => x.id === it.id);
      if (mine) { PROGRESS.forEach((k) => { mine[k] = it[k]; }); s.put(d); }
    };
    if (record) tx.objectStore(ANSWERS).put(record);
  });
  const answers = () => run("readonly", (s) => s.getAll(), ANSWERS);

  // Page order: roman numerals (the front of a book), then numbers, then pages with no number, oldest first
  const ROMAN = { i: 1, v: 5, x: 10, l: 50, c: 100, d: 500, m: 1000 };
  function rank(p) {
    if (!p) return [3, 0];
    if (/^[ivxlcdm]+$/i.test(p)) return [0, [...p.toLowerCase()].reduce((t, ch, i, a) => t + (ROMAN[ch] < (ROMAN[a[i + 1]] || 0) ? -ROMAN[ch] : ROMAN[ch]), 0)];
    return /^\d/.test(p) ? [1, parseInt(p, 10)] : [2, 0];
  }
  function byPage(a, b) {
    const x = rank(a.page), y = rank(b.page);
    return x[0] - y[0] || x[1] - y[1] || (a.page || "").localeCompare(b.page || "", "en", { numeric: true }) || a.created.localeCompare(b.created);
  }

  // ---- Backup ----
  const toUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  function toBlob(url, type) {
    const bytes = atob(url.slice(url.indexOf(",") + 1)), a = new Uint8Array(bytes.length);
    for (let i = 0; i < a.length; i++) a[i] = bytes.charCodeAt(i);
    return new Blob([a], { type });
  }
  async function backup() {
    const documents = [], files = [];
    for (const d of await list()) documents.push({ ...d, photo: d.photo ? await toUrl(d.photo) : null });
    for (const f of await run("readonly", (s) => s.getAll(), FILES)) files.push({ id: f.id, name: f.name, data: await toUrl(f.blob) });
    return JSON.stringify({ app: "training_buddy", document: "documents", version: 3, clock: Learn.offset(), references: await refs(), documents, files, answers: await answers() });
  }
  const str = (v, max) => typeof v === "string" && v.length <= max, opt = (v, max) => v === undefined || str(v, max);
  const num = (v) => v === undefined || (Number.isFinite(v) && v >= 0), words = (v) => v === undefined || (Array.isArray(v) && v.length <= 20 && v.every((x) => str(x, 2000)));
  const data = (v, type) => typeof v === "string" && v.startsWith(`data:${type};base64,`) && /^[A-Za-z0-9+/]+=*$/.test(v.slice(v.indexOf(",") + 1));
  const goodItem = (i) => i && str(i.point, 5000) && str(i.question, 5000) && str(i.answer, 5000) && opt(i.id, 80) && opt(i.topic, 200) && words(i.accepted) && words(i.wrong)
    && (i.level === undefined || [1, 2, 3, 4].includes(i.level)) && ["streak", "asked", "misses", "due", "last"].every((k) => num(i[k]));
  const good = (d) => d && str(d.id, 60) && d.id && str(d.title, 200) && opt(d.page, 12) && opt(d.chapter, 200) && opt(d.ref, 60) && opt(d.file, 60) && opt(d.address, 2000) && opt(d.text, 200000)
    && (d.kind === undefined || ["photo", "pdf", "text"].includes(d.kind)) && str(d.created, 40) && !isNaN(Date.parse(d.created)) && Array.isArray(d.items) && d.items.length <= 500 && d.items.every(goodItem)
    && (d.photo === null ? ["pdf", "text"].includes(d.kind) : data(d.photo, "image/jpeg"));
  const goodRef = (r) => r && str(r.id, 60) && r.id && str(r.title, 200) && r.title && TYPES.includes(r.type) && ["author", "edition", "kept"].every((k) => str(r[k], 300)) && str(r.notes, 5000) && str(r.created, 40);
  const goodFile = (f) => f && str(f.id, 60) && f.id && str(f.name, 300) && data(f.data, "application/pdf");
  const RECORD = ["id", "item", "doc", "at", "mode", "how", "said", "mark", "by", "before", "after", "moved"];
  const goodAnswer = (a) => a && str(a.id, 60) && a.id && RECORD.every((k) => ["string", "number", "boolean", "undefined"].includes(typeof a[k])) && opt(a.said, 5000);
  const only = (o, keys) => Object.fromEntries(keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]]));
  const ITEM = Object.keys(newItem()), DOC = ["id", "title", "page", "chapter", "ref", "created", "checked", "kind", "file", "address", "text"];

  // The whole file is checked before anything is saved. What's already on the phone is left as it is.
  // Older backups lack some of the lists: references came with version 1.5.0, files and answers with 2.0.0.
  async function restore(text) {
    let f; try { f = JSON.parse(text); } catch (e) { f = null; }
    if (!f || f.app !== "training_buddy" || f.document !== "documents" || !Array.isArray(f.documents)) throw new Error("That isn't a Training Buddy backup file. Nothing was changed.");
    const bad = f.documents.findIndex((d) => !good(d));
    if (bad >= 0) throw new Error(`Page ${bad + 1} in that backup is damaged. Nothing was changed.`);
    for (const [k, test, name] of [["references", goodRef, "A reference"], ["files", goodFile, "A PDF"], ["answers", goodAnswer, "An answer record"]]) {
      if (f[k] === undefined) f[k] = [];
      if (!Array.isArray(f[k]) || !f[k].every(test)) throw new Error(`${name} in that backup is damaged. Nothing was changed.`);
    }
    const keys = async (n) => new Set(await run("readonly", (s) => s.getAllKeys(), n));
    const have = { [STORE]: await keys(STORE), [REFS]: await keys(REFS), [FILES]: await keys(FILES), [ANSWERS]: await keys(ANSWERS) };
    const fresh = f.documents.filter((d) => !have[STORE].has(d.id)).map((d) => upgradePage({ ...only(d, DOC), items: d.items.map((i) => only(i, ITEM)), photo: d.photo ? toBlob(d.photo, "image/jpeg") : null }));
    const freshRefs = f.references.filter((r) => !have[REFS].has(r.id)).map((r) => only(r, ["id", "title", "type", "author", "edition", "kept", "notes", "created"]));
    const empty = !have[STORE].size;
    await run("readwrite", (s, tx) => {
      fresh.forEach((d) => s.put(d)); freshRefs.forEach((r) => tx.objectStore(REFS).put(r));
      f.files.filter((x) => !have[FILES].has(x.id)).forEach((x) => tx.objectStore(FILES).put({ id: x.id, name: x.name, blob: toBlob(x.data, "application/pdf") }));
      f.answers.filter((x) => !have[ANSWERS].has(x.id)).forEach((x) => tx.objectStore(ANSWERS).put(only(x, RECORD)));
    });
    // On an empty phone the clock comes back too, so questions fall due just as they would have
    if (empty && Number.isFinite(f.clock)) Learn.setOffset(f.clock);
    return { refs: freshRefs.length, added: fresh.length, skipped: f.documents.length - fresh.length };
  }
  window.TrainingDocs = { newItem, list, get, put, putAll, remove, clear, getFile, tidyFiles, progress, answers, backup, restore, TYPES, MAX_PDF, refs, getRef, putRef, removeRef, byPage };
})();
