// Training Buddy: keeps the references and their pages, each with its picture, in Chrome's storage on this phone.
// A reference is where pages come from, like an entry in a bibliography:
// { id, title, type, author, edition, kept (where the original is), notes, created }.
// A page is saved as a document. Ones made before version 1.5.0 have no ref, and before 1.4.0 no page.
// A document is { id, title, page (its printed number, or ""), ref (a reference's id, or ""), created, checked, items: [{ point, question, answer }], photo (a JPEG) }.
(function () {
  "use strict";
  const DB = "trainingBuddy", STORE = "documents", REFS = "references";
  const TYPES = ["Book", "PDF", "Web page", "Notes", "Other"];
  // fn gets the store it asks for. Everything it does is saved together, or not at all.
  function run(mode, fn, name = STORE) {
    return new Promise((res, rej) => {
      const open = indexedDB.open(DB, 2);
      open.onupgradeneeded = () => [STORE, REFS].forEach((n) => { if (!open.result.objectStoreNames.contains(n)) open.result.createObjectStore(n, { keyPath: "id" }); });
      open.onerror = () => rej(open.error);
      open.onsuccess = () => {
        const db = open.result, tx = db.transaction([STORE, REFS], mode), req = fn(tx.objectStore(name), tx);
        tx.oncomplete = () => { db.close(); res(req && req.result); };
        tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
      };
    });
  }
  const list = async () => (await run("readonly", (s) => s.getAll())).sort((a, b) => b.created.localeCompare(a.created));
  const get = (id) => run("readonly", (s) => s.get(id));
  const put = (d) => run("readwrite", (s) => s.put(d));
  const remove = (id) => run("readwrite", (s) => s.delete(id));
  const clear = () => run("readwrite", (s, tx) => { s.clear(); tx.objectStore(REFS).clear(); });

  const refs = async () => (await run("readonly", (s) => s.getAll(), REFS)).sort((a, b) => a.title.localeCompare(b.title, "en", { numeric: true }));
  const getRef = (id) => run("readonly", (s) => s.get(id), REFS);
  const putRef = (r) => run("readwrite", (s) => s.put(r), REFS);
  // Its pages stay, and keep its id, so Undo puts them straight back. Until then they count as having no reference.
  const removeRef = (id) => run("readwrite", (s) => s.delete(id), REFS);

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

  const toUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  function toBlob(url) {
    const bytes = atob(url.slice(url.indexOf(",") + 1)), a = new Uint8Array(bytes.length);
    for (let i = 0; i < a.length; i++) a[i] = bytes.charCodeAt(i);
    return new Blob([a], { type: "image/jpeg" });
  }
  async function backup() {
    const documents = [];
    for (const d of await list()) documents.push({ ...d, photo: await toUrl(d.photo) });
    return JSON.stringify({ app: "training_buddy", document: "documents", version: 2, references: await refs(), documents });
  }
  const str = (v, max) => typeof v === "string" && v.length <= max;
  const good = (d) => d && str(d.id, 60) && d.id && str(d.title, 200) && (d.page === undefined || str(d.page, 12)) && (d.ref === undefined || str(d.ref, 60)) && str(d.created, 40) && !isNaN(Date.parse(d.created)) && Array.isArray(d.items) && d.items.length <= 500
    && d.items.every((i) => i && str(i.point, 5000) && str(i.question, 5000) && str(i.answer, 5000))
    && typeof d.photo === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(d.photo);
  const goodRef = (r) => r && str(r.id, 60) && r.id && str(r.title, 200) && r.title && TYPES.includes(r.type) && ["author", "edition", "kept"].every((k) => str(r[k], 300)) && str(r.notes, 5000) && str(r.created, 40);
  // The whole file is checked before anything is saved. What's already on the phone is left as it is.
  // Backups from before version 1.5.0 have no references.
  async function restore(text) {
    let f; try { f = JSON.parse(text); } catch (e) { f = null; }
    if (!f || f.app !== "training_buddy" || f.document !== "documents" || !Array.isArray(f.documents)) throw new Error("That isn't a Training Buddy backup file. Nothing was changed.");
    const bad = f.documents.findIndex((d) => !good(d));
    if (bad >= 0) throw new Error(`Document ${bad + 1} in that backup is damaged. Nothing was changed.`);
    const from = f.references === undefined ? [] : f.references;
    if (!Array.isArray(from) || !from.every(goodRef)) throw new Error("A reference in that backup is damaged. Nothing was changed.");
    const have = new Set((await list()).map((d) => d.id)), haveRefs = new Set((await refs()).map((r) => r.id));
    const freshRefs = from.filter((r) => !haveRefs.has(r.id)).map((r) => ({ id: r.id, title: r.title, type: r.type, author: r.author, edition: r.edition, kept: r.kept, notes: r.notes, created: r.created }));
    const fresh = f.documents.filter((d) => !have.has(d.id)).map((d) => ({
      id: d.id, title: d.title, page: d.page || "", ref: d.ref || "", created: d.created, checked: d.checked === true,
      items: d.items.map((i) => ({ point: i.point, question: i.question, answer: i.answer })), photo: toBlob(d.photo)
    }));
    await run("readwrite", (s, tx) => { fresh.forEach((d) => s.put(d)); freshRefs.forEach((r) => tx.objectStore(REFS).put(r)); });
    return { refs: freshRefs.length, added: fresh.length, skipped: f.documents.length - fresh.length };
  }
  window.TrainingDocs = { list, get, put, remove, clear, backup, restore, TYPES, refs, getRef, putRef, removeRef, byPage };
})();
