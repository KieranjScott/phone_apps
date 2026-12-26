// The Family calendar page style's screens: Home, the agenda, and viewing and changing an event. Its look is in family.css.
// Nothing here runs or shows in the other page styles. app.js still keeps the list, and every change goes through it.
(function () {
  "use strict";
  const C = window.OrganizerCore, TAB = "organizer.familyTab", HOME = "organizer.familyHome", root = document.documentElement;
  const $ = id => document.getElementById(id), el = (tag, props, ...kids) => { const n = Object.assign(document.createElement(tag), props); n.append(...kids.filter(k => k != null)); return n; };
  const read = k => { try { return localStorage.getItem(k); } catch (e) { return null; } }, write = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  const COLOURS = [["Orange", "#e8622a"], ["Teal", "#2fa4bb"], ["Purple", "#9b56b3"], ["Yellow", "#f2c14b"], ["Lime", "#a3d45c"], ["Blue", "#3b6fd4"], ["Navy", "#0b3563"], ["Apricot", "#f99a3e"], ["Plum", "#87114f"], ["Cerulean", "#0d7cb8"]];
  const colourName = c => (COLOURS.find(x => x[1] === c) || ["Other"])[0], everyone = () => app.family().all || COLOURS[4][1];
  // Line drawings made for this app.
  const DRAW = { clock: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3.5 2", repeat: "M5 9h11l-3-3M19 15H8l3 3", who: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6M3 19c0-6 12-6 12 0M16 5.5a3 3 0 0 1 0 5.5M18 14c2 .7 3 2.300 3 5", place: "M12 21c5-6 7-8.500 7-11.500a7 7 0 0 0-14 0C5 12.500 7 15 12 21M12 7.500v4M10 9.500h4", bell: "M6 16V11a6 6 0 0 1 12 0v5l1.500 2h-15zM10.500 21h3", note: "M5 4h14v16H5zM8.500 9h7M8.500 13h4", more: "M5 7h14M5 12h14M5 17h14M9 5v4M15 10v4M8 15v4",
    home: "M4 11.500 12 5l8 6.500M6.500 10v9.500h11V10", cal: "M4 6h16v14H4zM4 10.500h16M8.500 3.500v4M15.500 3.500v4", list: "M9 7h11M9 12h11M9 17h11M4 7h1M4 12h1M4 17h1", add: "M12 5v14M5 12h14", edit: "M4 20l.9-4.300L15.500 5.200l3.300 3.300L8.200 19.100zM16.700 4l1.300-1.300a1 1 0 0 1 1.400 0l1.900 1.900a1 1 0 0 1 0 1.400L20 7.300z", bin: "M6 8h12v11.500a1.500 1.500 0 0 1-1.500 1.500h-9A1.500 1.500 0 0 1 6 19.500zM5 4.500h4.500L10.500 3h3l1 1.500H19V6.500H5z", back: "M21 12H4M11 4.500 3.500 12l7.500 7.500", shut: "M6 6l12 12M18 6 6 18", copy: "M9 8h11v12H9zM15 8V4H4v12h5", mail: "M3 5.500h18v13H3zM3.500 6.500l8.500 6.500 8.500-6.500", keys: "M3 6.500h18v11H3zM6.500 10h.01M10 10h.01M13.500 10h.01M17 10h.01M8 14h8", menu: "M4 6.500h16M4 12h16M4 17.500h16", today: "M4 6h16v14H4zM4 10h16M8.500 3.500v4M15.500 3.500v4M12 13v4M10 15h4" };
  const icon = n => { const s = document.createElementNS("http://www.w3.org/2000/svg", "svg"), p = document.createElementNS(s.namespaceURI, "path"); s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("class", "ico" + (n === "edit" || n === "bin" ? " solid" : "")); s.setAttribute("aria-hidden", "true"); p.setAttribute("d", DRAW[n]); s.append(p); return s; };
  const tool = (n, label, onclick, id) => { const b = el("button", { type: "button", className: "tool", title: label, onclick, id: id || "" }, icon(n)); b.setAttribute("aria-label", label); return b; };
  const on = () => root.dataset.look === "family";
  let app, away = 30, only = null, home;   // away: days of agenda on show; only: the one person on show
  const tab = () => { const t = read(TAB); return C.RANGES.includes(t) ? t : "agenda"; };

  const people = j => app.people().filter(p => j.who.includes(p.id));   // none left = everyone
  const colour = j => people(j).length ? people(j)[0].colour : on() ? everyone() : "";
  const KINDS = { must: "Must be done", nice: "Nice to get done", low: "Low priority", hold: "On hold" };
  const word = j => j.start ? "event" : "task";   // what it's called follows from the same rule
  const todo = jobs => jobs.filter(j => !j.start);   // the one rule: a date puts it on the calendar, no date puts it in To do
  const wanted = j => !on() || !only || !people(j).length || j.who.includes(only);
  const dot = c => { const d = el("span", { className: "dot" }); d.style.background = c; return d; };
  const names = j => people(j).length ? people(j).map(p => el("span", { className: "who" }, dot(p.colour), p.name)) : [el("span", { className: "who" }, dot(everyone()), "All")];
  const clock = m => `${Math.floor(m / 60) % 12 || 12}:${String(m % 60).padStart(2, "0")} ${m % 1440 < 720 ? "a" : "p"}`;
  const long = (d, o) => C.day(d).toLocaleDateString("en-NZ", o);
  const ends = j => C.minutes(j.start) + j.mins;
  // The times to show for one of an event's days: [start, end]
  const times = e => { const j = e.job, n = C.runsOn(j), m = ends(j); return j.whole || (e.k && e.k < n) ? ["All Day", ""] : [e.k ? "" : clock(C.minutes(j.start)), e.k === n && j.mins ? (e.k ? "to " : "") + clock(m % 1440) : ""]; };

  /* Home and the agenda */
  function drawHome(jobs) {
    const today = C.ymd(new Date()), day = (d, name) => { const list = C.eventsOn(jobs, d).filter(e => wanted(e.job)); return [el("h3", {}, name), app.holiday(d), ...(list.length ? list.map(e => el("button", { type: "button", className: "up", onclick: () => view(e.job, e.day) },
      el("span", { className: "t" }, times(e)[0] || times(e)[1]), el("span", { className: "dots" }, ...(people(e.job).length ? people(e.job).map(p => dot(p.colour)) : [dot(everyone())])), el("span", { className: "n" }, e.job.text))) : [el("p", { className: "quiet" }, "Nothing on")])]; };
    const list = C.plan(todo(jobs), new Date()).flatMap(s => s.key === "~~hold" ? [] : s.jobs), MOST = 6;
    const card = (ic, name, go, ...kids) => el("section", { className: "card" }, el("button", { type: "button", className: "cardhead", onclick: go }, el("span", { className: "round" }, icon(ic)), name), ...kids);
    $("famHome").replaceChildren(card("cal", "Upcoming events", () => nav("calendar"), ...day(today, "Today"), ...day(C.plus(today, 1), "Tomorrow")),
      card("list", "To do", () => nav("list"), ...(list.length ? list.slice(0, MOST).map(j => el("button", { type: "button", className: "up", onclick: () => view(j) }, el("span", { className: "n" }, j.text))) : [el("p", { className: "quiet" }, "All done")]), list.length > MOST ? el("p", { className: "quiet" }, `and ${list.length - MOST} more`) : null));
  }
  const nav = s => document.querySelector(`nav [data-sched="${s}"]`).click();
  function agenda(jobs) {
    const today = C.ymd(new Date()), from = app.day(), out = [], shown = jobs.filter(wanted);
    out.push(el("button", { type: "button", className: "older", onclick: () => app.go(C.plus(from, -7)) }, "Show the week before"));
    for (let i = 0; i < away; i++) {
      const d = C.plus(from, i), list = onDay(shown, d), year = d.slice(0, 4) !== today.slice(0, 4);
      const b = el("button", { type: "button", className: "dayhead", onclick: () => edit(null, d) }, el("span", { className: "t" }, long(d, { weekday: "short" }).toUpperCase()), el("span", {}, long(d, { day: "numeric", month: "long", ...(year ? { year: "numeric" } : {}) }), d === today ? el("b", {}, " (Today)") : d === C.plus(today, 1) ? " (Tomorrow)" : "")); b.setAttribute("aria-label", "New event on " + C.dayName(d));
      out.push(el("section", { className: "day" + (d === today ? " today" : "") }, b, app.holiday(d), ...list.map(evRow)));
    }
    out.push(el("button", { type: "button", className: "older", onclick: () => { away += 30; app.draw(); } }, "Show more days")); $("famAgenda").replaceChildren(...out);
  }
  // A month: up to four events a day, with dots for who they're for. Tapping a day slides up its list.
  const onDay = (jobs, d) => [...C.eventsOn(jobs, d), ...jobs.filter(j => C.live(j) && !j.start && j.by.slice(0, 10) === d).map(job => ({ job, day: "", k: 0 }))];
  function month(grid, days, today, jobs, shown) {
    const MOST = 4, mini = j => { const p = people(j); return p.length ? [...p.slice(0, 2).map(x => dot(x.colour)), p.length > 2 ? "+" : null] : [dot(everyone())]; };
    grid.replaceChildren(...days.slice(0, 7).map(d => el("div", { className: "calhead" }, long(d, { weekday: "short" }))), ...days.map(d => {
      const list = onDay(jobs, d), b = el("button", { type: "button", className: "monthday" + (d === today ? " today" : "") + (d.slice(0, 7) === shown ? "" : " other"), onclick: () => daySheet(d) }, el("span", { className: "num" }, String(+d.slice(8))), app.holiday(d),
        ...list.slice(0, MOST).map(e => el("span", { className: "item" + (e.day ? "" : " deadline") }, ...mini(e.job), " " + e.job.text)), list.length > MOST ? el("span", { className: "more" }, el("i"), el("i"), el("i")) : null);
      b.setAttribute("aria-label", `${C.dayName(d)}, ${list.length} ${list.length === 1 ? "event" : "events"}${app.holiday(d) ? ", " + app.holiday(d).textContent : ""}`); return b;
    }));
  }
  let sheet = null;   // the open day list, filled again after each change
  function daySheet(d) {
    const box = popup("sheet"), fill = () => { const list = onDay(app.jobs().filter(wanted), d);
      box.replaceChildren(el("div", { className: "sheethead" }, el("h2", {}, long(d, { weekday: "long", day: "numeric", month: "long" })), tool("shut", "Close", () => box.close())), el("div", { className: "body" }, app.holiday(d), ...(list.length ? list.map(e => evRow(e)) : [el("p", { className: "quiet" }, "Nothing on")])),
        el("button", { type: "button", className: "addto", onclick: () => edit(null, d) }, icon("add"), "Add event")); };
    fill(); sheet = fill; box.onclose = () => { sheet = null; box.remove(); }; box.onclick = e => { if (e.target === box && e.clientY < box.getBoundingClientRect().top) box.close(); };
  }
  const evRow = e => { const [a, z] = e.day ? times(e) : ["Due by", clock(C.minutes(e.job.by))]; return el("button", { type: "button", className: "ev", onclick: () => view(e.job, e.day) }, el("span", { className: "t" }, el("b", {}, a), z ? el("span", {}, z) : null), el("span", { className: "n" }, el("b", {}, e.job.text), el("span", { className: "whos" }, ...names(e.job)))); };
  function draw(calendar) {
    const yes = on(), t = tab(), at = yes && home; if (!app) return;
    addTimes(); root.classList.toggle("fam-home", at); root.classList.toggle("fam-cal", yes && calendar && !at); root.classList.toggle("fam-agenda", yes && t === "agenda"); root.classList.toggle("fam-day", yes && t === "1");
    $("famHome").hidden = !at; $("famTabs").hidden = $("famAdd").hidden = !(yes && calendar && !at); $("famAgenda").hidden = !(yes && calendar && t === "agenda" && !at); $("famPeople").hidden = !yes; $("famGo").hidden = $("famTitle").hidden = $("famMenu").hidden = $("famHomeBtn").hidden = !yes;
    document.querySelector(".topbar h1").hidden = yes; $("helpBox").classList.toggle("famhelp", yes); $("viewWord").textContent = yes ? "task" : "job"; if (!yes) return;
    if (at) for (const b of document.querySelectorAll("nav button")) b.removeAttribute("aria-current");
    if (at) $("famHomeBtn").setAttribute("aria-current", "page"); else $("famHomeBtn").removeAttribute("aria-current");
    const cal = calendar && !at; $("famTitle").disabled = !cal; $("famTitle").textContent = at ? "Home" : !cal ? "Organizer" : long(app.day(), { month: "long" }) + " ▾";
    $("famToday").hidden = $("famWho").hidden = !cal; $("famWho").classList.toggle("lit", !!only);
    for (const b of $("famTabs").children) b.setAttribute("aria-pressed", String(b.value === t));
    if (at) drawHome(app.jobs()); if (cal && t === "agenda") agenda(app.jobs()); else $("famAgenda").replaceChildren(); drawPeople(); if (sheet) sheet(); 
    const p = app.people().find(o => o.id === only); $("famFilter").hidden = !(cal && p); if (p) $("famFilter").replaceChildren(dot(p.colour), el("span", {}, "Showing " + p.name), tool("shut", "Show everyone", () => { only = null; app.draw(); }));
  }

  /* Pop-ups. Each returns nothing; the answer goes to a function. */
  function popup(cls, ...kids) { const d = el("dialog", { className: "fam pop " + (cls || "") }, ...kids); d.onclose = () => d.remove(); document.body.append(d); d.showModal(); return d; }
  function ask(text, choices) { const d = popup("ask", el("p", {}, text), el("div", { className: "acts" }, ...choices.map(([name, fn]) => el("button", { type: "button", className: "act", onclick: () => { d.close(); if (fn) fn(); } }, name)))); }
  const ticks = (list, chosen, fn) => el("div", { className: "ticks" }, ...list.map(([v, name, c]) => { const t = el("input", { type: "checkbox", checked: chosen(v), onchange: () => fn(v, t.checked) }); return el("label", {}, c ? dot(c) : null, el("span", {}, name), t); }));
  function whoBox(chosen, done, one) {   // one: choosing whose events to show, so just one
    const d = popup(), fill = () => { const list = app.people(); d.replaceChildren(...[ticks([["", "All", everyone()], ...list.map(p => [p.id, p.name, p.colour])], v => v ? chosen.includes(v) : !chosen.length, (v, yes) => { chosen = !v ? [] : one ? (yes ? [v] : []) : yes ? [...chosen, v] : chosen.filter(x => x !== v); fill(); }),
      list.length ? null : el("p", { className: "quiet" }, "Add your family in Settings, from the ☰ menu."), el("div", { className: "acts" }, el("button", { type: "button", className: "act", onclick: () => { d.close(); done(chosen); } }, "Done"))].filter(Boolean)); }; fill();
  }
  // The parts of the sentence each open their own list. Changing the 4th, the Sunday, the date or the month moves the first day to fit.
  function repeatBox(rep, base, done) {
    let r = rep && Object.assign({}, rep), s = base, part = "u"; const d = popup("tall"), week = [1, 2, 3, 4, 5, 6, 0].map(x => [x, long(C.plus("2026-12-27", x), { weekday: "long" })]), upto = (n, f) => Array.from({ length: n }, (_, i) => [i + 1, f(i + 1)]);
    const LISTS = { n: () => upto(30, n => C.every({ n })), u: () => C.UNITS.map(u => [u, C.unitName(u, s, r.last)]), nth: () => [...upto(4, C.th), ["last", "last"]], wd: () => week, date: () => upto(31, C.th), mon: () => upto(12, n => C.LONG[n - 1]) };
    const choose = v => { if (part === "n") r.n = v; else if (part === "u") Object.assign(r, { u: v, days: [], last: v.endsWith("n") && C.repNow(r, s).nth === "last" }); else { s = C.repStart(base, r, s, { [part]: v }); if (part === "nth") r.last = v === "last"; } fill(); };
    function fill() {
      const sw = el("input", { type: "checkbox", className: "switch", checked: !!r, onchange: () => { r = r ? null : { n: 1, u: "week", days: [], to: "", last: false }; s = base; part = "u"; fill(); } }), acts = el("div", { className: "acts" }, el("button", { type: "button", className: "act", onclick: () => { d.close(); done(r, r ? s : base); } }, "Done"));
      const top = el("label", { className: "swrow" }, el("b", {}, "Repeats"), sw); if (!r) { d.replaceChildren(top, acts); return; }
      const link = ([p, name]) => { const b = el("button", { type: "button", className: "part", onclick: () => { part = p; fill(); } }, name); b.setAttribute("aria-pressed", String(p === part)); return b; };
      const now = part === "n" ? r.n : part === "u" ? r.u : C.repNow(r, s)[part], on = r.days.length ? r.days : [C.day(s).getDay()];
      const list = part === "days" ? ticks(week, x => on.includes(x), (x, yes) => { const next = yes ? [...on, x] : on.filter(y => y !== x); r.days = next.length ? next.sort() : on; fill(); })
        : el("div", { className: "picks" }, ...LISTS[part]().map(([v, name]) => { const b = el("button", { type: "button", onclick: () => choose(v) }, name); b.setAttribute("aria-pressed", String(v === now)); return b; }));
      const to = el("input", { type: "date", value: r.to, min: s, onchange: () => { r.to = C.isDay(to.value) ? to.value : ""; } }); to.setAttribute("aria-label", "Last day");
      d.replaceChildren(top, el("p", { className: "sentence" }, ...C.repParts(r, s).map(p => typeof p === "string" ? p : link(p))), el("div", { className: "body" }, list), s !== base ? el("p", { className: "quiet" }, "First one: " + long(s, { weekday: "short", day: "numeric", month: "short", year: "numeric" })) : "", el("label", { className: "until" }, "Until (if it ends)", to), acts);
      const at = d.querySelector(".picks [aria-pressed=true]"); if (at) at.scrollIntoView({ block: "nearest" });
    } fill();
  }
  // Our own clock, as Chrome's has four buttons that run off the screen at a large text size. Tap or drag round the face:
  // the hour, then the minutes (a tap goes to the nearest 5, dragging to any minute); or type it with the keyboard button.
  function clockBox(t, title, done) {
    let h = +t.slice(0, 2), m = +t.slice(3), part = "h", typing = false; const d = popup("clock"), two = n => String(n).padStart(2, "0"), finish = () => { d.close(); done(two(h) + ":" + two(m)); };
    d.setAttribute("aria-label", title);
    function fill() {
      const big = (p, text, name) => { const b = el("button", { type: "button", onclick: () => { part = p; typing = false; fill(); } }, text); b.setAttribute("aria-pressed", String(p === part && !typing)); b.setAttribute("aria-label", name + " " + text); return b; };
      const half = (pm, name) => { const b = el("button", { type: "button", onclick: () => { h = h % 12 + (pm ? 12 : 0); fill(); } }, name); b.setAttribute("aria-pressed", String(h >= 12 === pm)); return b; };
      const box = (value, name, low, high, set) => { const i = el("input", { inputMode: "numeric", maxLength: 2, value, onfocus: () => i.select(), oninput: () => { const v = +i.value; if (/^\d+$/.test(i.value) && v >= low && v <= high) set(v); }, onkeydown: e => { if (e.key === "Enter") finish(); } }); i.setAttribute("aria-label", name); return i; };
      const pad = typing && el("div", { className: "typed" }, box(h % 12 || 12, "Hour", 1, 12, v => { h = v % 12 + (h >= 12 ? 12 : 0); }), ":", box(two(m), "Minutes", 0, 59, v => { m = v; }));
      const face = !typing && el("div", { className: "face" }), at = part === "h" ? (h % 12) / 12 : m / 60;
      if (face) {
        const hand = el("i", { className: "hand" }); hand.style.transform = `rotate(${at * 360}deg)`; face.append(hand);
        for (let i = 0; i < 12; i++) { const v = part === "h" ? i || 12 : i * 5, a = i / 6 * Math.PI, now = part === "h" ? i === h % 12 : v === m, n = el("button", { type: "button", className: now ? "now" : "", onclick: e => { if (e.detail) return; set(i / 12, false); up(); } }, part === "h" ? String(v) : two(v)); n.style.left = 50 + 40 * Math.sin(a) + "%"; n.style.top = 50 - 40 * Math.cos(a) + "%"; face.append(n); }
        const turn = e => { const r = face.getBoundingClientRect(); return (Math.atan2(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY) / (2 * Math.PI) + 1) % 1; };
        face.onpointerdown = e => { e.preventDefault(); down = { x: e.clientX, y: e.clientY, far: false, face }; set(turn(e), false); };
        d.onpointermove = e => { if (!down) return; if (Math.hypot(e.clientX - down.x, e.clientY - down.y) > 12) down.far = true; if (down.far) { const f = d.querySelector(".face"), r = f.getBoundingClientRect(); set((Math.atan2(e.clientX - r.left - r.width / 2, r.top + r.height / 2 - e.clientY) / (2 * Math.PI) + 1) % 1, true); } };
        d.onpointerup = () => { if (down) up(); }; d.onpointercancel = () => { down = null; };
      }
      const keys = el("button", { type: "button", className: "tool", onclick: () => { typing = !typing; fill(); const i = d.querySelector(".typed input"); if (i) i.focus(); } }, icon(typing ? "clock" : "keys")); keys.setAttribute("aria-label", typing ? "Use the clock" : "Type the time");
      d.replaceChildren(el("div", { className: "clocktop" }, el("div", { className: "digits" }, big("h", String(h % 12 || 12), "Hour"), ":", big("m", two(m), "Minutes")), el("div", { className: "halves" }, half(false, "AM"), half(true, "PM"))), pad || face,
        el("div", { className: "acts" }, keys, el("button", { type: "button", className: "act", onclick: () => d.close() }, "Cancel"), el("button", { type: "button", className: "act", onclick: finish }, "OK")));
    }
    let down = null; const up = () => { down = null; if (part === "h") { part = "m"; fill(); } };
    function set(turn, fine) { if (part === "h") h = Math.round(turn * 12) % 12 + (h >= 12 ? 12 : 0); else m = fine ? Math.round(turn * 60) % 60 : Math.round(turn * 12) % 12 * 5; fill(); }
    fill();
  }
  const ahead = m => m < 60 ? m + " minutes" : m < 1440 ? m / 60 + (m === 60 ? " hour" : " hours") : m / 1440 + (m === 1440 ? " day" : " days");
  function alertBox(list, done) {
    const d = popup("tall"), fill = () => d.replaceChildren(el("p", { className: "quiet" }, "Up to three. They're saved, but don't go off yet: that needs the Google Calendar connection, which isn't built."), el("div", { className: "body" }, ticks(C.ALERTS.map(m => [m, ahead(m)]), m => list.includes(m), (m, yes) => { list = yes ? [...list, m].slice(-3).sort((a, b) => a - b) : list.filter(x => x !== m); fill(); })),
      el("div", { className: "acts" }, el("button", { type: "button", className: "act", onclick: () => { list = []; fill(); } }, "Clear all"), el("button", { type: "button", className: "act", onclick: () => { d.close(); done(list); } }, "Done"))); fill();
  }

  /* One event: looking at it */
  const bar = (left, title, ...right) => el("div", { className: "bar" }, left, el("h2", {}, title), el("span", { className: "right" }, ...right));
  const line = (ic, ...kids) => el("div", { className: "line" }, icon(ic), el("div", {}, ...kids));
  function view(j, day) {
    j = app.jobs().find(x => x.id === j.id); if (!j) return; const s = j.start.slice(0, 10), d0 = day || s, d = el("dialog", { className: "fam page" }), close = () => d.close(); d.onclose = () => d.remove();
    const full = x => long(x, { weekday: "long", day: "numeric", month: "short" }), last = j.start && C.plus(d0, C.runsOn(j)), z = j.start ? ends(j) % 1440 : 0;
    const now = new Date(), when = !j.start ? [j.slot ? C.slotName(j.slot, now) : "No date yet"] : j.whole ? [full(d0) + (last > d0 ? " to " + full(last) : ""), "All day"] : [full(d0), clock(C.minutes(j.start)) + (j.mins ? " - " + clock(z) + (last > d0 ? ", " + full(last) : "") : "")];
    const KIND = KINDS;
    const which = (what, one, all) => j.rep ? ask(`${what} just this one, or all of them?`, [["Cancel"], ["Just this one", one], ["All of them", all]]) : all();
    d.append(bar(back(close), "View " + word(j), tool("edit", "Edit", () => which("Change", () => { close(); edit(j, d0, true); }, () => { close(); edit(j); })), tool("bin", "Delete", () => which("Delete", () => { close(); app.change(() => app.edit(j, { skip: [...j.skip, d0] }), "Deleted that one"); }, () => { close(); app.change(() => app.remove(j.id), "Deleted"); }))),
      el("p", { className: "name" }, j.text), line("clock", ...when.map(t => el("p", {}, t))), ...(j.rep ? [line("repeat", el("p", {}, C.repName(j.rep, s)))] : []), line("who", el("p", {}, ...names(j))), ...(j.where ? [line("place", el("p", {}, j.where))] : []),
      line("bell", el("p", {}, j.alerts.length ? j.alerts.map(ahead).join(", ") + " before (not switched on yet)" : "Off")), ...(j.note ? [line("note", el("p", {}, j.note))] : []), ...(j.kind || j.by ? [line("more", ...[KIND[j.kind], j.by && "Due by " + C.byName(j.by, now)].filter(Boolean).map(t => el("p", {}, t)))] : []),
      el("button", { type: "button", className: "line copy", onclick: () => { close(); edit(j, d0, false, true); } }, icon("copy"), el("span", {}, "Copy to a new " + word(j))));
    d.classList.add("view"); document.body.append(d); d.showModal();
  }
  const back = (fn, x) => { const b = el("button", { type: "button", className: "tool back", onclick: fn }, icon(x ? "shut" : "back")); b.setAttribute("aria-label", x ? "Cancel" : "Back"); return b; };

  /* One event: making or changing it. Nothing is kept until Save. apart: change just the one on this day, by making it its own event. */
  // copy: start a new one with the same details.
  function edit(j, day, apart, copy) {
    const now = new Date(), soon = C.nextHalf(now), today = C.ymd(now), isNew = !j || !!copy; app.hint();
    if (!j) { const d = day || today; j = Object.assign(C.job("", now, 0), { event: true, start: d + (d === today && soon.slice(0, 10) === d ? soon.slice(10) : "T08:00"), mins: app.usual() }); j = Object.assign(C.clean([Object.assign({}, j, { text: "x" })])[0], { text: "" }); }
    const was = j, x = JSON.parse(JSON.stringify(j)); if (apart) { x.start = day + x.start.slice(10); x.until = x.until ? C.plus(day, C.runsOn(j)) : ""; x.rep = null; x.skip = []; }
    if (copy) { x.skip = []; if (x.start) { x.start = day + x.start.slice(10); x.until = x.until ? C.plus(day, C.runsOn(j)) : ""; } }
    // When it starts and ends, as the two dates and times on show
    const w = {}, load = () => { const m = x.start ? C.minutes(x.start) + (x.whole ? app.usual() : x.mins) : 0, d = x.start.slice(0, 10); Object.assign(w, { d, t: x.whole ? "08:00" : x.start.slice(11), d2: !d ? "" : x.whole ? x.until || d : C.plus(d, Math.floor(m / 1440)), t2: x.whole ? C.at(d, 480 + Math.min(app.usual(), 900)).slice(11) : !d ? "" : C.at(d, 0).slice(0, 11) && two(Math.floor(m / 60) % 24) + ":" + two(m % 60) }); };
    const two = n => String(n).padStart(2, "0"), stamp = (d, t) => Date.parse(d + "T" + t + ":00Z") / 6e4, gap = () => stamp(w.d2, w.t2) - stamp(w.d, w.t); load();
    const d = el("dialog", { className: "fam page" }), first = () => JSON.stringify([x, w]), leave = () => first() === orig ? d.close() : ask(`Discard changes to this ${w.d ? "event" : "task"}?`, [["No"], ["Yes", () => d.close()]]);
    d.onclose = () => d.remove(); d.oncancel = e => { e.preventDefault(); leave(); };   // Android's back button too
    const text = el("textarea", { rows: 1, className: "name", placeholder: "Enter a description…", value: x.text, maxLength: 500, oninput: e => { x.text = e.target.value; grow(e.target); } }), grow = t => { t.style.height = "auto"; t.style.height = t.scrollHeight + "px"; }; text.setAttribute("aria-label", "Description");
    text.onkeydown = e => { if (e.key === "Enter") e.preventDefault(); };
    const say = el("p", { className: "warn", role: "alert", hidden: true }), body = el("div");
    const field = (type, key, label) => {
      if (type === "time") { const name = clock(C.minutes("x".repeat(11) + w[key])), b = el("button", { type: "button", className: "over time", onclick: () => clockBox(w[key], label, v => put(key, v)) }, name); b.setAttribute("aria-label", label + " " + name); return b; }
      const i = el("input", { type, value: w[key], onchange: () => { if (!i.value) { i.value = w[key]; return; } put(key, i.value); } }); i.setAttribute("aria-label", label); return el("span", { className: "over " + type }, el("span", {}, long(w[key], { weekday: "short", day: "numeric", month: "short", year: "numeric" })), i); };
    const put = (key, v) => { const g = key === "d" || key === "t" ? gap() : 0; w[key] = v;
      if (g) { const e = new Date((stamp(w.d, w.t) + g) * 6e4).toISOString(); w.d2 = e.slice(0, 10); w.t2 = e.slice(11, 16); } say.hidden = true; fill(); };
    const row = (ic, fn, ...kids) => el("button", { type: "button", className: "line", onclick: fn }, icon(ic), el("span", {}, ...kids));
    const write = (ic, key, name) => { const t = el("textarea", { rows: 1, placeholder: name, value: x[key], maxLength: 1000, oninput: () => { x[key] = t.value; grow(t); } }); t.setAttribute("aria-label", name); return el("div", { className: "line" }, icon(ic), t); };
    const place = write("place", "where", "Add location"), note = write("note", "note", "Add note");
    let more = false;   // always starts closed; anything set in there is named under it
    const set = () => [KINDS[x.kind], x.by ? "due by " + C.byName(x.by, now) : "", !w.d && x.slot ? C.slotName(x.slot, now) : ""].filter(Boolean).join(", ");
    const option = (name, value, list, fn) => { const s = el("select", { onchange: () => fn(s.value) }, ...list.map(([v, t]) => el("option", { value: v, selected: v === value }, t))); return el("label", { className: "opt" }, el("span", {}, name), s); };
    const title = () => { d.querySelector(".bar h2").textContent = (isNew ? "New " : "Edit ") + (w.d ? "event" : "task"); };
    function fill() {
      if (d.firstChild) title(); const at = body.contains(document.activeElement) && document.activeElement.getAttribute("aria-label"), sw = el("input", { type: "checkbox", className: "switch", checked: x.whole, onchange: () => { x.whole = sw.checked; fill(); } }), g = w.d ? gap() : 0;
      const date = w.d ? [el("label", { className: "line" }, icon("clock"), el("span", {}, "All day"), sw), el("div", { className: "when" }, field("date", "d", "Start date"), x.whole ? null : field("time", "t", "Start time")), el("div", { className: "when" }, field("date", "d2", "End date"), x.whole ? null : field("time", "t2", "End time")),
          el("p", { className: "long" }, el("button", { type: "button", className: "act", onclick: () => { Object.assign(w, { d: "", t: "", d2: "", t2: "" }); x.whole = false; x.rep = null; x.alerts = []; fill(); } }, "Remove date"), el("span", {}, x.whole ? "" : g > 0 ? g < 1440 ? C.lengthName(g) : C.lengthName(g).replace(/^.*$/, () => Math.floor(g / 1440) + " d" + (g % 1440 ? " " + C.lengthName(g % 1440) : "")) : g ? "Ends before it starts" : "No duration")),
          row("repeat", () => repeatBox(x.rep, w.d, (r, s) => { x.rep = r; if (s !== w.d) put("d", s); fill(); }), C.repName(x.rep, w.d))]
        : [row("clock", () => { const s = C.nextHalf(new Date()); x.start = s; if (!x.mins) x.mins = app.usual(); x.slot = null; load(); fill(); }, el("span", { className: "quiet" }, "Add a date"), el("small", { className: "quiet" }, "Without one, it's a task in To do"))];
      const slots = C.slots(now); if (x.slot && !slots.some(s => C.same(s, x.slot))) slots.unshift(x.slot);
      const by = el("input", { type: "datetime-local", value: x.by, onchange: () => { if (!by.value || C.isBy(by.value)) x.by = by.value; } });
      const extra = more ? [option("Priority", x.kind, [["", "Not decided"], ["must", "Must be done"], ["nice", "Nice to get done"], ["low", "Low priority"], ["hold", "On hold"]], v => { x.kind = v; }), el("label", { className: "opt" }, el("span", {}, "Due by"), by),
        w.d ? null : option("Pencil it in", JSON.stringify(x.slot), [["null", "No time"], ...slots.map(s => [JSON.stringify(s), C.slotName(s, now)])], v => { x.slot = JSON.parse(v); }),
        el("div", { className: "opt" }, el("span", {}, ""), el("button", { type: "button", onclick: () => { if (x.kind === "hold") { warn("It's on hold. Change that first."); return; }
          const t = Object.assign({}, x, { start: "", mins: w.d && !x.whole ? Math.max(0, g) : x.mins }), s = C.autoSchedule([...app.jobs().filter(o => o.id !== t.id), t], new Date(), [t.id]).starts.get(t.id); if (!s) { warn("No gap found that fits."); return; } Object.assign(x, { start: s, mins: t.mins, whole: false, until: "", rep: null, slot: null }); load(); fill(); } }, "Auto schedule")),
        isNew ? null : el("div", { className: "opt" }, el("span", {}, ""), el("button", { type: "button", onclick: () => { d.close(); app.change(() => app.edit(was, { done: Date.now(), gone: true }), "One less thing"); } }, "Let it go"))].filter(Boolean) : [];
      body.replaceChildren(...date, row("who", () => whoBox(x.who.filter(id => app.people().some(p => p.id === id)), v => { x.who = v; fill(); }), ...names(x)), place, ...(w.d ? [row("bell", () => alertBox(x.alerts, v => { x.alerts = v; fill(); }), x.alerts.length ? x.alerts.map(ahead).join(", ") + " before" : "Reminders off", x.alerts.length ? el("small", { className: "quiet" }, "Not switched on yet") : null)] : []), note,
        row("more", () => { more = !more; fill(); }, more ? "Fewer options" : "Priority, deadline and more", !more && set() ? el("small", { className: "quiet" }, set()) : null), ...extra);
      for (const t of body.querySelectorAll("textarea")) grow(t);
      if (at) { const f = [...body.querySelectorAll("[aria-label]")].find(n => n.getAttribute("aria-label") === at); if (f) f.focus({ preventScroll: true }); }
    }
    const warn = t => { say.textContent = t; say.hidden = false; say.scrollIntoView({ block: "nearest" }); };
    function save() {
      x.text = x.text.replace(/\s+/g, " ").trim(); if (!x.text) { warn("Enter a description first."); text.focus(); return; }
      if (w.d) {
        const g = x.whole ? stamp(w.d2, "00:00") - stamp(w.d, "00:00") : gap(); if (g < 0) { warn("It ends before it starts."); return; } if (!x.whole && g > 10080) { warn("For more than 7 days, turn on All day."); return; }
        x.start = w.d + "T" + (x.whole ? "00:00" : w.t); x.until = x.whole && g ? w.d2 : ""; x.mins = x.whole ? 0 : g; x.slot = null;
        // A repeat starts on the first day that fits it, such as the Monday after a Sunday for "every weekday"
        if (x.rep) { const n = C.runsOn(x), s = C.nextStart(Object.assign({}, x, { skip: [] }), w.d); if (!s) { warn("That repeat ends before it starts."); return; } x.start = s + x.start.slice(10); if (x.until) x.until = C.plus(s, n); }
        x.alerts = x.rep || Date.parse(x.start) > now ? x.alerts : [];
      } else Object.assign(x, { start: "", until: "", whole: false, rep: null, alerts: [] });
      d.close(); const { id, mod, pos, made, ...values } = x;
      app.change(() => { if (isNew) app.add(Object.assign(C.job(x.text, now, 0), values)); else if (apart) { app.edit(was, { skip: [...was.skip, day] }); app.add(Object.assign(C.job(x.text, now, 0), values)); } else app.edit(was, values); }, isNew ? (x.start ? "Added" : "Added to To do") : was.start && !x.start ? "Moved to To do" : !was.start && x.start ? "Moved to the calendar" : "Saved");
    }
    d.append(bar(back(leave, "✕"), "", el("button", { type: "button", className: "save", onclick: save }, "Save")), text, say, body);
    title(); fill(); document.body.append(d); d.showModal(); grow(text); for (const t of body.querySelectorAll("textarea")) grow(t); if (isNew) text.focus(); else d.querySelector(".tool").focus(); const orig = first();
  }

  /* The menu, and the people in Settings: tap one to change them */
  function menu() {
    const d = popup("menu", el("div", { className: "mtop" }, el("h2", {}, app.family().name || "Our family"), el("p", {}, ...app.people().map(p => { const o = dot(p.colour); o.title = p.name; return o; })), el("button", { type: "button", className: "outline", onclick: () => { d.close(); $("setBtn").click(); } }, "Settings")),
      el("button", { type: "button", className: "line", onclick: () => { d.close(); $("helpBtn").click(); } }, "Help"), el("a", { className: "line", href: "../" }, "Back to Phone Apps"));
    d.onclick = e => { if (e.target === d && e.clientX > d.getBoundingClientRect().right) d.close(); };   // a tap beside it closes it
  }
  function drawPeople() {
    const f = app.family(), name = el("input", { value: f.name, maxLength: 40, placeholder: "Our family", onchange: () => app.setPeople({ name: name.value }) }); if ($("famPeople").contains(document.activeElement) && document.activeElement.tagName === "INPUT") return;
    name.setAttribute("aria-label", "Family name");
    $("famPeople").replaceChildren(el("label", { className: "famname" }, name, el("small", {}, "Family name")), el("h3", {}, "Family members"), el("div", { className: "pills" }, ...app.people().map(p => el("button", { type: "button", onclick: () => person(p) }, dot(p.colour), el("span", {}, p.name), p.email ? icon("mail") : null)), el("button", { type: "button", className: "plus", onclick: () => person() }, "+ Add another")),
      colourRow("Colour for All", everyone(), "Choose a colour for the whole family", c => app.setPeople({ all: c })), el("h3", {}, "This device"));
  }
  function colourRow(label, now, title, done) { const b = el("button", { type: "button", className: "line colour", onclick: () => colourBox(title, now, done) }, el("span", {}, label), el("span", { className: "swatch" }, dot(now), colourName(now))); return b; }
  function colourBox(title, now, done) {
    let c = now; const list = COLOURS.some(x => x[1] === now) ? COLOURS : [...COLOURS, ["Other", now]];
    const d = popup("tall", el("p", { className: "title" }, title), el("div", { className: "body ticks" }, ...list.map(([n, v]) => { const r = el("input", { type: "radio", name: "famColour", checked: v === now, onchange: () => { c = v; } }); return el("label", {}, r, dot(v), el("span", {}, n)); })),
      el("div", { className: "acts" }, el("button", { type: "button", className: "act", onclick: () => d.close() }, "Cancel"), el("button", { type: "button", className: "act", onclick: () => { d.close(); done(c); } }, "Save")));
  }
  function person(p) {
    const list = app.people(), isNew = !p; let c = p ? p.colour : (COLOURS.find(([, v]) => v !== everyone() && !list.some(o => o.colour === v)) || COLOURS[0])[1];
    const name = el("input", { value: p ? p.name : "", maxLength: 30, placeholder: "Name" }), mail = el("input", { type: "email", value: p && p.email || "", maxLength: 254, placeholder: "name@example.com", autocomplete: "off" }), say = el("p", { className: "warn", role: "alert", hidden: true }), d = el("dialog", { className: "fam page" }), row = el("div"); name.setAttribute("aria-label", "Name"); mail.setAttribute("aria-label", "Email");
    const fill = () => row.replaceChildren(colourRow("Colour", c, "Choose a colour", v => { c = v; fill(); })); fill();
    const now = () => JSON.stringify([name.value, mail.value, c]), first = now(), leave = () => now() === first ? d.close() : ask("Discard changes to this person?", [["No"], ["Yes", () => d.close()]]);
    const warn = (t, box) => { say.textContent = t; say.hidden = false; box.focus(); };
    const save = () => { const n = name.value.trim(), m = mail.value.trim(); if (!n) return warn("Enter a name first.", name); if (m && !C.isEmail(m)) return warn("Check the email address, or leave it empty.", mail); d.close(); const v = { name: n, colour: c, ...(m ? { email: m } : {}) }; app.setPeople({ list: isNew ? [...app.people(), { id: C.newId(), ...v }] : app.people().map(o => o.id === p.id ? { id: p.id, ...v } : o) }); };
    name.onkeydown = mail.onkeydown = e => { if (e.key === "Enter") save(); }; d.onclose = () => d.remove(); d.oncancel = e => { e.preventDefault(); leave(); };
    d.append(bar(back(leave), isNew ? "Add family member" : "Edit family member", el("button", { type: "button", className: "save", onclick: save }, "Save")), say, el("label", { className: "field" }, el("small", {}, "Name"), name), el("label", { className: "field" }, el("small", {}, "Email (optional)"), mail), row,
      ...(isNew ? [] : [el("p", { className: "remove" }, el("button", { type: "button", onclick: () => ask(`Remove ${p.name}? Events only for them will show as All.`, [["No"], ["Yes", () => { d.close(); if (only === p.id) only = null; app.setPeople({ list: app.people().filter(o => o.id !== p.id) }); }]]) }, "Remove this family member"))]));
    document.body.append(d); d.showModal(); if (isNew) name.focus();
  }

  // Adding jobs: an End box beside Start. Moving the start moves the end with it; the length is worked out.
  const stampOf = v => Date.parse(v + ":00Z") / 6e4, isoOf = m => new Date(m * 6e4).toISOString().slice(0, 16); let wasStart = "";
  const addMins = () => !on() || !app ? null : $("aStart").value && $("aEnd").value ? Math.max(0, stampOf($("aEnd").value) - stampOf($("aStart").value)) : app.usual();
  function addTimes() {   // called whenever the Add page's choices change
    const e = $("aEnd"); if (!app || !e) return; const s = on() ? $("aStart").value : "";
    if (s && s !== wasStart) e.value = isoOf(stampOf(s) + (wasStart && e.value ? Math.max(0, stampOf(e.value) - stampOf(wasStart)) : app.usual())); if (!s) e.value = ""; wasStart = s;
    for (const n of [e.parentNode, e.parentNode.previousSibling, $("aLong")]) n.hidden = !s; const g = s && e.value ? stampOf(e.value) - stampOf(s) : 0;
    $("aLong").textContent = g < 0 ? "Ends before it starts" : g ? C.lengthName(g) : "No duration"; $("aLong").className = g < 0 ? "warn" : "quiet";
  }
  function start(a) {
    app = a; home = read(HOME) !== "no"; const bar = document.querySelector(".topbar"), n = document.querySelector("nav");
    const jump = el("input", { type: "date", tabIndex: -1, onchange: () => { if (C.isDay(jump.value)) app.go(jump.value); } }); jump.setAttribute("aria-label", "Go to a date");
    bar.prepend(Object.assign(tool("menu", "Menu", menu, "famMenu"), { hidden: true })); bar.querySelector("h1").after(el("button", { type: "button", id: "famTitle", hidden: true, onclick: () => { jump.value = app.day(); try { jump.showPicker(); } catch (e) { jump.focus(); } } })); bar.querySelector(".tools").before(el("span", { id: "famGo", hidden: true }, jump, tool("today", "Today", () => { away = 30; app.go(""); scrollTo(0, 0); }, "famToday"), tool("who", "Whose events", () => whoBox(only ? [only] : [], v => { only = v[0] || null; app.draw(); }, true), "famWho")));
    for (const b of n.children) { b.dataset.short = b.id === "addBtn" ? "Add jobs" : b.dataset.sched === "list" ? "To do" : "Calendar"; b.addEventListener("click", () => go(false), true); }
    const go = h => { home = h; write(HOME, h ? "yes" : "no"); }, h = el("button", { type: "button", id: "famHomeBtn", hidden: true, onclick: () => { go(true); app.draw(); scrollTo(0, 0); } }, "Home"); h.dataset.short = "Home"; h.dataset.sched = "home"; n.prepend(h);
    const end = el("input", { type: "datetime-local", id: "aEnd", onchange: () => { if (!C.isBy(end.value)) end.value = isoOf(stampOf(wasStart) + app.usual()); app.extras(); } });
    $("aStart").parentNode.after(el("label", { htmlFor: "aEnd", hidden: true }, "End"), el("div", { className: "row when", hidden: true }, end), el("p", { id: "aLong", hidden: true }));
    document.querySelector("main").prepend(el("div", { id: "famHome", hidden: true }), el("div", { id: "famTabs", hidden: true }, ...[["agenda", "Agenda"], ["1", "Day"], ["3", "3-day"], ["5", "5-day"], ["7", "7-day"], ["month", "Month"]].map(([v, t]) => el("button", { type: "button", value: v, onclick: () => { write(TAB, v); app.go(""); scrollTo(0, 0); } }, t)))); $("cal").append(el("div", { id: "famAgenda", hidden: true }));
    const plus = el("button", { type: "button", id: "famAdd", hidden: true, onclick: () => edit(null, app.day()) }, icon("add")); plus.setAttribute("aria-label", "New event"); document.body.append(plus, el("div", { id: "famFilter", hidden: true })); app.extras();
  }
  window.OrganizerFamily = { on, start, draw, view, todo, month, addMins, addTimes, colour, wanted, range: tab };
})();
