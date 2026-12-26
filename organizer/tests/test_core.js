// node organizer/tests/test_core.js
const A = require("assert"), C = require("../core.js");
const sat = new Date(2026, 11, 26, 15, 30), J = (text, v) => Object.assign(C.job(text, sat), v), T = "2026-12-26", M = "2026-12-27";
A.deepEqual(C.split("- one\n\n * two \r\nthree"), ["one", "two", "three"]);
const names = d => C.slots(d).map(s => C.slotName(s, d));
A.deepEqual(names(sat), ["This afternoon", "Tonight", "Tomorrow morning", "Tomorrow afternoon", "Next week", "Later"]);
A.deepEqual(names(new Date(2026, 11, 23, 9)), ["This morning", "This afternoon", "Tonight", "Tomorrow morning", "Tomorrow afternoon", "This week", "Later"]);
A.equal(names(new Date(2026, 11, 27, 20))[3], "Next week");
A.equal(C.slotName({ d: "2027-01-03", p: "week" }, new Date(2026, 11, 28, 9)), "This week");   // "next week" becomes "this week"
// Rough times pass
A.equal(C.past({ d: T, p: "am" }, sat), true); A.equal(C.past({ d: T, p: "pm" }, sat), false);
A.equal(C.past({ d: T, p: "eve" }, new Date(2026, 11, 27, 0, 0)), true); A.equal(C.past({ d: "", p: "later" }, sat), false);
// Hints
const h = t => C.hint(J(t));
A.deepEqual(h("drop the gear off at 7 o'clock tonight"), { by: T + "T19:00" });
A.deepEqual(h("be there by 8 tonight"), { by: T + "T20:00" });
A.deepEqual(h("be packed before 11 tomorrow"), { by: M + "T11:00" });
A.deepEqual(h("Ring at 7:30pm"), { by: T + "T19:30" });
A.deepEqual(h("ring Bob at 9am"), { by: M + "T09:00" });          // 9 am has gone, so tomorrow
A.deepEqual(h("ring Bob at 4"), { by: T + "T16:00" });
A.deepEqual(h("pack tonight"), { slot: { d: T, p: "eve" } });
A.deepEqual(h("tidy up tomorrow afternoon"), { slot: { d: M, p: "pm" } });
A.deepEqual(h("finish by Friday"), { slot: { d: "2027-01-01", p: "am" } });
for (const t of ["unload the wood", "meet at 5 Smith Street", "buy 12 eggs", "pack for a week", "13pm thing"]) A.equal(h(t), null, t);
// Plan
const jobs = [J("loose"), J("nice", { kind: "nice", slot: { d: T, p: "eve" } }), J("must", { kind: "must", by: T + "T19:00" }), J("undecided", { slot: { d: T, p: "eve" } }),
  J("slipped", { slot: { d: T, p: "am" } }), J("some day", { slot: { d: "", p: "later" } }), J("matters", { kind: "must" }), J("finished", { done: 1 }), J("week", { slot: { d: "2027-01-03", p: "week" } })];
A.deepEqual(C.plan(jobs, sat).map(s => [s.name, ...s.jobs.map(j => j.text)]), [["From earlier", "slipped"], ["Tonight", "must", "undecided", "nice"],
  ["Next week", "week"], ["Later", "some day"], ["Not sorted yet", "loose"], ["No time yet", "matters"]]);
// Warnings: only for a must
const by = T + "T17:00", w = (v, now = sat) => C.warning(J("x", v), now);
A.equal(w({ kind: "must", by }), "Coming up soon"); A.equal(w({ kind: "nice", by }), ""); A.equal(w({ kind: "", by }), "");
A.equal(w({ kind: "must", by: T + "T10:00" }), "Time has passed"); A.equal(w({ kind: "must", by: T + "T10:00", done: 1 }), "");
A.equal(w({ kind: "must", by: T + "T19:00", slot: { d: M, p: "am" } }), "Planned for later than its time"); A.equal(w({ kind: "must", by: T + "T19:00", slot: { d: T, p: "pm" } }), "");
// Saved data is checked
const c = C.clean([{ id: "a", text: "ok", kind: "zzz", by: "2026-02-31T10:00", slot: { d: "bad", p: "am" } }, { id: "a", text: "same id" }, null, { id: 5, text: "x" }, { id: "b", text: " " }]);
A.equal(c.length, 1); A.deepEqual([c[0].kind, c[0].by, c[0].slot], ["", "", null]); A.deepEqual(C.clean("junk"), []);
A.deepEqual(C.clean(jobs), jobs);
console.log("core: all passed");
