// Good Music's own screens: search, playlists, favourites, listening summary, quick settings and the PIN settings.
(function () {
  "use strict";
  const $app = document.getElementById("app"), $over = document.getElementById("over"), $art = document.getElementById("art");
  const send = function (m) { return browser.runtime.sendMessage(m); };
  let V = { setup: false }, tab = "search", open = "", skew = 0, page = "";   // page: "" for the main screens or "settings"

  function h(tagName, props) {
    const e = document.createElement(tagName);
    for (const k in props || {}) {
      const v = props[k];
      if (k === "text") e.textContent = v;
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
      else if (k === "disabled" || k === "hidden" || k === "value") e[k] = v;
      else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v);
    }
    for (let i = 2; i < arguments.length; i++) { const a = arguments[i]; if (Array.isArray(a)) e.append.apply(e, a.filter(Boolean)); else if (a) e.append(a); }
    return e;
  }
  const D = { search: "M10.500 4a6.500 6.500 0 1 0 0 13 6.500 6.500 0 0 0 0-13zM15.500 15.500L20 20", list: "M4 6h13M4 12h8M4 18h8M18 10v8M18 18a2 2 0 1 1-4 0 2 2 0 0 1 4 0z",
    heart: "M12 20C2 13 4 5 8.500 5 11 5 12 7.500 12 7.500S13 5 15.500 5C20 5 22 13 12 20z", bars: "M5 19v-7M12 19V5M19 19v-10", quick: "M4 8h9M19 8h1M4 16h1M11 16h9M16 8m-2.500 0a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0M8 16m-2.500 0a2.500 2.500 0 1 0 5 0a2.500 2.500 0 1 0-5 0",
    play: "M8 5l11 7-11 7z", up: "M12 19V5M6 11l6-6 6 6", drop: "M5 9l7 7 7-7", key: "M8 9a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM11 11l9-7M16 7l3 4",
    down: "M12 5v14M6 13l6 6 6-6", bin: "M5 7h14M9 7V4h6v3M7 7l1 13h8l1-13", add: "M12 5v14M5 12h14", back: "M15 5l-7 7 7 7", pen: "M4 20l1-5L16 4l4 4L9 19z", close: "M6 6l12 12M18 6L6 18" };
  GM.FACES.forEach(function (f) { D["face" + f[0]] = f[2]; });
  function ic(k, size) {
    const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", size || 26); s.setAttribute("height", size || 26); s.setAttribute("aria-hidden", "true");
    p.setAttribute("d", D[k]); p.setAttribute("fill", k === "play" ? "currentColor" : "none"); p.setAttribute("stroke", "currentColor"); p.setAttribute("stroke-width", "2.2"); p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
    s.append(p); return s;
  }
  const btn = function (t, fn, cls) { return h("button", { type: "button", class: "btn " + (cls || ""), text: t, onclick: fn }); };
  const small = function (label, k, fn, off) { return h("button", { type: "button", class: "small", "aria-label": label, title: label, onclick: fn, disabled: !!off }, ic(k, 22)); };
  const raven = function (mood) { return h("img", { class: "raven", src: "art/raven_" + mood + ".svg", alt: "" }); };
  const picSrc = function (a) { return a && a.photo ? a.photo : "icons/" + ((a && a.icon) || "raven") + ".svg"; };
  const now = function () { return Date.now() + skew; };
  function mmss(secs) { return GM.clock(secs * 1000); }
  function long(secs) { const m = Math.round(secs / 60); return m < 60 ? m + " min" : Math.floor(m / 60) + " h " + (m % 60 ? m % 60 + " min" : ""); }
  function waitName(secs) { return secs % 60 ? (secs < 60 ? secs + " seconds" : GM.clock(secs * 1000) + " minutes") : secs === 60 ? "1 minute" : secs / 60 + " minutes"; }
  let noteT = 0;
  function note(t) {
    if (!t) return;
    const o = document.getElementById("note"); if (o) o.remove();
    document.body.append(h("div", { id: "note", role: "status", text: t }));
    clearTimeout(noteT); noteT = setTimeout(function () { const n = document.getElementById("note"); if (n) n.remove(); }, 5000);
  }
  function sheet(title, kids, onclose) {
    const last = document.activeElement;
    const close = function () { s.remove(); if (onclose) onclose(); if (last && last.isConnected) last.focus(); };
    const card = h("div", { class: "card" }, h("div", { class: "row" }, h("h2", { class: "grow", text: title }), small("Close", "close", close)), kids);
    const s = h("div", { class: "shade", role: "dialog", "aria-modal": "true", "aria-label": title, onclick: function (e) { if (e.target === s) close(); } }, h("div", { class: "box" }, card));
    s.addEventListener("keydown", function (e) { if (e.key === "Escape") close(); });
    $over.append(s);
    const f = s.querySelector("input:not([type=file])"); if (f) f.focus();
    return { close: close, card: card, el: s };
  }
  function ask(title, label, value, act, okText) {   // one line of text
    const inp = h("input", { type: "text", maxlength: 40, value: value || "" }), err = h("p", { class: "err", role: "alert" });
    const go = async function () { const r = await act(inp.value); if (r && r.error) err.textContent = r.error; else s.close(); };
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    const s = sheet(title, [h("label", { class: "f" }, label, inp), err, btn(okText || "Save", go, "wide")]);
  }
  function sure(title, text, yes, act) { const s = sheet(title, [h("p", { text: text }), h("div", { class: "wrap" }, btn(yes, async function () { await act(); s.close(); }), btn("Cancel", function () { s.close(); }, "quiet"))]); }
  function pin(title, then) {
    const inp = h("input", { type: "password", inputmode: "numeric", autocomplete: "off", maxlength: 8, "aria-label": "PIN" }), err = h("p", { class: "err", role: "alert" });
    const go = async function () {
      const r = await send({ m: "unlock", pin: inp.value, why: title }); inp.value = "";
      if (r.ok) { s.close(); sign(then); } else err.textContent = r.wait ? "Too many tries. Wait " + r.wait + " seconds." : "That's not the PIN.";
    };
    inp.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    const s = sheet(title, [inp, err, btn("OK", go, "wide")]);
  }
  function sign(then) {   // after the PIN: a name or initials, written with a finger
    const pad = gmPad(), err = h("p", { class: "err", role: "alert" });
    const s = sheet("Sign with your finger", [h("p", { class: "soft", text: "Your name or initials. It's kept for a week with the time and what was changed." }), pad.el, err,
      h("div", { class: "wrap" }, btn("Done", async function () { const r = await send({ m: "sign", s: pad.strokes() }); if (r.error) err.textContent = r.error; else { s.close(); then(); } }), btn("Start again", function () { pad.clear(); err.textContent = ""; }, "quiet"))]);
  }
  const when = function (t) { return new Date(t).toLocaleString("en-NZ", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }); };
  function paint() {
    const key = V.theme || "blossom";
    gmPaint(document.documentElement, key);
    if (document.body.dataset.theme === key) return;
    document.body.dataset.theme = key;
    $art.style.backgroundImage = 'url("art/' + key + '.svg")'; $art.textContent = "";
    if (key === "blossom") for (let i = 0; i < 7; i++) { const p = h("i"); p.style.left = (12 + i * 15) + "%"; p.style.animationDuration = (16 + (i * 7) % 11) + "s"; p.style.animationDelay = -(i * 5) + "s"; $art.append(p); }
  }

  // ---------- First time ----------
  function setup() {
    const names = [0, 1, 2].map(function (i) { return h("input", { type: "text", maxlength: 20, "aria-label": "Name " + (i + 1), placeholder: "Name " + (i + 1) + (i ? " (can be left empty)" : "") }); });
    const p1 = h("input", { type: "password", inputmode: "numeric", autocomplete: "off", maxlength: 8 }), p2 = h("input", { type: "password", inputmode: "numeric", autocomplete: "off", maxlength: 8 });
    const err = h("p", { class: "err", role: "alert" });
    const done = btn("Start Good Music", async function () {
      if (p1.value !== p2.value) { err.textContent = "The two PINs don't match."; return; }
      const r = await send({ m: "setup", pin: p1.value, names: names.map(function (n) { return n.value; }) });
      if (r.error) err.textContent = r.error; else { note("All set. You're on " + r.name + "'s profile."); load(); }
    }, "wide");
    $app.replaceChildren(h("header", {}, h("div", { class: "who" }, h("h1", { text: "Welcome to Good Music" }))),
      h("div", { class: "card" }, raven("wide"), h("h2", { text: "Who's listening?" }), h("p", { class: "soft", text: "Each person gets their own playlists, favourites, picture and colours. More can be added later. Names stay on this phone." }), names),
      h("div", { class: "card" }, h("h2", { text: "Choose a PIN" }), h("p", { class: "soft", text: "4 to 8 numbers. It protects the settings, so don't use one your family knows. Write it down: if it's forgotten, Good Music has to be removed and set up again." }),
        h("label", { class: "f" }, "PIN", p1), h("label", { class: "f" }, "PIN again", p2)),
      h("div", { class: "card" }, h("p", { text: "Once this is done, Firefox on this phone only opens YouTube and closes private tabs. Both can be switched off in the PIN settings." }), err, done));
  }

  // ---------- Frame ----------
  const TABS = [["search", "Search", "search"], ["playlists", "Playlists", "list"], ["favourites", "Favourites", "heart"], ["listening", "Listening", "bars"]];
  function head(title, sub) {
    const plain = V.theme === "classic";   // YouTube style: just one icon; changing user and the cog are inside quick settings
    return h("header", {}, plain ? null : h("button", { type: "button", class: "picbtn", "aria-label": "Change user", title: "Change user", onclick: users }, h("img", { class: "pic", src: picSrc(V.avatar), alt: "" })),
      h("div", { class: "who" }, h("h1", { text: title }), plain ? null : h("button", { type: "button", class: "whobtn", "aria-label": sub + ", change user", title: "Change user", onclick: users }, h("span", { text: sub }), ic("drop", 16))),
      h("button", { type: "button", class: "tool", "aria-label": "Quick settings", title: "Quick settings", onclick: quick }, ic("quick", 24)),
      plain ? null : h("button", { type: "button", class: "tool", "aria-label": "PIN settings", title: "PIN settings", text: "\u2699\uFE0E", onclick: function () { pin("PIN settings", settings); } }));
  }
  async function users() {   // change user, no PIN: opened by tapping the picture or the name. Each person has their own password
    const L = await send({ m: "profiles" });
    const s = sheet("Change user", L.map(function (p) {
      return h("button", { type: "button", class: "user", "aria-current": p.current ? "true" : null, onclick: function () { s.close(); password(p); } }, h("img", { class: "pic", src: picSrc(p.avatar), alt: "" }), h("span", { class: "grow" }, h("b", { text: p.name }), h("small", { text: p.current ? "In use now. Tap to " + (p.hasPw ? "change" : "choose") + " your password" : p.hasPw ? "" : "No password yet" })));
    }));
  }
  function password(p) {   // type it, or choose it the first time; your own name changes it
    const box = function (label) { const i = h("input", { type: "password", autocomplete: "off", autocapitalize: "off", spellcheck: "false" }); return { i: i, el: h("label", { class: "f" }, label, i) }; };
    const fresh = p.current || !p.hasPw, old = p.hasPw ? box(p.current ? "Password now" : "Password") : null, a = fresh ? box("New password") : null, b = fresh ? box("New password again") : null;
    const hint = h("input", { type: "text", maxlength: 100, autocomplete: "off" }), tip = h("p", { class: "soft", hidden: true }), err = h("p", { class: "err", role: "alert" });
    const show = sw("Show the password", "", false, function () { const on = show.getAttribute("aria-checked") !== "true"; show.setAttribute("aria-checked", String(on)); [old, a, b].forEach(function (x) { if (x) x.i.type = on ? "text" : "password"; }); });
    const go = async function () {
      if (fresh && a.i.value !== b.i.value) { err.textContent = "The two passwords don't match."; return; }
      const m = { m: p.current ? "pwSet" : "profileGo", id: p.id, pw: fresh ? a.i.value : old.i.value, hint: hint.value };
      if (p.current && old) m.old = old.i.value;
      const r = await send(m);
      if (r.error) { err.textContent = r.error; if (r.hint) { tip.textContent = "Hint: " + r.hint; tip.hidden = false; } return; }
      s.close();
      if (p.current) note("Password saved."); else { V = r; open = ""; note("You're on " + V.name + "'s profile."); draw(); }
    };
    const kids = [fresh ? h("p", { class: "soft", text: "Any characters, as short or long as you like." }) : null, old && old.el, a && a.el, b && b.el, fresh ? h("label", { class: "f" }, "Hint, shown after a wrong try", hint) : null, show, err, tip, btn(p.current ? "Save" : fresh ? "Save and change user" : "Change user", go, "wide")].filter(Boolean);
    const s = sheet(fresh ? "Choose a password for " + p.name : p.name + "'s password", kids);
    s.el.addEventListener("keydown", function (e) { if (e.key === "Enter" && e.target.tagName === "INPUT") go(); });
  }
  function nav() { return h("nav", { "aria-label": "Screens" }, TABS.map(function (t) { return h("button", { type: "button", "aria-current": tab === t[0] ? "page" : null, onclick: function () { tab = t[0]; open = ""; draw(); scrollTo(0, 0); } }, ic(t[2]), h("span", { text: t[1] })); })); }
  let topBox = null, drawing = 0;
  let live = null;   // called every second to move countdowns on
  async function draw() {
    paint(); live = null; const mine = ++drawing;
    if (!V.setup) return setup();
    if (page === "settings") return settings();
    if (V.bed && tab !== "listening") return night();
    topBox = null;
    const body = await { search: search, playlists: playlists, favourites: favourites, listening: listening }[tab]();
    if (mine !== drawing) return;   // something newer has been asked for since
    const top = head(TABS.find(function (t) { return t[0] === tab; })[1], V.name);
    if (topBox && tab === "search") top.querySelector(".who").replaceChildren(topBox);
    $app.replaceChildren.apply($app, [top].concat(body, [nav()]));
  }
  function night() {
    $app.replaceChildren(head("Good night!", V.name), h("div", { class: "card mid" }, raven("sleep"), h("h2", { text: "Music opens again at " + time(V.set.wakeAt) }), h("p", { class: "soft", text: "Sleep well." }),
      h("div", { class: "wrap" }, btn("Open with the PIN", function () { pin("Open Good Music", async function () { V = await send({ m: "bedOk", on: true }); draw(); }); }, "quiet"), btn("My listening", function () { tab = "listening"; draw(); }, "quiet"))));
  }
  function time(hm) { const a = hm.split(":"), hh = +a[0]; return (hh % 12 || 12) + (a[1] === "00" ? "" : ":" + a[1]) + (hh < 12 ? " am" : " pm"); }

  // ---------- Votes ----------
  const faceName = function (n) { return GM.FACES.find(function (f) { return f[0] === n; })[1]; };
  function voteOn(s, then) {
    const go = async function (n) { const r = await send({ m: "vote", v: { id: s.id, title: s.title, artist: s.artist, secs: s.secs }, n: n }); box.close(); if (r.error) note(r.error); else then(); };
    const box = sheet("What do you think of it?", [h("p", { text: s.title + ", " + s.artist })].concat(GM.FACES.map(function (f) { const me = s.votes.mine === f[0]; return h("button", { type: "button", class: "face-row", "aria-pressed": String(me), onclick: function () { go(f[0]); } }, ic("face" + f[0], 32), h("span", { text: f[1] })); }),
      s.votes.mine !== undefined ? btn("Take my vote back", function () { go(null); }, "quiet") : null).filter(Boolean));
  }
  function voteBtn(s, then) { const n = s.votes.mine, b = small(n === undefined ? "Vote on " + s.title : "Your vote on " + s.title + ": " + faceName(n), "face" + (n === undefined ? 1 : n), function () { voteOn(s, then); }); if (n !== undefined) b.classList.add("voted"); return b; }

  // ---------- Search ----------
  // Where to look: all of YouTube, or only within songs already known here. Those can be searched during a wait too.
  const SCOPES = [["all", "All of YouTube"], ["lists", "Playlists"], ["played", "Played before"], ["rated", "Rated"], ["both", "We both like"]];
  const NONE = { lists: "No songs in your playlists yet.", played: "Nothing played yet.", rated: "No votes yet. Tap the face while a song plays.", both: "Nothing yet. Songs show here once two people have voted them up and nobody has voted them down." };
  let scope = "all", typed = "";
  function scopeRow(only) { return h("div", { class: "chips", role: "group", "aria-label": "Where to search" }, SCOPES.slice(only ? 1 : 0).map(function (s) { return h("button", { type: "button", class: "chip", "aria-pressed": String((only && scope === "all" ? "lists" : scope) === s[0]), text: s[1], onclick: function () { scope = s[0]; draw(); } }); })); }
  async function within(where, q) {   // the songs, narrowed down as you type
    const L = await send({ m: "songs", scope: where }), box = h("div", {});
    const fill = function () {
      const words = q.value.toLowerCase().split(/\s+/).filter(Boolean), hit = L.filter(function (s) { const t = (s.title + " " + s.artist).toLowerCase(); return words.every(function (w) { return t.indexOf(w) >= 0; }); });
      box.replaceChildren.apply(box, hit.slice(0, 200).map(function (s) {
        return h("div", { class: "song" }, small("Play " + s.title, "play", function () { playNow({ vid: s.id }); }), h("div", { class: "grow" }, h("b", { text: s.title }), h("span", { text: s.artist }), s.votes.others.length ? h("span", { text: s.votes.others.map(function (o) { return o[0] + ": " + faceName(o[1]); }).join(", ") }) : null), voteBtn(s, draw), small("Add to a playlist", "add", function () { addTo(s); }));
      }).concat(hit.length ? [] : h("p", { class: "soft", text: L.length ? "Nothing matches that." : NONE[where] })));
    };
    q.addEventListener("input", fill); fill();
    return h("div", { class: "card" }, box);
  }
  function searchBox() {
    const q = h("input", { type: "text", placeholder: V.theme === "classic" ? "Search" : "Song or artist", "aria-label": "Song or artist", enterkeyhint: "search", value: typed, oninput: function () { typed = q.value; } });
    const go = function () { if (scope !== "all") return; if (q.value.trim()) { send({ m: "search", q: q.value }); typed = ""; } else q.focus(); };
    q.addEventListener("keydown", function (e) { if (e.key === "Enter") go(); });
    return [q, btn("Search", go, "wide"), V.set.limits && scope === "all" ? h("p", { class: "soft", text: "You'll have " + waitName(V.set.searchSecs) + " to pick a song, from when you first touch the results. What you pick is what you hear, right to the end." }) : null];
  }
  function ring(mood, until, total, words, kids) {
    const n = h("p", { class: "count" }), r = h("div", { class: "ring" }, raven(mood));
    live = function () { const left = until() - now(); n.textContent = GM.clock(left); r.style.setProperty("--turn", Math.max(0, Math.min(1, left / total)) * 360 + "deg"); };
    live();
    return h("div", { class: "card mid speed" }, r, n, h("h2", { text: words }), h("div", { class: "wrap" }, kids));
  }
  const other = function () { return [btn("Playlists", function () { tab = "playlists"; draw(); }, "quiet"), btn("Favourites", function () { tab = "favourites"; draw(); }, "quiet")]; };
  async function search() {
    const st = V.st;
    if (V.set.limits && st.k === "waiting") {
      const q = searchBox()[0]; q.placeholder = "Find a song";
      return [ring("cross", function () { return V.st.until || 0; }, V.set.failWaitSecs * 1000, "No song picked in time", other()), h("div", { class: "card" }, h("p", { class: "soft mid", text: "YouTube opens again when the ring runs out. You can play your own songs while you wait." }), q, scopeRow(true)), await within(scope === "all" ? "lists" : scope, q)];
    }
    if (V.set.limits && st.k === "searching" && !st.fresh) return [ring("wide", function () { return V.st.until || 0; }, V.set.searchSecs * 1000, "Still time to pick a song", [btn("Back to the results", function () { send({ m: "back" }); })])];
    if (V.set.limits && st.k === "playing" && !st.free) return [ring("wide", function () { return V.st.endsAt || 0; }, Math.max(60, st.secs || 240) * 1000, (st.title || "Your song") + " isn't finished", [btn("Back to the song", function () { send({ m: "back" }); })]),
      h("p", { class: "card soft mid", text: "You can start something new once the song's time is up." })];
    const box = searchBox(), top = V.theme === "classic";   // YouTube style has the box in the top row
    if (top) topBox = h("div", { class: "topsearch" }, box[0], h("button", { type: "button", "aria-label": "Search", title: "Search", onclick: function () { box[1].click(); } }, ic("search", 22)));
    const local = scope === "all" ? null : await within(scope, box[0]);
    return [top ? h("div", { class: "card" }, scopeRow(), box[2]) : h("div", { class: "card" }, raven("wide"), h("h2", { class: "mid", text: "What would you like to hear?" }), box[0], local ? null : box[1], scopeRow(), box[2]), local,
      st.k === "playing" ? h("div", { class: "card row" }, h("div", { class: "grow" }, h("b", { text: st.title || "Your song" }), h("span", { class: "soft", text: "Was playing" })), btn("Back to it", function () { send({ m: "back" }); }, "quiet")) : null].filter(Boolean);
  }

  // ---------- Playlists ----------
  const DOTS = ["#ff7fae", "#a57bf0", "#ff9f6b", "#4fb3bf", "#6cc070", "#f0b54a"];
  async function playNow(m) { if (!V.canStart) { note("Finish " + (V.st.title || "this song") + " first."); return; } const r = await send(Object.assign({ m: "play" }, m)); if (r.setup) { V = r; note("That can't start right now."); } }
  async function playlists() {
    const L = (await send({ m: "lists" })).playlists, l = L.find(function (x) { return x.id === open; });
    const count = function (x) { return x.songs.length + (x.songs.length === 1 ? " song" : " songs") + (x.songs.length ? ", " + long(x.songs.reduce(function (a, s) { return a + s.secs; }, 0)) : ""); };
    const again = async function (m) { await send(m); draw(); };
    if (l) return [h("div", { class: "card" }, h("div", { class: "row" }, small("All playlists", "back", function () { open = ""; draw(); }), h("div", { class: "grow" }, h("h2", { text: l.name }), h("p", { class: "soft", text: count(l) })), small("Rename", "pen", function () { ask("Rename playlist", "Name", l.name, async function (n) { await again({ m: "listName", id: l.id, name: n }); }); })),
        l.songs.length ? btn("Play it all", function () { playNow({ list: l.id }); }, "wide") : h("p", { text: "Nothing here yet. Tap the add button on a search result, on the song that's playing, or in your favourites." })),
      l.songs.length ? h("div", { class: "card" }, h("div", {}, l.songs.map(function (s, i) {
        return h("div", { class: "song" }, small("Play from " + s.title, "play", function () { playNow({ list: l.id, idx: i }); }), h("div", { class: "grow" }, h("b", { text: s.title }), h("span", { text: s.artist + (s.secs ? ", " + mmss(s.secs) : "") })),
          small("Move up", "up", function () { again({ m: "songMove", id: l.id, idx: i, by: -1 }); }, i === 0), small("Move down", "down", function () { again({ m: "songMove", id: l.id, idx: i, by: 1 }); }, i === l.songs.length - 1), small("Remove", "bin", function () { again({ m: "songDel", id: l.id, idx: i }); }));
      }))) : null,
      btn("Delete this playlist", function () { sure("Delete " + l.name + "?", "The songs in it stay on YouTube and in your favourites.", "Delete", async function () { await send({ m: "listDel", id: l.id }); open = ""; draw(); }); }, "quiet card")].filter(Boolean);
    const cards = L.map(function (x, i) {
      const c = h("div", { class: "card list" }, h("div", { class: "dots" }), h("div", { class: "row" }, h("div", { class: "disc" }), h("button", { type: "button", class: "grow", style: "text-align:left;min-height:52px", onclick: function () { open = x.id; draw(); } }, h("b", { text: x.name }), h("span", { class: "soft", text: count(x) })),
        x.songs.length ? h("button", { type: "button", class: "go", "aria-label": "Play " + x.name, onclick: function () { playNow({ list: x.id }); } }, ic("play")) : null));
      c.style.setProperty("--dot", DOTS[i % DOTS.length]); return c;
    });
    if (!L.length) cards.push(h("div", { class: "card mid" }, raven("wide"), h("h2", { text: "No playlists yet" }), h("p", { class: "soft", text: "Make one, then add songs to it. A playlist plays right through by itself." })));
    return cards.concat(btn("+  New playlist", function () { ask("New playlist", "Name", "", async function (n) { const r = await send({ m: "listNew", name: n }); if (r.error) return r; open = r.id; draw(); }, "Make it"); }, "wide"));
  }

  // ---------- Favourites ----------
  let sort = "plays", filter = "";
  async function favourites() {
    const F = (await send({ m: "lists" })).favs, ids = Object.keys(F), VS = {}; (await send({ m: "songs", scope: "played" })).forEach(function (s) { VS[s.id] = s; });
    const  box = h("div", {});
    if (!ids.length) return [h("div", { class: "card mid" }, raven("wide"), h("h2", { text: "No favourites yet" }), h("p", { class: "soft", text: "Songs you search for and play to the end collect here by themselves." }))];
    const fill = function () {
      const f = filter.toLowerCase(), by = { plays: function (a, b) { return F[b].plays - F[a].plays || F[b].last - F[a].last; }, last: function (a, b) { return F[b].last - F[a].last; },
        title: function (a, b) { return F[a].title.localeCompare(F[b].title); }, artist: function (a, b) { return F[a].artist.localeCompare(F[b].artist) || F[a].title.localeCompare(F[b].title); } }[sort];
      const show = ids.filter(function (i) { return (F[i].title + " " + F[i].artist).toLowerCase().indexOf(f) >= 0; }).sort(by);
      box.replaceChildren.apply(box, show.length ? show.map(function (i) {
        const s = F[i];
        return h("div", { class: "song" }, small("Play " + s.title, "play", function () { playNow({ vid: i }); }), h("div", { class: "grow" }, h("b", { text: s.title }), h("span", { text: s.artist + ", played " + (s.plays === 1 ? "once" : s.plays + " times") })),
          voteBtn(VS[i], draw), small("Add to a playlist", "add", function () { addTo(Object.assign({ id: i }, s)); }), small("Remove from favourites", "bin", function () { sure("Remove " + s.title + "?", "It won't be added again by itself.", "Remove", async function () { await send({ m: "favDel", vid: i }); draw(); }); }));
      }) : [h("p", { class: "soft", text: "Nothing matches that." })]);
    };
    fill();
    const sel = h("select", { "aria-label": "Sort by", onchange: function (e) { sort = e.target.value; fill(); } }, [["plays", "Most played"], ["artist", "Artist, A to Z"], ["title", "Song name, A to Z"], ["last", "Latest"]].map(function (o) { return h("option", { value: o[0], text: o[1], selected: sort === o[0] ? "" : null }); }));
    return [h("div", { class: "card" }, h("input", { type: "text", placeholder: "Find a song or artist", "aria-label": "Find a song or artist", value: filter, oninput: function (e) { filter = e.target.value; fill(); } }), sel), h("div", { class: "card" }, box)];
  }
  async function addTo(v) {
    const L = (await send({ m: "lists" })).playlists;
    const add = async function (id) { const r = await send({ m: "listAdd", id: id, v: v }); s.close(); note(r.ok || r.error); };
    const s = sheet("Add to a playlist", L.map(function (l) { return btn(l.name, function () { add(l.id); }, "quiet wide"); }).concat(btn("+  New playlist", function () { s.close(); ask("New playlist", "Name", "", async function (n) { const r = await send({ m: "listNew", name: n }); if (r.error) return r; const a = await send({ m: "listAdd", id: r.id, v: v }); note(a.ok || a.error); }, "Make and add"); }, "wide")));
  }

  // ---------- Listening ----------
  async function listening() {
    const r = await send({ m: "stats" }), days = r.days, t = days[r.today] || { total: 0, dark: 0, longest: 0 }, week = [], top = {};
    for (let i = 6; i >= 0; i--) {
      const d = new Date(now()); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - i);
      const x = days[GM.dayKey(d.getTime())] || { total: 0, dark: 0, longest: 0, songs: {} };
      week.push([d.toLocaleDateString("en-NZ", { weekday: "short" }), x]);
      for (const k in x.songs) { const s = top[k] || (top[k] = [0, x.songs[k][1], x.songs[k][2]]); s[0] += x.songs[k][0]; }
    }
    const max = Math.max.apply(null, week.map(function (w) { return w[1].total; }).concat(60));
    const best = Object.values(top).sort(function (a, b) { return b[0] - a[0]; }).slice(0, 5);
    return [h("div", { class: "two" }, h("div", { class: "card" }, h("p", { class: "big", text: long(t.total) }), h("p", { class: "soft", text: "Today" })), h("div", { class: "card" }, h("p", { class: "big", text: long(t.longest) }), h("p", { class: "soft", text: "Longest in a row today" }))),
      h("div", { class: "card" }, h("h2", { text: "This week" }), h("div", { class: "bars" }, week.map(function (w) {
        const lit = w[1].total - w[1].dark, bar = h("div", { class: "bar" });
        [["extra", lit], ["main", w[1].dark]].forEach(function (p) { if (p[1] > 0) { const i = h("i"); i.style.height = Math.max(2, p[1] / max * 130) + "px"; i.style.background = "var(--gm-" + p[0] + ")"; bar.append(i); } });
        return h("div", { title: w[0] + ": " + long(w[1].total) + ", longest in a row " + long(w[1].longest) }, bar, h("span", { text: w[0] }), h("br"), h("span", { text: w[1].total ? Math.round(w[1].total / 60) + "m" : "0" }));
      })), h("div", { class: "wrap" }, ["extra", "main"].map(function (k, i) { const d = h("i"); d.style.background = "var(--gm-" + k + ")"; return h("span", { class: "key" }, d, i ? "Screen dark" : "Screen on"); }))),
      h("div", { class: "card" }, h("h2", { text: "Longest in a row each day" }), h("div", {}, week.slice().reverse().filter(function (w) { return w[1].total; }).map(function (w) { return h("div", { class: "song" }, h("div", { class: "grow" }, h("b", { text: w[0] })), h("span", { text: long(w[1].longest) + " of " + long(w[1].total) })); })), week.some(function (w) { return w[1].total; }) ? null : h("p", { class: "soft", text: "Nothing played this week yet." })),
      best.length ? h("div", { class: "card" }, h("h2", { text: "Most played this week" }), h("div", {}, best.map(function (s) { return h("div", { class: "song" }, h("div", { class: "grow" }, h("b", { text: s[1] }), h("span", { text: s[2] })), h("span", { text: s[0] === 1 ? "once" : s[0] + " times" })); }))) : null].filter(Boolean);
  }

  // ---------- Quick settings: no PIN ----------
  const sw = function (label, help, on, fn) { return h("button", { type: "button", class: "switch", role: "switch", "aria-checked": String(!!on), onclick: fn }, h("span", {}, label, help ? h("small", { text: help }) : null), h("i")); };
  function quick() {
    let s;
    const re = function (r) { if (r && r.setup) V = r; s.close(); draw(); quick(); };
    const file = function (label, cap) {
      const f = h("input", { type: "file", accept: "image/*", capture: cap, hidden: true, onchange: function () { if (f.files[0]) shrink(f.files[0]).then(function (d) { return send({ m: "look", photo: d }); }).then(re).catch(function () { note("That picture couldn't be opened."); }); } });
      return h("span", {}, f, btn(label, function () { f.click(); }, "quiet"));
    };
    s = sheet("Quick settings", [
      V.theme === "classic" ? h("button", { type: "button", class: "cogrow", onclick: function () { s.close(); users(); } }, h("img", { src: picSrc(V.avatar), alt: "" }), "Change user") : null,
      V.theme === "classic" ? h("button", { type: "button", class: "cogrow", onclick: function () { s.close(); pin("PIN settings", settings); } }, h("span", { "aria-hidden": "true", text: "\u2699\uFE0E" }), "PIN settings") : null,
      sw("Game mode", V.game ? "On. Switching it off needs the PIN." : "Dims the picture " + V.set.gameDelay + " seconds into the music, so nobody watches the phone. Only the PIN switches it off.", V.game, function () {
        if (!V.game) send({ m: "gameOn" }).then(re); else pin("Switch game mode off", function () { send({ m: "gameOff" }).then(re); });
      }),
      h("h3", { text: "Colours" }), h("div", { class: "themes" }, GM.THEMES.map(function (k) { const i = h("i"); i.style.backgroundImage = 'url("art/' + k + '.svg")'; if (k === "classic") i.style.borderBottom = "26px solid #e00000"; return h("button", { type: "button", "aria-pressed": String(V.theme === k), onclick: function () { send({ m: "look", theme: k }).then(function (r) { if (r && r.setup) V = r; s.close(); draw(); }); } }, i, GMT[k].name); })),
      h("h3", { text: "Picture" }), h("div", { class: "wrap" }, file("Take a selfie", "user"), file("Back camera", "environment"), file("Choose a photo")),
      h("div", { class: "pick" }, GM.ICONS.map(function (k) { return h("button", { type: "button", "aria-label": k, "aria-pressed": String(!!(V.avatar && V.avatar.icon === k)), onclick: function () { send({ m: "look", icon: k }).then(re); } }, h("img", { src: "icons/" + k + ".svg", alt: "" })); })),
      btn("Help", function () { s.close(); help(); }, "quiet wide")]);
  }
  function shrink(file) {   // make a photo small and square; it never leaves the phone
    return new Promise(function (ok, no) {
      const img = new Image(), u = URL.createObjectURL(file);
      img.onload = function () { const c = document.createElement("canvas"), m = Math.min(img.naturalWidth, img.naturalHeight); c.width = c.height = 256; c.getContext("2d").drawImage(img, (img.naturalWidth - m) / 2, (img.naturalHeight - m) / 2, m, m, 0, 0, 256, 256); URL.revokeObjectURL(u); ok(c.toDataURL("image/jpeg", 0.85)); };
      img.onerror = no; img.src = u;
    });
  }
  function help() {
    const x = V.set, L = [];
    const add = function (t, p) { L.push(h("h3", { text: t }), h("p", { text: p })); };
    if (x.limits) {
      add("Searching", "You have " + waitName(x.searchSecs) + " to pick a song. If you don't, searching closes for " + waitName(x.failWaitSecs) + ". The clock starts when you first touch the results.");
      add("Picking", "What you pick is what you hear. Searching opens again when the song finishes. Leaving early doesn't help: you still wait out the rest of the song.");
    }
    add("What can't be played", [x.maxMins ? "Videos over " + x.maxMins + " minutes" + (x.albums ? " that aren't whole albums" : "") : "", x.compilation ? "compilations of short clips" : "", x.slop ? "channels known for AI-made videos" : "", "live streams"].filter(Boolean).join(", ") + ". Shorts are always hidden.");
    add("Autoplay", x.autoplay ? "After your song, up to " + x.autoplayMax + " more can play by themselves. Then the music stops until you choose again." + (x.together ? " " + mixName(x.together) : "") : "The music stops after each song, unless it's a playlist.");
    add("Playlists", "Play right through by themselves, even during a wait. Add songs with the add button on search results or on the song that's playing.");
    add("Votes", "Tap the face while a song plays, or in a song list, and choose from \u201cLove it\u201d to \u201cDon't like it at all\u201d. Everyone has their own vote, everyone can see them, and you can change yours any time. A low vote doesn't block a song.");
    add("Where to search", "The buttons under the search box keep a search inside your playlists, songs played before, rated songs, or songs we both like. Those work during a wait too.");
    add("Favourites", "Songs you search for and play to the end collect there by themselves.");
    add("Game mode", "The picture goes dark after " + x.gameDelay + " seconds and the music carries on. Tap for a pause button. The PIN switches it off.");
    add("Black screen", "The half-filled circle turns the screen black while the music plays. Slide to wake it.");
    if (x.bedtime) add("Bedtime", "Music stops at " + time(x.bedAt) + ", after the song that's playing. You'll see warnings 30, 15 and 5 minutes before. It opens again at " + time(x.wakeAt) + ".");
    add("What's recorded", "Songs, searches and listening time, on this phone only. You can see your listening time, and the person with the PIN can see the log. Anyone who uses the PIN signs for it, and signatures are kept for a week.");
    sheet("How Good Music works", L);
  }

  // ---------- PIN settings ----------
  function mixName(n) { return n <= 0 ? "Whatever YouTube suggests." : n >= 100 ? "Only songs two people have voted up and nobody has voted down. When they run out, the music stops." : "About " + n / 10 + " in 10 songs are ones we both like. The rest are YouTube's suggestions."; }
  async function settings() {
    page = "settings"; live = null; drawing++;
    const P = await send({ m: "profiles" });
    if (P.error) { page = ""; return draw(); }
    const S = V.set, W = await send({ m: "places" });
    const put = async function (o) { const r = await send({ m: "set", set: o }); if (r.error) { page = ""; note("The PIN is needed again."); return draw(); } V = r; const y = scrollY; await settings(); scrollTo(0, y); };
    const on = function (k, label, helpText) { return sw(label, helpText, S[k], function () { put({ [k]: !S[k] }); }); };
    const num = function (k, label, helpText, scale) { const c = scale || 1; return h("label", { class: "num" }, h("span", {}, label, h("small", { text: helpText })), h("input", { type: "number", inputmode: "decimal", step: "any", min: GM.RANGES[k][0] / c, max: GM.RANGES[k][1] / c, value: S[k] / c, onchange: function (e) { if (e.target.value !== "") put({ [k]: e.target.value * c }); } })); };
    const clockIn = function (k, label) { return h("label", { class: "num" }, h("span", { text: label }), h("input", { type: "time", value: S[k], onchange: function (e) { if (e.target.value) put({ [k]: e.target.value }); } })); };
    const card = function (title, kids) { return h("div", { class: "card" }, h("h2", { text: title }), kids); };
    const gone = async function () { V = await send({ m: "view", app: 1 }); settings(); };
    const leave = function () { send({ m: "lock" }); page = ""; load(); };
    $app.replaceChildren(
      h("header", {}, h("button", { type: "button", class: "round", "aria-label": "Close and lock", title: "Close and lock", onclick: leave }, ic("back")), h("div", { class: "who" }, h("h1", { text: "Settings" }), h("p", { text: "For " + V.name + "'s profile" }))),
      card("Profiles", [h("div", {}, P.map(function (p) {
        return h("div", { class: "song person" }, h("img", { src: picSrc(p.avatar), alt: "", width: 44, height: 44, style: "border-radius:50%;object-fit:cover;margin-right:8px" }), h("div", { class: "grow" }, h("b", { text: p.name }), p.current ? h("span", { text: "In use now" }) : null),
          p.current ? null : btn("Use", async function () { V = await send({ m: "profileGo", id: p.id, pin: true }); paint(); settings(); scrollTo(0, 0); }, "quiet"), small("Rename " + p.name, "pen", function () { ask("Rename profile", "Name", p.name, async function (n) { await send({ m: "profileName", id: p.id, name: n }); gone(); }); }),
          p.hasPw ? small("Clear " + p.name + "'s password", "key", function () { sure("Clear " + p.name + "'s password?", "They choose a new one next time.", "Clear", async function () { await send({ m: "pwClear", id: p.id }); gone(); }); }) : null,
          p.current ? null : small("Delete " + p.name, "bin", function () { sure("Delete " + p.name + "?", "Their playlists, favourites, log and settings are deleted for good.", "Delete", async function () { await send({ m: "profileDel", id: p.id }); gone(); }); }));
      })), btn("Add a profile", function () { ask("Add a profile", "Name", "", async function (n) { const r = await send({ m: "profileAdd", name: n }); if (r.error) return r; gone(); }, "Add"); }, "quiet"), h("p", { class: "soft", text: "Everything below is for " + V.name + "'s profile only." })]),
      card("Searching", [on("limits", "Search limits", "The search time, the waits and finishing each song."), num("searchSecs", "Time to find a song", "Seconds"), num("failWaitSecs", "Wait when nothing's picked", "Minutes", 60)]),
      card("What can be played", [num("maxMins", "Longest video", "Minutes. 0 means any length."), on("albums", "Albums can be any length", "The longest video limit doesn't apply to whole albums. An album counts as one song, so searching stays closed until it ends."),
        h("label", { class: "f" }, "Words that mean an album", h("input", { type: "text", value: S.albumWords, onchange: function (e) { put({ albumWords: e.target.value }); } })), on("compilation", "Block compilations", "Long videos made of short clips."), num("chapterSecs", "Shortest average chapter", "Seconds. Videos with chapters this short, on average, are blocked."),
        h("label", { class: "f" }, "Words that mean a compilation", h("input", { type: "text", value: S.words, onchange: function (e) { put({ words: e.target.value }); } })), on("slop", "AI slop filter", "Hides channels on a community list of AI-made videos (AiSList, copied 22 December 2026)."),
        S.allow.length ? h("div", {}, S.allow.map(function (a) { return h("div", { class: "song" }, h("div", { class: "grow" }, h("b", { text: a.name })), small("Stop allowing " + a.name, "bin", async function () { V = await send({ m: "allow", key: a.key, del: true }); settings(); })); })) : null,
        btn("Allow a channel", function () { ask("Allow a channel", "The channel's @name", "@", async function (k) { const r = await send({ m: "allow", key: k }); if (r.error) return r; V = r; settings(); }, "Allow"); }, "quiet")].filter(Boolean)),
      card("Autoplay", [on("autoplay", "Autoplay", "Carry on with songs YouTube suggests."), num("autoplayMax", "Songs that can autoplay", "Then the music stops until something is picked."), h("label", { class: "f" }, "What autoplay picks", h("input", { type: "range", min: 0, max: 100, step: 10, value: S.together, "aria-label": "What autoplay picks", "aria-valuetext": mixName(S.together), oninput: function (e) { document.getElementById("mix").textContent = mixName(+e.target.value); }, onchange: function (e) { put({ together: +e.target.value }); } }), h("span", { class: "ends" }, h("span", { text: "Anything" }), h("span", { text: "Only songs we both like" })), h("small", { id: "mix", text: mixName(S.together) }))]),
      card("Game mode", [on("gameDefault", "On to start with", "Game mode's normal position for this profile."), num("gameDelay", "Bright time", "Seconds before the picture dims.")]),
      card("Keeping the screen awake", [h("p", { class: "soft", text: "With a playlist, autoplay or game mode, Good Music stops the phone locking between songs, but only within " + W.radius + " metres of a place saved here. Anywhere else the music stops after a song if nobody has touched the phone for 2 minutes, so the phone locks as normal if it's lost. Places are shared by all profiles and stay on this phone." }),
        W.places.length ? h("div", {}, W.places.map(function (n, i) { return h("div", { class: "song" }, h("div", { class: "grow" }, h("b", { text: n })), small("Remove " + n, "bin", function () { sure("Remove " + n + "?", "The phone will lock as normal there.", "Remove", async function () { await send({ m: "placeDel", idx: i }); settings(); }); })); })) : h("p", { text: "No places yet, so the phone is left to lock everywhere. Add home first." }),
        btn("Add where I am now", function () {
          ask("Add where you are now", "Name for this place", W.places.length ? "" : "Home", function (n) {
            return new Promise(function (done) {
              if (!n.trim()) { done({ error: "Give it a name." }); return; }
              navigator.geolocation.getCurrentPosition(async function (p) {
                const r = await send({ m: "placeAdd", name: n, lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy });
                done(r); if (!r.error) settings();
              }, function (e) { done({ error: e.code === 1 ? "Location is blocked. Allow it for Firefox in the phone's settings." : "The phone couldn't tell where it is. Try again near a window." }); }, { enableHighAccuracy: true, timeout: 30000, maximumAge: 0 });
            });
          }, "Save this place");
        }, "quiet")]),
      card("Bedtime", [on("bedtime", "Bedtime cutoff", "Warnings show 30, 15 and 5 minutes before."), clockIn("bedAt", "Music stops at"), clockIn("wakeAt", "Opens again at"), V.bedOk ? btn("Put bedtime back on for tonight", async function () { V = await send({ m: "bedOk", on: false }); settings(); }, "quiet") : V.bed ? btn("Open until morning", async function () { V = await send({ m: "bedOk", on: true }); settings(); }, "quiet") : null].filter(Boolean)),
      card("Firefox on this phone", [on("youtubeOnly", "YouTube only", "Any other website goes straight back to Good Music."), on("noPrivate", "Close private tabs", "They close as soon as they open."),
        V.priv === false ? h("p", {}, h("b", { text: "One thing to switch on: " }), "Firefox isn't letting Good Music see private tabs, so it can't close them. In Firefox open Settings, Extensions, Good Music and switch on \u201cRun in private browsing\u201d.") : null, on("chime", "Chime when an ad is caught", "A soft singing bowl.")].filter(Boolean)),
      card("Who used the PIN", [h("p", { class: "soft", text: "Everyone who enters the PIN signs with a finger. Signatures from all profiles are kept for 7 days and can't be cleared sooner." }), btn("See the signatures", async function () {
        const L = await send({ m: "signs" });
        if (L.error) { page = ""; note("The PIN is needed again."); return draw(); }
        sheet("Who used the PIN", [h("div", {}, L.map(function (x) {
          return h("div", { class: "signed" }, h("b", { text: when(x.t) }), h("p", { class: "soft", text: x.why + ", on " + x.who + "'s profile" }), gmSvg(x.s, "Signature"),
            x.did.length ? h("ul", { class: "log" }, x.did.map(function (d) { return h("li", { text: d }); })) : h("p", { class: "soft", text: "Nothing was changed." }));
        }))]);
      })]),
      card("Records", [btn("See the log", async function () {
        const L = await send({ m: "theLog" });
        sheet(V.name + "'s log", L.length ? h("ul", { class: "log" }, L.map(function (e) { return h("li", {}, h("time", { text: when(e.t) }), e.what + (e.a ? ": " + e.a : "")); })) : h("p", { text: "Nothing recorded yet." }));
      }), h("p", { class: "soft", text: "If Good Music was switched off and on again, it notes that it started without Firefox starting. That's a clue, not proof." }), h("div", { class: "wrap" }, btn("Clear the log", function () { sure("Clear the log?", "It can't be brought back.", "Clear", function () { return send({ m: "clear", what: "log" }); }); }, "quiet"), btn("Clear listening times", function () { sure("Clear listening times?", "They can't be brought back.", "Clear", function () { return send({ m: "clear", what: "stats" }); }); }, "quiet"))]),
      card("PIN", [btn("Change the PIN", function () {
        const a = h("input", { type: "password", inputmode: "numeric", autocomplete: "off", maxlength: 8 }), b = h("input", { type: "password", inputmode: "numeric", autocomplete: "off", maxlength: 8 }), err = h("p", { class: "err", role: "alert" });
        const s = sheet("Change the PIN", [h("label", { class: "f" }, "New PIN", a), h("label", { class: "f" }, "New PIN again", b), err, btn("Save", async function () { if (a.value !== b.value) { err.textContent = "The two PINs don't match."; return; } const r = await send({ m: "newPin", pin: a.value }); if (r.error) err.textContent = r.error === "locked" ? "The PIN is needed again. Close the settings and come back." : r.error; else { s.close(); note("PIN changed."); } }, "wide")]);
      }, "quiet")]),
      btn("Done", leave, "wide"), h("p", { class: "mid", style: "color:var(--gm-head);margin-top:14px", text: "Good Music " + browser.runtime.getManifest().version }));
  }

  // ---------- Keeping up to date ----------
  let shape = "";
  const shapeOf = function (v) { return JSON.stringify([v.setup, v.id, v.bed, v.canSearch, v.canStart, v.st && v.st.k, v.st && v.st.free, v.st && v.st.vid]); };
  async function load() {
    V = await send({ m: "view", app: 1 }); skew = (V.now || Date.now()) - Date.now(); shape = shapeOf(V);
    await draw(); note(V.toast);
  }
  let warned = "";
  setInterval(async function () {
    if (!V.setup || document.hidden) return;
    if (live) live();
    const n = await send({ m: "view", app: 1 }), s = shapeOf(n); V = n; note(n.toast);
    const left = n.bedOk ? 0 : GM.bedWarning(now(), n.set), key = left + GM.dayKey(now());
    if (left && warned !== key) { warned = key; const f = h("div", { class: "face" }); f.style.setProperty("--turn", left * 6 + "deg"); const b = sheet("Nearly bedtime", [f, h("h2", { class: "mid", text: left + " minutes to go" })]); setTimeout(b.close, 10000); }
    if (s !== shape) { shape = s; if (page !== "settings" && !$over.childElementCount) draw(); }
  }, 1000);
  document.addEventListener("visibilitychange", function () { if (!document.hidden && page !== "settings" && !$over.childElementCount) load(); });
  load();
})();
