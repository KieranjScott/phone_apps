// Training Buddy: keeps the training documents, each with its original photo, in Chrome's storage on this phone.
// Documents from version 1.3.0 have no page.
// A document is { id, title, page (its printed number, or ""), created, checked, items: [{ point, question, answer }], photo (a JPEG) }.
(function () {
  "use strict";
  const DB = "trainingBuddy", STORE = "documents";
  function run(mode, fn) {
    return new Promise((res, rej) => {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore(STORE, { keyPath: "id" });
      open.onerror = () => rej(open.error);
      open.onsuccess = () => {
        const db = open.result, tx = db.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
        tx.oncomplete = () => { db.close(); res(req && req.result); };
        tx.onerror = tx.onabort = () => { db.close(); rej(tx.error); };
      };
    });
  }
  const list = async () => (await run("readonly", (s) => s.getAll())).sort((a, b) => b.created.localeCompare(a.created));
  const get = (id) => run("readonly", (s) => s.get(id));
  const put = (d) => run("readwrite", (s) => s.put(d));
  const remove = (id) => run("readwrite", (s) => s.delete(id));
  const clear = () => run("readwrite", (s) => s.clear());

  const toUrl = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  function toBlob(url) {
    const bytes = atob(url.slice(url.indexOf(",") + 1)), a = new Uint8Array(bytes.length);
    for (let i = 0; i < a.length; i++) a[i] = bytes.charCodeAt(i);
    return new Blob([a], { type: "image/jpeg" });
  }
  async function backup() {
    const documents = [];
    for (const d of await list()) documents.push({ ...d, photo: await toUrl(d.photo) });
    return JSON.stringify({ app: "training_buddy", document: "documents", version: 1, documents });
  }
  const str = (v, max) => typeof v === "string" && v.length <= max;
  const good = (d) => d && str(d.id, 60) && d.id && str(d.title, 200) && (d.page === undefined || str(d.page, 12)) && str(d.created, 40) && !isNaN(Date.parse(d.created)) && Array.isArray(d.items) && d.items.length <= 500
    && d.items.every((i) => i && str(i.point, 5000) && str(i.question, 5000) && str(i.answer, 5000))
    && typeof d.photo === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(d.photo);
  // The whole file is checked before anything is saved. Documents already on the phone are left as they are.
  async function restore(text) {
    let f; try { f = JSON.parse(text); } catch (e) { f = null; }
    if (!f || f.app !== "training_buddy" || f.document !== "documents" || !Array.isArray(f.documents)) throw new Error("That isn't a Training Buddy backup file. Nothing was changed.");
    const bad = f.documents.findIndex((d) => !good(d));
    if (bad >= 0) throw new Error(`Document ${bad + 1} in that backup is damaged. Nothing was changed.`);
    const have = new Set((await list()).map((d) => d.id));
    const fresh = f.documents.filter((d) => !have.has(d.id)).map((d) => ({
      id: d.id, title: d.title, page: d.page || "", created: d.created, checked: d.checked === true,
      items: d.items.map((i) => ({ point: i.point, question: i.question, answer: i.answer })), photo: toBlob(d.photo)
    }));
    await run("readwrite", (s) => { fresh.forEach((d) => s.put(d)); });
    return { added: fresh.length, skipped: f.documents.length - fresh.length };
  }
  window.TrainingDocs = { list, get, put, remove, clear, backup, restore };
})();
