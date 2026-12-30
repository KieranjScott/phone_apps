// Good Music on YouTube's own pages (Firefox, Android or desktop). It:
// 1. Hides Shorts (with good_music.css) and videos the settings don't allow, and opens any Shorts link in the normal player.
// 2. Turns ads down to 5%, speeds them up 16x and taps Skip.
// 3. Shows the bar at the bottom: countdown while searching, buttons while a song plays.
// 4. Plays the next song (autoplay or playlist), dims the picture in game mode, gives bedtime warnings and counts listening.
// The rules are in core.js and the decisions are made in background.js. It makes no connections of its own.
(function () {
  "use strict";
  const VERSION = browser.runtime.getManifest().version;
  const AD_SCALE = 0.05;          // ads play at 5% of whatever the volume was before the ad. Set to 0 to mute ads.
  const AD_SPEED = 16;            // ads play 16 times faster (the most browsers allow). Set to 1 for normal speed.
  const CHIME_VOLUME = 0.25, CHIME_GAP_MS = 20000;
  const html = document.documentElement;
  const send = function (m) { return browser.runtime.sendMessage(m).catch(function () { return {}; }); };

  let V = { setup: false };       // the latest answer from background.js
  let skew = 0;
  let vid = "";                   // the video this page is meant to be playing
  let leaving = false;            // this page is on its way to somewhere else

  // ---------- Small helpers ----------
  function h(tag, props) {
    const e = document.createElement(tag);
    for (const k in props || {}) {
      if (k === "on") for (const n in props.on) e.addEventListener(n, props.on[n]);
      else if (k === "text") e.textContent = props.text;
      else if (props[k] !== null && props[k] !== undefined) e.setAttribute(k, props[k]);
    }
    for (let i = 2; i < arguments.length; i++) if (arguments[i]) e.append(arguments[i]);
    return e;
  }
  function icon(d, size) {
    const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
    s.setAttribute("viewBox", "0 0 24 24"); s.setAttribute("width", size || 24); s.setAttribute("height", size || 24); s.setAttribute("aria-hidden", "true");
    p.setAttribute("d", d); p.setAttribute("fill", "none"); p.setAttribute("stroke", "currentColor"); p.setAttribute("stroke-width", "2.2");
    p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
    s.append(p); return s;
  }
  const I = { home: "M3 11l9-8 9 8M6 9.500V20h12V9.500", add: "M4 6h12M4 11h8M4 16h6M17 11v9M12.500 15.500h9", game: "M7 8h10a5 5 0 0 1 5 5c0 5-4 5-5.500 2h-9C6 18 2 18 2 13a5 5 0 0 1 5-5zM8 10.500v4M6 12.500h4M16 11.500h.01M18 13.500h.01",
    black: "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM12 3v18M9 5v14M6 7v10", pause: "M8 5v14M16 5v14", play: "M7 4l13 8-13 8z", moon: "M20 14.500A8.500 8.500 0 1 1 9.500 4a7 7 0 0 0 10.500 10.500z", lock: "M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3" };
  const wait = function (ms) { return new Promise(function (r) { setTimeout(r, ms); }); };

  // ---------- Everything Good Music draws sits in one box, moved into the player when it goes full screen ----------
  const root = h("div", { id: "gm-root" });
  function place() {
    const f = document.fullscreenElement;
    if (f && f.tagName !== "VIDEO") { if (root.parentNode !== f) f.append(root); }
    else if (root.parentNode !== html) html.append(root);
  }
  place();
  document.addEventListener("fullscreenchange", place);
  let noteT = 0;
  function note(text, ms) {
    if (!text) return;
    const old = document.getElementById("gm-note"); if (old) old.remove();
    root.append(h("div", { id: "gm-note", role: "status", text: text }));
    clearTimeout(noteT); noteT = setTimeout(function () { const n = document.getElementById("gm-note"); if (n) n.remove(); }, ms || 5000);
  }

  // ---------- Singing-bowl chime when an ad is caught (made by the browser, no sound file) ----------
  let audioCtx = null, lastChime = 0;
  function chime() {
    if ((V.set && !V.set.chime) || Date.now() - lastChime < CHIME_GAP_MS) return;
    lastChime = Date.now();
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const t = audioCtx.currentTime, out = audioCtx.createGain();
      out.gain.value = CHIME_VOLUME; out.connect(audioCtx.destination);
      [[1, 1, 6], [1.006, 0.6, 6], [2.71, 0.45, 4], [2.72, 0.3, 4], [5.15, 0.2, 2.5], [8.4, 0.1, 1.5]].forEach(function (p) {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = "sine"; o.frequency.value = 196 * p[0];
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(p[1] * 0.3, t + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, t + p[2]);
        o.connect(g); g.connect(out); o.start(t); o.stop(t + p[2] + 0.1);
      });
    } catch (e) { /* no sound available: carry on silently */ }
  }

  // ---------- Shorts: any Shorts link opens as a normal video ----------
  function shortsToWatch(url) {
    const m = /^\/shorts\/([A-Za-z0-9_-]{6,})/.exec(url.pathname);
    return m ? url.origin + "/watch?v=" + m[1] : null;
  }
  function redirectIfShorts() { const to = shortsToWatch(location); if (to) location.replace(to); return !!to; }
  if (redirectIfShorts()) return;
  document.addEventListener("click", function (e) {
    const a = e.target && e.target.closest && e.target.closest('a[href*="/shorts/"]');
    if (!a) return;
    const to = shortsToWatch(new URL(a.href, location.href));
    if (to) { e.preventDefault(); e.stopPropagation(); location.assign(to); }
  }, true);

  // ---------- YouTube's player ----------
  const SKIP_SELECTORS = ".ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, " +
    ".ytp-ad-skip-button-slot button, ytm-skip-ad-button button, .ytm-skip-ad-button, " +
    ".ytp-ad-skip-button-container button, button[id^='skip-button']";
  function adPlaying() {
    return !!document.querySelector(".html5-video-player.ad-showing, .html5-video-player.ad-interrupting, " +
      "ytm-companion-ad-renderer .ad-showing, .ytp-ad-player-overlay, .ytp-ad-player-overlay-layout");
  }
  function mainVideo() { return document.querySelector(".html5-video-player video, video.html5-main-video, video"); }
  function player() {   // the page's own player object, which knows the title, length and description
    const el = document.getElementById("movie_player") || document.querySelector(".html5-video-player");
    return el ? el.wrappedJSObject || el : null;
  }
  function fromAlbum(url, id) { return url.searchParams.get("v") === id && /^OLAK5uy_/.test(url.searchParams.get("list") || ""); }   // YouTube's own album lists start this way
  function playerInfo() {
    try {
      const r = player().getPlayerResponse(), d = r && r.videoDetails;
      if (!d || !d.videoId) return null;
      let handle = "";
      try { handle = (/\/(@[^/?]+)/.exec(decodeURIComponent(r.microformat.playerMicroformatRenderer.ownerProfileUrl)) || [])[1] || ""; } catch (e) { }
      const secs = +d.lengthSeconds || 0;
      return { id: String(d.videoId), title: String(d.title || ""), author: String(d.author || ""), channelId: String(d.channelId || ""), handle: handle,
        secs: secs, live: !!d.isLive, album: fromAlbum(new URL(location.href), String(d.videoId)), stamps: GM.countStamps(String(d.shortDescription || ""), secs), chapters: 0 };
    } catch (e) { return null; }
  }
  function infoFromPage(v) {   // a rougher version for when the player won't say
    const t = document.querySelector(".slim-video-information-title, ytm-slim-video-metadata-section-renderer h2, ytd-watch-metadata h1, h1");
    const c = document.querySelector("ytm-slim-owner-renderer a[href*='/@'], ytd-video-owner-renderer a[href*='/@'], a[href^='/@']");
    return { id: vid, title: (t && t.textContent.trim()) || document.title.replace(/ - YouTube$/, ""), author: c ? c.textContent.trim().split("\n")[0] : "",
      handle: c ? (/\/(@[^/?]+)/.exec(decodeURIComponent(c.getAttribute("href"))) || [])[1] || "" : "",
      secs: v && isFinite(v.duration) ? v.duration : 0, live: !!v && v.duration === Infinity, album: fromAlbum(new URL(location.href), vid), stamps: 0, chapters: 0 };
  }

  // ---------- Ads: quieter, faster, skipped ----------
  let savedVolume = null, ourVolume = null, savedRate = null;
  function checkAds() {
    const v = mainVideo();
    if (!v) return;
    if (adPlaying()) {
      if (savedVolume === null) { savedVolume = v.volume; chime(); }
      const target = savedVolume * AD_SCALE;
      if (Math.abs(v.volume - target) > 0.001 && (ourVolume === null || v.volume === ourVolume || v.volume > target)) { v.volume = target; ourVolume = v.volume; }
      if (savedRate === null) savedRate = v.playbackRate || 1;
      if (v.playbackRate !== AD_SPEED) { try { v.playbackRate = AD_SPEED; } catch (e) { /* speed refused */ } }
      const b = document.querySelector(SKIP_SELECTORS);
      if (b && b.offsetParent !== null) b.click();
    } else if (savedVolume !== null) {
      if (ourVolume === null || Math.abs(v.volume - ourVolume) < 0.01) v.volume = savedVolume;
      if (savedRate !== null && v.playbackRate === AD_SPEED) { try { v.playbackRate = savedRate; } catch (e) { } }
      savedVolume = null; ourVolume = null; savedRate = null;
    }
  }
  setInterval(checkAds, 300);

  // ---------- Video tiles in search results and suggestions ----------
  const TILE = "ytm-video-with-context-renderer, ytm-compact-video-renderer, ytm-rich-item-renderer, ytm-media-item, ytd-video-renderer, " +
    "ytd-rich-item-renderer, ytd-compact-video-renderer, ytd-grid-video-renderer, yt-lockup-view-model, ytm-playlist-video-renderer";
  function text(el, sel) { const x = el.querySelector(sel); return x ? x.textContent.trim() : ""; }
  function readTile(el) {
    const a = el.querySelector('a[href*="/watch?"]');
    if (!a) return null;
    const u = new URL(a.getAttribute("href"), location.href), id = u.searchParams.get("v");
    if (!id) return null;
    let secs = 0, live = false;
    el.querySelectorAll("[class*='time-status'], [class*='badge-shape'], badge-shape, ytm-thumbnail-overlay-time-status-renderer").forEach(function (b) {
      if (!secs) secs = GM.toSecs(b.textContent);
      if (/^\s*live\s*$/i.test(b.textContent)) live = true;
    });
    const c = el.querySelector('a[href*="/@"]'), hm = c && /\/(@[^/?]+)/.exec(decodeURIComponent(c.getAttribute("href")));
    return { id: id, secs: secs, live: live, album: fromAlbum(u, id), handle: hm ? hm[1] : "", mix: /^RD/.test(u.searchParams.get("list") || ""),
      title: text(el, "h3, h4, #video-title, .media-item-headline, [class*='metadata-view-model'] [class*='title']") || a.getAttribute("aria-label") || "",
      author: text(el, "ytd-channel-name, .ytm-badge-and-byline-item-byline, [class*='byline'], [class*='metadata-row']").split("\n")[0].trim() };
  }
  function tiles() { return Array.from(document.querySelectorAll(TILE)).filter(function (el) { return !el.parentElement.closest(TILE); }); }
  function candidates() {
    const seen = {}, out = [];
    tiles().forEach(function (el) { const t = readTile(el); if (t && !t.mix && !seen[t.id] && t.id !== vid) { seen[t.id] = 1; out.push(t); } });
    return out.slice(0, 40);
  }
  let filtering = false;
  async function filterTiles() {
    if (filtering || !V.setup) return;
    const todo = [];
    tiles().forEach(function (el) {
      const t = readTile(el);
      if (!t) return;
      const mark = t.id + "|" + t.secs + "|" + t.title.length;
      if (el.getAttribute("data-gm") !== mark) { el.setAttribute("data-gm", mark); todo.push([el, t]); }
    });
    if (!todo.length) return;
    filtering = true;
    const why = await send({ m: "tiles", v: todo.map(function (x) { return x[1]; }) });
    todo.forEach(function (x, i) {
      const el = x[0], bad = (Array.isArray(why) && why[i]) || (x[1].mix && V.set.compilation);
      if (bad) el.setAttribute("data-gm-hide", ""); else el.removeAttribute("data-gm-hide");
      const old = el.querySelector(".gm-tile-add"); if (old) old.remove();
      if (!bad) {
        const b = h("button", { class: "gm-tile-add", type: "button", "aria-label": "Add to a playlist" }, icon(I.add, 20));
        b.addEventListener("click", function (e) { e.preventDefault(); e.stopPropagation(); addSheet(readTile(el) || x[1]); }, true);
        el.append(b);
      }
    });
    filtering = false;
  }

  // ---------- Pop-up sheets: add to a playlist, enter the PIN ----------
  function sheet(title) {
    const box = h("div", { class: "gm-sheet-box", role: "dialog", "aria-label": title }, h("h2", { text: title }));
    const s = h("div", { class: "gm-sheet" }, box);
    s.addEventListener("click", function (e) { if (e.target === s) s.remove(); });
    root.append(s);
    return { box: box, close: function () { s.remove(); } };
  }
  function btn(label, fn, cls) { return h("button", { type: "button", class: "gm-btn " + (cls || ""), text: label, on: { click: fn } }); }
  async function addSheet(v) {
    V = Object.assign(V, await send({ m: "view" }));
    const s = sheet("Add to a playlist");
    const add = async function (id) { const r = await send({ m: "listAdd", id: id, v: v }); s.close(); note(r.ok || r.error); };
    (V.lists || []).forEach(function (l) { s.box.append(btn(l.name, function () { add(l.id); }, "gm-wide")); });
    const inp = h("input", { type: "text", placeholder: "New playlist name", "aria-label": "New playlist name", maxlength: 40 });
    s.box.append(inp, h("div", { class: "gm-row" }, btn("Cancel", s.close, "gm-plain"), btn("Make and add", async function () {
      const r = await send({ m: "listNew", name: inp.value }); if (r.id) add(r.id); else note(r.error);
    })));
  }
  async function voteSheet() {
    const v = playerInfo() || infoFromPage(mainVideo()), id = v.id;
    V = Object.assign(V, await send({ m: "view" }));
    const s = sheet("What do you think of it?"), now = (V.st && V.st.vid === id && V.votes) || { others: [] };
    const go = async function (n) { const r = await send({ m: "vote", v: v, n: n }); s.close(); if (r.error) { note(r.error); return; } if (V.st && V.st.vid === id) V.votes = r; note(n === null ? "Vote taken back." : "Vote saved."); drawBar(); };
    GM.FACES.forEach(function (f) { const b = h("button", { type: "button", class: "gm-btn gm-face-row" + (now.mine === f[0] ? "" : " gm-plain"), "aria-pressed": String(now.mine === f[0]), on: { click: function () { go(f[0]); } } }, icon(f[2], 32), h("span", { text: f[1] })); s.box.append(b); });
    now.others.forEach(function (o) { s.box.append(h("p", { class: "gm-msg", text: o[0] + ": " + GM.FACES.find(function (f) { return f[0] === o[1]; })[1] })); });
    s.box.append(h("div", { class: "gm-row" }, btn("Cancel", s.close, "gm-plain"), now.mine !== undefined ? btn("Take my vote back", function () { go(null); }, "gm-plain") : null));
  }
  function pinSheet(title, act) {
    const s = sheet(title), inp = h("input", { type: "password", inputmode: "numeric", autocomplete: "off", maxlength: 8, "aria-label": "PIN" }), msg = h("p", { class: "gm-msg", role: "alert" });
    const go = async function () {
      const r = await act(inp.value); inp.value = "";
      if (r.ok) { s.close(); signSheet(); } else msg.textContent = r.wait ? "Too many tries. Wait " + r.wait + " seconds." : "That's not the PIN.";
    };
    inp.addEventListener("keydown", function (e) { e.stopPropagation(); if (e.key === "Enter") go(); });
    s.box.append(inp, msg, h("div", { class: "gm-row" }, btn("Cancel", s.close, "gm-plain"), btn("OK", go)));
    inp.focus();
  }

  function signSheet() {   // the PIN only counts once it's been signed for
    const s = sheet("Sign with your finger"), pad = gmPad(), msg = h("p", { class: "gm-msg", role: "alert", text: "Your name or initials." });
    s.box.append(pad.el, msg, h("div", { class: "gm-row" }, btn("Start again", pad.clear, "gm-plain"), btn("Done", async function () {
      const r = await send({ m: "sign", s: pad.strokes() });
      if (!r.ok) { msg.textContent = r.error || "That didn't work. Try again."; return; }
      s.close(); V = Object.assign(V, r.view);
    })));
  }

  // ---------- The bar along the bottom ----------
  const barText = h("div", { id: "gm-bar-text" }), barBtns = h("div", { id: "gm-bar-btns" }), bar = h("div", { id: "gm-bar" }, barText, barBtns);
  let barKind = "";
  function barButton(name, d, fn) { return h("button", { type: "button", "aria-label": name, title: name, on: { click: function (e) { e.preventDefault(); e.stopPropagation(); fn(); } } }, icon(d)); }
  function goHome() { leaving = true; send({ m: "app" }); }
  function drawBar() {
    const kind = !V.setup ? "" : GM.pageKind(location.href).kind;
    const mine = V.votes && V.st && V.st.vid === vid ? V.votes.mine : undefined, face = GM.FACES.find(function (f) { return f[0] === mine; });
    const want = kind === "watch" || kind === "browse" ? kind + (V.game ? "g" : "") + (kind === "watch" && face ? mine : "") : "";
    if (want !== barKind) {
      barKind = want; barBtns.textContent = ""; bar.remove();
      if (want) root.append(bar);
      if (kind === "watch") {
        const vb = barButton(face ? "Your vote: " + face[1] : "Vote on this song", (face || GM.FACES[1])[2], voteSheet); if (face) vb.className = "gm-voted";
        barBtns.append(vb, barButton("Add this song to a playlist", I.add, function () { addSheet(playerInfo() || infoFromPage(mainVideo())); }));
        if (!V.game) barBtns.append(barButton("Game mode: dim the picture", I.game, async function () {
          V = Object.assign(V, await send({ m: "gameOn" })); note("Game mode is on. The PIN switches it off."); drawBar();
        }));
        barBtns.append(barButton("Black screen", I.black, black));
      }
      if (want) barBtns.append(barButton("Good Music home", I.home, goHome));
    }
    html.classList.toggle("gm-has-bar", !!want);
    if (kind === "browse") {
      const st = V.st || {};
      const left = st.until - (Date.now() + skew);
      barText.textContent = st.k !== "searching" ? "Good Music" : st.fresh ? GM.clock(V.set.searchSecs * 1000) + " to pick a song, from your first touch" : left > 0 ? GM.clock(Math.min(left, V.set.searchSecs * 1000)) + " to pick a song" : "Time's up";
      bar.classList.toggle("gm-hurry", st.k === "searching" && !st.fresh && left < 15000);
    } else if (kind === "watch") { barText.textContent = V.st && V.st.title ? V.st.title + (V.st.artist ? " \u00b7 " + V.st.artist : "") : "Good Music"; bar.classList.remove("gm-hurry"); }
  }

  // ---------- What the two dark screens share: a slider, and how long is left ----------
  function slider(text, may, touch, done) {   // may(): false ignores the slide, for a touch that only lit the screen up
    const label = h("div", { class: "gm-track-label", text: text + "  \u203A" }), knob = h("div", { class: "gm-knob" }), track = h("div", { class: "gm-track" }, label, knob);
    let startX = null, x = 0;
    const max = function () { return track.clientWidth - knob.offsetWidth - 8; };
    const put = function (v) { x = Math.max(0, Math.min(max(), v)); knob.style.left = (4 + x) + "px"; label.style.opacity = String(1 - x / max()); };
    knob.addEventListener("pointerdown", function (e) { e.preventDefault(); if (!may()) return; startX = e.clientX - x; knob.style.transition = "none"; knob.setPointerCapture(e.pointerId); });
    knob.addEventListener("pointermove", function (e) { if (startX !== null) { put(e.clientX - startX); touch(); } });
    const end = function () { if (startX === null) return; startX = null; const far = x >= max() * 0.85; knob.style.transition = "left .25s"; put(0); if (far) done(); };
    knob.addEventListener("pointerup", end); knob.addEventListener("pointercancel", end);
    return track;
  }
  function musicLeft() {   // "3:05 to go, then up to 2 more songs", or "" when it isn't known
    const v = mainVideo(), st = V.st || {};
    if (!v || !vid || st.k !== "playing") return "";
    const left = !adPlaying() && isFinite(v.duration) && v.duration > 0 ? v.duration - v.currentTime : st.secs ? st.secs - farthest : 0;
    if (left <= 0) return "";
    const d = GM.musicLeft(left, st, V.set, V.ahead || [], Date.now() + skew, V.bedOk);
    return GM.clock(d.secs * 1000) + " to go" + (d.more ? ", then up to " + d.more + " more song" + (d.more > 1 ? "s" : "") : "");
  }
  function darkText() {   // keeps the messages counting down while they're showing
    const left = musicLeft();
    if (dimEl) dimEl.querySelector(".gm-left").textContent = left || "Until the music ends";
    if (blackEl) blackEl.querySelector(".gm-left").textContent = (isDim() ? "Dark mode is on underneath. " : "") + (left ? "Music: " + left : "");
  }

  // ---------- Black screen with slide to wake ----------
  let blackEl = null, blackT = 0;
  const isBlack = function () { return !!blackEl && blackEl.style.display !== "none"; };
  function black() {
    if (!blackEl) buildBlack();
    blackEl.style.display = "block"; blackEl.gmShow();
  }
  function buildBlack() {
    const show = function () { darkText(); blackEl.classList.add("gm-show"); clearTimeout(blackT); blackT = setTimeout(function () { blackEl.classList.remove("gm-show"); }, LIT_MS); };
    blackEl = h("div", { id: "gm-black" },
      h("div", { class: "gm-lit" }, icon(I.black, 44), h("b", { text: "Black screen is on" }), h("div", { text: "Until you slide to wake" }), h("div", { class: "gm-left" })),
      slider("slide to wake", function () { return true; }, show, function () { blackEl.style.display = "none"; }));
    root.append(blackEl); blackEl.gmShow = show;
    blackEl.addEventListener("pointerdown", function (e) { e.preventDefault(); show(); });
    swallow(blackEl);
    const wake = function () { if (document.visibilityState === "visible" && isBlack()) show(); };
    document.addEventListener("visibilitychange", wake); window.addEventListener("pageshow", wake); window.addEventListener("focus", wake);
  }
  function swallow(el) {   // keep touches from reaching YouTube underneath
    ["touchstart", "touchmove", "wheel", "contextmenu", "dblclick"].forEach(function (t) {
      el.addEventListener(t, function (e) { e.stopPropagation(); if (t !== "touchstart") e.preventDefault(); }, { passive: false });
    });
  }

  // ---------- Game mode (called dark mode on screen): the picture fades to nearly black after a few seconds ----------
  // Any touch or swipe lights up a message with the time left, a pause button and the slider to the PIN. The rest stays black.
  const LIT_MS = 6000;
  let dimEl = null, dimT = 0, dimWasLit = false, brightSecs = 0;
  const isDim = function () { return !!dimEl && dimEl.classList.contains("gm-on"); };
  function setDim(on) {
    if (on === isDim()) return;
    if (!on) { dimEl.classList.remove("gm-on", "gm-show"); return; }
    if (document.fullscreenElement && document.fullscreenElement.tagName === "VIDEO") document.exitFullscreen().catch(function () { });
    if (!dimEl) buildDim();
    requestAnimationFrame(function () { dimEl.classList.add("gm-on"); });
  }
  function buildDim() {
    const pause = h("button", { type: "button", "aria-label": "Pause or play" }), lit = function () { return dimWasLit; };
    const face = function () { const v = mainVideo(); pause.replaceChildren(icon(v && v.paused ? I.play : I.pause, 36)); };
    const show = function () { face(); darkText(); dimEl.classList.add("gm-show"); clearTimeout(dimT); dimT = setTimeout(function () { dimEl.classList.remove("gm-show"); }, LIT_MS); };
    pause.addEventListener("click", function () { if (!lit()) return; const v = mainVideo(); if (!v) return; if (v.paused) v.play().catch(function () { }); else v.pause(); face(); });
    dimEl = h("div", { id: "gm-dim" },
      h("div", { class: "gm-lit" }, icon(I.moon, 44), h("b", { text: "Dark mode is on" }), h("div", { class: "gm-left" }), pause),
      slider("slide to enter the PIN", lit, show, function () { pinSheet("Clear dark mode", async function (pin) { return send({ m: "bright", pin: pin }); }); }));
    root.append(dimEl);
    dimEl.addEventListener("pointerdown", function () { dimWasLit = dimEl.classList.contains("gm-show"); show(); }, true);   // first, so a button that wasn't showing can't be pressed by accident
    swallow(dimEl);
  }

  // ---------- Bedtime warnings: a clock face with the time left shaded in ----------
  let warned = "";
  function bedWarn() {
    const now = Date.now() + skew, left = V.bedOk ? 0 : GM.bedWarning(now, V.set), key = left + GM.dayKey(now);
    if (!left || warned === key) return;
    warned = key;
    const face = h("div", { class: "gm-face" }), w = h("div", { id: "gm-bed", role: "status" }, face, h("div", { text: left + " minutes until bedtime" }));
    face.style.setProperty("--gm-turn", left * 6 + "deg");
    root.append(w); setTimeout(function () { w.remove(); }, 10000);
  }

  // ---------- Keeping the phone awake between songs, only at the places saved in Settings ----------
  let awake = null;
  async function keepAwake(on) {
    try {
      if (on && !awake && document.visibilityState === "visible" && navigator.wakeLock) {
        awake = await navigator.wakeLock.request("screen");
        awake.addEventListener("release", function () { awake = null; });
      } else if (!on && awake) { const a = awake; awake = null; a.release(); }
    } catch (e) { awake = null; }
  }

  // ---------- Playing a song ----------
  let checked = false, finishing = false, farthest = 0, started = false, sinceNew = 0, secs = 0, checkTries = 0;
  function newVideo(id) {
    vid = id; checked = false; finishing = false; farthest = 0; started = false; sinceNew = 0; checkTries = 0;
    const t = document.getElementById("gm-tap"); if (t) t.remove();
  }
  document.addEventListener("seeking", function (e) {   // no skipping ahead to end the song early
    const v = e.target;
    if (v !== mainVideo() || !vid || !V.set || !V.set.limits || adPlaying() || !started) return;
    if (v.currentTime > farthest + 3) v.currentTime = farthest;
  }, true);
  document.addEventListener("ended", function (e) { if (e.target === mainVideo() && !adPlaying() && started) finish(); }, true);
  async function finish() {
    if (finishing || !vid || leaving) return;
    finishing = true;
    const v = mainVideo(); if (v) v.pause();   // before YouTube can move on by itself
    await beat();
    const r = await send({ m: "finished", vid: vid, candidates: candidates() });
    // Out and about (not at a saved place) with nobody touching the phone: stop here, so the screen can lock.
    // Firefox keeps the screen on by itself while a video plays, so stopping the music is the only way.
    if (r.play && !V.near && Date.now() - touched > UNTOUCHED_MS) hold(r); else next(r);
  }
  const UNTOUCHED_MS = 120000;
  let touched = Date.now();
  ["pointerdown", "keydown"].forEach(function (t) { window.addEventListener(t, function (e) {
    touched = Date.now();
    // The search clock starts at the first touch on the results (Good Music's own buttons don't count).
    if (V.setup && V.st && V.st.k === "searching" && V.st.fresh && !leaving && !root.contains(e.target) && GM.pageKind(location.href).kind === "browse") {
      V.st.fresh = false; V.st.until = touched + skew + V.set.searchSecs * 1000;
      send({ m: "touched" }).then(function (r) { if (r && r.setup && !leaving) take(r); });
    }
  }, true); });
  function hold(r) {
    setDim(false);
    const old = document.getElementById("gm-tap"); if (old) old.remove();
    root.append(h("button", { id: "gm-tap", type: "button", text: "Tap for the next song", on: { click: async function () {
      document.getElementById("gm-tap").remove();
      const a = await send({ m: "resume", vid: r.play });
      if (a.go) leaving = true; else next(r);
    } } }));
    note("Stopped so the phone can lock. It plays on by itself only at the places saved in Settings.", 15000);
  }
  async function next(r) {
    if (r.go) { leaving = true; return; }
    if (r.stay) { setDim(false); return; }
    if (!r.play) return;
    newVideo(r.play);
    V = Object.assign(V, await send({ m: "view" })); drawBar();
    if (r.skipped) note("Skipped one that isn't allowed.");
    // Ask YouTube's player for the next song without leaving the page, so it can start by itself. If that fails, open its page.
    const want = r.play;
    try { player().loadVideoById(want); } catch (e) { /* handled just below */ }
    await wait(6000);
    if (vid !== want || leaving) return;
    const i = playerInfo(), vi = mainVideo();
    if (!(i && i.id === want) || (vi && vi.paused && !started && !adPlaying())) location.assign(location.origin + "/watch?v=" + encodeURIComponent(want));
  }
  function stillThere() {   // answer YouTube's "Continue watching?"
    document.querySelectorAll("yt-confirm-dialog-renderer, ytm-confirm-dialog-renderer, ytm-popup-container, .dialog-container, tp-yt-paper-dialog, dialog").forEach(function (d) {
      if (d.offsetParent === null && getComputedStyle(d).position !== "fixed") return;
      if (!/continue watching|still watching|video paused/i.test(d.textContent)) return;
      const b = Array.from(d.querySelectorAll("button")).find(function (x) { return /^\s*(yes|continue|ok)/i.test(x.textContent || x.getAttribute("aria-label") || ""); });
      if (b) { b.click(); const v = mainVideo(); setTimeout(function () { if (v && v.paused) v.play().catch(function () { }); }, 500); }
    });
  }
  let lastTick = Date.now();
  async function tick() {
    const now = Date.now(), gap = Math.min(2, (now - lastTick) / 1000); lastTick = now;
    if (!V.setup || leaving || !vid || GM.pageKind(location.href).kind !== "watch") return;
    const v = mainVideo(), ad = adPlaying();
    sinceNew += gap;
    if (!v) return;
    const playing = !v.paused && !v.ended && v.readyState > 2;
    if (!checked && checkTries >= 0) {
      const i = playerInfo(); checkTries++;
      const d = i && i.id === vid ? i : checkTries > 32 && !ad && v.duration > 0 ? infoFromPage(v) : null;
      if (d && (d.secs || d.live)) {
        checked = true; started = false; farthest = 0; sinceNew = 0;   // the right video is loaded: start counting now
        const r = await send({ m: "details", v: d, candidates: candidates() });
        if (r.go) { leaving = true; v.pause(); return; }
        if (r.play || r.skipped) { v.pause(); next(r); return; }
        note(r.note);
        V = Object.assign(V, await send({ m: "view" }));
      }
    }
    if (ad) return;
    if (playing) {
      if (v.currentTime > 0) started = true;
      farthest = Math.max(farthest, v.currentTime);
      secs += gap;
      if (V.set.limits && v.playbackRate > 1) v.playbackRate = 1;
      const t = document.getElementById("gm-tap"); if (t) t.remove();
      if (V.game && !(V.st && V.st.bright)) {
        brightSecs += gap;
        if ((V.st && V.st.n > 0) || brightSecs >= V.set.gameDelay) setDim(true);
      } else setDim(false);
    } else {
      stillThere();
      if (!started && sinceNew > 5 && !document.getElementById("gm-tap")) {   // Firefox wouldn't let it start by itself
        root.append(h("button", { id: "gm-tap", type: "button", text: "Tap to play", on: { click: function () { v.play().catch(function () { }); } } }));
      }
    }
    if (checked && started && isFinite(v.duration) && v.duration > 1 && v.currentTime >= v.duration - 0.6) finish();
  }
  setInterval(tick, 250);
  setInterval(function () { if (V.setup) { drawBar(); darkText(); bedWarn(); filterTiles(); } }, 1000);

  // ---------- Checking in with background.js ----------
  async function beat() {
    if (!V.setup || leaving) return;
    const v = mainVideo(), s = secs; secs = 0;
    const r = await send({ m: "beat", url: location.href, vid: vid, pos: v ? v.currentTime : 0, dur: v && isFinite(v.duration) ? v.duration : 0,
      vol: v ? v.volume : 0, ad: adPlaying(), secs: s, dark: isBlack() || isDim() });
    if (!r || !r.setup) return;
    take(r);
  }
  function take(r) {
    if (r.go) { leaving = true; const v = mainVideo(); if (v) v.pause(); return; }
    V = r; skew = (r.now || Date.now()) - Date.now();
    gmPaint(root, r.theme);
    html.classList.toggle("gm-limits", !!(r.set && r.set.limits));
    html.classList.toggle("gm-watch", GM.pageKind(location.href).kind === "watch");
    keepAwake(r.near && GM.pageKind(location.href).kind === "watch" && (r.game || (r.st && (r.st.src === "list" || r.st.src === "auto"))));
    drawBar();
  }
  setInterval(function () { if (!finishing) beat(); }, 4000);

  let href = "";
  async function moved() {   // YouTube changes pages without reloading, so keep an eye on the address
    if (location.href === href) return;
    href = location.href;
    if (redirectIfShorts()) return;
    const k = GM.pageKind(href);
    if (k.kind === "watch" && k.vid === vid && V.setup) return;
    if (k.kind === "watch") { newVideo(k.vid); if (!V.st || V.st.vid !== k.vid) brightSecs = 0; } else { vid = ""; setDim(false); }
    html.classList.add("gm-wait");
    const r = await send({ m: "page", url: href });
    if (r && r.setup) { take(r); note(r.note); }
    if (!leaving) html.classList.remove("gm-wait");
  }
  setTimeout(function () { html.classList.remove("gm-wait"); }, 6000);
  moved();
  setInterval(moved, 250);
  window.addEventListener("pageshow", function (e) { if (e.persisted) { leaving = false; finishing = false; href = ""; moved(); } });

  // A small sign for 3 seconds that the add-on is running
  setTimeout(function () { if (!leaving) { const b = h("div", { id: "gm-badge", text: "Good Music v" + VERSION }); root.append(b); setTimeout(function () { b.remove(); }, 3000); } }, 1200);
})();
