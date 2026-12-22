// Tests of the rules on their own:  node good_music/tests/test_rules.js
const GM = require("../extension/core.js"), assert = require("assert");
const S = GM.cleanSettings({}), no = () => false, T = new Date(2026, 11, 22, 16, 0, 0).getTime(), sec = 1000;
let n = 0; const t = (name, f) => { f(); n++; };
const v = (o) => Object.assign({ id: "abcdefghijk", title: "Artist - Song", author: "Artist", secs: 200, stamps: 0, chapters: 0 }, o);
t("normal song", () => assert.equal(GM.checkVideo(v(), S, no), ""));
t("long", () => { assert.equal(GM.checkVideo(v({ secs: 361 }), S, no), "long"); assert.equal(GM.checkVideo(v({ secs: 360 }), S, no), ""); });
t("chapters 30s average", () => { assert.equal(GM.checkVideo(v({ secs: 360, stamps: 12 }), S, no), "compilation"); assert.equal(GM.checkVideo(v({ secs: 360, stamps: 11 }), S, no), ""); assert.equal(GM.checkVideo(v({ secs: 50, stamps: 2 }), S, no), ""); });
t("words", () => { for (const x of ["Summer Mix 2026", "TikTok Compilation", "Best songs #shorts"]) assert.equal(GM.checkVideo(v({ title: x }), S, no), "compilation", x);
  for (const x of ["Song (Radio Mix)", "Remix of Song", "Mixed Feelings", "Song (Original Mix)"]) assert.equal(GM.checkVideo(v({ title: x }), S, no), "", x); });
t("slop and allow", () => { const is = (k) => k === "@fake"; assert.equal(GM.checkVideo(v({ handle: "@Fake" }), S, is), "slop"); assert.equal(GM.checkVideo(v({ handle: "@Fake" }), GM.cleanSettings({ allow: [{ key: "@fake", name: "x" }] }), is), ""); assert.equal(GM.checkVideo(v({ handle: "@Fake" }), GM.cleanSettings({ slop: false }), is), ""); });
t("live", () => assert.equal(GM.checkVideo(v({ live: true, secs: 0 }), S, no), "live"));
t("stamps", () => { assert.equal(GM.countStamps("0:00 One\n0:30 Two\n1:00 Three\nat 1:00 again", 300), 3); assert.equal(GM.countStamps("out 12/12/2026 at 10:30:00", 300), 0); assert.equal(GM.countStamps("1:02:03 end\n0:10 start", 4000), 2); assert.equal(GM.countStamps("0:00 0:20 0:40", 60), 3); });
t("tidy", () => { assert.deepEqual(GM.tidy("Band - Tune (Official Video)", "BandVEVO"), { title: "Tune", artist: "Band" }); assert.deepEqual(GM.tidy("Tune", "Band - Topic"), { title: "Tune", artist: "Band" }); });
t("search window then wait then idle", () => {
  let st = GM.startSearch(S, T, "u"); assert.equal(GM.advance(st, S, T + 600 * sec)[0].k, "searching", "no clock until the first touch"); st = GM.searchTouched(st, S, T + 5 * sec); assert.equal(st.until, T + 65 * sec);
  assert.equal(GM.searchTouched(st, S, T + 30 * sec).until, T + 65 * sec, "touching again gives no extra time");
  assert.equal(GM.advance(st, S, T + 64 * sec)[0].k, "searching");
  const w = GM.advance(st, S, T + 66 * sec); assert.equal(w[1], "failed"); assert.equal(w[0].k, "waiting"); assert.equal(w[0].until, T + 215 * sec);
  assert.equal(GM.canSearch(w[0], S), false); assert.equal(GM.canStart(w[0], S), true);
  assert.equal(GM.advance(w[0], S, T + 216 * sec)[0].k, "idle"); });
t("leaving a song early", () => { const st = GM.startSong("a", "pick", T); st.endsAt = T + 100 * sec; assert.equal(GM.canSearch(st, S), false); assert.equal(GM.canStart(st, S), false); assert.deepEqual(GM.advance(st, S, T + 101 * sec), [{ k: "idle" }, "left"]); });
t("autoplay: five then stop, skipping bad ones", () => {
  const c = [v({ id: "long00", secs: 999 })].concat([1, 2, 3, 4, 5, 6, 7].map((i) => v({ id: "song0" + i })));
  let st = GM.startSong("first1", "pick", T), heard = [];
  for (;;) { const r = GM.afterSong(st, S, T, null, c, no); st = r.st; if (!r.play) break; heard.push(r.play.id); assert.ok(GM.canSearch(st, S), "search is open once the picked song is done"); }
  assert.deepEqual(heard, ["song01", "song02", "song03", "song04", "song05"]); assert.equal(st.k, "idle"); });
t("autoplay off", () => assert.equal(GM.afterSong(GM.startSong("a", "pick", T), GM.cleanSettings({ autoplay: false }), T, null, [v()], no).play, null));
t("playlist plays through with autoplay off", () => { const L = { songs: ["s1", "s2", "s3"].map((id) => ({ id, title: id, artist: "", secs: 100 })) }, off = GM.cleanSettings({ autoplay: false }); let st = GM.startSong("s1", "list", T, { list: "l", idx: 0 }), h = [];
  for (;;) { const r = GM.afterSong(st, off, T, L, [v()], no); st = r.st; if (!r.play) break; h.push(r.play.id); } assert.deepEqual(h, ["s2", "s3"]); });
t("bedtime", () => { const at = (hh, m) => new Date(2026, 11, 22, hh, m, 0).getTime();
  assert.equal(GM.isBed(at(20, 59), S), false); assert.equal(GM.isBed(at(21, 0), S), true); assert.equal(GM.isBed(at(3, 0), S), true); assert.equal(GM.isBed(at(7, 0), S), false);
  assert.equal(GM.bedWarning(at(20, 30), S), 30); assert.equal(GM.bedWarning(at(20, 45), S), 15); assert.equal(GM.bedWarning(at(20, 55), S), 5); assert.equal(GM.bedWarning(at(20, 40), S), 0); assert.equal(GM.bedWarning(at(21, 30), S), 0);
  assert.equal(GM.afterSong(GM.startSong("a", "pick", T), S, at(21, 1), null, [v()], no).play, null, "nothing follows the last song"); });
t("listening", () => { const s = { days: {}, run: null }; let x = T; for (let i = 0; i < 10; i++) { GM.addListening(s, x, 60, i < 4); x += 60 * sec; } x += 3 * 60 * sec; GM.addListening(s, x, 60, false); x += 7 * 60 * sec; GM.addListening(s, x, 120, false);
  const d = s.days["2026-12-22"]; assert.equal(d.total, 780); assert.equal(d.dark, 240); assert.equal(d.longest, 660); });
t("addresses", () => { assert.ok(GM.hostOk("https://m.youtube.com/")); assert.ok(GM.hostOk("https://accounts.google.co.nz/x")); assert.ok(GM.hostOk("about:home")); assert.ok(!GM.hostOk("https://notyoutube.com/")); assert.ok(!GM.hostOk("https://youtube.com.evil.com/")); assert.ok(!GM.hostOk("https://www.google.com/"));
  assert.equal(GM.pageKind("https://m.youtube.com/watch?v=abcdefghijk").vid, "abcdefghijk"); assert.equal(GM.pageKind("https://m.youtube.com/shorts/abcdefghijk").kind, "watch"); assert.equal(GM.pageKind("https://m.youtube.com/results?search_query=a+b").query, "a b"); assert.equal(GM.pageKind("https://music.youtube.com/").kind, "elsewhere"); });
t("places", () => { const home = { lat: -43.5, lon: 172.7 }, at = (m, acc) => ({ lat: -43.5 + m / 111195, lon: 172.7, acc });
  assert.ok(Math.abs(GM.metres(home, at(100, 0)) - 100) < 1); assert.ok(Math.abs(GM.metres(home, { lat: -43.5, lon: 172.71 }) - 807) < 5);
  assert.ok(GM.isNear(at(90, 10), [home], 100)); assert.ok(!GM.isNear(at(160, 10), [home], 100)); assert.ok(!GM.isNear(at(170, 200), [home], 100)); assert.ok(!GM.isNear(at(0, 900), [home], 100), "too rough"); assert.ok(!GM.isNear(at(0, 5), [], 100)); assert.ok(!GM.isNear(null, [home], 100)); });
t("settings are kept sensible", () => { const c = GM.cleanSettings({ searchSecs: "abc", maxMins: -5, bedAt: "99:99", limits: "yes", failWaitSecs: 1e9 }); assert.equal(c.searchSecs, 60); assert.equal(c.maxMins, 0); assert.equal(c.bedAt, "21:00"); assert.equal(c.limits, true); assert.equal(c.failWaitSecs, 3600); });
t("signatures", () => { const ok = [[10, 10, 60, 90, 120, 20]]; assert.equal(GM.cleanSign(ok), ok);
  for (const bad of [null, [], [[5, 5]], [[5, 5, 9, 9]], [[0, 0, 900, 0]], [["a", 1, 200, 1]], [[1, 2, 3]], "x"]) assert.equal(GM.cleanSign(bad), null);
  const day = 86400 * sec; assert.deepEqual(GM.recentSigns([{ t: T - 7.01 * day }, { t: T - 6.9 * day }, { t: T }], T).map((x) => x.t), [T - 6.9 * day, T]); });
console.log(n + " rule tests passed");
