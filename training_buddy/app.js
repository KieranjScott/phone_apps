// Training Buddy: the three pages (documents, new from photo, one document) and the Help and Settings windows.
// The page showing is kept in the address (#new, #doc=...), so the phone's own Back button works too.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const SITE = "training_buddy", UNDO_MS = 6000;
  let doc = null, photos = [], reading = null, photoUrl = "", toastTimer = 0, visit = 0;
  const stamp = () => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).replace(/-/g, "");
  const when = (iso) => new Date(iso).toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric" });

  function say(text, undo) {
    clearTimeout(toastTimer); $("toastText").textContent = text; $("toast").hidden = false;
    $("undo").hidden = !undo; $("undo").onclick = () => { $("toast").hidden = true; undo(); };
    toastTimer = setTimeout(() => { $("toast").hidden = true; }, UNDO_MS);
  }
  const problem = (e, what) => say(`${what}: ${(e && e.message) || "Chrome's storage is full or blocked"}.`.replace(/\.\.$/, "."));

  // ---- Moving between pages ----
  async function route() {
    const mine = ++visit, h = location.hash, id = h.startsWith("#doc=") ? decodeURIComponent(h.slice(5)) : "";
    if (reading) reading.abort();
    PagePhoto.clear(); $("photoMsg").textContent = "";
    let found = null;
    try { if (id) found = await TrainingDocs.get(id); } catch (e) { problem(e, "Couldn't open it"); }
    if (mine !== visit) return;
    doc = found || null;
    if (id && !doc) { location.replace("#"); return; }
    const page = doc ? "docPage" : h === "#new" ? "newPage" : "listPage";
    ["listPage", "newPage", "docPage"].forEach((p) => { $(p).hidden = p !== page; });
    $("title").textContent = page === "docPage" ? "Training document" : page === "newPage" ? "New from photo" : "Training Buddy";
    $("back").textContent = page === "listPage" ? "‹ Home" : "‹ Back";
    $("back").href = page === "listPage" ? "../" : "#";
    if (doc) showDoc(); else if (page === "listPage") showList();
    scrollTo(0, 0);
  }

  // ---- The list of documents ----
  async function showList() {
    let all; try { all = await TrainingDocs.list(); } catch (e) { problem(e, "Couldn't read your documents"); return; }
    $("docList").hidden = !all.length; $("empty").hidden = !!all.length;
    $("docList").replaceChildren(...all.map((d) => {
      const li = document.createElement("li"), a = document.createElement("a"), s = document.createElement("span");
      a.href = "#doc=" + encodeURIComponent(d.id); a.textContent = d.title || "Untitled page"; s.className = "muted";
      s.textContent = `${d.page ? `Page ${d.page} · ` : ""}${d.items.length} ${d.items.length === 1 ? "question" : "questions"} · ${when(d.created)}${d.checked ? "" : " · Not checked"}`;
      li.append(a, s); return li;
    }));
  }

  // ---- New from photo ----
  PagePhoto.init((p) => { photos = p; $("readBox").hidden = !p.length; $("readBtn").textContent = p.length > 1 ? "Read both pages" : "Read this page"; }, (m) => { $("photoMsg").textContent = m; });
  function busy(on) { $("readBtn").hidden = on; $("cancelBtn").hidden = !on; PagePhoto.lock(on); }
  $("readBtn").onclick = async () => {
    const mine = reading = new AbortController(), todo = photos.slice(), both = todo.length > 1, saved = [];
    let msg = "", dropped = 0;
    busy(true);
    try {
      for (const pic of todo) {
        $("photoMsg").textContent = both ? `Reading the ${saved.length ? "right" : "left"} page. Each can take up to a minute.` : "Reading the page. This can take up to a minute.";
        const r = await Gemini.readPage(pic, mine.signal);
        // Saved at once as "Not checked", so nothing is lost if the app closes before you've been through it
        const d = { id: crypto.randomUUID(), title: r.title, page: r.page, created: new Date().toISOString(), checked: false, items: r.items, photo: pic };
        if (mine.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        try { await TrainingDocs.put(d); } catch (e) { throw new Error("The page was read, but it couldn't be saved. Free up some space on the phone, then try again."); }
        saved.push(d.id); dropped += r.dropped;
      }
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      const left = dropped ? `${dropped} incomplete or extra ${dropped === 1 ? "item was" : "items were"} left out.` : "";
      if (both || left) say([both ? "Both pages saved." : "", left].filter(Boolean).join(" "));
      if (!mine.signal.aborted) location.replace(both ? "#" : "#doc=" + saved[0]);
    } catch (e) {
      msg = e.name === "AbortError" ? "" : e.message;
      // The left page is already saved, so only the right one is left to try again
      if (saved.length && !$("newPage").hidden) { PagePhoto.setPages(todo.slice(saved.length)); msg = `The left page is saved. The right page wasn't read. ${msg}`.trim(); }
    } finally { if (reading === mine) { reading = null; busy(false); $("photoMsg").textContent = msg; } }
  };
  $("cancelBtn").onclick = () => { if (reading) reading.abort(); };

  // ---- One document ----
  // Changes are kept when you leave a box, not on every letter
  const keep = (d) => TrainingDocs.put(d).catch((e) => problem(e, "Not saved"));
  function grow(t) { t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; }
  function showDoc() {
    const d = doc;
    $("docTitle").value = d.title; $("docPageNo").value = d.page || ""; $("checkNote").hidden = d.checked;
    $("items").replaceChildren(...d.items.map((it, n) => {
      const box = document.createElement("section"), head = document.createElement("div"), h = document.createElement("h2"), del = document.createElement("button");
      box.className = "card item"; head.className = "dhead"; h.textContent = String(n + 1);
      del.type = "button"; del.textContent = "Delete"; del.setAttribute("aria-label", `Delete item ${n + 1}`);
      del.onclick = () => {
        const at = d.items.indexOf(it); d.items.splice(at, 1); keep(d); showDoc();
        say("Item deleted.", () => { d.items.splice(at, 0, it); keep(d); if (doc === d) showDoc(); });
      };
      head.append(h, del); box.append(head);
      for (const [k, name] of [["question", "Question"], ["answer", "Answer"], ["point", "Key point"]]) {
        const l = document.createElement("label"), t = document.createElement("textarea");
        l.textContent = name; t.rows = 1; t.maxLength = 2000; t.value = it[k];
        t.oninput = () => grow(t); t.onchange = () => { it[k] = t.value.trim(); keep(d); };
        l.append(t); box.append(l);
      }
      return box;
    }));
    document.querySelectorAll("#items textarea").forEach(grow);
  }
  $("docTitle").onchange = () => { doc.title = $("docTitle").value.trim() || "Untitled page"; $("docTitle").value = doc.title; keep(doc); };
  $("docPageNo").onchange = () => { doc.page = $("docPageNo").value.trim(); $("docPageNo").value = doc.page; keep(doc); };
  $("addItem").onclick = () => {
    doc.items.push({ point: "", question: "", answer: "" }); keep(doc); showDoc();
    $("items").lastElementChild.querySelector("textarea").focus();
  };
  $("saveDoc").onclick = async () => {
    const d = doc, left = d.items.findIndex((i) => !i.question || !i.answer);
    if (left >= 0) { say(`Item ${left + 1} needs a question and an answer. Fill it in or delete it.`); $("items").children[left].scrollIntoView({ block: "center" }); return; }
    if (!d.items.length) { say("Add at least one question first."); return; }
    const was = d.checked; d.checked = true;
    try { await TrainingDocs.put(d); location.hash = ""; } catch (e) { d.checked = was; problem(e, "Not saved"); }
  };
  $("deleteDoc").onclick = async () => {
    const d = doc;
    try { await TrainingDocs.remove(d.id); } catch (e) { problem(e, "Not deleted"); return; }
    location.hash = "";
    say("Document deleted.", async () => { await keep(d); if (!$("listPage").hidden) showList(); });
  };
  $("original").onclick = () => { photoUrl = URL.createObjectURL(doc.photo); $("bigPhoto").src = photoUrl; $("photoView").showModal(); };
  $("photoView").addEventListener("close", () => { $("bigPhoto").removeAttribute("src"); $("bigPhoto").classList.remove("big"); URL.revokeObjectURL(photoUrl); });
  $("bigPhoto").onclick = () => $("bigPhoto").classList.toggle("big");

  // ---- Help and Settings ----
  $("helpBtn").onclick = () => $("help").showModal();
  $("setBtn").onclick = () => { document.querySelectorAll("#settings .sect").forEach((s) => { s.open = false; }); showSettings(); $("settings").showModal(); };
  document.querySelectorAll("[data-close]").forEach((b) => { b.onclick = () => b.closest("dialog").close(); });
  function showSettings() {
    const k = GeminiKey.get();
    $("geminiKey").value = k; $("geminiModel").value = Gemini.model();
    $("geminiState").textContent = k ? `Saved on this phone, ending in ${k.slice(-4)}.` : "No key saved.";
    $("modelState").textContent = ""; $("deleteAsk").hidden = true; $("setMsg").textContent = "";
  }
  // The key saves when Enter is pressed or the box is left, not on every letter. Emptying the box removes it.
  $("geminiKey").addEventListener("change", () => {
    const p = GeminiKey.set($("geminiKey").value);
    if (p) $("geminiState").textContent = p + (GeminiKey.get() ? " Your earlier key is still saved." : ""); else showSettings();
  });
  $("geminiModel").addEventListener("change", () => {
    const p = Gemini.setModel($("geminiModel").value);
    $("modelState").textContent = p; if (!p) $("geminiModel").value = Gemini.model();
  });
  const tell = (m) => { $("setMsg").textContent = m; };
  const attempt = (fn) => async () => { tell(""); try { await fn(); } catch (e) { if (e.name !== "AbortError") tell(e.message || "That didn't work. Try again."); } };

  $("exportBtn").onclick = attempt(async () => tell(await PhoneFiles.save(`${SITE}_settings.json`, JSON.stringify({ app: SITE, document: "settings", version: 1, settings: { model: Gemini.model() } }, null, 2) + "\n")));
  $("importBtn").onclick = attempt(async () => {
    const f = await PhoneFiles.open(".json"); if (!f) return;
    let d; try { d = JSON.parse(f.text); } catch (e) { d = null; }
    if (!d || d.app !== SITE || d.document !== "settings" || !d.settings || typeof d.settings.model !== "string") throw new Error(`${f.name} isn't a Training Buddy settings file. Nothing was changed.`);
    const p = Gemini.setModel(d.settings.model); if (p) throw new Error(p);
    showSettings(); tell("Settings imported.");
  });
  const backup = attempt(async () => tell(await PhoneFiles.save(`${SITE}_documents_${stamp()}.json`, await TrainingDocs.backup())));
  $("backupBtn").onclick = backup; $("backupFirst").onclick = backup;
  $("restoreBtn").onclick = attempt(async () => {
    const f = await PhoneFiles.pickOpen(".json"); if (!f) return;
    const r = await TrainingDocs.restore(await f.file.text());
    tell(`${r.added} added. ${r.skipped} already here, left as they were.`); if (!$("listPage").hidden) showList();
  });
  $("deleteBtn").onclick = () => { $("deleteAsk").hidden = false; $("deleteNo").focus(); };
  $("deleteNo").onclick = () => { $("deleteAsk").hidden = true; };
  $("deleteYes").onclick = attempt(async () => {
    if (reading) reading.abort();
    await TrainingDocs.clear();
    if (GeminiKey.set("") || Gemini.setModel("")) throw new Error("Your documents are deleted, but not the key: Chrome's storage is blocked. Check Chrome's site settings for this page.");
    $("toast").hidden = true; showSettings(); tell("Everything this app had saved is deleted.");
    if (location.hash) location.hash = ""; else showList();
  });

  addEventListener("hashchange", route);
  addEventListener("pagehide", () => PagePhoto.clear());
  route();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("../sw.js", { scope: "../" }).catch(() => {});
})();
