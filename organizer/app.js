// Organizer: the screens. Jobs are kept in Chrome on this device only. The one thing that leaves it is your
// voice, and only while Speak is on: Chrome sends the sound to Google to turn into words (see speak.js).
(function () {
  "use strict";
  const C = window.OrganizerCore, KEY = "organizer.jobs.v1", DRAFT = "organizer.draft", VIEW = "organizer.view";
  const $ = id => document.getElementById(id);
  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null)); return n; };
  let jobs = load(), openId = "", before = null, timer = 0, dragging = false;

  function warn(text) { $("alert").textContent = text; $("alert").hidden = !text; }
  function load() {
    const raw = read(KEY); if (!raw) return [];
    try { return C.clean(JSON.parse(raw)); }
    catch (e) { write(KEY + ".damaged", raw); warn("Error: the saved list couldn't be read. A copy has been kept, and a new list started."); return []; }
  }
  function save() { warn(write(KEY, JSON.stringify(jobs)) ? "" : "Error: Chrome couldn't save that. Copy anything important before closing this page."); }
  // Every change goes through here, so every change can be undone.
  function change(fn, message) { const old = JSON.stringify(jobs); fn(); save(); draw(); if (message) toast(message, old); else hideToast(); }
  const edit = (j, values) => Object.assign(j, values, { mod: Math.max(Date.now(), j.mod + 1) });
  function toast(text, old) { before = old; $("toastText").textContent = text; $("toast").hidden = false; clearTimeout(timer); timer = setTimeout(hideToast, 6000); }
  function hideToast() { before = null; $("toast").hidden = true; }
  $("undo").onclick = () => { if (before) { jobs = C.clean(JSON.parse(before)); save(); draw(); } hideToast(); };

  function row(j, grip) {
    const now = new Date(), w = C.warning(j, now), bits = [];
    if (!grip && !j.done) {
      if (j.kind || j.by) bits.push(({ must: "Must be done", nice: "Nice to get done", "": "Set time" })[j.kind] + (j.by ? (j.kind ? " by " : ": ") + C.byName(j.by, now) : ""));
    }
    const tick = el("input", { type: "checkbox", checked: !!j.done, onchange: () => change(() => edit(j, { done: j.done ? 0 : Date.now(), gone: false }), j.done ? "Put back" : "Done") });
    tick.setAttribute("aria-label", "Done: " + j.text);
    const li = el("li", { className: j.done ? "done" : "" }, el("label", { className: "tick" }, tick),
      el("button", { type: "button", className: "words", onclick: () => show(j) }, j.text,
        j.gone ? el("span", { className: "meta" }, "Let go") : null, bits.length ? el("span", { className: "meta" }, bits.join("")) : null, w ? el("span", { className: "meta warn" }, w) : null));
    li.dataset.id = j.id;
    if (grip) li.append(handle(j, li));
    return li;
  }

  // Drag the handle to reorder (or press the up and down arrow keys on it).
  function handle(j, li) {
    const b = el("button", { type: "button", className: "grip" }, "≡"); b.setAttribute("aria-label", "Move: " + j.text);
    const commit = () => { const ids = [...li.parentNode.children].map(x => x.dataset.id); change(() => {
      const at = jobs.map((x, i) => ids.includes(x.id) ? i : -1).filter(i => i >= 0), by = new Map(jobs.map(x => [x.id, x]));
      at.forEach((i, n) => { jobs[i] = by.get(ids[n]); }); edit(j, {}); }, ""); };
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
    $("dump").hidden = view !== "dump"; $("plan").hidden = view !== "plan";

    const fresh = open.filter(j => !C.sorted(j)), planned = open.length - fresh.length;
    $("dumpList").replaceChildren(el("ul", {}, ...fresh.map(j => row(j, true))),
      el("p", { className: "quiet" }, (fresh.length ? "" : "Nothing waiting here. ") + (planned ? `${planned} already in Plan.` : "")));

    const next = C.slots(now)[0], secs = C.plan(jobs, now);
    $("planList").replaceChildren(...secs.flatMap(s => {
      const out = [el("h2", {}, s.name)], slipped = s.key === "!" ? s.jobs.filter(j => j.kind !== "must") : [];
      out.push(el("ul", {}, ...s.jobs.map(j => row(j))));
      if (slipped.length) out.push(el("p", {}, el("button", { type: "button", onclick: () => change(() => slipped.forEach(j => edit(j, { slot: next })), "Moved to " + C.slotName(next, now)) },
        `Move ${slipped.length === s.jobs.length ? "these" : "the ones that aren't a must"} to ${C.slotName(next, now)}`)));
      return out;
    }));
    if (!secs.length) $("planList").append(el("p", { className: "quiet" }, "Nothing to plan yet. Add some jobs on the Dump page."));

    const done = jobs.filter(j => j.done).sort((a, b) => b.done - a.done);
    $("doneArea").hidden = !done.length; $("doneLabel").textContent = `Show finished (${done.length})`;
    $("doneList").replaceChildren(...($("showDone").checked && done.length ? [el("ul", {}, ...done.map(j => row(j))),
      el("p", {}, el("button", { type: "button", onclick: () => change(() => { jobs = jobs.filter(j => !j.done); }, "Finished jobs cleared") }, "Clear finished jobs"))] : []));
  }

  // One job, opened. Changes save as they're made; choosing a rough time also closes it, so sorting a list is quick.
  const current = () => jobs.find(j => j.id === openId);
  function show(j) { openId = j.id; hideToast(); fill(); $("job").showModal(); $("jClose").focus(); }
  function fill() {
    const j = current(), now = new Date(); if (!j) { $("job").close(); return; }
    $("jText").value = j.text; $("jBy").value = j.by;
    for (const r of document.getElementsByName("kind")) r.checked = r.value === j.kind;
    const h = j.by || j.slot ? null : C.hint(j);
    $("jHint").hidden = !h;
    if (h) { $("jHint").textContent = "You said: " + (h.by ? C.byName(h.by, now) : C.slotName(h.slot, now)) + ". Use it"; $("jHint").onclick = () => { change(() => edit(current(), h)); fill(); }; }
    const list = C.slots(now); if (j.slot && !list.some(s => C.same(s, j.slot))) list.unshift(j.slot);
    const b = (s, name) => { const x = el("button", { type: "button", className: "slot", onclick: () => { commitText(); change(() => edit(current(), { slot: s }), s ? "Moved to " + name : "Time taken off"); $("job").close(); } }, name); x.setAttribute("aria-pressed", String(!!s && C.same(s, j.slot))); return x; };
    $("jSlots").replaceChildren(...list.map(s => b(s, C.slotName(s, now))), ...(j.slot ? [b(null, "No time")] : []));
  }
  function commitText() { const j = current(), t = $("jText").value.trim().slice(0, 500); if (j && t && t !== j.text) { change(() => edit(j, { text: t })); } }
  // These two don't redraw the pop-up: they fire as you tap the next button, and redrawing it would lose that tap.
  $("jText").onchange = commitText;
  for (const r of document.getElementsByName("kind")) r.onchange = () => { change(() => edit(current(), { kind: r.value })); };
  $("jBy").onchange = e => { const v = e.target.value; if (!v || C.isBy(v)) change(() => edit(current(), { by: v })); };
  $("jByClear").onclick = () => { change(() => edit(current(), { by: "" })); fill(); };
  // Deciding not to do something counts as dealing with it. It stays under "Show finished", so it can be put back.
  $("jGo").onclick = () => { commitText(); change(() => edit(current(), { done: Date.now(), gone: true }), "One less thing"); $("job").close(); };
  $("jDelete").onclick = () => { const id = openId; change(() => { jobs = jobs.filter(j => j.id !== id); }, "Deleted"); openId = ""; $("job").close(); };
  $("jClose").onclick = () => $("job").close();
  $("job").onclose = () => { commitText(); openId = ""; };

  // The dump box. What's typed is kept until it's added, even if Chrome closes the page.
  $("box").value = read(DRAFT) || "";
  $("box").oninput = () => write(DRAFT, $("box").value);
  $("add").onclick = () => { S.stop(); const list = C.split($("box").value), now = Date.now(); if (list.length) { change(() => jobs.push(...list.map(t => C.job(t, now)))); if (!$("alert").hidden) return; $("box").value = ""; write(DRAFT, ""); } $("box").focus(); };
  $("box").onkeydown = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); $("add").click(); } };
  // Speaking: each stretch of talk lands in the box as its own line, to fix or delete before tapping Add.
  const S = window.OrganizerSpeak, say = t => { $("hearing").textContent = t; $("hearing").hidden = !t; };
  const LISTENING = "Listening. Say one job, pause, then the next. Chrome sends the sound to Google to turn it into words.";
  $("speak").hidden = !S.can;
  $("speak").onclick = () => S.on ? S.stop() : S.start();
  S.onstate = (on, message) => { $("speak").textContent = on ? "Stop" : "Speak"; say(on ? LISTENING : message); };
  S.onhearing = t => { if (S.on) say(t ? "Hearing: " + t : LISTENING); };
  S.online = t => { const v = $("box").value.replace(/\s+$/, ""); $("box").value = (v ? v + "\n" : "") + t + "\n"; write(DRAFT, $("box").value); $("box").scrollTop = $("box").scrollHeight; };
  for (const b of document.querySelectorAll("nav button")) b.onclick = () => { S.stop(); write(VIEW, b.dataset.view); draw(); scrollTo(0, 0); };
  $("showDone").onchange = draw;
  // The same list open in another tab: take its changes. Coming back later: redraw, as "tonight" may have moved on.
  addEventListener("storage", e => { if (e.key === KEY) { jobs = load(); hideToast(); draw(); if (openId) fill(); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden) S.stop("Stopped listening when you left the page."); else draw(); });
  setInterval(draw, 60e3);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // ask Chrome not to clear the list when space is short
  draw();
})();
