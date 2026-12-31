// Training Buddy: the pages (references, one reference, new from photo, one page) and the Help and Settings windows.
// The page showing is kept in the address (#new, #new=reference, #ref=..., #doc=...), so the phone's own Back button works too.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const SITE = "training_buddy", UNDO_MS = 6000;
  let doc = null, ref = null, editing = null, refs = [], photos = [], reading = null, photoUrl = "", toastTimer = 0, visit = 0;
  const stamp = () => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).replace(/-/g, "");
  const when = (iso) => new Date(iso).toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric" });

  function say(text, undo) {
    clearTimeout(toastTimer); $("toastText").textContent = text; $("toast").hidden = false;
    $("undo").hidden = !undo; $("undo").onclick = () => { $("toast").hidden = true; undo(); };
    toastTimer = setTimeout(() => { $("toast").hidden = true; }, UNDO_MS);
  }
  const problem = (e, what) => say(`${what}: ${(e && e.message) || "Chrome's storage is full or blocked"}.`.replace(/\.\.$/, "."));

  const link = (kind, id) => `#${kind}=${encodeURIComponent(id)}`;
  const known = (id) => refs.some((r) => r.id === id);   // a page whose reference was deleted counts as having none
  const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

  // ---- Moving between pages ----
  async function route() {
    const mine = ++visit, [, kind = "", raw = ""] = /^#(\w+)=?(.*)$/.exec(location.hash) || [];
    let id = ""; try { id = decodeURIComponent(raw); } catch (e) { /* a broken address opens the first page */ }
    if (reading) reading.abort();
    PagePhoto.clear(); $("photoMsg").textContent = "";
    let d = null, r = null, all = [];
    try {
      all = await TrainingDocs.refs();
      if (kind === "doc" && id) d = await TrainingDocs.get(id);
      if (kind === "ref" && id) r = await TrainingDocs.getRef(id);
    } catch (e) { problem(e, "Couldn't open it"); }
    if (mine !== visit) return;
    refs = all; doc = d || null; ref = r || null;
    if ((kind === "doc" && !doc) || (kind === "ref" && !ref)) { location.replace("#"); return; }
    const page = doc ? "docPage" : ref ? "refPage" : kind === "new" ? "newPage" : "listPage";
    ["listPage", "refPage", "newPage", "docPage"].forEach((p) => { $(p).hidden = p !== page; });
    $("title").textContent = { docPage: "Page", refPage: "Reference", newPage: "New from photo", listPage: "Training Buddy" }[page];
    $("back").textContent = page === "listPage" ? "‹ Home" : "‹ Back";
    const up = page === "docPage" ? doc.ref : page === "newPage" ? id : "";
    $("back").href = page === "listPage" ? "../" : known(up) ? link("ref", up) : "#";
    if (page === "newPage") pickRef($("newRefPick"), id);
    if (doc) showDoc(); else if (ref) showRef(); else if (page === "listPage") showList();
    scrollTo(0, 0);
  }
  // Shows whichever list is open again, after something changed
  async function refresh() {
    try { refs = await TrainingDocs.refs(); } catch (e) { problem(e, "Couldn't read your references"); return; }
    if (!$("listPage").hidden) showList(); else if (!$("refPage").hidden) showRef();
  }
  function pickRef(select, id) {
    select.replaceChildren(new Option("No reference", ""), ...refs.map((r) => new Option(r.title, r.id)));
    select.value = known(id) ? id : "";
  }

  // ---- References and their pages ----
  function row(href, name, detail) {
    const li = document.createElement("li"), a = document.createElement("a"), s = document.createElement("span");
    a.href = href; a.textContent = name; s.className = "muted"; s.textContent = detail; li.append(a, s); return li;
  }
  const pageRow = (d) => row(link("doc", d.id), d.title || "Untitled page",
    `${d.page ? `Page ${d.page} · ` : ""}${count(d.items.length, "question")} · ${when(d.created)}${d.checked ? "" : " · Not checked"}`);
  function fill(id, rows) { $(id).hidden = !rows.length; $(id).replaceChildren(...rows); }

  async function showList() {
    const mine = visit;
    let all; try { all = await TrainingDocs.list(); } catch (e) { problem(e, "Couldn't read your pages"); return; }
    if (mine !== visit) return;
    const loose = all.filter((d) => !known(d.ref));
    fill("refList", refs.map((r) => row(link("ref", r.id), r.title, `${r.type} · ${count(all.filter((d) => d.ref === r.id).length, "page")}`)));
    fill("docList", loose.map(pageRow));
    $("looseHead").hidden = !loose.length; $("empty").hidden = !!(refs.length || all.length);
  }
  async function showRef() {
    const mine = visit, r = ref;
    let all; try { all = await TrainingDocs.list(); } catch (e) { problem(e, "Couldn't read your pages"); return; }
    if (mine !== visit) return;
    $("refTitle").textContent = r.title; $("addPage").href = link("new", r.id);
    $("refFacts").replaceChildren(...[["Type", r.type], ["Author", r.author], ["Edition or year", r.edition], ["Where it's kept", r.kept], ["Notes", r.notes]].filter(([, v]) => v)
      .flatMap(([k, v]) => { const t = document.createElement("dt"), d = document.createElement("dd"); t.textContent = k; d.textContent = v; return [t, d]; }));
    const pages = all.filter((d) => d.ref === r.id).sort(TrainingDocs.byPage);
    fill("pageList", pages.map(pageRow)); $("noPages").hidden = !!pages.length;
  }
  const FIELDS = { title: "rTitle", type: "rType", author: "rAuthor", edition: "rEdition", kept: "rKept", notes: "rNotes" };
  $("rType").append(...TrainingDocs.TYPES.map((t) => new Option(t)));
  function openForm(r) {
    editing = r; $("refFormTitle").textContent = r ? "Edit reference" : "New reference"; $("refMsg").textContent = "";
    for (const k in FIELDS) $(FIELDS[k]).value = r ? r[k] : k === "type" ? "Book" : "";
    $("refForm").showModal();
  }
  $("newRef").onclick = () => openForm(null);
  $("editRef").onclick = () => openForm(ref);
  $("refFields").onsubmit = async (e) => {
    e.preventDefault();
    const was = editing, r = { id: was ? was.id : crypto.randomUUID(), created: was ? was.created : new Date().toISOString() };
    for (const k in FIELDS) r[k] = $(FIELDS[k]).value.trim();
    if (!r.title) { $("refMsg").textContent = "Give it a title first."; $("rTitle").focus(); return; }
    try { await TrainingDocs.putRef(r); } catch (x) { $("refMsg").textContent = "Not saved: Chrome's storage is full or blocked."; return; }
    $("refForm").close();
    if (was) { ref = r; refresh(); } else location.hash = link("ref", r.id);
  };
  $("deleteRef").onclick = async () => {
    const r = ref;
    try { await TrainingDocs.removeRef(r.id); } catch (e) { problem(e, "Not deleted"); return; }
    location.hash = "";
    say("Reference deleted. Its pages are kept.", async () => { try { await TrainingDocs.putRef(r); } catch (e) { problem(e, "Not put back"); } refresh(); });
  };

  // ---- New from photo ----
  PagePhoto.init((p) => { photos = p; $("readBox").hidden = !p.length; $("readBtn").textContent = p.length > 1 ? "Read both pages" : "Read this page"; }, (m) => { $("photoMsg").textContent = m; });
  function busy(on) { $("readBtn").hidden = on; $("cancelBtn").hidden = !on; PagePhoto.lock(on); $("newRefPick").disabled = on; }
  $("readBtn").onclick = async () => {
    const mine = reading = new AbortController(), todo = photos.slice(), into = $("newRefPick").value, both = todo.length > 1, saved = [];
    let msg = "", dropped = 0;
    busy(true);
    try {
      for (const pic of todo) {
        $("photoMsg").textContent = both ? `Reading the ${saved.length ? "right" : "left"} page. Each can take up to a minute.` : "Reading the page. This can take up to a minute.";
        const r = await Gemini.readPage(pic, mine.signal);
        // Saved at once as "Not checked", so nothing is lost if the app closes before you've been through it
        const d = { id: crypto.randomUUID(), title: r.title, page: r.page, ref: into, created: new Date().toISOString(), checked: false, items: r.items, photo: pic };
        if (mine.signal.aborted) throw new DOMException("Cancelled", "AbortError");
        try { await TrainingDocs.put(d); } catch (e) { throw new Error("The page was read, but it couldn't be saved. Free up some space on the phone, then try again."); }
        saved.push(d.id); dropped += r.dropped;
      }
      if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
      const left = dropped ? `${dropped} incomplete or extra ${dropped === 1 ? "item was" : "items were"} left out.` : "";
      if (both || left) say([both ? "Both pages saved." : "", left].filter(Boolean).join(" "));
      if (!mine.signal.aborted) location.replace(!both ? link("doc", saved[0]) : into ? link("ref", into) : "#");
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
    $("docTitle").value = d.title; $("docPageNo").value = d.page || ""; $("checkNote").hidden = d.checked; pickRef($("docRef"), d.ref);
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
  $("docRef").onchange = () => { doc.ref = $("docRef").value; $("back").href = doc.ref ? link("ref", doc.ref) : "#"; keep(doc); };
  $("addItem").onclick = () => {
    doc.items.push({ point: "", question: "", answer: "" }); keep(doc); showDoc();
    $("items").lastElementChild.querySelector("textarea").focus();
  };
  $("saveDoc").onclick = async () => {
    const d = doc, left = d.items.findIndex((i) => !i.question || !i.answer);
    if (left >= 0) { say(`Item ${left + 1} needs a question and an answer. Fill it in or delete it.`); $("items").children[left].scrollIntoView({ block: "center" }); return; }
    if (!d.items.length) { say("Add at least one question first."); return; }
    const was = d.checked; d.checked = true;
    try { await TrainingDocs.put(d); location.hash = known(d.ref) ? link("ref", d.ref) : ""; } catch (e) { d.checked = was; problem(e, "Not saved"); }
  };
  $("deleteDoc").onclick = async () => {
    const d = doc;
    try { await TrainingDocs.remove(d.id); } catch (e) { problem(e, "Not deleted"); return; }
    location.hash = known(d.ref) ? link("ref", d.ref) : "";
    say("Page deleted.", async () => { await keep(d); refresh(); });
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
    tell(`${count(r.refs, "reference")} and ${count(r.added, "page")} added. ${count(r.skipped, "page")} already here, left as they were.`); refresh();
  });
  $("deleteBtn").onclick = () => { $("deleteAsk").hidden = false; $("deleteNo").focus(); };
  $("deleteNo").onclick = () => { $("deleteAsk").hidden = true; };
  $("deleteYes").onclick = attempt(async () => {
    if (reading) reading.abort();
    await TrainingDocs.clear();
    if (GeminiKey.set("") || Gemini.setModel("")) throw new Error("Your references and pages are deleted, but not the key: Chrome's storage is blocked. Check Chrome's site settings for this page.");
    $("toast").hidden = true; showSettings(); tell("Everything this app had saved is deleted.");
    if (location.hash) location.hash = ""; else refresh();
  });

  addEventListener("hashchange", route);
  addEventListener("pagehide", () => PagePhoto.clear());
  route();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("../sw.js", { scope: "../" }).catch(() => {});
})();
