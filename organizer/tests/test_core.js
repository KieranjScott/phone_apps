// node organizer/tests/test_core.js
const A = require("assert"), C = require("../core.js");
let n = 0;
const sat = new Date(2026, 11, 26, 15, 30), J = (text, v) => Object.assign(C.job(text, sat, ++n), v), T = "2026-12-26", M = "2026-12-27";
A.deepEqual(C.split("- one\n\n * two \r\nthree"), ["one", "two", "three"]);
const names = d => C.slots(d).map(s => C.slotName(s, d));
A.deepEqual(names(sat), ["ASAP", "This afternoon", "Tonight", "Tomorrow morning", "Tomorrow afternoon", "Next week", "Later"]);
A.deepEqual(names(new Date(2026, 11, 23, 9)), ["ASAP", "This morning", "This afternoon", "Tonight", "Tomorrow morning", "Tomorrow afternoon", "This week", "Later"]);
A.equal(names(new Date(2026, 11, 27, 20))[4], "Next week");
A.equal(C.slotName({ d: "2027-01-03", p: "week" }, new Date(2026, 11, 28, 9)), "This week");   // "next week" becomes "this week"
// Rough times pass
A.equal(C.past({ d: T, p: "am" }, sat), true); A.equal(C.past({ d: T, p: "pm" }, sat), false);
A.equal(C.past({ d: T, p: "eve" }, new Date(2026, 11, 27, 0, 0)), true); A.equal(C.past({ d: "", p: "later" }, sat), false);
// Hints
const h = t => C.hint(J(t));
A.deepEqual(h("drop the gear off at 7 o'clock tonight"), { start: T + "T19:00" });
A.deepEqual(h("be there by 8 tonight"), { by: T + "T20:00" });
A.deepEqual(h("be packed before 11 tomorrow"), { by: M + "T11:00" });
A.deepEqual(h("Ring at 7:30pm"), { start: T + "T19:30" });
A.deepEqual(h("ring Bob at 9am"), { start: M + "T09:00" });          // 9 am has gone, so tomorrow
A.deepEqual(h("ring Bob at 4"), { start: T + "T16:00" });
A.deepEqual(h("pack tonight"), { slot: { d: T, p: "eve" } });
A.deepEqual(h("tidy up tomorrow afternoon"), { slot: { d: M, p: "pm" } });
A.deepEqual(h("finish by Friday"), { slot: { d: "2027-01-01", p: "am" } });
for (const t of ["unload the wood", "meet at 5 Smith Street", "buy 12 eggs", "pack for a week", "13pm thing"]) A.equal(h(t), null, t);
// Plan
const jobs = [J("loose"), J("nice", { kind: "nice", slot: { d: T, p: "eve" } }), J("must", { kind: "must", by: T + "T19:00" }), J("undecided", { slot: { d: T, p: "eve" } }),
  J("slipped", { slot: { d: T, p: "am" } }), J("some day", { slot: { d: "", p: "later" } }), J("matters", { kind: "must" }), J("finished", { done: 1 }), J("week", { slot: { d: "2027-01-03", p: "week" } })];
A.deepEqual(C.plan(jobs, sat).map(s => [s.name, ...s.jobs.map(j => j.text)]), [["From earlier", "slipped"], ["Tonight", "must", "undecided", "nice"],
  ["Next week", "week"], ["Later", "some day"], ["Not sorted yet", "loose"], ["No time yet", "matters"]]);
// ASAP: first of all, even above what slipped; still there days later; saved properly; never "planned too late"
const nowJob = J("urgent", { slot: { d: "", p: "now" } });
for (const d of [sat, new Date(2027, 0, 9)]) A.deepEqual([C.plan([...jobs, nowJob], d)[0].name, C.plan([...jobs, nowJob], d)[0].jobs.length], ["ASAP", 1]);
A.deepEqual(C.clean([nowJob])[0].slot, { d: "", p: "now" }); A.equal(C.warning(J("x", { kind: "must", by: M + "T19:00", slot: { d: "", p: "now" } }), sat), "");
// Warnings: only for a must
const by = T + "T17:00", w = (v, now = sat) => C.warning(J("x", v), now);
A.equal(w({ kind: "must", by }), "Coming up soon"); A.equal(w({ kind: "nice", by }), ""); A.equal(w({ kind: "", by }), "");
A.equal(w({ kind: "must", by: T + "T10:00" }), "Time has passed"); A.equal(w({ kind: "must", by: T + "T10:00", done: 1 }), "");
A.equal(w({ kind: "must", by: T + "T19:00", slot: { d: M, p: "am" } }), "Planned for later than its time"); A.equal(w({ kind: "must", by: T + "T19:00", slot: { d: T, p: "pm" } }), "");
// Saved data is checked
const c = C.clean([{ id: "a", text: "ok", kind: "zzz", by: "2026-02-31T10:00", slot: { d: "bad", p: "am" } }, { id: "a", text: "same id" }, null, { id: 5, text: "x" }, { id: "b", text: " " }]);
A.equal(c.length, 1); A.deepEqual([c[0].kind, c[0].by, c[0].slot], ["", "", null]); A.deepEqual(C.clean("junk"), []);
A.deepEqual(C.clean(jobs), jobs);
// Syncing: newest change wins, deletions stick unless the job was changed afterwards, either way round gives the same list
const j = (id, mod, v) => Object.assign(J(id, v), { id, mod, pos: 1 }), D = (jobs, dels) => ({ jobs, dels: dels || {} }), now = +sat;
const both = (a, b) => { const x = C.merge(a, b, now), y = C.merge(b, a, now); A.ok(C.sameDoc(x, y)); A.ok(C.sameDoc(C.merge(x, b, now), x)); return x; };
A.deepEqual(both(D([j("a", now)]), D([j("b", now)])).jobs.map(x => x.id), ["a", "b"]);
A.equal(both(D([j("a", now, { text: "old" })]), D([j("a", now + 1, { text: "new" })])).jobs[0].text, "new");
A.equal(both(D([j("a", now, { text: "x" })]), D([j("a", now, { text: "y" })])).jobs.length, 1);
A.equal(both(D([j("a", now)]), D([], { a: now + 5 })).jobs.length, 0);
let m = both(D([j("a", now + 9)]), D([], { a: now + 5 })); A.equal(m.jobs.length, 1); A.deepEqual(m.dels, {});
A.deepEqual(both(D([]), D([], { old: now - 400 * 864e5, recent: now })).dels, { recent: now });
A.deepEqual(C.cleanDoc(null), Object.assign(D([]), { people: { name: "", all: "", mod: 0, list: [] } })); for (const bad of [{}, [], "x", { app: "organizer", v: 1 }, { app: "organizer", v: 2, jobs: [] }]) A.throws(() => C.cleanDoc(bad));
// A list saved before jobs had places keeps its order
A.deepEqual(C.clean(["z", "m", "a"].map(id => { const x = j(id, 1); delete x.pos; return x; })).map(x => x.id), ["z", "m", "a"]);
// Durations: none is zero; junk is zero; a device on a version without them can't wipe one
A.equal(C.job("x", sat).mins, 0); A.deepEqual([30, -5, 1.5, "60", 99999, undefined].map(mins => C.clean([J("x", { mins })])[0].mins), [30, 0, 0, 0, 0, 0]);
A.deepEqual([5, 45, 60, 90, 105, 120, 480].map(C.lengthName), ["5 min", "45 min", "1 hour", "1½ hours", "1 h 45 min", "2 hours", "8 hours"]);
A.equal(C.total([J("a", { mins: 30 }), J("b"), J("c", { mins: 15 })]), 45);
const timed = j("t", now, { mins: 30 }), older = Object.assign({}, timed); delete older.mins; A.equal(both(D([timed]), D([older])).jobs[0].mins, 30);
// Start times: place the job, replace a rough time, and warn only for a must
A.deepEqual(C.clean([J("x", { start: T + "T10:00", slot: { d: "", p: "later" } })])[0].slot, null); A.deepEqual(C.place(J("x", { start: T + "T18:00" })), { d: T, p: "eve" });
A.equal(w({ kind: "must", start: T + "T17:00", mins: 60 }), "Coming up soon"); A.equal(w({ kind: "must", start: T + "T15:00", mins: 60 }), "Coming up soon"); A.equal(w({ kind: "must", start: T + "T14:00", mins: 60 }), "Time has passed");
A.equal(w({ kind: "must", start: T + "T18:30", mins: 60, by: T + "T19:00" }), "Planned for later than its time"); A.equal(w({ kind: "nice", start: T + "T14:00" }), "");
const st = j("s", now, { start: T + "T18:00" }), was = Object.assign({}, st); delete was.start; A.equal(both(D([st]), D([was])).jobs[0].start, T + "T18:00");
// Low goes after nice; on hold is last in its own section, off the calendar, never warned about or auto scheduled
{ const L = [J("h", { kind: "hold", start: T + "T16:00", mins: 60 }), J("l", { kind: "low", slot: { d: T, p: "eve" } }), J("n", { kind: "nice", slot: { d: T, p: "eve" } }), J("new")], P = C.plan(L, sat);
A.deepEqual(P.map(s => s.name + ":" + s.jobs.map(x => x.text)), ["Tonight:n,l", "Not sorted yet:new", "On hold:h"]); A.equal(C.clean(L)[1].kind, "low"); A.equal(C.clean(L)[0].kind, "hold"); A.equal(C.dayBlocks(L, T).length, 0); A.equal(C.warning(L[0], sat), "");
const r = C.autoSchedule([...L, J("x", { slot: { d: "", p: "now" }, mins: 60 })], sat); A.deepEqual([...r.starts.values()], [T + "T15:30", T + "T17:00", T + "T17:30"]); }
A.equal(C.nextHalf(new Date(2026, 11, 26, 15, 1)), T + "T15:30"); A.equal(C.nextHalf(new Date(2026, 11, 26, 15, 30)), T + "T15:30"); A.equal(C.nextHalf(new Date(2026, 11, 26, 23, 45)), M + "T00:00");
// The calendar: overlapping jobs side by side, others full width, no duration = a one-line placeholder, nothing past midnight
const cal = [J("a", { start: T + "T09:00", mins: 120 }), J("b", { start: T + "T10:00", mins: 60 }), J("c", { start: T + "T11:00" }), J("d", { start: T + "T23:45", mins: 90 }), J("done", { start: T + "T09:00", done: 1 }), J("other", { start: M + "T09:00" }), J("none")];
A.deepEqual(C.dayBlocks(cal, T).map(b => [b.job.text, b.from, b.to, b.lane, b.lanes]), [["a", 540, 660, 0, 2], ["b", 600, 660, 1, 2], ["c", 660, 690, 0, 1], ["d", 1425, 1440, 0, 1]]);
A.deepEqual(C.daysShown(T, "7"), ["2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24", "2026-12-25", T, M]); A.equal(C.daysShown(M, "7")[6], M); A.deepEqual(C.daysShown(T, "1"), [T]);
const ends = (d, r) => { const x = C.daysShown(d, r); return [x[0], x[x.length - 1], x.length]; };
A.deepEqual(ends(T, "3"), [T, "2026-12-28", 3]); A.deepEqual(ends("2026-12-23", "5"), ["2026-12-21", "2026-12-25", 5]); A.deepEqual(ends(T, "5"), ["2026-12-28", "2027-01-01", 5]); A.deepEqual(ends(M, "5"), ends(T, "5"));
A.deepEqual(ends(T, "month"), ["2026-11-30", "2027-01-03", 35]); A.deepEqual(ends("2027-02-10", "month"), ["2027-02-01", "2027-02-28", 28]); A.deepEqual(ends("2027-08-31", "month"), ["2027-07-26", "2027-09-05", 42]);
A.equal(C.turned("2027-01-31", "month", 1), "2027-02-01"); A.equal(C.turned(T, "month", -1), "2026-11-01"); A.equal(C.turned(T, "5", 1), "2027-01-02"); A.equal(C.turned(T, "3", -1), "2026-12-23");
A.equal(C.at(T, -20), T + "T00:00"); A.equal(C.at(T, 2000), T + "T23:45");
// Auto schedule, from Saturday 3:30 pm: first gap, musts first, inside the rough time, before the deadline, around what's there
const auto = (list, ids, d) => { const r = C.autoSchedule(list, d || sat, ids); return [Object.fromEntries(list.filter(x => r.starts.has(x.id)).map(x => [x.text, r.starts.get(x.id)])), r.missed.map(x => x.text)]; };
A.deepEqual(auto([J("nice", { kind: "nice", slot: { d: T, p: "eve" }, mins: 60 }), J("must", { kind: "must", slot: { d: T, p: "eve" }, mins: 90 }), J("asap", { slot: { d: "", p: "now" }, mins: 60 }), J("fixed", { start: T + "T16:00", mins: 60 }),
  J("later", { slot: { d: "", p: "later" } }), J("unsorted"), J("done", { kind: "must", done: 1 })]), [{ nice: T + "T19:30", must: T + "T17:00", asap: T + "T18:30" }, []]);
A.deepEqual(auto([J("a", { slot: { d: "", p: "now" }, mins: 20 }), J("b", { slot: { d: "", p: "now" } })]), [{ a: T + "T15:30", b: T + "T16:00" }, []]);
A.deepEqual(auto([J("long", { slot: { d: M, p: "am" }, mins: 300 }), J("due", { kind: "must", by: T + "T16:00", mins: 60 }), J("ok", { by: T + "T16:00", mins: 30 })]), [{ ok: T + "T15:30" }, ["due", "long"]]);
A.deepEqual(auto([J("wk", { slot: { d: "2027-01-03", p: "week" } }), J("slipped", { slot: { d: T, p: "am" } })]), [{ wk: "2026-12-28T08:00", slipped: T + "T15:30" }, []]);
A.deepEqual(auto([J("asap", { slot: { d: "", p: "now" } })], null, new Date(2026, 11, 26, 21, 10)), [{ asap: M + "T08:00" }, []]);
const one = J("one"); A.deepEqual(auto([one, J("x", { slot: { d: "", p: "now" } })], [one.id]), [{ one: T + "T15:30" }, []]);
// The family calendar. Repeats, from Sunday 27 December 2026 (M)
const days = (rep, n, more) => { const x = Object.assign(J("r", { start: M + "T08:00", mins: 60 }), { rep: Object.assign({ n: 1, days: [], to: "" }, rep) }, more), out = []; let d = M; while (out.length < n) { d = C.nextStart(C.clean([x])[0], d); if (!d) break; out.push(d.slice(2)); d = C.plus(d, 1); } return out.join(" "); };
A.equal(days({ u: "day", n: 5 }, 3), "26-12-27 27-01-01 27-01-06"); A.equal(days({ u: "weekday" }, 6), "26-12-28 26-12-29 26-12-30 26-12-31 27-01-01 27-01-04"); A.equal(days({ u: "weekday", n: 2 }, 4, { start: "2026-12-28T08:00" }), "26-12-28 26-12-30 27-01-01 27-01-05");
A.equal(days({ u: "week" }, 3), "26-12-27 27-01-03 27-01-10"); A.equal(days({ u: "week", n: 2, days: [2, 0] }, 4), "26-12-27 27-01-05 27-01-10 27-01-19"); A.equal(days({ u: "month" }, 3), "26-12-27 27-01-27 27-02-27"); A.equal(days({ u: "month" }, 3, { start: "2026-12-31T08:00" }), "26-12-31 27-01-31 27-03-31");
A.equal(days({ u: "monthn" }, 3), "26-12-27 27-01-24 27-02-28"); A.equal(days({ u: "year" }, 2), "26-12-27 27-12-27"); A.equal(days({ u: "yearn" }, 2), "26-12-27 27-12-26"); A.equal(days({ u: "day", to: "2026-12-28" }, 9), "26-12-27 26-12-28"); A.equal(days({ u: "day" }, 2, { skip: ["2026-12-28"] }), "26-12-27 26-12-29");
A.equal(C.repName({ n: 2, u: "week", days: [], to: "" }, M), "Every other week on Sun"); A.equal(C.repName({ n: 5, u: "day", days: [], to: "" }, M), "Every 5th day"); A.equal(C.repName({ n: 1, u: "yearn", days: [], to: "" }, M), "Every year on the 4th Sunday in December");
// Each part of the sentence on its own; changing one moves the first day to fit
const R = (u, last) => ({ n: 1, u, days: [], to: "", last: !!last }), parts = (r, s) => C.repParts(r, s).filter(p => typeof p !== "string").map(p => p[0]).join();
A.equal(parts(R("week"), M), "n,u,days"); A.equal(parts(R("month"), M), "n,u,date"); A.equal(parts(R("monthn"), M), "n,u,nth,wd"); A.equal(parts(R("yearn"), M), "n,u,nth,wd,mon"); A.equal(parts(R("day"), M), "n,u");
A.equal(C.repName(R("year"), M), "Every year on December 27th"); A.equal(C.repName(R("monthn", true), M), "Every month on the last Sunday"); A.equal(days(R("monthn", true), 4), "26-12-27 27-01-31 27-02-28 27-03-28");
A.equal(C.repStart(M, R("monthn"), M, { nth: 2 }), "2027-01-10"); A.equal(C.repStart(M, R("monthn"), M, { wd: 1 }), "2026-12-28"); A.equal(C.repStart(M, R("month"), M, { date: 31 }), "2026-12-31"); A.equal(C.repStart(M, R("year"), M, { mon: 3 }), "2027-03-27"); A.equal(C.repStart(M, R("year"), "2026-12-31", { mon: 6 }), "2027-06-28"); A.equal(C.repStart(M, R("yearn"), M, { mon: 6, nth: "last" }), "2027-06-27");
// Several days: all day until a date, or past midnight; on each day once, all-day first
const trip = J("trip", { start: M + "T00:00", whole: true, until: "2026-12-29" }), late = J("late", { start: T + "T23:00", mins: 120 }), noon = J("noon", { start: M + "T12:00" });
A.deepEqual(C.eventsOn([noon, late, trip], M).map(e => e.job.text + e.k), ["trip0", "late1", "noon0"]); A.equal(C.eventsOn([trip], "2026-12-29").length, 1); A.equal(C.eventsOn([trip], "2026-12-30").length, 0); A.deepEqual(C.dayBlocks([late, trip], M).map(b => [b.from, b.to]), [[0, 60]]);
// Calendar events stay out of List; junk is dropped; a device on a version without these can't wipe them; the newest people win
A.equal(C.plan([J("e", { event: true, start: M + "T08:00" })], sat).length, 0);
{ const x = C.clean([J("x", { start: M + "T08:00", rep: { n: 0, u: "day" }, who: [1, "a", "a"], alerts: [60, 7, 60], until: "2026-12-29", note: 4 })])[0]; A.deepEqual([x.rep, x.who, x.alerts, x.until, x.note], [null, ["a"], [60], "", ""]); }
{ const x = C.clean([j("f", now, { start: M + "T08:00", who: ["a"], by: M + "T09:00" })])[0], y = Object.assign({}, x); for (const k of ["whole", "until", "rep", "skip", "who", "where", "note", "alerts", "event"]) delete y[k]; for (const k of [[x, y], [y, x]]) { const r = k.map(o => ({ jobs: [o], dels: {} })), old = JSON.stringify(y) > JSON.stringify(x); A.ok(!old); A.deepEqual(C.merge(r[0], r[1], now).jobs[0].who, ["a"]); } }
{ const p = (mod, name) => ({ jobs: [], dels: {}, people: { mod, list: [{ id: "1", name, colour: "#112233" }] } }); A.equal(both(p(1, "Old"), p(2, "New")).people.list[0].name, "New"); A.equal(C.cleanPeople({ list: [{ id: "1", name: "x", colour: "red;" }] }).list.length, 0); }
// Public holidays, against the dates on employment.govt.nz for 2026 and 2027, and the awkward years
{ const all = (y, c) => Object.fromEntries(Array.from({ length: 366 }, (_, i) => C.plus(y + "-01-01", i)).filter(d => d.startsWith(y)).map(d => [d.slice(5), C.holidays(d, c).join("+")]).filter(x => x[1]));
  A.deepEqual(all("2026", true), { "01-01": "New Year's Day", "01-02": "Day after New Year's Day", "02-06": "Waitangi Day", "04-03": "Good Friday", "04-06": "Easter Monday", "04-25": "Anzac Day", "04-27": "Anzac Day (observed)", "06-01": "King's Birthday", "07-10": "Matariki", "10-26": "Labour Day", "11-13": "Canterbury Anniversary Day", "12-25": "Christmas Day", "12-26": "Boxing Day", "12-28": "Boxing Day (observed)" });
  A.deepEqual(all("2027", true), { "01-01": "New Year's Day", "01-02": "Day after New Year's Day", "01-04": "Day after New Year's Day (observed)", "02-06": "Waitangi Day", "02-08": "Waitangi Day (observed)", "03-26": "Good Friday", "03-29": "Easter Monday", "04-25": "Anzac Day", "04-26": "Anzac Day (observed)", "06-07": "King's Birthday", "06-25": "Matariki", "10-25": "Labour Day", "11-12": "Canterbury Anniversary Day", "12-25": "Christmas Day", "12-26": "Boxing Day", "12-27": "Christmas Day (observed)", "12-28": "Boxing Day (observed)" });
  A.ok(!all("2027", false)["11-12"]); A.equal(all("2028")["01-03"], "New Year's Day (observed)"); A.equal(all("2028")["01-04"], "Day after New Year's Day (observed)"); A.equal(all("2038")["04-26"].split("+").length, 2); A.equal(all("2052")["06-21"], "Matariki"); A.deepEqual(all("2022"), {});
  for (let y = 2023; y < 2053; y++) { const m = Object.entries(all(String(y))).filter(x => x[1] === "Matariki"); A.ok(m.length === 1 && C.day(y + "-" + m[0][0]).getDay() === 5, "Matariki " + y); } }
// Email addresses: kept if they look right, dropped if not, and not lost to a device on an older version that drops them
{ const q = email => C.cleanPeople({ mod: 1, list: [{ id: "1", name: "x", colour: "#112233", email }] }), d = email => ({ jobs: [], dels: {}, people: q(email) }); A.equal(q("a.b+c@example.co.nz").list[0].email, "a.b+c@example.co.nz");
  for (const bad of ["", "a", "a@b", "a@b.", "a b@example.com", "a@example.com,b@example.com", "a@b@example.com", 5]) A.ok(!("email" in q(bad).list[0]), String(bad)); A.equal(both(d("a@example.com"), d("")).people.list[0].email, "a@example.com"); A.equal(both(d(""), d("a@example.com")).people.list[0].email, "a@example.com"); }
console.log("core: all passed");
