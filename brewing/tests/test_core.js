// Tests of recipes, batches and the saved-plan conversion:  node brewing/tests/test_core.js
global.window = {}; require("../brew_settings.js"); require("../brew_core.js");
const C = window.BrewCore, S = window.BrewSettings, assert = require("assert"), cfg = S.defaults();
let n = 0; const t = (name, f) => { f(); n++; };
const FILE = JSON.stringify({ name: "Test Pale", batchSize: 18, og: 1.05, fg: 1.01, boilTime: 60, mash: { steps: [{ stepTemp: 66, stepTime: 60 }] }, hops: [{ name: "Citra", amount: 50, use: "Dry Hop", time: 4 }],
  fermentables: [{ name: "Pale malt", amount: 4 }], yeasts: [{ name: "US-05", amount: 1, unit: "pkg" }],
  fermentation: { steps: [{ name: "Pitch", type: "Primary", stepTemp: 18, stepTime: 10 }, { name: "Dry hop", stepTemp: 18, stepTime: 4 }, { name: "Cold crash", stepTemp: 2, stepTime: 3 }] } });
const fresh = (date) => { const f = C.readFile(FILE, "x.json")[0], b = { id: C.uid(), name: f.name, file: "x.json", colour: 0, brewdate: date || "2026-11-07", recipe: f.recipe, report: [], acts: [], saved: null }; Object.assign(b, (({ acts, report }) => ({ acts, report }))(C.reinterpret(b, cfg, false))); return b; };
const act = (b, kind) => b.acts.find(a => a.adj && a.adj.kind === kind), on = (b, kind) => C.addDays(b.brewdate, act(b, kind).adj.day);
t("a recipe doesn't change with its guide date", () => { const r = fresh(); assert.ok(C.unsaved(r)); C.saveRecipe(r); assert.ok(!C.unsaved(r)); r.brewdate = "2027-05-01"; assert.ok(!C.unsaved(r)); assert.ok(!JSON.stringify(r.saved).includes("2026-11")); });
t("save, undo unsaved, save as", () => { const r = fresh(); C.saveRecipe(r); C.move(r, act(r, "dryhop"), 2, "one"); assert.ok(C.unsaved(r));
  const s = C.saveAs(r, "Mine", 1); assert.equal(act(s, "dryhop").adj.day, 12); assert.equal(act(r, "dryhop").adj.day, 10); assert.ok(!C.unsaved(s) && !C.unsaved(r)); assert.notEqual(s.acts[0].id, r.acts[0].id);
  C.move(r, act(r, "dryhop"), 5, "one"); C.discard(r); assert.equal(act(r, "dryhop").adj.day, 10); act(r, "dryhop").adj.day = 99; assert.equal(r.saved.acts.find(a => a.adj.kind === "dryhop").adj.day, 10, "saved copy is separate"); });
t("a batch is the saved recipe on real dates", () => { const r = fresh(); C.move(r, act(r, "dryhop"), 1, "one"); act(r, "ready").adj = null; C.saveRecipe(r); C.move(r, act(r, "dryhop"), 1, "one");
  const b = C.makeBatch(r, "B", "2027-01-16", 2); assert.equal(on(b, "dryhop"), "2027-01-27"); assert.equal(act(b, "ready"), undefined); assert.ok(b.acts.every(a => !C.edited(a)));
  C.shiftBrew(b, -7); assert.equal(C.brewDayDate(b), "2027-01-09"); assert.equal(on(b, "dryhop"), "2027-01-20"); C.move(b, act(b, "dryhop"), 3, "one"); assert.equal(act(r, "dryhop").adj.day, 12, "the recipe is untouched"); });
t("moving prep and everything after it keeps brew day at day 0", () => { const r = fresh(); C.saveRecipe(r); const b = C.makeBatch(r, "B", "2027-01-16", 0), crash = on(b, "crash"); C.move(b, act(b, "prep"), 2, "later");
  assert.equal(act(b, "brewday").adj.day, 0); assert.equal(C.brewDayDate(b), "2027-01-18"); assert.equal(on(b, "crash"), C.addDays(crash, 2)); assert.equal(act(b, "prep").adj.day, -1); });
const old = (f) => { const b = fresh("2027-02-10"); delete b.saved; f(b); return { brews: [b], events: [], current: b.id }; };
t("old plan with brew day left behind", () => { const p = old(b => { act(b, "brewday").adj.day = -26; act(b, "dryhop").done = true; }); const r = C.upgrade(p); assert.deepEqual(r, { count: 1, fixed: ["Test Pale"] });
  const b = p.brews[0]; assert.equal(b.brewdate, "2027-01-15"); assert.equal(act(b, "brewday").adj.day, 0); assert.equal(on(b, "dryhop"), "2027-01-25"); assert.ok(act(b, "dryhop").done); assert.ok(!act(p.recipes[0], "dryhop").done);
  assert.equal(b.recipeid, p.recipes[0].id); assert.ok(!C.unsaved(p.recipes[0])); C.checkPlan(p, "x"); assert.equal(C.upgrade(p), null, "only once"); });
t("old plan where everything had moved too", () => { const p = old(b => b.acts.forEach(a => { a.adj.day += 5; })); C.upgrade(p); assert.equal(p.brews[0].brewdate, "2027-02-15"); assert.equal(on(p.brews[0], "dryhop"), "2027-02-25"); });
t("old plan with nothing moved keeps its dates and changes", () => { const p = old(b => { act(b, "dryhop").adj.day = 11; }); assert.deepEqual(C.upgrade(p).fixed, []); assert.equal(on(p.brews[0], "dryhop"), "2027-02-21"); assert.equal(act(p.recipes[0], "dryhop").def.day, 10); });
t("bad files are refused", () => { for (const f of [p => { p.brews[0].brewdate = "x"; }, p => { p.brews[0].recipeid = 3; }, p => { p.recipes[0].saved.acts[0].adj.day = 1.5; }, p => { p.recipes[0].recipe.hops = 1; }, p => { delete p.events; }]) { const p = old(() => {}); C.upgrade(p); f(p); assert.throws(() => C.checkPlan(p, "f"), /wasn't loaded/); }
  assert.throws(() => C.checkPlan({ brews: [null], events: [] }, "f"), /older version/); assert.throws(() => C.checkPlan(null, "f"), /missing/); });
console.log(n + " brew tests passed");
