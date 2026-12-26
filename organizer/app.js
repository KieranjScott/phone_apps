// Organizer: the screens. Jobs are kept in Chrome on this device. Two things can leave it, both only if you use
// them: your voice while the microphone is on (see speak.js), and the list itself if you turn on Google Drive sync (see sync.js).
(function () {
  "use strict";
  const C = window.OrganizerCore, KEY = "organizer.jobs.v1", DELS = "organizer.dels.v1", DRAFT = "organizer.draft", VIEW = "organizer.view", SIZE = "organizer.size", SCHED = "organizer.schedule", RANGE = "organizer.range", MORE = "organizer.more", MINS = "organizer.mins", PEOPLE = "organizer.people", HOLS = "organizer.holidays";
  const $ = id => document.getElementById(id);
  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, v); return true; } catch (e) { return false; } };
  const el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null)); return n; };
  const F = window.OrganizerFamily;   // the family calendar page style (family.js)
  let jobs = load(), dels = loadDels(), people = loadPeople(), openId = "", before = null, timer = 0, dragging = false;

  function warn(text) { $("alert").textContent = text; $("alert").hidden = !text; }
  function load() {
    const raw = read(KEY); if (!raw) return [];
    try { return C.clean(JSON.parse(raw)); }
    catch (e) { write(KEY + ".damaged", raw); warn("Error: the saved list couldn't be read. A copy has been kept, and a new list started."); return []; }
  }
  function loadDels() { try { return C.cleanDels(JSON.parse(read(DELS))); } catch (e) { return {}; } }
  function loadPeople() { try { return C.cleanPeople(JSON.parse(read(PEOPLE))); } catch (e) { return C.cleanPeople(); } }
  function setPeople(v) { people = C.cleanPeople(Object.assign({}, people, v, { mod: Math.max(Date.now(), people.mod + 1) })); write(PEOPLE, JSON.stringify(people)); draw(); Sync.soon(); }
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
  function toast(text, old) { before = old; $("toastText").textContent = text; $("toast").hidden = false; $("undo").hidden = !old; clearTimeout(timer); timer = setTimeout(hideToast, 6000); }
  function hideToast() { before = null; $("toast").hidden = true; }
  $("undo").onclick = () => { const b = before; if (b) change(() => undo(b)); hideToast(); };

  function row(j, grip) {
    const now = new Date(), w = C.warning(j, now), bits = [];
    if (!j.done) {
      if (j.kind || j.by) bits.push(({ must: "Must be done", nice: "Nice to get done", low: "Low priority", hold: "On hold", "": "Due" })[j.kind] + (j.by ? (["low", "hold"].includes(j.kind) ? ", due by " : " by ") + C.byName(j.by, now) : ""));
      if (j.start) bits.unshift("Start " + C.startName(j, now)); if (j.rep) bits.push(C.repName(j.rep, j.start.slice(0, 10)));
      if (j.mins) bits.push(C.lengthName(j.mins));
    }
    const tick = el("input", { type: "checkbox", checked: !!j.done, onchange: () => {
      const next = !j.done && j.rep ? C.nextStart(j, C.plus(j.start.slice(0, 10), 1)) : "";   // a repeating job moves on to its next day
      if (next) change(() => edit(j, { start: next + j.start.slice(10), until: j.until ? C.plus(next, C.runsOn(j)) : "" }), "Done. Next: " + C.dayName(next));
      else change(() => edit(j, { done: j.done ? 0 : Date.now(), gone: false }), j.done ? "Put back" : "Done"); } });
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
    const page = view === "dump" ? "" : read(SCHED) === "calendar" ? "calendar" : "list";
    for (const b of document.querySelectorAll("nav button")) { if ((b.dataset.sched || "") === page) b.setAttribute("aria-current", "page"); else b.removeAttribute("aria-current"); }
    const compact = read(SIZE) === "compact"; document.querySelector("main").classList.toggle("compact", compact);
    $("dump").hidden = view !== "dump"; $("plan").hidden = view !== "plan"; addName();

    const fresh = open.filter(j => !C.sorted(j)), planned = open.length - fresh.length;
    $("dumpList").replaceChildren(el("ul", {}, ...fresh.map(j => row(j, true))),
      el("p", { className: "quiet" }, (fresh.length ? "" : "Nothing waiting here. ") + (planned ? F.on() ? `${planned} already in To do or the calendar.` : `${planned} already in List.` : "")));

    const next = C.slots(now).find(s => s.p !== "now"), secs = C.plan(F.on() ? F.todo(jobs) : jobs, now);   // in the family calendar, To do holds only what has no date
    $("planList").replaceChildren(...secs.flatMap(s => {
      const out = [el("h2", {}, s.name, C.total(s.jobs) ? el("span", { className: "quiet" }, " · " + C.lengthName(C.total(s.jobs))) : null)], slipped = s.key === "!" ? s.jobs.filter(j => j.kind !== "must") : [];
      out.push(el("ul", {}, ...s.jobs.map(j => row(j))));
      if (slipped.length) out.push(el("p", {}, el("button", { type: "button", onclick: () => change(() => slipped.forEach(j => edit(j, { slot: next, start: "" })), "Moved to " + C.slotName(next, now)) },
        `Move ${slipped.length === s.jobs.length ? "these" : "the ones that aren't a must"} to ${C.slotName(next, now)}`)));
      return out;
    }));
    if (!secs.length) $("planList").append(el("p", { className: "quiet" }, F.on() ? "Nothing to do. Tasks wait here until you tick them off or give them a date." : "Nothing to schedule yet. Put some jobs on the Add page."));

    calendar(now, view === "plan");

    const done = jobs.filter(j => j.done).sort((a, b) => b.done - a.done);
    $("doneArea").hidden = !done.length; $("doneLabel").textContent = `Show finished (${done.length})`;
    $("doneList").replaceChildren(...($("showDone").checked && done.length ? [el("ul", {}, ...done.map(j => row(j))),
      el("p", {}, el("button", { type: "button", onclick: () => change(() => { jobs = jobs.filter(j => !j.done); }, F.on() ? "Finished tasks cleared" : "Finished jobs cleared") }, F.on() ? "Clear finished tasks" : "Clear finished jobs"))] : []));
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
  function show(j, d) { if (F.on()) { hideToast(); F.view(j, d); return; } openId = j.id; hideToast(); push(false); editing(false); $("jAutoNote").textContent = ""; fill(); $("job").showModal(); $("job").scrollTop = 0; $("jClose").focus(); }
  function fill() {
    const j = current(), now = new Date(); if (!j) { $("job").close(); return; }
    $("jobTitle").textContent = $("jText").value = j.text; $("jBy").value = j.by; $("jStart").value = j.start;
    for (const r of document.getElementsByName("kind")) r.checked = r.value === j.kind;
    $("jMins").replaceChildren(...[...new Set([...C.LENGTHS, j.mins])].sort((a, b) => a - b).map(m => el("option", { value: m, selected: m === j.mins }, m ? C.lengthName(m) : "No duration")));
    const h = j.by || j.slot || j.start ? null : C.hint(j);
    $("jHint").hidden = !h;
    if (h) { $("jHint").textContent = "You said: " + (h.by || h.start ? (h.by ? "due by " : "start ") + C.byName(h.by || h.start, now) : C.slotName(h.slot, now)) + ". Use it"; $("jHint").onclick = () => { change(() => edit(current(), h)); fill(); }; }
    const list = C.slots(now); if (j.slot && !list.some(s => C.same(s, j.slot))) list.unshift(j.slot);
    const b = (s, name) => { const x = el("button", { type: "button", className: "slot", onclick: () => { commitText(); change(() => edit(current(), { slot: s, start: "" })); push(false); fill(); $("jPush").focus({ preventScroll: true }); } }, name); x.setAttribute("aria-pressed", String(!!s && C.same(s, j.slot))); return x; };
    $("jPushText").textContent = "Pencil it in" + (j.slot ? ": " + C.slotName(j.slot, now) : "…");
    $("jSlots").replaceChildren(...list.map(s => b(s, C.slotName(s, now))), ...(j.slot ? [b(null, "No time")] : []));
  }
  function commitText() { const j = current(), t = $("jText").value.trim().slice(0, 500); if (j && t && t !== j.text) { change(() => edit(j, { text: t })); $("jobTitle").textContent = t; } }
  // These two don't redraw the pop-up: they fire as you tap the next button, and redrawing it would lose that tap.
  $("jText").onchange = commitText;
  function editing(on) { $("jText").hidden = !on; $("jEdit").hidden = on; }
  $("jEdit").onclick = () => { editing(true); $("jText").focus(); };
  for (const r of document.getElementsByName("kind")) r.onchange = () => { change(() => edit(current(), { kind: r.value })); };
  $("jBy").onchange = e => { const v = e.target.value; if (!v || C.isBy(v)) change(() => edit(current(), { by: v })); };
  // A start time replaces a rough time, and the other way round.
  const startAt = (j, v) => { const x = jobs.find(o => o.id === j.id), n = x && x.start ? C.runsOn(x) : 0;
    edit(j, v ? { start: v, slot: null, until: x && x.until ? C.plus(v.slice(0, 10), n) : "" } : { start: "", whole: false, until: "", rep: null, skip: [], alerts: [] }); };
  $("jStart").onchange = e => { const v = e.target.value; if (!v || C.isBy(v)) { change(() => startAt(current(), v)); if (v) $("jPushText").textContent = "Pencil it in…"; } };
  $("jAuto").onclick = () => { if (current().kind === "hold") { $("jAutoNote").textContent = "It's on hold. Change that first."; return; }
    const j = current(), start = C.autoSchedule(jobs, new Date(), [j.id]).starts.get(j.id);
    if (start) { change(() => startAt(j, start)); fill(); } $("jAutoNote").textContent = start ? C.byName(start, new Date()) : "No gap found that fits."; };
  $("jStartClear").onclick = () => { change(() => startAt(current(), "")); fill(); };
  $("jMins").onchange = e => { change(() => edit(current(), { mins: +e.target.value })); };
  $("jByClear").onclick = () => { change(() => edit(current(), { by: "" })); fill(); };
  // Deciding not to do something counts as dealing with it. It stays under "Show finished", so it can be put back.
  $("jGo").onclick = () => { commitText(); change(() => edit(current(), { done: Date.now(), gone: true }), "One less thing"); $("job").close(); };
  $("jDelete").onclick = () => { const id = openId; change(() => { jobs = jobs.filter(j => j.id !== id); }, "Deleted"); openId = ""; $("job").close(); };
  $("jCloseTop").onclick = $("jClose").onclick = () => $("job").close();
  $("job").onclose = () => { commitText(); openId = ""; };

  // The calendar. Until you choose, it shows one day on a narrow screen and a week on a wide one.
  const HOUR = 52, SNAP = 15;   // pixels an hour (the same as --hour in organizer.css); minutes a dragged job jumps by
  let calDay = "", placing = "", first = 6;
  const wide = matchMedia("(min-width: 900px)");
  // chosen: what Settings says. peek: one day opened from the month, until ‹ Month.
  let peek = false;
  const hols = () => ["no", "nz"].includes(read(HOLS)) ? read(HOLS) : "canterbury";   // public holidays to show
  const holiday = d => { const h = hols() === "no" ? [] : C.holidays(d, hols() === "canterbury"); return h.length ? el("span", { className: "hol" }, h.join(", ")) : null; };
  const chosen = () => C.RANGES.includes(read(RANGE)) ? read(RANGE) : wide.matches ? "7" : "1", range = () => peek ? "1" : F.on() ? F.range() : chosen();
  function calendar(now, showing) {
    const on = read(SCHED) === "calendar", today = C.ymd(now), span = range();
    $("calRange").value = chosen(); $("calUp").hidden = !peek;
    $("planList").hidden = on; $("cal").hidden = !on; document.body.classList.toggle("week", on && showing && wide.matches && span !== "1");
    F.draw(on && showing); $("calGrid").hidden = F.on() && F.range() === "agenda" && !peek;
    if (!on || !showing || $("calGrid").hidden) { $("calGrid").replaceChildren(); return; }
    const days = C.daysShown(calDay || today, span), many = days.length > 1, open = jobs.filter(j => C.live(j) && F.wanted(j));
    $("calName").textContent = span === "month" ? C.monthName(calDay || today) : many ? C.dayName(days[0]) + " to " + C.dayName(days[days.length - 1]) : C.dayName(days[0]) + (days[0] === today ? " (today)" : "");

    const loose = C.plan(jobs, now).flatMap(s => s.jobs).filter(j => !j.start && C.live(j)), pick = open.find(j => j.id === placing);
    if (!pick) placing = "";
    $("trayName").textContent = `${F.on() ? "Tasks" : "Jobs"} without a ${F.on() ? "date" : "start time"} (${loose.length})`;
    $("tray").replaceChildren(...loose.map(j => el("button", { type: "button", onclick: () => { placing = j.id; tray(false); hideToast(); draw(); } }, j.text + (j.mins ? " · " + C.lengthName(j.mins) : ""))));
    $("placing").hidden = !pick; if (pick) $("placingText").textContent = `Tap a ${span === "month" ? "day" : "time"} for: ` + pick.text;

    if (span === "month") { month(days, today, open); return; }
    // 6 am to 11 pm, stretched if anything falls outside that.
    const blocks = days.map(d => C.dayBlocks(open, d)), wholes = days.map(d => C.eventsOn(open, d).filter(e => e.job.whole)), dues = days.map(d => open.filter(j => !j.start && j.by.slice(0, 10) === d));
    const marks = [...blocks.flat().flatMap(b => [b.from, b.to]), ...dues.flat().map(j => C.minutes(j.by))];
    first = Math.min(6, ...marks.map(m => Math.floor(m / 60))); const end = Math.max(23, ...marks.map(m => Math.ceil(m / 60)));
    const free = days.map(holiday); const y = m => (m / 60 - first) * HOUR + "px", tall = (end - first) * HOUR + "px", grid = $("calGrid");
    const tight = (grid.clientWidth - 46) / days.length < 95; grid.className = (pick ? "placing" : "") + (tight ? " tight" : ""); grid.style.gridTemplateColumns = `var(--times) repeat(${days.length}, minmax(0, 1fr))`;
    const times = el("div", { className: "times" }); times.style.height = tall;
    for (let h = first + 1; h < end; h++) { const t = el("span", {}, `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`); t.style.top = y(h * 60); times.append(t); }
    const cols = days.map((d, i) => {
      const col = el("div", { className: "calday" });
      // While placing a job, a tap anywhere sets its time, even on another job or a deadline (so this runs before their own taps).
      col.addEventListener("click", e => { if (!placing) return; e.stopPropagation(); const j = { id: placing }, t = when(col, e.clientY, 30); placing = ""; change(() => startAt(j, t), "Starts " + C.byName(t, new Date())); }, true);
      col.dataset.day = d; col.style.height = tall;
      for (const j of dues[i]) { const b = el("button", { type: "button", className: "due", onclick: () => show(j) }, `${j.text}: due by ${C.clock(+j.by.slice(11, 13), +j.by.slice(14))}`); b.style.top = y(C.minutes(j.by)); col.append(b); }
      for (const b of blocks[i]) col.append(block(b, y));
      if (d === today) { const n = el("div", { className: "nowline" }); n.style.top = y(now.getHours() * 60 + now.getMinutes()); col.append(n); }
      return col;
    });
    grid.replaceChildren(...(many ? [el("span"), ...days.map(d => el("div", { className: "calhead" + (d === today ? " today" : "") }, tight ? C.dayName(d).replace(/ \w+$/, "") : C.dayName(d)))] : []),
      ...(wholes.some(w => w.length) || free.some(Boolean) ? [el("span"), ...wholes.map((w, i) => el("div", { className: "allday" }, ...(free[i] ? [free[i]] : []), ...w.map(e => { const b = el("button", { type: "button", onclick: () => show(e.job, e.day) }, e.job.text); b.style.borderLeftColor = F.colour(e.job); b.style.setProperty("--who", F.colour(e.job) || "transparent"); return b; })))] : []), times, ...cols);
  }
  // A month: each day lists its first few jobs. Tapping a day opens it, still holding any job you're placing.
  function month(days, today, open) {
    const MOST = 3, grid = $("calGrid"), shown = (calDay || today).slice(0, 7);
    grid.className = "month"; grid.style.gridTemplateColumns = "repeat(7, minmax(0, 1fr))";
    if (F.on() && !placing) { F.month(grid, days, today, open, shown); return; }
    grid.replaceChildren(...days.slice(0, 7).map(d => el("div", { className: "calhead" }, C.dayName(d).slice(0, 3))), ...days.map(d => {
      const time = j => j.start || j.by, list = [...C.eventsOn(open, d).map(e => e.job), ...open.filter(j => !j.start && j.by.slice(0, 10) === d)].map((j, i) => [j, i]).sort(([a, x], [b, y]) => (a.start && b.start ? 0 : time(a).slice(11).localeCompare(time(b).slice(11))) || x - y).map(x => x[0]);
      const cell = el("button", { type: "button", className: "monthday" + (d === today ? " today" : "") + (d.slice(0, 7) === shown ? "" : " other"), onclick: () => { calDay = d; peek = true; draw(); scrollTo(0, 0); } },
        el("span", { className: "num" }, String(+d.slice(8))), ...[holiday(d)].filter(Boolean), ...list.slice(0, list.length > MOST ? MOST - 1 : MOST).map(j => { const x = el("span", { className: "item" + (j.start ? "" : " deadline") + (j.kind === "must" ? " must" : "") }, j.text); if (j.start) x.style.borderLeftColor = F.colour(j); return x; }),
        list.length > MOST ? el("span", { className: "more" }, `+${list.length - MOST + 1} more`) : null);
      cell.setAttribute("aria-label", `${C.dayName(d)}, ${list.length} ${list.length === 1 ? "job" : "jobs"}${holiday(d) ? ", " + holiday(d).textContent : ""}`); return cell;
    }));
  }
  // The time at a height in a day's column, to the nearest step at or above it.
  const when = (col, y, step) => C.at(col.dataset.day, Math.floor(((y - col.getBoundingClientRect().top) / HOUR + first) * 60 / step + 1e-6) * step);
  function block(b, y) {
    const j = b.job, w = C.warning(j, new Date()), time = C.clock(+j.start.slice(11, 13), +j.start.slice(14));
    const words = el("button", { type: "button", className: "words", onclick: () => show(j, b.day) }, j.text, el("span", { className: "quiet" }, ` ${time}${j.mins ? ", " + C.lengthName(j.mins) : ""}`), w ? el("span", { className: "warn" }, " " + w) : null);
    const grip = el("button", { type: "button", className: "grip" }, "≡"); grip.setAttribute("aria-label", "Move: " + j.text);
    const box = el("div", { className: "block" + (j.kind === "must" ? " must" : "") }, words, j.rep || b.k ? null : grip); box.dataset.id = j.id; box.style.borderLeftColor = F.colour(j); box.style.setProperty("--who", F.colour(j) || "transparent");   // a repeating one is moved by opening it
    box.style.top = y(b.from); box.style.height = (b.to - b.from) / 60 * HOUR - 2 + "px"; box.style.left = b.lane / b.lanes * 100 + "%"; box.style.width = 100 / b.lanes + "%";
    // Drag ≡ up, down or to another day; or press the arrow keys on it.
    let from = 0, to = "";
    grip.onpointerdown = e => { if (placing) return; e.preventDefault(); grip.setPointerCapture(e.pointerId); dragging = true; to = ""; from = e.clientY - box.getBoundingClientRect().top; box.classList.add("moving"); };
    grip.onpointermove = e => { if (!dragging) return;
      const cols = [...document.querySelectorAll(".calday")], col = cols.find(c => { const r = c.getBoundingClientRect(); return e.clientX >= r.left && e.clientX < r.right; }) || box.parentNode;
      to = when(col, e.clientY - from + SNAP / 120 * HOUR, SNAP);
      if (C.minutes(to) < first * 60) to = C.at(col.dataset.day, first * 60);
      if (col !== box.parentNode) { col.append(box); if (!grip.hasPointerCapture(e.pointerId)) grip.setPointerCapture(e.pointerId); }
      box.style.top = y(C.minutes(to)); words.querySelector(".quiet").textContent = " " + C.clock(+to.slice(11, 13), +to.slice(14)); };
    grip.onpointerup = () => { if (!dragging) return; dragging = false; if (to && to !== j.start) change(() => startAt(j, to), "Moved"); else draw(); };
    grip.onpointercancel = () => { dragging = false; draw(); };
    grip.onkeydown = e => { const m = { ArrowUp: -SNAP, ArrowDown: SNAP }[e.key]; if (!m) return; e.preventDefault();
      change(() => startAt(j, C.at(j.start.slice(0, 10), C.minutes(j.start) + m)), "Moved"); const g = document.querySelector(`.block[data-id="${j.id}"] .grip`); if (g) g.focus(); };
    return box;
  }
  function tray(open) { $("tray").hidden = !open; $("trayBtn").setAttribute("aria-expanded", String(open)); }
  $("trayBtn").onclick = () => tray($("tray").hidden);
  $("placeCancel").onclick = () => { placing = ""; draw(); };
  const turn = n => { calDay = C.turned(calDay || C.ymd(new Date()), range(), n); draw(); };
  $("calRange").onchange = e => { peek = false; write(RANGE, e.target.value); draw(); };
  $("calUp").onclick = () => { peek = false; draw(); };
  // Swipe sideways (or drag with a mouse) to turn; also a trackpad swipe or the arrow keys. A swipe never counts as a tap.
  let swipe = null, swiped = false, wheel = 0, rest = 0;
  const grid = $("calGrid");
  grid.addEventListener("pointerdown", e => { swiped = false; swipe = dragging || !e.isPrimary || e.button ? null : { x: e.clientX, y: e.clientY }; });
  addEventListener("pointerup", e => { if (!swipe) return; const x = e.clientX - swipe.x, y = e.clientY - swipe.y; swipe = null; if (Math.abs(x) >= 50 && Math.abs(x) > 1.5 * Math.abs(y)) { swiped = true; turn(x < 0 ? 1 : -1); } });
  addEventListener("pointercancel", () => { swipe = null; });
  grid.addEventListener("click", e => { if (swiped) { swiped = false; e.stopPropagation(); } }, true);
  grid.addEventListener("wheel", e => { if (Math.abs(e.deltaX) <= Math.abs(e.deltaY)) return; e.preventDefault(); clearTimeout(rest); rest = setTimeout(() => { wheel = 0; }, 200);
    if (wheel === null) return; wheel += e.deltaX; if (Math.abs(wheel) >= 60) { turn(Math.sign(wheel)); wheel = null; } }, { passive: false });   // null: this swipe has turned already
  addEventListener("keydown", e => { const n = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!n || e.ctrlKey || e.altKey || e.metaKey || e.shiftKey || !grid.offsetParent || document.querySelector("dialog[open]") || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return; e.preventDefault(); turn(n); });
  for (const m of [wide, matchMedia("(min-width: 600px)")]) m.addEventListener("change", () => draw());

  // The Add box. What's typed is kept until it's added, even if Chrome closes the page.
  $("box").value = read(DRAFT) || "";
  $("box").oninput = () => { write(DRAFT, $("box").value); addName(); };
  // The Add button at the top adds what's typed, once there is something; otherwise it just opens this page.
  const adding = () => !$("dump").hidden && !!$("box").value.trim();
  function addName() { $("addBtn").textContent = adding() ? "Add to list" : F.on() ? "Add tasks" : "New activity"; }
  function addJobs() { S.stop(); const list = C.split($("box").value), now = Date.now(); if (list.length) {
      const p = C.endPos(jobs), x = extras(), fresh = list.map((t, i) => Object.assign(C.job(t, now, p + i), x)); let said = C.sorted(x) ? "Added to list" : "";
      if (auto() && x.kind !== "hold") {   // each new job gets its own gap
        const { starts, missed } = C.autoSchedule([...jobs, ...fresh], new Date(), fresh.map(j => j.id));
        for (const j of fresh) if (starts.has(j.id)) Object.assign(j, { start: starts.get(j.id), slot: null });
        said = [starts.size === 1 ? "Scheduled " + C.byName([...starts.values()][0], new Date()) : starts.size ? `Scheduled ${starts.size}` : "", missed.length ? (fresh.length === 1 ? "No gap found that fits" : `${missed.length} didn't fit`) : ""].filter(Boolean).join(", ");
      }
      change(() => { jobs.push(...fresh); }, said); if (!$("alert").hidden) return; $("box").value = ""; write(DRAFT, ""); clearExtras(); addName(); } $("box").focus(); }
  $("box").onkeydown = e => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) { e.preventDefault(); addJobs(); } };
  // Priority, duration and times to put on what's being added. They go back to blank after each Add.
  const time = id => C.isBy($(id).value) ? $(id).value : "";
  const extras = () => ({ kind: $("aKind").value, mins: F.addMins() ?? +$("aMins").value, start: time("aStart"), by: time("aBy"), slot: time("aStart") || !$("aSlot").value ? null : JSON.parse($("aSlot").value) });
  const auto = () => $("aAuto").getAttribute("aria-pressed") === "true", setAuto = on => $("aAuto").setAttribute("aria-pressed", String(on));
  $("aAuto").onclick = () => { setAuto(!auto()); if (auto()) $("aStart").value = ""; showExtras(); };   // it chooses the start
  function showExtras() {
    F.addTimes();
    const now = new Date(), x = extras(), said = [x.kind && $("aKind").selectedOptions[0].text, x.mins && C.lengthName(x.mins), x.slot && C.slotName(x.slot, now), auto() && "auto schedule", x.start && "start " + C.byName(x.start, now), x.by && "due by " + C.byName(x.by, now)].filter(Boolean);
    $("aMoreText").textContent = "Priority, duration and time" + (said.length ? ": " + said.join(", ") : "…");
  }
  // The rough times move on with the clock. Only rebuilt when they differ, so an open list isn't closed.
  function roughTimes() {
    const now = new Date(), box = $("aSlot"), was = box.value, list = C.slots(now).map(s => [JSON.stringify(s), C.slotName(s, now)]);
    if (was && !list.some(([v]) => v === was)) list.unshift([was, C.slotName(JSON.parse(was), now)]);
    const next = [["", "Not decided"], ...list];
    if (JSON.stringify(next) !== JSON.stringify([...box.options].map(o => [o.value, o.text]))) { box.replaceChildren(...next.map(([v, t]) => el("option", { value: v }, t))); box.value = was; }
    showExtras();
  }
  function clearExtras() { for (const id of ["aKind", "aSlot", "aStart", "aBy"]) $(id).value = ""; $("aMins").value = usual(); setAuto(false); showExtras(); }
  function more(open) { $("aMore").hidden = !open; $("aMoreBtn").setAttribute("aria-expanded", String(open)); }
  // How long a new job takes unless you say otherwise: half an hour until it's changed in Settings.
  const usual = () => C.LENGTHS.map(String).includes(read(MINS)) ? read(MINS) : "30";
  for (const id of ["aMins", "setMins"]) { $(id).replaceChildren(...C.LENGTHS.map(m => el("option", { value: m }, m ? C.lengthName(m) : "No duration"))); $(id).value = usual(); }
  $("setMins").onchange = e => { const was = usual(); write(MINS, e.target.value); if ($("aMins").value === was) $("aMins").value = usual(); showExtras(); };
  for (const id of ["aKind", "aMins", "aSlot", "aStart", "aBy"]) $(id).onchange = () => { if (id === "aStart" && time(id)) { $("aSlot").value = ""; setAuto(false); } if (id === "aSlot" && $(id).value) $("aStart").value = ""; showExtras(); };
  for (const id of ["aStart", "aBy"]) $(id + "Clear").onclick = () => { $(id).value = ""; showExtras(); };
  // Tapping an empty Start fills in the next half hour, ready to change. Not before, or every job added would get a start.
  for (const id of ["aStart", "jStart"]) $(id).onclick = e => { const b = e.target; if (b.value || b.validity.badInput) return; b.value = C.nextHalf(new Date()); b.onchange({ target: b }); };
  $("aMoreBtn").onclick = () => { const open = $("aMore").hidden; more(open); write(MORE, open ? "open" : ""); };
  more(read(MORE) === "open"); roughTimes(); setInterval(roughTimes, 60e3); document.addEventListener("visibilitychange", roughTimes);
  // Speaking: each stretch of talk lands in the box as its own line, to fix or delete before tapping Add to list.
  const S = window.OrganizerSpeak, say = t => { $("hearing").textContent = t; $("hearing").hidden = !t; };
  const LISTENING = () => "Listening. Say one " + (F.on() ? "task" : "job") + ", pause, then the next. Chrome sends the sound to Google to turn it into words.";
  const mic = on => { const b = $("speak"); b.classList.toggle("on", on); b.title = on ? "Stop" : "Speak"; b.setAttribute("aria-label", b.title); };
  mic(false); $("speak").hidden = !S.can;
  $("speak").onclick = () => S.on ? S.stop() : S.start();
  S.onstate = (on, message) => { mic(on); say(on ? LISTENING() : message); };
  S.onhearing = t => { if (S.on) say(t ? "Hearing: " + t : LISTENING()); };
  S.online = t => { const v = $("box").value.replace(/\s+$/, ""); $("box").value = (v ? v + "\n" : "") + t + "\n"; write(DRAFT, $("box").value); addName(); $("box").scrollTop = $("box").scrollHeight; };
  for (const b of document.querySelectorAll("nav button")) b.onclick = () => { if (b.id === "addBtn" && adding()) { addJobs(); return; } S.stop(); write(VIEW, b.dataset.view); if (b.dataset.sched) write(SCHED, b.dataset.sched); placing = ""; peek = false; calDay = ""; draw(); scrollTo(0, 0); };
  $("showDone").onchange = draw;
  for (const r of document.getElementsByName("size")) { r.checked = r.value === (read(SIZE) === "compact" ? "compact" : "standard"); r.onchange = () => { write(SIZE, r.value); draw(); }; }
  $("setHols").value = hols(); $("setHols").onchange = e => { write(HOLS, e.target.value); draw(); };
  $("setStyle").value = window.OrganizerStyle.get(); $("setStyle").onchange = e => { window.OrganizerStyle.set(e.target.value); draw(); };   // applied at once (style.js)
  // The same list open in another tab: take its changes. Coming back later: redraw, as "tonight" may have moved on.
  addEventListener("storage", e => { if (e.key === PEOPLE) { people = loadPeople(); draw(); } if (e.key === KEY) { jobs = load(); dels = loadDels(); hideToast(); draw(); if (openId) fill(); } });
  document.addEventListener("visibilitychange", () => { if (document.hidden) S.stop("Stopped listening when you left the page."); else draw(); });
  setInterval(draw, 60e3);

  // Google Drive sync (sync.js does the work; this is what you see of it).
  const Sync = window.OrganizerSync; let state = "";
  Sync.get = () => ({ jobs, dels, people });
  Sync.apply = d => { if (C.sameDoc(d, { jobs, dels, people })) return; jobs = d.jobs; dels = d.dels; people = d.people; write(PEOPLE, JSON.stringify(people)); save(); if (openId && !current()) $("job").close(); draw(); };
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
    if (!openId && !document.querySelector("dialog[open]") && !$("box").value.trim() && Sync.auto()) return;
    Sync.run();
  });
  setInterval(() => { if (!document.hidden && state === "ok") Sync.run(); }, 60e3);
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});   // ask Chrome not to clear the list when space is short
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("../sw.js", { scope: "../" }).catch(() => {});   // the site's own, so updates load fresh
  F.start({ jobs: () => jobs, people: () => people.list, family: () => people, setPeople, change, edit, draw, holiday, hint: hideToast,
    add: j => { j.pos = C.endPos(jobs); jobs.push(j); }, remove: id => { jobs = jobs.filter(j => j.id !== id); }, usual: () => +usual(), extras: showExtras, day: () => calDay || C.ymd(new Date()), go: d => { calDay = d; peek = false; draw(); } });
  draw();
  const back = Sync.finish();
  if (back && back !== "ok") Sync.onstate(Sync.cfg.on ? "signin" : "off", back);
  else if (Sync.auto()) Sync.onstate("busy", ""); else Sync.run();
  if (back && back !== "ok") $("syncText").textContent = back;
})();
