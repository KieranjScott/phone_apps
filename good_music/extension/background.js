// Good Music: the part that runs behind the scenes. It keeps every profile's data (on this phone only), decides what is
// allowed right now, keeps Firefox on YouTube and closes private tabs. It never connects to anything outside.
"use strict";
const APP = browser.runtime.getURL("app.html");
const store = browser.storage.local;
let meta = null;                 // {setup, pin, fails, lockedUntil, current, ids}
let P = {};                      // profile id -> {id, name, avatar, theme, settings, playlists, favs, game, bedOk}
let S = {};                      // profile id -> {st, days, run}
let LOG = {};                    // profile id -> [{t, what, a}]
let SIGNS = [];                  // who used the PIN, shared by all profiles: [{t, why, who, s: strokes, did: [what was changed]}]
let RATES = {};                  // votes, shared by all profiles: song id -> {title, artist, secs, album, v: {profile id: 2 to -2}}
let pending = null;              // the PIN was right and a signature is due: {act, why, until}
let session = null;              // the signature that changes made now belong to
let slop = new Set();
let unlockedUntil = 0;           // the PIN was entered recently (forgotten when Firefox closes)
let toast = "";                  // a message for whichever Good Music screen shows next
let lastQuery = "";
let startReason = "";            // set when Firefox itself starts, or on install and update

browser.runtime.onStartup.addListener(function () { startReason = "firefox"; });
browser.runtime.onInstalled.addListener(function (d) {
  startReason = d.reason;
  ready.then(function () { if (!meta.setup) browser.tabs.create({ url: APP }); });
});

const ready = (async function load() {
  const got = await store.get(["meta", "signs", "rates"]);
  RATES = got.rates || {};
  SIGNS = GM.recentSigns(got.signs || [], Date.now()); if (got.signs && SIGNS.length !== got.signs.length) saveSigns();
  meta = got.meta || { setup: false, pin: null, fails: 0, lockedUntil: 0, current: "", ids: [] };
  for (const id of meta.ids) {
    const r = await store.get(["p:" + id, "s:" + id, "l:" + id]);
    P[id] = r["p:" + id]; P[id].settings = GM.cleanSettings(P[id].settings);
    S[id] = r["s:" + id] || newStats();
    LOG[id] = r["l:" + id] || [];
  }
  fetch(browser.runtime.getURL("data/slop_channels.txt")).then(function (r) { return r.text(); }).then(function (t) {
    slop = new Set(t.split("\n").filter(function (x) { return x && x[0] !== "!"; }));
  }).catch(function () { });
  setTimeout(function () {
    if (!meta.setup) return;
    log(startReason ? "Good Music started" + (startReason === "update" ? " (new version)" : "")
      : "Good Music started without Firefox starting: it may have been switched off and back on");
  }, 3000);
  sweepTabs();
})();

function newStats() { return { st: GM.idle(), days: {}, run: null }; }
function newProfile(name, i) {
  const s = GM.cleanSettings({});
  return { id: "p" + Date.now().toString(36) + i, name: name, avatar: { icon: GM.ICONS[i % GM.ICONS.length] }, theme: "blossom",
    settings: s, playlists: [], favs: {}, game: s.gameDefault, bedOk: 0 };
}
const cur = function () { return P[meta.current]; };
const stats = function () { return S[meta.current]; };
const RADIUS = 100;              // metres
let near = false, nearAt = 0;    // is the phone at one of the saved places? Checked while music plays, at most every 5 minutes.
function checkNear(force) {
  if (!meta.places || !meta.places.length) { near = false; return; }
  if (!force && Date.now() - nearAt < 5 * 60000) return;
  nearAt = Date.now();
  try {
    navigator.geolocation.getCurrentPosition(function (p) {
      near = GM.isNear({ lat: p.coords.latitude, lon: p.coords.longitude, acc: p.coords.accuracy }, meta.places, RADIUS);
    }, function () { near = false; }, { enableHighAccuracy: true, maximumAge: force ? 0 : 120000, timeout: 30000 });
  } catch (e) { near = false; }
}
const saveMeta = function () { return store.set({ meta: meta }); };
const saveP = function (id) { id = id || meta.current; return store.set({ ["p:" + id]: P[id] }); };
const saveS = function (id) { id = id || meta.current; return store.set({ ["s:" + id]: S[id] }); };
const saveSigns = function () { return store.set({ signs: SIGNS }); };
const saveRates = function () { return store.set({ rates: RATES }); };
const isSlop = function (k) { return slop.has(k); };
function log(what, a) {
  const id = meta.current, L = LOG[id];
  if (!L) return;
  L.push(a ? { t: Date.now(), what: what, a: a } : { t: Date.now(), what: what });
  if (L.length > 2000) L.splice(0, L.length - 2000);
  store.set({ ["l:" + id]: L });
}
function act(what, a) {   // something done with the PIN: goes in the log, and beside the signature
  log(what, a);
  if (session && session.did.length < 200) { session.did.push((a ? what + ": " + a : what).slice(0, 300)); saveSigns(); }
}
function setSt(st) { stats().st = st; saveS(); }
function tick() {   // move on anything whose time is up
  if (!meta.setup) return;
  for (let i = 0; i < 3; i++) {
    const st = stats().st, r = GM.advance(st, cur().settings, Date.now());
    if (r[0] === st) return;
    if (r[1] === "failed") log("Search ended with no song picked");
    if (r[1] === "left") log("Left before the end", st.title);
    setSt(r[0]);
  }
}
const bedNow = function () { const n = Date.now(); return GM.isBed(n, cur().settings) && !(cur().bedOk > n); };

// ---------- PIN ----------
async function hash(pin, salt) {
  const enc = new TextEncoder(), key = await crypto.subtle.importKey("raw", enc.encode(pin), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 200000 }, key, 256);
  return Array.from(new Uint8Array(bits)).map(function (b) { return b.toString(16).padStart(2, "0"); }).join("");
}
async function makePin(pin) {
  if (!/^\d{4,8}$/.test(pin)) return false;
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16))).join("-");
  meta.pin = { salt: salt, hash: await hash(pin, salt) };
  return true;
}
async function tryPin(pin) {   // {ok} or {ok:false, wait:seconds}
  const now = Date.now();
  if (meta.lockedUntil > now) return { ok: false, wait: Math.ceil((meta.lockedUntil - now) / 1000) };
  const ok = (await hash(String(pin), meta.pin.salt)) === meta.pin.hash;
  if (ok) meta.fails = 0;
  else {
    meta.fails++;
    log("Wrong PIN entered");
    if (meta.fails % 5 === 0) meta.lockedUntil = Date.now() + 60000 * Math.min(60, Math.pow(2, meta.fails / 5 - 1));
  }
  await saveMeta();
  return { ok: ok, wait: ok ? 0 : Math.max(0, Math.ceil((meta.lockedUntil - Date.now()) / 1000)) };
}
// Each person's own password: any characters, any length. Only a scrambled copy is kept, plus the hint.
async function setPw(p, pw, hint) {
  if (typeof pw !== "string" || !pw) return "Type a password.";
  hint = String(hint || "").trim().slice(0, 100);
  if (hint && hint.toLowerCase().indexOf(pw.toLowerCase()) >= 0) return "The hint gives the password away. Try another hint.";
  const salt = Array.from(crypto.getRandomValues(new Uint8Array(16))).join("-");
  p.pw = { salt: salt, hash: await hash(pw, salt), hint: hint, fails: 0, until: 0 };
  await saveP(p.id); return "";
}
async function tryPw(p, pw) {   // null when right, or {error, hint}
  const now = Date.now(), w = p.pw, wait = function () { return "Too many tries. Wait " + Math.ceil((w.until - Date.now()) / 1000) + " seconds."; };
  if (w.until > now) return { error: wait(), hint: w.hint };
  if ((await hash(String(pw), w.salt)) === w.hash) { w.fails = 0; await saveP(p.id); return null; }
  w.fails++; log("Wrong password for " + p.name);
  if (w.fails % 5 === 0) w.until = Date.now() + 60000 * Math.min(60, Math.pow(2, w.fails / 5 - 1));
  await saveP(p.id);
  return { error: w.until > Date.now() ? wait() : "That's not the password.", hint: w.hint };
}
function askSign(what, why) { pending = { act: what, why: why, until: Date.now() + 5 * 60000 }; log("PIN entered", why); }
const unlocked = function () { return Date.now() < unlockedUntil; };

// ---------- Tabs: YouTube only, and no private tabs ----------
const enforcing = function (what) { return meta && meta.setup && cur().settings[what]; };
function checkTab(tab, url) {
  if (tab.incognito) {
    if (enforcing("noPrivate")) { log("Private tab closed"); browser.tabs.remove(tab.id).catch(function () { }); }
    return;
  }
  if (url && enforcing("youtubeOnly") && !GM.hostOk(url)) {
    let h = ""; try { h = new URL(url).hostname; } catch (e) { }
    log("Sent back from another website", h);
    toast = "Only YouTube is open here.";
    browser.tabs.update(tab.id, { url: APP }).catch(function () { });
  }
}
browser.tabs.onCreated.addListener(function (tab) { ready.then(function () { checkTab(tab, tab.url); }); });
browser.tabs.onUpdated.addListener(function (id, change, tab) { if (change.url) ready.then(function () { checkTab(tab, change.url); }); });
function sweepTabs() { browser.tabs.query({}).then(function (ts) { ts.forEach(function (t) { checkTab(t, t.url); }); }).catch(function () { }); }
if (browser.browserAction && browser.browserAction.onClicked) browser.browserAction.onClicked.addListener(function () { browser.tabs.create({ url: APP }); });

// ---------- What the pages ask for ----------
function view() {
  tick();
  const now = Date.now();
  if (!meta.setup) return { setup: false, now: now };
  const p = cur(), st = stats().st;
  const l = st.k === "playing" && st.src === "list" ? list(st.list) : null;
  return { setup: true, now: now, ahead: l ? l.songs.slice(st.idx + 1).map(function (v) { return v.secs || 0; }) : [], id: p.id, name: p.name, avatar: p.avatar, theme: p.theme, set: p.settings, st: st, near: near, game: p.game,
    bed: bedNow(), bedOk: p.bedOk > now, canSearch: GM.canSearch(st, p.settings), canStart: GM.canStart(st, p.settings), unlocked: unlocked(),
    lists: p.playlists.map(function (l) { return { id: l.id, name: l.name, n: l.songs.length }; }), votes: st.k === "playing" ? votes(st.vid) : { others: [] } };
}
// What everyone thinks of a song: {mine, others: [[name, vote]]}
function votes(vid) {
  const v = RATES[vid] ? RATES[vid].v : {};
  return { mine: v[meta.current], others: meta.ids.filter(function (id) { return id !== meta.current && v[id] !== undefined; }).map(function (id) { return [P[id].name, v[id]]; }) };
}
const best = function (a, b) { return GM.score(RATES[b]) - GM.score(RATES[a]) || RATES[a].title.localeCompare(RATES[b].title); };
// Songs to search within: "lists" (own playlists), "played", "rated" or "both"
function songs(scope) {
  const p = cur(), out = {}, add = function (id, s) { if (!out[id]) out[id] = { id: id, title: s.title, artist: s.artist, secs: s.secs || 0 }; };
  if (scope === "lists") p.playlists.forEach(function (l) { l.songs.forEach(function (s) { add(s.id, s); }); });
  if (scope === "played") {
    Object.keys(p.favs).sort(function (a, b) { return p.favs[b].last - p.favs[a].last; }).forEach(function (id) { add(id, p.favs[id]); });
    const d = stats().days;
    Object.keys(d).sort().reverse().forEach(function (k) { for (const id in d[k].songs) add(id, { title: d[k].songs[id][1], artist: d[k].songs[id][2] }); });
  }
  if (scope === "rated" || scope === "both") Object.keys(RATES).filter(function (id) { return scope === "rated" || GM.bothLike(RATES[id]); }).sort(best).forEach(function (id) { add(id, RATES[id]); });
  return Object.keys(out).map(function (id) { return Object.assign(out[id], { votes: votes(id) }); });
}
function own(vid) { return ["played", "lists", "rated"].reduce(function (f, k) { return f || songs(k).find(function (s) { return s.id === vid; }); }, null); }
function ours() {   // songs we both like, in a random order, for autoplay
  const L = Object.keys(RATES).filter(function (id) { return GM.bothLike(RATES[id]); }).map(function (id) { const r = RATES[id]; return { id: id, title: r.artist + " - " + r.title, author: r.artist, secs: r.secs, album: r.album }; });
  for (let i = L.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)), t = L[i]; L[i] = L[j]; L[j] = t; }
  return L;
}
const toApp = function (tabId) { browser.tabs.update(tabId, { url: APP }).catch(function () { }); return { go: "app" }; };
const watchUrl = function (vid, pos) { return "https://m.youtube.com/watch?v=" + encodeURIComponent(vid) + (pos > 5 ? "&t=" + Math.floor(pos) + "s" : ""); };
const list = function (id) { return cur().playlists.find(function (l) { return l.id === id; }); };
const song = function (v) { return { id: String(v.id), title: String(v.title || "").slice(0, 200), artist: String(v.artist || "").slice(0, 100), secs: +v.secs || 0 }; };
const validId = function (id) { return typeof id === "string" && /^[\w-]{6,20}$/.test(id); };

// A YouTube page has opened (or changed). Decide whether it may stay.
function page(m, tabId) {
  const pg = GM.pageKind(m.url), now = Date.now(), set = cur().settings;
  tick();
  let st = stats().st;
  if (pg.kind === "other") return {};
  if (pg.kind === "elsewhere") return set.limits || bedNow() ? toApp(tabId) : {};
  if (pg.kind === "watch") {
    if (st.k === "playing" && st.vid === pg.vid) return {};
    if (bedNow()) return toApp(tabId);
    if (set.limits && !(st.k === "searching" || st.k === "idle" || (st.k === "playing" && st.free))) return toApp(tabId);
    setSt(GM.startSong(pg.vid, "pick", now, { prev: st.k === "searching" ? st : null }));
    return {};
  }
  // Any page for browsing: home, results, channels
  if (bedNow()) return toApp(tabId);
  if (pg.query && pg.query !== lastQuery) { lastQuery = pg.query; log("Searched for", pg.query); }
  if (!set.limits) return {};
  if (st.k !== "searching") return toApp(tabId);
  if (pg.query) setSt(Object.assign({}, st, { last: m.url }));
  return {};
}
// Regular check-in from an open YouTube page.
function beat(m, tabId) {
  tick();
  const now = Date.now(), st = stats().st, set = cur().settings, pg = GM.pageKind(m.url);
  if (pg.kind === "watch") {
    const mine = st.k === "playing" && st.vid === m.vid;
    if (mine) {
      checkNear(false);
      st.endsAt = now + Math.max(5, (m.dur > 0 && !m.ad ? m.dur - m.pos : 180)) * 1000;
      if (!m.ad && m.dur > 0) { st.pos = m.pos; st.vol = Math.round(m.vol * 100); }
      if (m.secs > 0) {
        GM.addListening(stats(), now, Math.min(30, m.secs), m.dark);
      }
      saveS();
    } else if (set.limits || bedNow()) return Object.assign(view(), toApp(tabId));
  } else if (pg.kind === "browse") {
    if (bedNow() || (set.limits && st.k !== "searching")) return Object.assign(view(), toApp(tabId));
  }
  return view();
}
// The page has read the video's details: is it allowed?
function details(m, tabId) {
  const st = stats().st, set = cur().settings, now = Date.now(), v = m.v;
  if (st.k !== "playing" || st.vid !== v.id) return {};
  const why = GM.checkVideo(v, set, isSlop), t = GM.tidy(v.title, v.author);
  if (!why) {
    if (st.src === "pick" || st.src === "auto") { st.title = t.title; st.artist = t.artist; }
    st.secs = v.secs;
    st.endsAt = Math.max(st.endsAt, now + 45000);
    if (!st.logged) { st.logged = true; log({ pick: "Picked", fav: "From saved music", list: "From a playlist", auto: "Autoplay" }[st.src], st.title + " by " + st.artist); }
    saveS();
    return {};
  }
  log("Blocked (" + why + ")", t.title);
  toast = GM.REASONS[why];
  if (st.src === "auto" || st.src === "list") return Object.assign(finished({ vid: st.vid, candidates: m.candidates || [], skipped: true }, tabId), { skipped: true });
  if (st.prev) {
    const back = GM.advance(st.prev, set, now)[0];
    setSt(back);
    if (back.k === "searching" && back.last) { browser.tabs.update(tabId, { url: back.last }).catch(function () { }); return { go: "results" }; }
  } else setSt(GM.idle());
  if (!set.limits) return { note: takeToast() };
  return toApp(tabId);
}
function finished(m, tabId) {
  const st = stats().st, p = cur(), now = Date.now();
  if (st.k !== "playing" || st.vid !== m.vid) return {};
  if (!m.skipped) {
    log("Finished", (st.title || st.vid) + (st.vol !== undefined ? " (YouTube volume " + st.vol + "%)" : ""));
    const f = p.favs[st.vid], day = GM.dayKey(now), d = stats().days[day] || (stats().days[day] = { total: 0, dark: 0, longest: 0, songs: {} });
    if (f) { f.plays++; f.last = now; }
    else if (st.src === "pick" && !(p.dropped || {})[st.vid]) p.favs[st.vid] = { title: st.title || "Unknown song", artist: st.artist || "Unknown artist", secs: st.secs || 0, plays: 1, last: now };
    const c = d.songs[st.vid] || (d.songs[st.vid] = [0, st.title || st.vid, st.artist || ""]);
    c[0]++;
    saveP();
  }
  const r = GM.afterSong(Object.assign({}, st, { bedOk: p.bedOk }), p.settings, now, st.src === "list" ? list(st.list) : null, m.candidates || [], isSlop, ours());
  setSt(r.st); upNext = r.play ? r.st : null;
  if (r.play) return { play: r.play.id, title: r.st.title };
  if (!p.settings.limits && !bedNow()) return { stay: true };
  return toApp(tabId);
}
let upNext = null;   // the song that comes next, in case the music was stopped to let the phone lock
const takeToast = function () { const t = toast; toast = ""; return t; };

const SETTING = { limits: "search limits", searchSecs: "time to find a song (seconds)", failWaitSecs: "wait when nothing's picked (seconds)", maxMins: "longest video (minutes)", albums: "albums can be any length", albumWords: "album words",
  compilation: "block compilations", chapterSecs: "shortest average chapter (seconds)", words: "compilation words", slop: "AI slop filter", autoplay: "autoplay",
  autoplayMax: "songs that can autoplay", together: "autoplay from songs we both like (percent)", gameDefault: "game mode on to start with", gameDelay: "bright time (seconds)", bedtime: "bedtime cutoff", bedAt: "music stops at",
  wakeAt: "opens again at", youtubeOnly: "YouTube only", noPrivate: "close private tabs", chime: "ad chime" };
const NEED_PIN = ["set", "profileAdd", "profileDel", "profileName", "pwClear", "newPin", "bedOk", "clear", "allow", "theLog", "places", "placeAdd", "placeDel", "signs"];
async function handle(m, sender) {
  await ready;
  const tabId = sender.tab ? sender.tab.id : -1, now = Date.now();
  if (m.m === "view") return Object.assign(view(), m.app ? { toast: takeToast(), priv: await browser.extension.isAllowedIncognitoAccess() } : {});
  if (!meta.setup) {
    if (m.m !== "setup") return { setup: false };
    if (!(await makePin(m.pin))) return { error: "The PIN needs 4 to 8 numbers." };
    const names = m.names.map(function (n) { return String(n).trim().slice(0, 20); }).filter(Boolean);
    if (!names.length) return { error: "Type at least one name." };
    names.forEach(function (n, i) { const p = newProfile(n, i); P[p.id] = p; S[p.id] = newStats(); LOG[p.id] = []; meta.ids.push(p.id); });
    meta.current = meta.ids[0]; meta.setup = true;
    for (const id of meta.ids) { await saveP(id); await saveS(id); }
    await saveMeta();
    log("Good Music set up");
    sweepTabs();
    return view();
  }
  if (NEED_PIN.indexOf(m.m) >= 0) {
    if (!unlocked()) return { error: "locked" };
    unlockedUntil = now + 5 * 60000;
  }
  tick();
  const p = cur();
  switch (m.m) {
    // From YouTube pages
    case "page": { const r = page(m, tabId); return Object.assign(view(), r, r.go ? {} : { note: takeToast() }); }
    case "beat": return beat(m, tabId);
    case "touched": if (stats().st.k === "searching" && stats().st.fresh) setSt(GM.searchTouched(stats().st, p.settings, now)); return view();
    case "details": return details(m, tabId);
    case "finished": return finished(m, tabId);
    case "tiles": return m.v.map(function (v) { return GM.checkVideo(v, p.settings, isSlop); });
    case "resume": {
      if (bedNow() || !upNext || upNext.vid !== m.vid) return toApp(tabId);
      setSt(Object.assign({}, upNext, { endsAt: now + 45000 })); return {};
    }
    case "bright": {   // brighten a dimmed picture until the music stops
      const r = await tryPin(m.pin);
      if (r.ok) askSign("bright", "Clear dark mode");
      return r;
    }
    case "sign": {   // the PIN only counts once it's been signed for
      if (!pending || pending.until < now) { pending = null; return { error: "That took too long. Type the PIN again." }; }
      const s = GM.cleanSign(m.s);
      if (!s) return { error: "Write your name or initials in the box." };
      const job = pending; pending = null;
      session = { t: now, why: job.why, who: p.name, s: s, did: [] };
      SIGNS = GM.recentSigns(SIGNS.concat(session), now); await saveSigns();
      if (job.act === "unlock") unlockedUntil = Date.now() + 5 * 60000;
      else {
        if (stats().st.k === "playing") { stats().st.bright = true; saveS(); act("Dimmed picture brightened with the PIN"); }
        session = null; unlockedUntil = 0;
      }
      return { ok: true, view: view() };
    }
    case "app": return toApp(tabId);

    // Starting music from Good Music's own screens
    case "search": {
      const q = String(m.q || "").trim(), st = stats().st;
      if (bedNow() || !GM.canSearch(st, p.settings)) return view();
      const url = "https://m.youtube.com/" + (q ? "results?search_query=" + encodeURIComponent(q) : "");
      if (st.k === "searching") { if (q) setSt(Object.assign({}, st, { last: url })); browser.tabs.update(tabId, { url: q ? url : st.last }); }
      else { setSt(GM.startSearch(p.settings, now, url)); browser.tabs.update(tabId, { url: url }); }
      return {};
    }
    case "play": {
      if (bedNow() || !GM.canStart(stats().st, p.settings)) return view();
      let v, extra;
      if (m.list) {
        const l = list(m.list); v = l && l.songs[m.idx || 0];
        if (!v) return view();
        extra = { list: l.id, idx: m.idx || 0 };
      } else { v = own(m.vid); if (!v) return view(); }
      setSt(GM.startSong(v.id, m.list ? "list" : "fav", now, Object.assign({ title: v.title, artist: v.artist }, extra)));
      browser.tabs.update(tabId, { url: watchUrl(v.id) });
      return {};
    }
    case "back": {   // back to the song or the results
      const st = stats().st;
      if (st.k === "playing") browser.tabs.update(tabId, { url: watchUrl(st.vid, st.pos) });
      else if (st.k === "searching") browser.tabs.update(tabId, { url: st.last });
      return {};
    }

    // Playlists and favourites
    case "lists": return { playlists: p.playlists, favs: p.favs };
    case "listNew": {
      const name = String(m.name || "").trim().slice(0, 40);
      if (!name) return { error: "Give it a name." };
      const l = { id: "l" + now.toString(36), name: name, songs: [] };
      p.playlists.push(l); await saveP(); return { id: l.id };
    }
    case "listName": { const l = list(m.id), n = String(m.name || "").trim().slice(0, 40); if (l && n) { l.name = n; await saveP(); } return {}; }
    case "listDel": p.playlists = p.playlists.filter(function (l) { return l.id !== m.id; }); await saveP(); return {};
    case "listAdd": {
      const l = list(m.id);
      if (!l || !validId(m.v && m.v.id)) return { error: "That couldn't be added." };
      const why = GM.checkVideo(m.v, p.settings, isSlop);
      if (why) return { error: GM.REASONS[why] };
      if (l.songs.some(function (x) { return x.id === m.v.id; })) return { error: "It's already in " + l.name + "." };
      l.songs.push(song(m.v.author === undefined ? m.v : Object.assign({}, m.v, GM.tidy(m.v.title, m.v.author))));
      await saveP(); return { ok: "Added to " + l.name + "." };
    }
    case "songDel": { const l = list(m.id); if (l) { l.songs.splice(m.idx, 1); await saveP(); } return {}; }
    case "songMove": {
      const l = list(m.id), to = m.idx + m.by;
      if (l && l.songs[m.idx] && to >= 0 && to < l.songs.length) { l.songs.splice(to, 0, l.songs.splice(m.idx, 1)[0]); await saveP(); }
      return {};
    }
    case "songs": return songs(m.scope);
    case "vote": {   // n is 2 (love it) to -2 (don't like it at all), or null to take the vote back
      const v = m.v || {}, has = GM.FACES.find(function (f) { return f[0] === m.n; });
      if (!validId(v.id) || (!has && m.n !== null)) return { error: "That vote couldn't be saved." };
      const t = v.author === undefined ? song(v) : song(Object.assign({}, v, GM.tidy(v.title, v.author))), rec = RATES[v.id] || (RATES[v.id] = { title: t.title, artist: t.artist, secs: t.secs, album: !!v.album, v: {} });
      if (!rec.secs) rec.secs = t.secs;
      if (has) rec.v[p.id] = m.n; else delete rec.v[p.id];
      if (!Object.keys(rec.v).length) delete RATES[v.id];
      await saveRates(); log(has ? "Voted \u201c" + has[1] + "\u201d" : "Vote taken back", rec.title);
      return votes(v.id);
    }
    case "favDel": delete p.favs[m.vid]; p.dropped = p.dropped || {}; p.dropped[m.vid] = 1; await saveP(); return {};

    // Quick settings: no PIN
    case "gameOn": if (!p.game) { p.game = true; log("Game mode switched on"); await saveP(); } return view();
    case "gameOff": if (!unlocked()) return { error: "locked" }; p.game = false; act("Game mode switched off"); await saveP(); return view();
    case "look":
      if (GM.THEMES.indexOf(m.theme) >= 0) p.theme = m.theme;
      if (GM.ICONS.indexOf(m.icon) >= 0) p.avatar = { icon: m.icon };
      if (typeof m.photo === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(m.photo) && m.photo.length < 300000) p.avatar = { photo: m.photo };
      await saveP(); return view();
    case "stats": return { days: stats().days, today: GM.dayKey(now) };

    // PIN settings
    case "unlock": { const r = await tryPin(m.pin); if (r.ok) askSign("unlock", String(m.why || "PIN settings").slice(0, 60)); return r; }
    case "lock": unlockedUntil = 0; session = null; pending = null; return {};
    case "set": {
      const before = p.settings;
      p.settings = GM.cleanSettings(Object.assign({}, before, m.set));
      if (p.settings.gameDefault !== before.gameDefault) p.game = p.settings.gameDefault;
      act("Setting changed", Object.keys(m.set).map(function (k) { const v = p.settings[k]; return (SETTING[k] || k) + (v === true ? " on" : v === false ? " off" : " from " + before[k] + " to " + v); }).join(", "));
      await saveP(); sweepTabs(); return view();
    }
    case "bedOk": p.bedOk = m.on ? GM.nextTime(now, p.settings.wakeAt) : 0; act(m.on ? "Opened after bedtime with the PIN" : "Bedtime put back"); await saveP(); return view();
    case "profiles": return meta.ids.map(function (id) { return { id: id, name: P[id].name, avatar: P[id].avatar, hasPw: !!P[id].pw, current: id === meta.current }; });
    case "profileGo": {
      const to = P[m.id];
      if (!to) return view();
      if (!(m.pin && unlocked())) {   // from the main screen: their password, chosen the first time
        if (to.pw) { const bad = await tryPw(to, m.pw); if (bad) return bad; }
        else { const why = await setPw(to, m.pw, m.hint); if (why) return { error: why }; log(to.name + " chose a password"); }
      }
      meta.current = m.id; await saveMeta(); act("Changed to " + P[m.id].name + "'s profile"); sweepTabs(); return view();
    }
    case "pwSet": {   // the person using it now sets or changes their own
      if (p.pw) { const bad = await tryPw(p, m.old); if (bad) return bad; }
      const why = await setPw(p, m.pw, m.hint); if (why) return { error: why };
      log("Password changed"); return {};
    }
    case "pwClear": if (P[m.id]) { delete P[m.id].pw; await saveP(m.id); act("Password cleared", P[m.id].name); } return {};
    case "profileAdd": {
      const n = String(m.name || "").trim().slice(0, 20);
      if (!n) return { error: "Type a name." };
      const np = newProfile(n, meta.ids.length); P[np.id] = np; S[np.id] = newStats(); LOG[np.id] = []; meta.ids.push(np.id);
      await saveP(np.id); await saveS(np.id); await saveMeta(); act("Profile added", n); return {};
    }
    case "profileName": { const n = String(m.name || "").trim().slice(0, 20); if (P[m.id] && n) { act("Profile renamed", P[m.id].name + " to " + n); P[m.id].name = n; await saveP(m.id); } return {}; }
    case "profileDel":
      if (m.id === meta.current || !P[m.id]) return { error: "Change to another profile first." };
      act("Profile deleted", P[m.id].name);
      meta.ids = meta.ids.filter(function (x) { return x !== m.id; }); delete P[m.id]; delete S[m.id]; delete LOG[m.id];
      for (const id in RATES) { delete RATES[id].v[m.id]; if (!Object.keys(RATES[id].v).length) delete RATES[id]; }
      await saveRates();
      await saveMeta(); await store.remove(["p:" + m.id, "s:" + m.id, "l:" + m.id]); return {};
    case "newPin": if (!(await makePin(m.pin))) return { error: "The PIN needs 4 to 8 numbers." }; await saveMeta(); act("PIN changed"); return {};
    case "places": return { places: (meta.places || []).map(function (x) { return x.name; }), radius: RADIUS };
    case "placeAdd": {
      const n = String(m.name || "").trim().slice(0, 30), lat = Number(m.lat), lon = Number(m.lon);
      if (!n) return { error: "Give it a name." };
      if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180) || !(m.acc <= 100)) return { error: "The phone isn't sure enough where it is. Try again near a window." };
      meta.places = (meta.places || []).concat({ name: n, lat: Math.round(lat * 1e4) / 1e4, lon: Math.round(lon * 1e4) / 1e4 });   // to about 10 m
      await saveMeta(); act("Place added for keeping the screen awake", n); checkNear(true); return {};
    }
    case "placeDel": { const x = (meta.places || []).splice(m.idx, 1)[0]; await saveMeta(); if (x) act("Place removed", x.name); nearAt = 0; near = false; checkNear(true); return {}; }
    case "signs": SIGNS = GM.recentSigns(SIGNS, now); saveSigns(); return SIGNS.slice().reverse();
    case "theLog": return LOG[meta.current].slice(-400).reverse();
    case "clear":
      if (m.what === "log") { LOG[meta.current] = []; act("Log cleared for " + p.name); }
      if (m.what === "stats") { stats().days = {}; stats().run = null; await saveS(); act("Listening times cleared for " + p.name); }
      return {};
    case "allow": {   // m.key is a channel's @handle or its UC... number
      const key = String(m.key || "").trim(), k = key[0] === "@" ? key.toLowerCase() : key;
      if (m.del) { p.settings.allow = p.settings.allow.filter(function (a) { return a.key !== k; }); act("Channel no longer allowed", key); }
      else if (/^(@[^\s/]{2,60}|UC[\w-]{20,24})$/.test(k)) { p.settings.allow.push({ key: k, name: key }); act("Channel allowed", key); }
      else return { error: "Type the channel's @name, for example @somechannel." };
      await saveP(); return view();
    }
  }
  return {};
}
browser.runtime.onMessage.addListener(function (m, sender) { return handle(m, sender); });
