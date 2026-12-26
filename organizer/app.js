// Organizer: the screens. Jobs are kept in Chrome on this device. Two things can leave it, both only if you use
// them: your voice while Speak is on (see speak.js), and the list itself if you turn on Google Drive sync (see sync.js).
(function () {
  "use strict";
  const C = window.OrganizerCore, KEY = "organizer.jobs.v1", DELS = "organizer.dels.v1", DRAFT = "organizer.draft", VIEW = "organizer.view", SIZE = "organizer.size";
  const $ = id => document.getElementById(id);
  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null)); return n; };
  let jobs = load(), dels = loadDels(), openId = "", before = null, timer = 0, dragging = false;

  function warn(text) { $("alert").textContent = text; $("alert").hidden = !text; }
  function load() {
    const raw = read(KEY); if (!raw) return [];
    try { return C.clean(JSON.parse(raw)); }
    catch (e) { write(KEY + ".damaged", raw); warn("Error: the saved list couldn't be read. A copy has been kept, and a new list started."); return []; }
  }
  function loadDels() { try { return C.cleanDels(JSON.parse(read(DELS))); } catch (e) { return {}; } }
  function save() { warn(write(DELS, JSON.stringify(dels)) && write(KEY, JSON.stringify(jobs)) ? "" : "Error: Chrome couldn't save that. Copy anything important before closing this page."); }
  // Every change goes through here, so every change can be undone.
  // Undo puts back only the jobs that change touched, as others may have arrived from another device since.
  function change(fn, message) {
    const was = new Map(jobs.map(j => [j.id, JSON.stringify(j)])); fn(); jobs.sort(C.byPos);
    const is = new Map(jobs.map(j => [j.id, JSON.stringify(j)])), touched = new Map();
    for (const [id, s] of was) if (is.get(id) !== s) { touched.set(id, JSON.parse(s)); if (!is.has(id)) dels[id] = Math.max(Date.now(), JSON.parse(s).mod + 1); }
    for (const id of is.keys()) { delete dels[id]; if (!was.has(id)) touched.set(id, null); }
    save(); draw(); if (message) toast(message, touched); else hideToast();
    if (touched.size) Sync.soon();
  }
  function undo(touched) {
    for (const [id, old] of touched) {
      const now = jobs.find(j => j.id === id), mod = Math.max(Date.now(), (now ? now.mod : 0) + 1, (dels[id] || 0) + 1);
      jobs = jobs.filter(j => j.id !== id); if (old) jobs.push(Object.assign(old, { mod }));
    }
  }
  const edit = (j, values) => { const x = jobs.find(o => o.id === j.id); if (x) Object.assign(x, values, { mod: Math.max(Date.now(), x.mod + 1) }); };
  function toast(text, old) { before = old; $("toastText").textContent = text; $("toast").hidden = false; clearTimeout(timer); timer = setTimeout(hideToast, 6000); }
  function hideToast() { before = null; $("toast").hidden = true; }
  $("undo").onclick = () => { const b = before; if (b) change(() => undo(b)); hideToast(); };

  function row(j, grip) {
    const now = new Date(), w = C.warning(j, now), bits = [];
    if (!j.done) {
      if (j.kind || j.by) bits.push(({ must: "Must be done", nice: "Nice to get done", "": "Set time" })[j.kind] + (j.by ? (j.kind ? " by " : ": ") + C.byName(j.by, now) : ""));
      if (j.mins) bits.push(C.lengthName(j.mins));
    }
    const tick = el("input", { type: "checkbox", checked: !!j.done, onchange: () => change(() => edit(j, { done: j.done ? 0 : Date.now(), gone: false }), j.done ? "Put back" : "Done") });
    tick.setAttribute("aria-label", "Done: " + j.text);
    const li = el("li", { className: j.done ? "done" : "" }, el("label", { className: "tick" }, tick),
      el("button", { type: "button", className: "words", onclick: () => show(j) }, el("span", { className: "name" }, j.text),
        j.gone ? el("span", { className: "meta" }, "Let go") : null, bits.length ? el("span", { className: "meta" }, bits.join(" · ")) : null, w ? el("span", { className: "meta warn" }, w) : null,
        // The compact view's short words at the end of the line
        j.mins && !j.done ? el("span", { className: "tag" }, C.lengthName(j.mins)) : null,
        w || (j.kind === "must" && !j.done) ? el("span", { className: "tag" + (w ? " warn" : "") }, w ? ({ "Time has passed": "Passed", "Coming up soon": "Soon" })[w] || "Too late" : "Must") : null));
    li.dataset.id = j.id;
    if (grip) li.append(handle(j, li));
    return li;
  }

  // Drag the handle to reorder (or press the up and down arrow keys on it).
  function handle(j, li) {
    const b = el("button", { type: "button", className: "grip" }, "≡"); b.setAttribute("aria-label", "Move: " + j.text);
    // Its new place is halfway between its neighbours', so only this job changes. If they're too close, number them all again.
    const commit = () => { const pos = x => { const o = x && jobs.find(y => y.id === x.dataset.id); return o ? o.pos : null; };
      let a = pos(li.previousSibling), z = pos(li.nextSibling); const all = [...li.parentNode.children];
      if (a === null && z === null) { draw(); return; }
      change(() => { if (a !== null && z !== null && !(z - a > 1e-6)) { all.forEach((x, i) => edit({ id: x.dataset.id }, { pos: i + 1 })); return; }
        edit(j, { pos: a === null ? z - 1 : z === null ? a + 1 : (a + z) / 2 }); }); };
    b.onpointerdown = e => { e.preventDefault(); b.setPointerCapture(e.pointerId); dragging = true; li.classList.add("moving"); };
    b.onpointermove = e => { if (!dragging) return;
      const over = [...li.parentNode.children].find(x => { const r = x.getBoundingClientRect(); return x !== li && e.clientY > r.top && e.clientY < r.bottom; });
      if (over) { const r = over.getBoundingClientRect(), down = over.compareDocumentPosition(li) & Node.DOCUMENT_POSITION_PRECEDING;
        if (down ? e.clientY > r.top + r.height / 2 : e.clientY < r.top + r.height / 2) { over[down ? "after" : "before"](li); if (!b.hasPointerCapture(e.pointerId)) b.setPointerCapture(e.pointerId); } } };
    b.onpointerup = b.onpointercancel = () => { if (!dragging) return; dragging = false; commit(); };
    b.onkeydown = e => { const to = e.key === "ArrowUp" ? li.previousSibling : e.key === "ArrowDown" ? li.nextSibling : null; if (!to) return;
      e.preventDefault(); to[e.key === "ArrowUp" ? "before" : "after"](li); commit(); const g = document.querySelector(`li[data-id="${j.id}"] .grip`); if (g) g.focus(); };
    return b;
  }

  function draw() {
    if (dragging) return;
    const now = new Date(), view = read(VIEW) === "plan" ? "plan" : "dump", open = jobs.filter(j => !j.done);
    for (const b of document.querySelectorAll("nav button")) { if (b.dataset.view === view) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); }
    const compact = read(SIZE) === "compact"; document.querySelector("main").classList.toggle("compact", compact);
    $("dump").hidden = view !== "dump"; $("plan").hidden = view !== "plan";

    const fresh = open.filter(j => !C.sorted(j)), planned = open.length - fresh.length;
    $("dumpList").replaceChildren(el("ul", {}, ...fresh.map(j => row(j, true))),
      el("p", { className: "quiet" }, (fresh.length ? "" : "Nothing waiting here. ") + (planned ? `${planned} already in Schedule.` : "")));

    const next = C.slots(now).find(s => s.p !== "now"), secs = C.plan(jobs, now);
    $("planList").replaceChildren(...secs.flatMap(s => {
      const out = [el("h2", {}, s.name, C.total(s.jobs) ? el("span", { className: "quiet" }, " · " + C.lengthName(C.total(s.jobs))) : null)], slipped = s.key === "!" ? s.jobs.filter(j => j.kind !== "must") : [];
      out.push(el("ul", {}, ...s.jobs.map(j => row(j))));
      if (slipped.length) out.push(el("p", {}, el("button", { type: "button", onclick: () => change(() => slipped.forEach(j => edit(j, { slot: next })), "Moved to " + C.slotName(next, now)) },
        `Move ${slipped.length === s.jobs.length ? "these" : "the ones that aren't a must"} to ${C.slotName(next, now)}`)));
      return out;
    }));
    if (!secs.length) $("planList").append(el("p", { className: "quiet" }, "Nothing to schedule yet. Put some jobs on the Add page."));

    const done = jobs.filter(j => j.done).sort((a, b) => b.done - a.done);
    $("doneArea").hidden = !done.length; $("doneLabel").textContent = `Show finished (${done.length})`;
    $("doneList").replaceChildren(...($("showDone").checked && done.length ? [el("ul", {}, ...done.map(j => row(j))),
      el("p", {}, el("button", { type: "button", onclick: () => change(() => { jobs = jobs.filter(j => !j.done); }, "Finished jobs cleared") }, "Clear finished jobs"))] : []));
  }

  // One job, opened. Changes save as they're made.
  const current = () => jobs.find(j => j.id === openId);
  // The rough times fold away behind a chevron. Opening it scrolls just enough to show them all; choosing one (or
  // closing it) folds it up and puts the view back where it was.
  let backTo = 0;
  function push(open) {
    const box = $("job"), was = !$("jSlots").hidden; if (open === was) return;
    if (open) backTo = box.scrollTop;
    $("jSlots").hidden = !open; $("jPush").setAttribute("aria-expanded", String(open));
    if (!open) { box.scrollTop = backTo; return; }
    const b = box.getBoundingClientRect(), hidden = $("jSlots").getBoundingClientRect().bottom + 12 - b.bottom, room = $("jPush").getBoundingClientRect().top - $("jHead").getBoundingClientRect().bottom - 4;
    box.scrollTop += Math.max(0, Math.min(hidden, room));   // but never so far that the chevron itself goes under the job's name
  }
  $("jPush").onclick = () => push($("jSlots").hidden);
  function show(j) { openId = j.id; hideToast(); push(false); editing(false); fill(); $("job").showModal(); $("job").scrollTop = 0; $("jClose").focus(); }
  function fill() {
    const j = current(), now = new Date(); if (!j) { $("job").close(); return; }
    $("jobTitle").textContent = $("jText").value = j.text; $("jBy").value = j.by;
    for (const r of document.getElementsByName("kind")) r.checked = r.value === j.kind;
    $("jMins").replaceChildren(...[...new Set([...C.LENGTHS, j.mins])].sort((a, b) => a - b).map(m => el("option", { value: m, selected: m === j.mins }, m ? C.lengthName(m) : "No duration")));
    const h = j.by || j.slot ? null : C.hint(j);
    $("jHint").hidden = !h;
    if (h) { $("jHint").textContent = "You said: " + (h.by ? C.byName(h.by, now) : C.slotName(h.slot, now)) + ". Use it"; $("jHint").onclick = () => { change(() => edit(current(), h)); fill(); }; }
    const list = C.slots(now); if (j.slot && !list.some(s => C.same(s, j.slot))) list.unshift(j.slot);
    const b = (s, name) => { const x = el("button", { type: "button", className: "slot", onclick: () => { commitText(); change(() => edit(current(), { slot: s })); push(false); fill(); $("jPush").focus({ preventScroll: true }); } }, name); x.setAttribute("aria-pressed", String(!!s && C.same(s, j.slot))); return x; };
    $("jPushText").textContent = "Push it to roughly" + (j.slot ? ": " + C.slotName(j.slot, now) : "…");
    $("jSlots").replaceChildren(...list.map(s => b(s, C.slotName(s, now))), ...(j.slot ? [b(null, "No time")] : []));
  }
  function commitText() { const j = current(), t = $("jText").value.trim().slice(0, 500); if (j && t && t !== j.text) { change(() => edit(j, { text: t })); $("jobTitle").textContent = t; } }
  // These two don't redraw the pop-up: they fire as you tap the next button, and redrawing it would lose that tap.
  $("jText").onchange = commitText;
  function editing(on) { $("jText").hidden = !on; $("jEdit").hidden = on; }
  $("jEdit").onclick = () => { editing(true); $("jText").focus(); };
  for (const r of document.getElementsByName("kind")) r.onchange = () => { change(() => edit(current(), { kind: r.value })); };
  $("jBy").onchange = e => { const v = e.target.value; if (!v || C.isBy(v)) change(() => edit(current(), { by: v })); };
  $("jMins").onchange = e => { change(() => edit(current(), { mins: +e.target.value })); };
  $("jByClear").onclick = () => { change(() => edit(current(), { by: "" })); fill(); };
  // Deciding not to do something counts as dealing with it. It stays under "Show finished", so it can be put back.
  $("jGo").onclick = () => { commitText(); change(() => edit(current(), { done: Date.now(), gone: true }), "One less thing"); $("job").close(); };
  $("jDelete").onclick = () => { const id = openId; change(() => { jobs = jobs.filter(j => j.id !== id); }, "Deleted"); openId = ""; $("job").close(); };
  $("jCloseTop").onclick = $("jClose").onclick = () => $("job").close();
  $("job").onclose = () => { commitText(); openId = ""; };

  // The Add box. What's typed is kept until it's added, even if Chrome closes the page.
  $("box").value = read(DRAFT) || "";
  $("box").oninput = () => write(DRAFT, $("box").value);
  $("add").onclick = () => { S.stop(); const list = C.split($("box").value), now = Date.now(); if (list.length) { change(() => { const p = C.endPos(jobs); jobs.push(...list.map((t, i) => C.job(t, now, p + i))); }); if (!$("alert").hidden) return; $("box").value = ""; write(DRAFT, ""); } $("box").focus(); };
  $("box").onkeydown = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("add").click(); } };
  // Speaking: each stretch of talk lands in the box as its own line, to fix or delete before tapping Add to list.
  const S = window.OrganizerSpeak, say = t => { $("hearing").textContent = t; $("hearing").hidden = !t; };
  const LISTENING = "Listening. Say one job, pause, then the next. Chrome sends the sound to Google to turn it into words.";
  $("speak").hidden = !S.can;
  $("speak").onclick = () => S.on ? S.stop() : S.start();
  S.onstate = (on, message) => { $("speak").textContent = on ? "Stop" : "Speak"; say(on ? LISTENING : message); };
  S.onhearing = t => { if (S.on) say(t ? "Hearing: " + t : LISTENING); };
  S.online = t => { const v = $("box").value.replace(/\s+$/, ""); $("box").value = (v ? v + "\n" : "") + t + "\n"; write(DRAFT, $("box").value); $("box").scrollTop = $("box").scrollHeight; };
  for (const b of document.querySelectorAll("nav button")) b.onclick = () => { S.stop(); write(VIEW, b.dataset.view); draw(); scrollTo(0, 0); };
  $("showDone").onchange = draw;
  for (const r of document.getElementsByName("size")) { r.checked = r.value === (read(SIZE) === "compact" ? "compact" : "standard"); r.onchange = () => { write(SIZE, r.value); draw(); }; }
  // The same list open in another tab: take its changes. Coming back later: redraw, as "tonight" may have moved on.
  addEventListener("storage", e => { if (e.key === KEY) { jobs = load(); dels = loadDels(); hideToast(); draw(); if (openId) fill(); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden) S.stop("Stopped listening when you left the page."); else draw(); });
  setInterval(draw, 60e3);

  // Google Drive sync (sync.js does the work; this is what you see of it).
  const Sync = window.OrganizerSync; let state = "";
  Sync.get = () => ({ jobs, dels });
  Sync.apply = d => { if (C.sameDoc(d, { jobs, dels })) return; jobs = d.jobs; dels = d.dels; save(); if (openId && !current()) $("job").close(); draw(); };
  Sync.onstate = (s, message) => {
    state = s; const t = new Date().toLocaleTimeString("en-NZ", { hour: "numeric", minute: "2-digit" });
    $("syncText").textContent = { off: "This list is only on this device.", busy: "Syncing…", ok: "Synced at " + t + "." }[s] || message;
    $("syncText").className = s === "error" || s === "other" ? "warn" : "quiet";
    $("syncGo").textContent = { off: "Sync my devices…", signin: "Sign in to sync", error: "Try again", other: "Sign in as " + Sync.cfg.email }[s] || "Sync now";
    $("syncOther").hidden = s !== "other"; $("syncOther").textContent = "Use " + Sync.other + " instead";
  };
  function openSync() { $("sId").value = Sync.suggestedId(); $("sAddress").textContent = Sync.redirect(); $("sNote").textContent = ""; $("sOff").hidden = !Sync.cfg.on; $("syncBox").showModal(); }
  $("syncGo").onclick = () => state === "off" ? openSync() : (state === "signin" || state === "other") && Sync.validId(Sync.cfg.id) ? Sync.signIn(Sync.cfg.id) : Sync.run();
  $("setBtn").onclick = openSync; $("helpBtn").onclick = () => { $("helpBox").showModal(); $("helpBox").scrollTop = 0; }; $("hClose").onclick = () => $("helpBox").close();
  $("syncOther").onclick = () => Sync.useOther();
  $("sGo").onclick = () => { const id = $("sId").value.trim(); if (Sync.validId(id)) Sync.signIn(id); else $("sNote").textContent = "Error: that isn't a client ID. It ends in .apps.googleusercontent.com."; };
  $("sCopy").onclick = async () => { try { await navigator.clipboard.writeText(Sync.redirect()); $("sNote").textContent = "Address copied."; } catch (e) { $("sNote").textContent = "Couldn't copy. Press and hold the address instead."; } };
  $("sOff").onclick = () => { Sync.off(); $("syncBox").close(); };
  $("sClose").onclick = () => $("syncBox").close();
  // Look for changes on opening, on coming back, and each minute while it's on screen. Send any waiting on the way out.
  document.addEventListener("visibilitychange", () => {
    if (document.hidden) { Sync.flush(); return; }
    if (!openId && !$("syncBox").open && !$("box").value.trim() && Sync.auto()) return;
    Sync.run();
  });
  setInterval(() => { if (!document.hidden && state === "ok") Sync.run(); }, 60e3);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // ask Chrome not to clear the list when space is short
  draw();
  const back = Sync.finish();
  if (back && back !== "ok") Sync.onstate(Sync.cfg.on ? "signin" : "off", back);
  else if (Sync.auto()) Sync.onstate("busy", ""); else Sync.run();
  if (back && back !== "ok") $("syncText").textContent = back;
})();
