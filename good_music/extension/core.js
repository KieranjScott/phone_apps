// Good Music: the rules, with nothing browser-specific in here so they can be tested on their own.
// Everything takes "now" (milliseconds) as an input and changes nothing outside what it is given.
"use strict";
var GM = (function () {
  const MIN = 60000;
  const DEFAULTS = {
    limits: true,          // search window, waits and "finish the song"
    searchSecs: 60,        // time to find a song
    failWaitSecs: 150,     // wait after a search with nothing picked
    maxMins: 6,            // longest video allowed (0 = any length)
    albums: true,          // whole albums can be longer than maxMins
    albumWords: "full album, complete album, entire album, whole album, full ep",
    compilation: true,     // block compilations
    chapterSecs: 30,       // blocked when the average chapter is this short or shorter
    words: "compilation, mix, megamix, mashup, shorts, nonstop, playlist",
    slop: true,            // hide channels on the AI slop list
    allow: [],             // channels allowed even if they are on the list: [{key, name}]
    autoplay: true, autoplayMax: 5,
    together: 0,           // how much autoplay comes from songs we both like: 0 = all YouTube's choice, 100 = nothing else
    gameDefault: false, gameDelay: 15,
    bedtime: true, bedAt: "21:00", wakeAt: "07:00",
    youtubeOnly: true, noPrivate: true,
    chime: true
  };
  // [lowest, highest] for each number, so a typing slip can't lock everything up.
  const RANGES = { searchSecs: [15, 1800], failWaitSecs: [0, 3600], maxMins: [0, 600], chapterSecs: [5, 600],
    autoplayMax: [0, 100], together: [0, 100], gameDelay: [0, 600] };
  const THEMES = ["blossom", "blueprint", "classic", "starry", "summer", "neon", "lofi", "concert", "vampire", "armageddon", "room"];
  const ICONS = ["panda", "axolotl", "cat", "frog", "capybara", "fox", "bunny", "raven", "octopus", "butterfly", "mushroom",
    "note", "moon", "planet", "cloud", "strawberry", "bubbletea", "vinyl", "guitar", "skate"];

  function cleanSettings(s) {
    const out = {};
    for (const k in DEFAULTS) {
      const d = DEFAULTS[k], v = s && s[k];
      if (typeof d === "boolean") out[k] = typeof v === "boolean" ? v : d;
      else if (typeof d === "number") {
        const n = Number(v), r = RANGES[k];
        out[k] = v === "" || v === null || v === undefined || !isFinite(n) ? d : Math.min(r[1], Math.max(r[0], n));
      } else if (Array.isArray(d)) out[k] = Array.isArray(v) ? v : [];
      else if (k === "bedAt" || k === "wakeAt") out[k] = /^([01]\d|2[0-3]):[0-5]\d$/.test(v) ? v : d;
      else out[k] = typeof v === "string" ? v : d;
    }
    return out;
  }

  // ---------- Days and bedtime (the phone's own local time) ----------
  function dayKey(now) {
    const d = new Date(now), p = function (n) { return String(n).padStart(2, "0"); };
    return d.getFullYear() + "-" + p(d.getMonth() + 1) + "-" + p(d.getDate());
  }
  function mins(hhmm) { const a = hhmm.split(":"); return a[0] * 60 + +a[1]; }
  function nextTime(now, hhmm) {
    const d = new Date(now), m = mins(hhmm);
    d.setHours(Math.floor(m / 60), m % 60, 0, 0);
    if (d.getTime() <= now) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  function isBed(now, s) {
    if (!s.bedtime || s.bedAt === s.wakeAt) return false;
    const d = new Date(now), n = d.getHours() * 60 + d.getMinutes(), b = mins(s.bedAt), w = mins(s.wakeAt);
    return b < w ? n >= b && n < w : n >= b || n < w;
  }
  // Which warning is due (30, 15 or 5 minutes to go), or 0. Each lasts one minute on the clock.
  function bedWarning(now, s) {
    if (!s.bedtime || isBed(now, s)) return 0;
    const left = Math.ceil((nextTime(now, s.bedAt) - now) / MIN);
    return left === 30 || left === 15 || left === 5 ? left : 0;
  }

  // ---------- What's allowed to play ----------
  function toSecs(text) {   // "3:45" or "1:02:03"
    const m = /(\d+):([0-5]\d)(?::([0-5]\d))?/.exec(text || "");
    return m ? (m[3] === undefined ? m[1] * 60 + +m[2] : m[1] * 3600 + m[2] * 60 + +m[3]) : 0;
  }
  // Different timestamps in a description ("0:00 Song one"). Two mentions of the same time count once.
  function countStamps(desc, secs) {
    const seen = {}, re = /(?:^|[^\d:])((?:\d{1,2}:)?\d{1,2}:[0-5]\d)(?![\d:])/g;
    let m;
    while ((m = re.exec(desc || ""))) {
      const t = toSecs(m[1]);
      if (!secs || t < secs) seen[t] = 1;
      re.lastIndex--;
    }
    return Object.keys(seen).length;
  }
  function badWord(title, words) {
    // A single song's "Radio Mix" or "Club Mix" is fine; "Summer Mix 2026" isn't.
    const t = (title || "").toLowerCase().replace(/\b(radio|club|original|extended|album|single|dance|vocal|video|final|stereo|mono)\s+mix\b/g, "");
    const list = (words || "").toLowerCase().split(",");
    for (let i = 0; i < list.length; i++) {
      const w = list[i].trim();
      if (!w) continue;
      const safe = w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      if (new RegExp("(^|[^\\p{L}\\p{N}])" + safe + "($|[^\\p{L}\\p{N}])", "u").test(t)) return w;
    }
    return "";
  }
  function channelKeys(v) {
    const k = [];
    if (v.channelId) k.push(v.channelId);
    if (v.handle) k.push(v.handle.toLowerCase());
    return k;
  }
  // A whole album: opened from an album on YouTube, or the title says so ("Full Album").
  function isAlbum(v, s) { return !!v.album || !!badWord(v.title, s.albumWords); }
  // Returns "" when a video is fine, or a short reason. isSlop(key) says whether a channel is on the list.
  function checkVideo(v, s, isSlop) {
    if (v.live) return "live";
    if (s.maxMins > 0 && v.secs > s.maxMins * 60 && !(s.albums && isAlbum(v, s))) return "long";
    if (s.compilation) {
      if (badWord(v.title, s.words)) return "compilation";
      const n = Math.max(v.chapters || 0, v.stamps || 0);
      if (n >= 3 && v.secs && v.secs / n <= s.chapterSecs) return "compilation";
    }
    if (s.slop) {
      const keys = channelKeys(v);
      const allowed = s.allow.some(function (a) { return keys.indexOf(a.key) >= 0; });
      if (!allowed && keys.some(isSlop)) return "slop";
    }
    return "";
  }
  const REASONS = {
    live: "That one's a live stream, so it never ends. Try another.",
    long: "That one's too long. Try a shorter one.",
    compilation: "That one's lots of clips stuck together. Try a whole song.",
    slop: "That channel is on the AI slop list. Try another."
  };
  // "Artist - Song (Official Video)" on channel "ArtistVEVO" becomes a tidy song and artist.
  function tidy(title, author) {
    let t = (title || "").replace(/\s*[\(\[][^)\]]*(official|lyric|audio|video|visuali[sz]er|m\/?v|hd|hq|4k|remaster)[^)\]]*[\)\]]/gi, "").trim();
    let a = (author || "").replace(/\s*-\s*Topic$/i, "").replace(/VEVO$/, "").trim();
    const m = /^(.{1,60}?)\s+[-–—]\s+(.+)$/.exec(t);
    if (m) { a = m[1].trim(); t = m[2].trim(); }
    return { title: t || title || "Unknown song", artist: a || "Unknown artist" };
  }

  // ---------- Votes: one per person for each song ----------
  const EYES = "M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18zM9 10h.01M15 10h.01";
  const FACES = [[2, "Love it", EYES + "M7.500 13a4.500 4.500 0 0 0 9 0z"], [1, "Like it", EYES + "M8.500 14.500q3.500 3 7 0"], [0, "Meh", EYES + "M8.500 15h7"],
    [-1, "Don't like it much", EYES + "M8.500 16q3.500-3 7 0"], [-2, "Don't like it at all", EYES + "M8 17a4 4 0 0 1 8 0zM7.500 7.500l2.500 1.200M16.500 7.500L14 8.700"]];
  const votesOf = function (rec) { return Object.keys(rec.v).map(function (k) { return rec.v[k]; }); };
  function score(rec) { return votesOf(rec).reduce(function (a, b) { return a + b; }, 0); }
  // "We both like it": at least two people voted it up, and nobody voted it down.
  function bothLike(rec) { const v = votesOf(rec); return v.filter(function (n) { return n > 0; }).length >= 2 && !v.some(function (n) { return n < 0; }); }

  // ---------- Where things are up to: idle, searching, waiting or playing ----------
  // idle      nothing going on; a search or a song can be started
  // searching {until, fresh, last}      YouTube's search pages are open until "until"; fresh = not touched yet, so no clock running
  // waiting   {until}                   no search until then; playlists and favourites still work
  // playing   {vid, src, endsAt, free}  src: pick, fav, list or auto; free = the chosen song has finished
  function idle() { return { k: "idle" }; }
  function advance(st, s, now) {   // moves on anything whose time is up; returns [state, event or ""]
    if (st.k === "searching" && !st.fresh && now >= st.until) {
      const until = st.until + s.failWaitSecs * 1000;
      return now >= until ? [idle(), "failed"] : [{ k: "waiting", until: until }, "failed"];
    }
    if (st.k === "waiting" && now >= st.until) return [idle(), ""];
    // While the song's page is open "endsAt" keeps being pushed on. Once it's closed, it runs out by itself.
    if (st.k === "playing" && now >= st.endsAt) return [idle(), st.free ? "" : "left"];
    return [st, ""];
  }
  function canSearch(st, s) {
    return !s.limits || st.k === "idle" || st.k === "searching" || (st.k === "playing" && !!st.free);
  }
  function canStart(st, s) {   // start a song from favourites or a playlist
    return !s.limits || st.k !== "playing" || !!st.free;
  }
  function startSearch(s, now, url) {
    // The clock starts at the first touch on YouTube's page, so a phone that's been put down doesn't use up the time.
    return { k: "searching", until: 0, fresh: true, last: url };
  }
  function searchTouched(st, s, now) {
    if (st.k !== "searching" || !st.fresh) return st;
    return Object.assign({}, st, { fresh: false, until: now + s.searchSecs * 1000 });
  }
  function startSong(vid, src, now, extra) {
    return Object.assign({ k: "playing", vid: vid, src: src, endsAt: now + 45000, free: false, n: 0, pos: 0, chain: [vid] }, extra || {});
  }
  // Is autoplay song number n+1 one of ours? Spreads them evenly: at 50, every second song.
  function ourTurn(n, together) { return Math.floor((n + 1) * together / 100) > Math.floor(n * together / 100); }
  // "ours" is the songs we both like, already shuffled.
  // What comes after a finished song. Returns {st, play} where play is the next song, or null.
  function afterSong(st, s, now, playlist, candidates, isSlop, ours) {
    if (isBed(now, s) && !(st.bedOk > now)) return { st: idle(), play: null };
    if (st.src === "list") {
      const i = st.idx + 1;
      if (playlist && playlist.songs[i]) {
        const v = playlist.songs[i];
        return { play: v, st: startSong(v.id, "list", now, { list: st.list, idx: i, free: true, title: v.title, artist: v.artist, bright: st.bright, n: st.n + 1 }) };
      }
      return { st: idle(), play: null };
    }
    const n = st.src === "auto" ? st.auto : 0;
    if (!s.autoplay || n >= s.autoplayMax) return { st: idle(), play: null };
    const chain = st.chain || [];
    const own = s.together > 0 ? ours || [] : [], theirs = s.together >= 100 ? [] : candidates;
    const line = ourTurn(n, s.together) ? own.concat(theirs) : theirs.concat(own);   // the other kind steps in if one runs out
    for (let i = 0; i < line.length; i++) {
      const v = line[i];
      if (!v.id || !v.secs || chain.indexOf(v.id) >= 0 || checkVideo(v, s, isSlop)) continue;
      const t = tidy(v.title, v.author);
      return { play: Object.assign({}, v, t), st: startSong(v.id, "auto", now, { auto: n + 1, free: true, title: t.title, artist: t.artist, bright: st.bright, n: st.n + 1, chain: chain.concat(v.id).slice(-30) }) };
    }
    return { st: idle(), play: null };
  }

  // How long the music has left: {secs, more}. "ahead" is the lengths of the playlist songs still to come. "more" counts songs
  // that may follow but whose length isn't known. Nothing new starts after bedtime.
  function musicLeft(left, st, s, ahead, now, bedOk) {
    let secs = left, more = 0;
    if (st.src === "list") {
      for (let i = 0; i < ahead.length; i++) {
        if (isBed(now + secs * 1000, s) && !bedOk) break;
        if (ahead[i] > 0) secs += ahead[i]; else more++;
      }
    } else if (s.autoplay && (bedOk || !isBed(now + secs * 1000, s))) more = Math.max(0, s.autoplayMax - (st.src === "auto" ? st.auto : 0));
    return { secs: secs, more: more };
  }

  // ---------- Listening summary ----------
  // days: {"2026-12-22": {total, dark, longest, songs: {id: [plays, title, artist]}}}; run: {secs, at, day}
  function addListening(stats, now, secs, dark) {
    const key = dayKey(now), d = stats.days[key] || (stats.days[key] = { total: 0, dark: 0, longest: 0, songs: {} });
    d.total += secs;
    if (dark) d.dark += secs;
    const r = stats.run;
    if (r && r.day === key && now - r.at < 5 * MIN) { r.secs += secs; r.at = now; }
    else stats.run = { secs: secs, at: now, day: key };
    d.longest = Math.max(d.longest, stats.run.secs);
    const keys = Object.keys(stats.days).sort();
    while (keys.length > 60) delete stats.days[keys.shift()];
  }

  // ---------- Web addresses ----------
  function hostOk(url) {   // sites that stay open with "YouTube only" on (Google's sign-in pages are needed for YouTube)
    let u;
    try { u = new URL(url); } catch (e) { return true; }
    if (u.protocol !== "http:" && u.protocol !== "https:") return true;   // about: pages and the add-on's own pages
    const h = u.hostname;
    return /(^|\.)youtube\.com$/.test(h) || h === "youtu.be" || /^accounts\.google\.[a-z.]{2,6}$/.test(h) || /^consent\.google\.[a-z.]{2,6}$/.test(h);
  }
  function pageKind(url) {
    let u;
    try { u = new URL(url); } catch (e) { return { kind: "other" }; }
    const h = u.hostname;
    if (h === "consent.youtube.com" || h === "accounts.youtube.com") return { kind: "other" };
    if (h !== "m.youtube.com" && h !== "www.youtube.com" && h !== "youtube.com") return { kind: /youtube\.com$/.test(h) ? "elsewhere" : "other" };
    const p = u.pathname;
    if (/^\/(signin|account|oops|ServiceLogin)/.test(p)) return { kind: "other" };
    if (p === "/watch" && u.searchParams.get("v")) return { kind: "watch", vid: u.searchParams.get("v") };
    const m = /^\/(?:shorts|live|embed|v)\/([\w-]{6,})/.exec(p);
    if (m) return { kind: "watch", vid: m[1] };
    if (/^\/(tv|kids|gaming)/.test(p)) return { kind: "elsewhere" };
    if (p === "/results") return { kind: "browse", query: u.searchParams.get("search_query") || "" };
    return { kind: "browse" };
  }
  // ---------- Places where the screen may be kept awake ----------
  function metres(a, b) {   // distance between two {lat, lon} points
    const r = Math.PI / 180, x = (b.lon - a.lon) * r * Math.cos((a.lat + b.lat) / 2 * r), y = (b.lat - a.lat) * r;
    return Math.sqrt(x * x + y * y) * 6371000;
  }
  // Up to 50 m is allowed for the phone not knowing exactly where it is. A very rough position doesn't count at all.
  function isNear(pos, places, radius) {
    if (!pos || !(pos.acc <= 200)) return false;
    return places.some(function (p) { return metres(pos, p) <= radius + Math.min(50, pos.acc); });
  }
  // ---------- Signing after the PIN ----------
  const SIGN_W = 300, SIGN_H = 140, SIGN_DAYS = 7;
  // Returns the strokes if they are a real scribble (not empty, a dot or a tiny mark), or null.
  function cleanSign(strokes) {
    if (!Array.isArray(strokes) || !strokes.length || strokes.length > 100) return null;
    let points = 0, ink = 0;
    for (const s of strokes) {
      if (!Array.isArray(s) || s.length < 2 || s.length % 2) return null;
      points += s.length / 2;
      for (let i = 0; i < s.length; i++) if (!Number.isInteger(s[i]) || s[i] < 0 || s[i] > (i % 2 ? SIGN_H : SIGN_W)) return null;
      for (let i = 2; i < s.length; i += 2) ink += Math.hypot(s[i] - s[i - 2], s[i + 1] - s[i - 1]);
    }
    return points <= 5000 && ink >= 60 ? strokes : null;
  }
  function recentSigns(signs, now) { return signs.filter(function (x) { return now - x.t < SIGN_DAYS * 24 * 60 * MIN; }).slice(-300); }
  function clock(ms) {
    const t = Math.max(0, Math.ceil(ms / 1000));
    return Math.floor(t / 60) + ":" + String(t % 60).padStart(2, "0");
  }

  return { DEFAULTS, RANGES, THEMES, ICONS, REASONS, cleanSettings, dayKey, nextTime, isBed, bedWarning, toSecs, countStamps, badWord,
    checkVideo, tidy, idle, advance, canSearch, canStart, startSearch, searchTouched, startSong, afterSong, musicLeft, addListening, hostOk, pageKind, metres, isNear, clock,
    SIGN_W, SIGN_H, SIGN_DAYS, cleanSign, recentSigns, FACES, score, bothLike, ourTurn };
})();
if (typeof module !== "undefined") module.exports = GM;
