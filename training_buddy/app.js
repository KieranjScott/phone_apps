// Training Buddy: the pages (references, one reference, new page, one page; practice.js has the Practice page) and the Help and Settings windows.
// The page showing is kept in the address (#new, #new=reference, #ref=..., #doc=..., #learn, #learn=reference), so the phone's own Back button works too.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const SITE = "training_buddy", UNDO_MS = 6000, BACKED = "trainingBuddy.lastBackup", MONTH = 30 * 86400000, PDF_PAGES = 10;
  let doc = null, ref = null, editing = null, refs = [], photos = [], source = "", pdf = null, reading = null, photoUrl = "", toastTimer = 0, visit = 0;
  const stamp = () => new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date()).replace(/-/g, "");
  const when = (iso) => new Date(iso).toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric" });

  function say(text, undo) {
    clearTimeout(toastTimer); $("toastText").textContent = text; $("toast").hidden = false;
    $("undo").hidden = !undo; $("undo").onclick = () => { $("toast").hidden = true; undo(); };
    toastTimer = setTimeout(() => { $("toast").hidden = true; }, UNDO_MS);
  }
  const problem = (e, what) => say(`${what}: ${(e && e.message) || "Chrome's storage is full or blocked"}.`.replace(/\.\.$/, "."));

  const lastBackup = () => { try { return Number(localStorage.getItem(BACKED)) || 0; } catch (e) { return 0; } };
  const link = (kind, id) => `#${kind}=${encodeURIComponent(id)}`;
  const known = (id) => refs.some((r) => r.id === id);   // a page whose reference was deleted counts as having none
  const count = (n, one) => `${n} ${one}${n === 1 ? "" : "s"}`;

  // ---- Moving between pages ----
  async function route() {
    const mine = ++visit, [, kind = "", raw = ""] = /^#(\w+)=?(.*)$/.exec(location.hash) || [];
    let id = ""; try { id = decodeURIComponent(raw); } catch (e) { /* a broken address opens the first page */ }
    if (reading) reading.abort();
    Practice.leave(); reset(); $("makeState").textContent = $("refState").textContent = "";
    let d = null, r = null, all = [];
    try {
      all = await TrainingDocs.refs();
      if (kind === "doc" && id) d = await TrainingDocs.get(id);
      if (kind === "ref" && id) r = await TrainingDocs.getRef(id);
    } catch (e) { problem(e, "Couldn't open it"); }
    if (mine !== visit) return;
    refs = all; doc = d || null; ref = r || null;
    if ((kind === "doc" && !doc) || (kind === "ref" && !ref)) { location.replace("#"); return; }
    const page = doc ? "docPage" : ref ? "refPage" : kind === "new" ? "newPage" : kind === "learn" ? "practicePage" : "listPage";
    ["listPage", "refPage", "newPage", "docPage", "practicePage"].forEach((p) => { $(p).hidden = p !== page; });
    $("title").textContent = { docPage: "Page", refPage: "Reference", newPage: "Add a page", practicePage: "Practice", listPage: "Training Buddy" }[page];
    $("back").textContent = page === "listPage" ? "‹ Home" : "‹ Back";
    const up = page === "docPage" ? doc.ref : page === "newPage" || page === "practicePage" ? id : "";
    $("back").href = page === "listPage" ? "../" : known(up) ? link("ref", up) : "#";
    if (page === "newPage") pickRef($("newRefPick"), id);
    if (page === "practicePage") Practice.show(known(id) ? id : ""); else if (doc) showDoc(); else if (ref) showRef(); else if (page === "listPage") showList();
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
  const unchecked = (d) => d.items.filter((i) => !i.checked).length;
  const pageRow = (d) => row(link("doc", d.id), d.title || "Untitled page",
    `${d.page ? `Page ${d.page} · ` : ""}${count(d.items.length, "question")} · ${when(d.created)}${unchecked(d) ? ` · ${unchecked(d)} to check` : ""}`);
  function fill(id, rows) { $(id).hidden = !rows.length; $(id).replaceChildren(...rows); }

  async function showList() {
    const mine = visit;
    let all; try { all = await TrainingDocs.list(); } catch (e) { problem(e, "Couldn't read your pages"); return; }
    if (mine !== visit) return;
    const loose = all.filter((d) => !known(d.ref));
    fill("refList", refs.map((r) => row(link("ref", r.id), r.title, `${r.type} · ${count(all.filter((d) => d.ref === r.id).length, "page")}`)));
    fill("docList", loose.map(pageRow));
    $("looseHead").hidden = !loose.length; $("empty").hidden = !!(refs.length || all.length);
    const some = all.some((d) => d.items.some(Learn.ready)); $("goPractice").hidden = !some; $("goNew").classList.toggle("primary", !some);
    const first = all.length ? Date.parse(all[all.length - 1].created) : Date.now(); $("remind").hidden = !all.length || Date.now() - (lastBackup() || first) < MONTH;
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
    const some = pages.some((d) => d.items.some(Learn.ready)), todo = pages.filter((d) => !d.items.length && canMake(d));
    $("refPractice").hidden = !some; $("refPractice").href = link("learn", r.id); $("addPage").classList.toggle("primary", !some);
    if (!reading) { $("makeAll").hidden = !todo.length; $("makeAll").textContent = `Make training points for ${count(todo.length, "page")}`; }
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

  // ---- Adding a page: a photo, some of a PDF, or pasted text ----
  // source is "" until something is chosen, then "photo", "pdf" or "text"
  function ways() {
    $("photoBox").hidden = source === "pdf" || source === "text"; $("otherWays").hidden = source !== ""; $("pdfBox").hidden = source !== "pdf"; $("pasteBox").hidden = source !== "text";
    $("readBox").hidden = source === "" || (source === "photo" && !photos.length); $("startOver").hidden = source === "photo" || !!reading; $("sendWarn").hidden = source === "text";
    $("readBtn").textContent = source === "text" ? "Save" : source === "pdf" ? "Read these pages" : photos.length > 1 ? "Read both pages" : "Read this page";
  }
  function reset() { source = ""; pdf = null; $("pasteTitle").value = $("pasteFrom").value = $("pasteText").value = $("photoMsg").textContent = ""; PagePhoto.clear(); }
  PagePhoto.init((p, using) => { photos = p; if (source !== "pdf" && source !== "text") source = using ? "photo" : ""; ways(); }, (m) => { $("photoMsg").textContent = m; });
  $("startOver").onclick = reset;
  $("pasteBtn").onclick = () => { PagePhoto.clear(); source = "text"; ways(); $("pasteTitle").focus(); };
  $("pdfBtn").onclick = async () => {
    const mine = visit; let f; $("photoMsg").textContent = "";
    try { f = await PhoneFiles.pickOpen(".pdf"); if (!f || mine !== visit) return; } catch (e) { if (e.name !== "AbortError") $("photoMsg").textContent = "That file couldn't be opened."; return; }
    if (f.file.size > TrainingDocs.MAX_PDF) { $("photoMsg").textContent = "That PDF is over 20 MB. Use a smaller one, or photograph the pages."; return; }
    if (await f.file.slice(0, 5).text() !== "%PDF-") { $("photoMsg").textContent = "That isn't a PDF."; return; }
    PagePhoto.clear(); source = "pdf"; $("pdfFrom").value = $("pdfTo").value = 1;
    pdf = { id: crypto.randomUUID(), name: f.file.name, blob: new Blob([await f.file.arrayBuffer()], { type: "application/pdf" }) };
    $("pdfName").textContent = pdf.name; ways();
  };
  function busy(on) { $("readBtn").hidden = on; $("cancelBtn").hidden = !on; PagePhoto.lock(on); ["newRefPick", "pdfFrom", "pdfTo"].forEach((id) => { $(id).disabled = on; }); ways(); }
  const newPage = (o) => ({ id: crypto.randomUUID(), title: "Untitled page", page: "", chapter: "", ref: $("newRefPick").value, created: new Date().toISOString(), kind: "photo", photo: null, file: "", address: "", text: "", items: [], ...o });
  const store = async (docs, file) => {
    try { await TrainingDocs.putAll(docs, file); } catch (e) { throw new Error("The page couldn't be saved. Free up some space on the phone, then try again."); }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  };
  const NO_COPY = "Google wouldn't copy out its words. You can still make points from the picture.";

  // Each page is saved as soon as it's read. done gets their ids, so a failure part way loses nothing.
  async function readPhotos(signal, done, notes) {
    const todo = photos.slice(), both = todo.length > 1;
    try {
      for (const pic of todo) {
        $("photoMsg").textContent = both ? `Reading the ${done.length ? "right" : "left"} page. Each can take up to a minute.` : "Reading the page. This can take up to a minute.";
        let p = {};
        try { p = await Gemini.readPage(pic, signal); } catch (e) { if (e.code !== "copy") throw e; if (!notes.includes(NO_COPY)) notes.push(NO_COPY); }
        if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
        const d = newPage({ ...p, photo: pic }); await store([d]); done.push(d.id);
      }
    } catch (e) {
      // The left page is already saved, so only the right one is left to try again
      if (done.length && !$("newPage").hidden) { PagePhoto.setPages(todo.slice(done.length)); throw Object.assign(new Error(`The left page is saved. The right page wasn't read. ${e.name === "AbortError" ? "" : e.message}`.trim()), { code: "part" }); }
      throw e;
    }
  }
  async function readPdf(signal, done, notes) {
    const from = Number($("pdfFrom").value), to = Number($("pdfTo").value);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from < 1 || to < from) throw new Error("Check the page numbers. The second can't be before the first.");
    if (to - from >= PDF_PAGES) throw new Error(`Choose up to ${PDF_PAGES} pages at a time.`);
    $("photoMsg").textContent = "Reading the PDF. This can take up to 3 minutes.";
    const pages = await Gemini.readPdf(pdf.blob, from, to, signal);
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
    const t = Date.now(), docs = pages.map((p, i) => newPage({ ...p, kind: "pdf", file: pdf.id, created: new Date(t + i).toISOString() }));
    await store(docs, pdf); docs.forEach((d) => done.push(d.id));
    if (pages.length < to - from + 1) notes.push(`Only ${count(pages.length, "page")} had readable text.`);
  }
  async function savePaste(signal, done) {
    const text = $("pasteText").value.trim(); if (!text) throw new Error("Paste some text first.");
    const d = newPage({ title: $("pasteTitle").value.trim() || text.split("\n")[0].slice(0, 80), kind: "text", text, address: $("pasteFrom").value.trim() });
    await store([d]); done.push(d.id);
  }
  $("readBtn").onclick = async () => {
    const mine = reading = new AbortController(), into = $("newRefPick").value, done = [], notes = [];
    let msg = "";
    busy(true);
    try {
      await { photo: readPhotos, pdf: readPdf, text: savePaste }[source](mine.signal, done, notes);
      if (done.length > 1) notes.unshift(`${done.length} pages saved.`);
      if (notes.length) say(notes.join(" "));
      if (!mine.signal.aborted) location.replace(done.length === 1 ? link("doc", done[0]) : into ? link("ref", into) : "#");
    } catch (e) { msg = e.name === "AbortError" ? "" : e.message; }
    finally { if (reading === mine) { reading = null; busy(false); $("photoMsg").textContent = msg; } }
  };
  $("cancelBtn").onclick = () => { if (reading) reading.abort(); };

  // ---- Making training points ----
  const canMake = (d) => !!(d.text || d.photo);
  // Accepted questions stay. The rest are replaced. Gives back what the page had before, for Undo.
  async function makeFor(d, signal) {
    const kept = d.items.filter((i) => i.checked), before = d.items, made = await Gemini.makePoints({ text: d.text, photo: d.photo, known: kept.map((i) => i.question) }, signal);
    if (signal.aborted) throw new DOMException("Cancelled", "AbortError");
    const have = new Set(kept.map((i) => Learn.plain(i.question))), fresh = made.items.filter((i) => !have.has(Learn.plain(i.question))).map((i) => TrainingDocs.newItem(i));
    d.items = [...kept, ...fresh];
    try { await TrainingDocs.put(d); } catch (e) { d.items = before; throw new Error("The points couldn't be saved. Free up some space on the phone, then try again."); }
    return { before, made: fresh.length, dropped: made.dropped };
  }
  $("makeBtn").onclick = async () => {
    if (reading) { reading.abort(); return; }
    const d = doc, mine = reading = new AbortController(); let msg = "";
    $("makeBtn").textContent = "Cancel"; $("makeState").textContent = "Making training points. This can take up to a minute."; $("items").inert = $("addItem").disabled = $("saveDoc").disabled = true;
    try {
      const r = await makeFor(d, mine.signal);
      say(`${count(r.made, "new question")} to check.${r.dropped ? ` ${r.dropped} incomplete or extra left out.` : ""}`, r.before.some((i) => !i.checked) ? () => { d.items = r.before; keep(d); if (doc === d) showDoc(); } : null);
    } catch (e) { msg = e.name === "AbortError" ? "" : e.message; }
    finally { if (reading === mine) reading = null; $("items").inert = $("addItem").disabled = $("saveDoc").disabled = false; if (doc === d) { showDoc(); $("makeState").textContent = msg; } }
  };
  $("makeAll").onclick = async () => {
    if (reading) { reading.abort(); return; }
    const r = ref, mine = reading = new AbortController(); let n = 0, msg = "";
    $("makeAll").textContent = "Cancel";
    try {
      const todo = (await TrainingDocs.list()).filter((d) => d.ref === r.id && !d.items.length && canMake(d)).sort(TrainingDocs.byPage);
      for (const [i, d] of todo.entries()) { $("refState").textContent = `Making training points for page ${i + 1} of ${todo.length}: ${d.title}`; n += (await makeFor(d, mine.signal)).made; }
      msg = `${count(n, "new question")} to check. Open each page to accept them.`;
    } catch (e) { msg = `${n ? `${count(n, "question")} made before it stopped. ` : ""}${e.name === "AbortError" ? "" : e.message}`; }
    finally { if (reading === mine) reading = null; if (ref === r) { await showRef(); $("refState").textContent = msg; } }
  };

  // ---- One page ----
  // Changes are kept when you leave a box, not on every letter
  const keep = (d) => TrainingDocs.put(d).catch((e) => problem(e, "Not saved"));
  function grow(t) { t.style.height = "auto"; t.style.height = t.scrollHeight + 2 + "px"; }
  function box(name, value, max, save) {
    const l = document.createElement("label"), t = document.createElement("textarea");
    l.textContent = name; t.rows = 1; t.maxLength = max; t.value = value; t.oninput = () => grow(t); t.onchange = () => save(t.value.trim()); l.append(t); return l;
  }
  const lines = (v) => v.split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 6);
  function itemCard(d, it, n) {
    const card = document.createElement("section"), head = document.createElement("div"), h = document.createElement("h2"), ok = document.createElement("button"), del = document.createElement("button"), btns = document.createElement("div");
    card.className = "card item"; head.className = "dhead"; btns.className = "row"; h.textContent = `${n + 1}${it.checked ? "" : " · Not checked"}`; ok.type = del.type = "button";
    ok.textContent = "Accept"; ok.hidden = it.checked; ok.setAttribute("aria-label", `Accept question ${n + 1}`);
    ok.onclick = () => { if (!it.question || !it.answer) { say("It needs a question and an answer first."); return; } it.checked = true; keep(d); marks(); h.textContent = String(n + 1); ok.hidden = true; };
    del.textContent = "Delete"; del.setAttribute("aria-label", `Delete question ${n + 1}`);
    del.onclick = () => {
      const at = d.items.indexOf(it); d.items.splice(at, 1); keep(d); showItems();
      say("Question deleted.", () => { d.items.splice(at, 0, it); keep(d); if (doc === d) showItems(); });
    };
    btns.append(ok, del); head.append(h, btns); card.append(head);
    for (const [k, name] of [["question", "Question"], ["answer", "Answer"], ["point", "Key point"]]) card.append(box(name, it[k], 2000, (v) => { it[k] = v; keep(d); }));
    const more = document.createElement("details"), sum = document.createElement("summary"), inn = document.createElement("div"); more.className = "sect"; inn.className = "in"; sum.textContent = "Topic and other answers";
    inn.append(box("Topic", it.topic, 60, (v) => { it.topic = v; keep(d); }), box("Also right, one on each line", it.accepted.join("\n"), 2000, (v) => { it.accepted = lines(v); keep(d); }), box("Wrong options, one on each line", it.wrong.join("\n"), 2000, (v) => { it.wrong = lines(v); keep(d); }));
    more.append(sum, inn); more.ontoggle = () => more.querySelectorAll("textarea").forEach(grow); card.append(more);
    return card;
  }
  function marks() { const n = unchecked(doc); $("checkNote").hidden = !n; $("saveDoc").textContent = n ? "Accept all" : "Done"; }
  function showItems() { const d = doc; $("items").replaceChildren(...d.items.map((it, n) => itemCard(d, it, n))); document.querySelectorAll("#items textarea").forEach(grow); marks(); }
  function showDoc() {
    const d = doc, web = /^https?:\/\/\S+$/i.test(d.address);
    $("docTitle").value = d.title; $("docPageNo").value = d.page; $("docChapter").value = d.chapter; $("docText").value = d.text; $("textSect").open = false; pickRef($("docRef"), d.ref);
    $("docFrom").hidden = !d.address; $("docFrom").replaceChildren(d.address);
    if (web) { const a = document.createElement("a"); a.href = d.address; a.target = "_blank"; a.rel = "noopener noreferrer"; a.textContent = d.address; $("docFrom").replaceChildren(a); }
    $("original").hidden = d.kind === "text"; $("original").textContent = d.kind === "pdf" ? "Open the PDF" : "View original";
    const again = d.items.some((i) => !i.checked); $("makeBtn").textContent = !d.items.length ? "Make training points" : again ? "Make the unchecked ones again" : "Make more training points";
    $("makeBtn").hidden = $("makeWarn").hidden = !canMake(d);
    showItems();
  }
  $("docTitle").onchange = () => { doc.title = $("docTitle").value.trim() || "Untitled page"; $("docTitle").value = doc.title; keep(doc); };
  $("docChapter").onchange = () => { doc.chapter = $("docChapter").value.trim(); keep(doc); };
  $("docText").onchange = () => { doc.text = $("docText").value.trim(); keep(doc); $("makeBtn").hidden = $("makeWarn").hidden = !canMake(doc); };
  $("docPageNo").onchange = () => { doc.page = $("docPageNo").value.trim(); $("docPageNo").value = doc.page; keep(doc); };
  $("docRef").onchange = () => { doc.ref = $("docRef").value; $("back").href = doc.ref ? link("ref", doc.ref) : "#"; keep(doc); };
  $("addItem").onclick = () => { doc.items.push(TrainingDocs.newItem()); keep(doc); showItems(); $("items").lastElementChild.querySelector("textarea").focus(); };
  $("saveDoc").onclick = async () => {
    const d = doc, left = d.items.findIndex((i) => !i.question || !i.answer);
    if (left >= 0) { say(`Question ${left + 1} needs a question and an answer. Fill it in or delete it.`); $("items").children[left].scrollIntoView({ block: "center" }); return; }
    const was = d.items.filter((i) => !i.checked); was.forEach((i) => { i.checked = true; });
    try { await TrainingDocs.put(d); location.hash = known(d.ref) ? link("ref", d.ref) : ""; if (was.length) say(`${count(was.length, "question")} accepted.`); } catch (e) { was.forEach((i) => { i.checked = false; }); problem(e, "Not saved"); }
  };
  $("deleteDoc").onclick = async () => {
    const d = doc;
    try { await TrainingDocs.remove(d.id); } catch (e) { problem(e, "Not deleted"); return; }
    location.hash = known(d.ref) ? link("ref", d.ref) : "";
    say("Page deleted.", async () => { await keep(d); refresh(); });
  };
  $("original").onclick = async () => {
    if (doc.kind === "pdf") {   // Chrome hands it to the phone's PDF viewer
      let f = null; try { f = await TrainingDocs.getFile(doc.file); } catch (e) { /* reported below */ }
      if (!f) { say("The PDF isn't on this phone any more."); return; }
      const a = document.createElement("a"), u = URL.createObjectURL(f.blob); a.href = u; a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(u), 60000); return;
    }
    photoUrl = URL.createObjectURL(doc.photo); $("bigPhoto").src = photoUrl; $("photoView").showModal(); };
  $("photoView").addEventListener("close", () => { $("bigPhoto").removeAttribute("src"); $("bigPhoto").classList.remove("big"); URL.revokeObjectURL(photoUrl); });
  $("bigPhoto").onclick = () => $("bigPhoto").classList.toggle("big");

  // ---- Help and Settings ----
  $("helpBtn").onclick = () => $("help").showModal();
  $("setBtn").onclick = () => { document.querySelectorAll("#settings .sect").forEach((s) => { s.open = false; }); showSettings(); $("settings").showModal(); };
  document.querySelectorAll("[data-close]").forEach((b) => { b.onclick = () => b.closest("dialog").close(); });
  function showSettings() {
    showPractice(); showBackup();
    const k = GeminiKey.get();
    $("geminiKey").value = k; $("geminiModel").value = Gemini.model();
    $("geminiState").textContent = k ? `Saved on this phone, ending in ${k.slice(-4)}.` : "No key saved.";
    $("modelState").textContent = $("practiceState").textContent = ""; $("deleteAsk").hidden = true; $("setMsg").textContent = "";
  }
  function showPractice() { const p = Learn.prefs(); for (const k in Learn.RULES) $("set_" + k).value = p[k]; }
  function showBackup() { const t = lastBackup(); $("backupState").textContent = t ? `Last backed up ${when(t)}.` : "Not backed up yet."; }
  for (const k in Learn.RULES) $("set_" + k).addEventListener("change", (e) => {
    const v = e.target.type === "number" ? Number(e.target.value) : e.target.value, ok = Learn.setPref(k, v);
    $("practiceState").textContent = ok ? "" : `Not saved: use a whole number from ${e.target.min} to ${e.target.max}.`; if (!ok) showPractice();
  });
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

  $("exportBtn").onclick = attempt(async () => tell(await PhoneFiles.save(`${SITE}_settings.json`, JSON.stringify({ app: SITE, document: "settings", version: 1, settings: { model: Gemini.model(), practice: Object.fromEntries(Object.keys(Learn.RULES).map((k) => [k, Learn.prefs()[k]])) } }, null, 2) + "\n")));
  $("importBtn").onclick = attempt(async () => {
    const f = await PhoneFiles.open(".json"); if (!f) return;
    let d; try { d = JSON.parse(f.text); } catch (e) { d = null; }
    if (!d || d.app !== SITE || d.document !== "settings" || !d.settings || typeof d.settings.model !== "string") throw new Error(`${f.name} isn't a Training Buddy settings file. Nothing was changed.`);
    const pr = d.settings.practice || {}, bad = Object.keys(Learn.RULES).find((k) => pr[k] !== undefined && !Learn.allowed(k, pr[k]));
    if (bad) throw new Error("A practice setting in that file isn't allowed. Nothing was changed.");
    const p = Gemini.setModel(d.settings.model); if (p) throw new Error(p);
    for (const k in Learn.RULES) if (pr[k] !== undefined) Learn.setPref(k, pr[k]);
    showSettings(); tell("Settings imported.");
  });
  async function backUp() {
    const said = await PhoneFiles.save(`${SITE}_documents_${stamp()}.json`, await TrainingDocs.backup());
    if (said) { try { localStorage.setItem(BACKED, String(Date.now())); } catch (e) { /* it just reminds again */ } }
    showBackup(); return said;
  }
  const backup = attempt(async () => tell(await backUp()));
  $("backupBtn").onclick = backup; $("backupFirst").onclick = backup;
  $("remindBtn").onclick = async () => { try { const said = await backUp(); if (said) { say(said); refresh(); } } catch (e) { if (e.name !== "AbortError") problem(e, "Not backed up"); } };
  $("restoreBtn").onclick = attempt(async () => {
    const f = await PhoneFiles.pickOpen(".json"); if (!f) return;
    const r = await TrainingDocs.restore(await f.file.text());
    tell(`${count(r.refs, "reference")} and ${count(r.added, "page")} added. ${count(r.skipped, "page")} already here, left as they were.`); refresh();
  });
  $("deleteBtn").onclick = () => { $("deleteAsk").hidden = false; $("deleteNo").focus(); };
  $("deleteNo").onclick = () => { $("deleteAsk").hidden = true; };
  $("deleteYes").onclick = attempt(async () => {
    if (reading) reading.abort();
    await TrainingDocs.clear(); Practice.reset();
    try { ["trainingBuddy.clock", "trainingBuddy.practice", BACKED].forEach((k) => localStorage.removeItem(k)); } catch (e) { /* reported below */ }
    if (GeminiKey.set("") || Gemini.setModel("")) throw new Error("Your references and pages are deleted, but not the key: Chrome's storage is blocked. Check Chrome's site settings for this page.");
    $("toast").hidden = true; showSettings(); tell("Everything this app had saved is deleted.");
    if (location.hash) location.hash = ""; else refresh();
  });

  addEventListener("hashchange", route);
  addEventListener("pagehide", () => { PagePhoto.clear(); Practice.leave(); });
  Practice.init({ say, problem });
  TrainingDocs.tidyFiles().catch(() => {});
  route();
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("../sw.js", { scope: "../" }).catch(() => {});
})();
