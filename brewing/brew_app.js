// brew_app.js - Brew Planner's screens: Recipes, Batches, Calendar and Settings. See README.md.
(function () {
  "use strict";
  const C = window.BrewCore, S = window.BrewSettings, Store = window.BrewStore, F = window.PhoneFiles;
  const $ = (id) => document.getElementById(id);
  let cfg = S.defaults(), plan = { recipes: [], brews: [], events: [], current: null, batch: null };   // brews are the batches
  const today = C.localIso(new Date()), main = { anchor: today, selected: today }, guide = { anchor: today, selected: today };   // where each calendar is up to
  let linked = null, ready = false;
  const undoStack = [];

  // ---------- Small helpers ----------
  // Build an element. Text always goes in as text, so nothing in a recipe file can run as code.
  function h(tag, props, ...kids) {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v === undefined || v === null || v === false) continue;
      if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
      else if (k === "class") e.className = v;
      else if (k === "style") e.style.cssText = v;
      else if (k === "value") e.value = v;
      else if (k === "checked" || k === "disabled" || k === "draggable" || k === "selected") e[k] = v;
      else e.setAttribute(k, v === true ? "" : v);
    }
    e.append(...kids.flat(3).filter(x => x !== null && x !== undefined && x !== false && x !== ""));
    return e;
  }
  const btn = (text, onclick, cls, more) => h("button", Object.assign({ type: "button", class: cls || "", onclick }, more), text);
  const get = (sec, key) => cfg[sec][key];
  function set(sec, key, v) { cfg[sec][key] = v; Store.save("config", cfg); }
  const DOW = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"], MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const nice = (iso, year) => `${DOW[C.weekday(iso)]} ${+iso.slice(8)} ${MON[+iso.slice(5, 7) - 1]}${year ? " " + iso.slice(0, 4) : ""}`;
  const niceTime = (t) => { const m = C.mins(t), hr = Math.floor(m / 60); return `${hr % 12 || 12}:${t.slice(3)} ${hr < 12 ? "am" : "pm"}`; };
  const length = (m) => m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ""}` : `${m} min`;
  const dayName = (n) => n === 0 ? "Brew day" : n < 0 ? `${-n} day${n === -1 ? "" : "s"} before brew day` : `Day ${n}`;
  const recipeNow = () => plan.recipes.find(b => b.id === plan.current) || plan.recipes[0] || null;
  const inOrder = () => plan.brews.slice().sort((a, b) => a.brewdate < b.brewdate ? -1 : a.brewdate > b.brewdate ? 1 : 0);
  const batchNow = () => plan.brews.find(b => b.id === plan.batch) || inOrder().find(b => b.brewdate >= today) || inOrder().pop() || null;
  const freeColour = (list) => { const used = list.map(b => b.colour); return [0, 1, 2, 3, 4, 5].find(c => !used.includes(c)) ?? list.length % 6; };
  const goTo = (at, iso) => { at.anchor = at.selected = iso; };
  const colour = (b) => `--brew:var(--c${b.colour})`;

  let toastTimer = 0;
  function toast(t) { $("toast").textContent = t; $("toast").classList.remove("hidden"); clearTimeout(toastTimer); toastTimer = setTimeout(() => $("toast").classList.add("hidden"), 4500); }
  function alertBox(text, ...buttons) {
    const a = $("alert"); a.replaceChildren(h("p", {}, [].concat(text).map((t, i) => [i ? h("br") : null, t])), h("div", { class: "bar" }, buttons, btn("Close", () => a.classList.add("hidden"))));
    a.classList.remove("hidden"); a.scrollIntoView({ block: "nearest" });
  }
  // Pop-up window. body(close) returns its contents; resolves with whatever is passed to close, or null.
  function popup(title, body) {
    return new Promise((res) => {
      let out = null; const d = h("dialog", { "aria-label": title });
      const close = (v) => { out = v === undefined ? null : v; d.close(); };
      d.append(...h("div", {}, h("h2", {}, title), body(close)).childNodes);
      d.addEventListener("close", () => { d.remove(); res(out); });
      document.body.append(d); d.showModal();
    });
  }
  const ask = (title, text, choices) => popup(title, (close) => [h("p", { class: "pre" }, text), h("div", { class: "bar" }, choices.map(([label, v, cls]) => btn(label, () => close(v), cls)), btn("Cancel", () => close(null)))]);

  // Every change to the plan goes through here, so it can be undone and is always saved.
  function change(fn) {
    const before = JSON.stringify(plan); fn();
    if (JSON.stringify(plan) === before) return;
    undoStack.push(before); if (undoStack.length > 40) undoStack.shift();
    Store.save("plan", plan); render();
  }
  function undo() { if (!undoStack.length) return; plan = JSON.parse(undoStack.pop()); Store.save("plan", plan); render(); toast("Undone"); }

  // ---------- Opening Brewfather files ----------
  async function pickFile() {
    try {
      if (F.canOpenPick) { const [fh] = await window.showOpenFilePicker({ id: "brewfather", multiple: false }); return await openFile(await fh.getFile()); }
      const f = await inputFiles({ accept: ".json,application/json" }); if (f[0]) await openFile(f[0]);
    } catch (e) { if (e.name !== "AbortError") alertBox(e.message); }
  }
  function inputFiles(attrs) {
    return new Promise((res) => { const i = h("input", Object.assign({ type: "file" }, attrs)); i.addEventListener("change", () => res([...i.files])); i.addEventListener("cancel", () => res([])); i.click(); });
  }
  async function pickFolder(again) {
    try {
      let files = [], name = "the folder";
      if (F.canFolder) {
        let dir = again ? null : await F.recall("brewRecipeFolder");
        if (dir && await dir.queryPermission({ mode: "read" }) !== "granted" && await dir.requestPermission({ mode: "read" }) !== "granted") dir = null;
        if (!dir) { dir = await window.showDirectoryPicker({ id: "brewfatherDir", mode: "read" }); await F.remember("brewRecipeFolder", dir); }
        name = dir.name;
        for await (const [n, fh] of dir.entries()) if (fh.kind === "file" && /\.json$/i.test(n)) files.push(await fh.getFile());
      } else files = (await inputFiles({ webkitdirectory: true })).filter(f => /\.json$/i.test(f.name));
      const own = Object.values(Store.DOCS).map(d => d.file);
      files = files.filter(f => !own.includes(f.name)).sort((a, b) => b.lastModified - a.lastModified);
      const f = await popup(`JSON files in "${name}"`, (close) => [
        files.length ? h("p", { class: "muted" }, "Newest first. Pick a Brewfather recipe or batch.") : h("p", {}, "No .json files here. In Brewfather, export the recipe as JSON, then choose the folder it was saved in."),
        h("div", { class: "filelist" }, files.map(x => btn([x.name, h("div", { class: "muted" }, nice(C.localIso(new Date(x.lastModified)), true))], () => close(x)))),
        h("div", { class: "bar" }, F.canFolder && btn("Choose another folder…", () => close("again")), btn("Cancel", () => close(null)))]);
      if (f === "again") return pickFolder(true);
      if (f) await openFile(f);
    } catch (e) { if (e.name !== "AbortError") alertBox(e.message); }
  }
  async function openFile(file) {
    if (file.size > 10 * 1024 * 1024) throw new Error(`${file.name} is over 10 MB, which is too big for a Brewfather export.`);
    const found = C.readFile(await file.text(), file.name);
    for (const f of found) {
      const old = plan.recipes.find(b => b.name === f.name);
      let how = "new";
      if (old) {
        how = await ask("You already have this recipe", `"${f.name}" is already in your recipes. Batches you've made from it don't change either way.`, [["Update it, keep my changes", "update", "primary"], ["Add as another recipe", "new"]]);
        if (!how) continue;
      }
      change(() => {
        if (how === "update") { old.recipe = f.recipe; old.file = file.name.slice(0, 300); applyInterpretation(old, true); plan.current = old.id; toast("Recipe updated from the file. Check it, then save it."); return; }
        const date = f.brewDate || C.nextSaturday(C.addDays(C.localIso(new Date()), get(S.DAY, "prep_days")));
        const b = { id: C.uid(), name: f.name, file: file.name.slice(0, 300), colour: freeColour(plan.recipes), brewdate: date, recipe: f.recipe, report: [], acts: [], saved: null };
        applyInterpretation(b, false);
        plan.recipes.push(b); plan.current = b.id; goTo(guide, date);
        toast(f.brewDate ? `Its calendar view shows it on its original dates, from ${nice(date, true)}.` : "Adjust it, then save it as a recipe.");
      });
    }
    showTab("review");
  }
  function applyInterpretation(b, keep) { const r = C.reinterpret(b, cfg, keep); b.acts = r.acts; b.report = r.report; return r; }

  // ---------- Moving brew day ----------
  // Moves everything in the batch by the same number of days. Its recipe, other batches, and personal and work events stay put.
  const apart = (n) => { const d = Math.abs(n), w = d % 7 === 0 ? d / 7 : 0; return `${w ? `${w} week${w === 1 ? "" : "s"}` : `${d} day${d === 1 ? "" : "s"}`} ${n < 0 ? "earlier" : "later"}`; };
  function shiftBrew(b, days) {
    const cur = plan.brews.find(x => x.id === b.id); if (!cur || !days) return;
    change(() => { C.shiftBrew(cur, days); goTo(main, C.brewDayDate(cur)); });
    toast(`Whole batch moved ${apart(days)}. Brew day is now ${nice(C.brewDayDate(cur), true)}.`);
  }
  // What would clash with personal and work if brew day were on this date
  function clashList(b, date) { const there = { ...b, brewdate: date }; return b.acts.filter(x => C.clashes(there, x, plan.events).length).map(x => `${x.adj.title}, ${nice(C.addDays(date, x.adj.day))}`); }
  const clashNote = (hits) => hits.length ? [h("p", { class: "flag" }, `⚠ On this date, ${hits.length} clash${hits.length === 1 ? "es" : ""} with personal or work: ${hits.join("; ")}`)] : [];
  async function moveBrewDay(b, act) {
    const from = C.brewDayDate(b), a = act || C.brewDayAct(b), n = b.acts.filter(x => x.adj).length;
    const date = h("input", { type: "date", value: from, "aria-label": "New brew day" }), info = h("div", { "aria-live": "polite" });
    const days = () => C.isDate(date.value) ? C.daysBetween(from, date.value) : null;
    let go;
    const what = await popup("Move brew day", (close) => {
      go = btn("Move whole batch", () => close("move"), "primary");
      const show = () => {
        const d = days(); go.disabled = !d;
        if (d === null) { info.replaceChildren(h("p", { class: "flag" }, "Choose a date.")); return; }
        const hits = clashList(b, date.value);
        info.replaceChildren(h("p", {}, d ? `${nice(from, true)} → ${nice(date.value, true)} (${apart(d)})` : `Now ${nice(from, true)}`),
          ...clashNote(hits));
      };
      const step = (k) => () => { date.value = C.addDays(C.isDate(date.value) ? date.value : from, k); show(); };
      date.addEventListener("input", show); show();
      return [h("p", { class: "muted" }, `${b.name}: all ${n} activities move together. Personal and work events stay where they are.`),
        h("label", { class: "f" }, "New brew day", date),
        h("div", { class: "bar" }, btn("− Week", step(-7)), btn("− Day", step(-1)), btn("+ Day", step(1)), btn("+ Week", step(7))), info,
        h("div", { class: "bar" }, go, a && btn("Edit details…", () => close("edit")), btn("Cancel", () => close(null)))];
    });
    if (what === "move") shiftBrew(b, days());
    if (what === "edit") editAct(b, a);
  }

  // ---------- Recipes ----------
  const seg = (options, now, pick) => h("span", { class: "bar seg", style: "margin:0" }, Object.entries(options).map(([k, t]) => btn(t, () => pick(k), "", { "aria-pressed": String(k === now) })));
  function setGuide(b, iso) { change(() => { b.brewdate = iso; goTo(guide, iso); }); }   // only where it's shown on the calendar: the recipe doesn't change
  async function saveRecipeAs(b) {
    const name = h("input", { type: "text", maxlength: "120", value: `${b.name} (2)`.slice(0, 120) }), err = h("p", { class: "flag hidden" });
    const go = await popup("Save as a new recipe", (close) => [h("p", { class: "muted" }, b.saved ? `Your changes go into the new recipe. "${b.name}" stays as you last saved it.` : "The first one stays in your list, still unsaved."), h("label", { class: "f" }, "Name", name), err,
      h("div", { class: "bar" }, btn("Save", () => {
        const n = name.value.trim(), bad = !n ? "Type a name." : plan.recipes.some(x => x.name === n) ? `You already have a recipe called "${n}". Choose another name.` : "";
        if (bad) { err.textContent = bad; err.classList.remove("hidden"); } else close(n);
      }, "primary"), btn("Cancel", () => close(null)))]);
    if (go) { change(() => { const n = C.saveAs(b, go, freeColour(plan.recipes)); plan.recipes.push(n); plan.current = n.id; }); toast(`Saved as "${go}"`); }
  }
  async function createBatch(b) {
    if (C.unsaved(b)) {
      const v = await ask("Save the recipe first?", `"${b.name}" has changes that aren't saved. A batch is made from the saved recipe.`, [["Save, then make the batch", "save", "primary"], ...(b.saved ? [["Use the last saved version", "old"]] : [])]);
      if (!v) return;
      if (v === "save") change(() => C.saveRecipe(b));
    }
    const now = C.localIso(new Date()), first = b.brewdate >= now ? b.brewdate : C.nextSaturday(C.addDays(now, get(S.DAY, "prep_days")));
    const name = h("input", { type: "text", maxlength: "120", value: b.name }), date = h("input", { type: "date", value: first }), info = h("div", { "aria-live": "polite" });
    const go = await popup("Create a batch", (close) => {
      const make = btn("Create batch", () => close(true), "primary");
      const show = () => {
        const ok = C.isDate(date.value) && name.value.trim(); make.disabled = !ok;
        if (!ok) { info.replaceChildren(h("p", { class: "flag" }, name.value.trim() ? "Choose a date." : "Type a name.")); return; }
        const t = C.makeBatch(b, "", date.value, 0), days = t.acts.map(a => a.adj.day);
        info.replaceChildren(h("p", {}, days.length ? `Runs from ${nice(C.addDays(date.value, Math.min(...days)), true)} to ${nice(C.addDays(date.value, Math.max(...days)), true)}.` : "This recipe has no activities."), ...clashNote(clashList(t, date.value)));
      };
      date.addEventListener("input", show); name.addEventListener("input", show); show();
      return [h("label", { class: "f" }, "Name", name), h("label", { class: "f" }, "Brew day", date), info, h("div", { class: "bar" }, make, btn("Cancel", () => close(null)))];
    });
    if (!go) return;
    change(() => { const n = C.makeBatch(b, name.value.trim(), date.value, freeColour(plan.brews)); plan.brews.push(n); plan.batch = n.id; goTo(main, date.value); });
    showTab("batches"); toast(`Batch created. Brew day is ${nice(date.value, true)}.`);
  }
  function renderReview() {
    const box = $("review"), b = recipeNow(), tops = [...box.querySelectorAll(".pane")].map(p => p.scrollTop);
    const open = [btn("Open Brewfather file…", pickFile, plan.recipes.length ? "" : "primary"), btn("From a folder…", () => pickFolder(false))];
    if (!b) {
      box.replaceChildren(h("div", { class: "empty" }, h("h2", {}, "Start with a Brewfather recipe"),
        h("p", {}, "In Brewfather, open a recipe or batch and export it as JSON. Open that file here, adjust it and save it as a recipe. Then make a batch from it whenever you brew."), h("div", { class: "bar" }, open)));
      return;
    }
    const changed = b.acts.filter(C.edited).length, dirty = C.unsaved(b), view = get(S.WIN, "recipe_view");
    const top = [
      h("div", { class: "bar" },
        h("select", { "aria-label": "Recipe", onchange: (e) => { plan.current = e.target.value; linked = null; Store.save("plan", plan); goTo(guide, recipeNow().brewdate); renderReview(); } }, plan.recipes.map(x => h("option", { value: x.id, selected: x === b }, x.name + (C.unsaved(x) ? " *" : "")))),
        btn("Save recipe", () => { change(() => C.saveRecipe(b)); toast(`"${b.name}" saved`); }, dirty ? "primary" : "", { disabled: !dirty }), btn("Create batch…", () => createBatch(b), dirty ? "" : "primary"), btn("Save as new…", () => saveRecipeAs(b)), open),
      h("div", { class: "bar" }, seg(S.TABLE[S.WIN].recipe_view.options, view, (v) => { set(S.WIN, "recipe_view", v); goTo(guide, b.brewdate); renderReview(); }),
        view === "calendar" && h("label", {}, "Show brew day on", h("input", { type: "date", value: b.brewdate, onchange: (e) => { if (C.isDate(e.target.value)) setGuide(b, e.target.value); else e.target.value = b.brewdate; } })),
        btn("+ Activity", () => editAct(b, null, {})), btn("Reinterpret…", () => reinterpretBox(b)),
        btn("Undo unsaved changes", async () => { if (await ask("Undo unsaved changes", `Put "${b.name}" back to how you last saved it?`, [["Put it back", true, "danger"]])) change(() => C.discard(b)); }, "", { disabled: !b.saved || !dirty }),
        btn("Back to Brewfather's version", async () => { if (await ask("Back to Brewfather's version", `Undo all ${changed} change${changed === 1 ? "" : "s"} to this recipe's activities, and remove any you added? It isn't saved until you tap Save recipe.`, [["Put it back", true, "danger"]])) change(() => { b.acts = b.acts.filter(a => a.def); b.acts.forEach(a => { a.adj = C.copy(a.def); }); }); }, "", { disabled: !changed }),
        btn("Remove recipe", async () => { if (await ask("Remove recipe", `Remove "${b.name}" from your recipes? Batches made from it stay, and the Brewfather file isn't touched.`, [["Remove", true, "danger"]])) change(() => { plan.recipes = plan.recipes.filter(x => x !== b); plan.current = null; }); }, "danger")),
      h("p", { class: `muted state${dirty ? " warn" : ""}` }, `${dirty ? (b.saved ? "Changes not saved to the recipe yet." : "New, not saved yet.") : "Saved."} ${changed ? `${changed} changed from Brewfather.` : "Same as Brewfather."}${view === "calendar" ? " The dates here are only a guide: the recipe keeps day numbers." : ""}`)];
    if (view === "calendar") { const cal = h("div", { class: "reccal" }); box.replaceChildren(...top, cal); drawCalendar(cal, guide, b); return; }
    const split = h("div", { class: "split" }, h("div", { class: "pane src", tabindex: "0" }, h("h2", {}, "Brewfather says"), sourcePane(b)), divider(), h("div", { class: "pane out", tabindex: "0" }, h("h2", {}, "Recipe activities"), actsPane(b)));
    box.replaceChildren(...top, split);
    setSplit(); [...box.querySelectorAll(".pane")].forEach((p, i) => { p.scrollTop = tops[i] || 0; });
    markLinks(false);
  }

  // ---------- Batches ----------
  function renderBatches() {
    const box = $("batches"), b = batchNow();
    if (!b) {
      const rec = recipeNow();
      box.replaceChildren(h("div", { class: "empty" }, h("h2", {}, "No batches yet"), h("p", {}, "A batch is one brew, on real dates, made from a recipe."), h("div", { class: "bar" }, rec ? btn(`Create a batch of ${rec.name}…`, () => createBatch(rec), "primary") : btn("Go to Recipes", () => showTab("review"), "primary"))));
      return;
    }
    const changed = b.acts.filter(C.edited).length, from = plan.recipes.find(x => x.id === b.recipeid), day = C.brewDayDate(b);
    box.replaceChildren(
      h("div", { class: "bar" },
        h("select", { "aria-label": "Batch", onchange: (e) => { plan.batch = e.target.value; Store.save("plan", plan); renderBatches(); } }, inOrder().map(x => h("option", { value: x.id, selected: x === b }, `${x.name}, ${nice(C.brewDayDate(x), true)}`))),
        h("label", {}, "Brew day", h("input", { type: "date", value: day, onchange: (e) => { const v = e.target.value; if (C.isDate(v)) shiftBrew(b, C.daysBetween(day, v)); else e.target.value = day; } })),
        btn("See on calendar", () => { goTo(main, day); showTab("calendar"); }), btn("+ Activity", () => editAct(b, null, {})),
        btn("Reset to recipe", async () => { if (await ask("Reset to recipe", `Undo all ${changed} change${changed === 1 ? "" : "s"} to this batch's activities, and remove any you added? Its brew day stays.`, [["Reset", true, "danger"]])) change(() => { b.acts = b.acts.filter(a => a.def); b.acts.forEach(a => { a.adj = C.copy(a.def); }); }); }, "", { disabled: !changed }),
        btn("Remove batch", async () => { if (await ask("Remove batch", `Remove "${b.name}", ${nice(day, true)}, and its activities? The recipe stays.`, [["Remove", true, "danger"]])) change(() => { plan.brews = plan.brews.filter(x => x !== b); plan.batch = null; }); }, "danger")),
      h("p", { class: "muted state" }, `Made from ${from ? `"${from.name}"` : "a recipe you've since removed"}. Changes here don't change the recipe.${changed ? ` ${changed} changed from the recipe.` : ""}`),
      h("div", {}, actsPane(b)));
  }

  function sourcePane(b) {
    const r = b.recipe, T = C.tempUnit(r), P = C.pressUnit(r), out = [], steps = C.fermentSteps(r);
    const item = (src, ...kids) => h("div", { class: "item", "data-src": src, onclick: () => { linked = [src]; markLinks("out"); } }, kids);
    const facts = [r.style.name, r.batchSize && `${C.tidy(r.batchSize)} L`, r.og && `OG ${Number(r.og).toFixed(3)}`, r.fg && `FG ${Number(r.fg).toFixed(3)}`, r.abv && `${C.tidy(r.abv)}% ABV`, r.ibu && `${C.tidy(r.ibu, 0)} IBU`].filter(Boolean);
    out.push(h("p", { class: "muted" }, `${b.file}${facts.length ? " · " + facts.join(" · ") : ""}`), h("p", { class: "muted" }, "Tap anything on either side to see what it matches."));
    out.push(h("h3", {}, `Fermentation profile${r.fermentation && r.fermentation.name ? `: ${r.fermentation.name}` : ""}`));
    if (!steps.length) out.push(h("p", { class: "flag" }, "No fermentation profile in this file."));
    steps.forEach(s => {
      const end = s.start + Math.max(1, s.days || 0) - 1;
      out.push(item(`step:${s.i}`, h("div", { class: "top" }, h("b", {}, `${s.start === end ? `Day ${C.tidy(s.start)}` : `Days ${C.tidy(s.start)}–${C.tidy(end)}`}`),
        btn("+ Activity", (e) => { e.stopPropagation(); editAct(b, null, { src: `step:${s.i}`, day: Math.round(s.start), title: s.name.slice(0, 200) }); }, "small")),
        h("div", {}, s.name || s.type || "No name"),
        h("div", { class: "meta" }, [s.name && s.type, s.days !== null && `${C.tidy(s.days)} day${s.days === 1 ? "" : "s"}`, s.temp !== null && `${C.tidy(s.temp)} ${T}`, s.pressure !== null && `${C.tidy(s.pressure)} ${P}`, s.ramp && `ramp ${s.ramp} days`].filter(Boolean).join(" · "))));
    });
    if (steps.length) { const l = steps[steps.length - 1]; out.push(item("end", h("b", {}, `Profile ends: day ${C.tidy(l.start + (l.days || 0))}`))); }
    const inFermenter = (m) => !["mash", "sparge", "boil", "flameout", "whirlpool"].includes(String(m.use || "").toLowerCase());
    const off = (x) => x.excluded ? " (switched off)" : "";
    const dry = r.hops.filter(x => /dry hop/i.test(x.use || "")), misc = r.miscs.filter(inFermenter);
    const rows = (a) => h("ul", {}, a.map(x => h("li", {}, x)));
    if (dry.length) out.push(h("h3", {}, "Dry hops"), item("hops", rows(dry.map(x => `${x.name} ${C.tidy(x.amount || 0)} g${x.day != null ? `, day ${x.day}` : ""}${x.time != null ? `, for ${x.time} days` : ""}${off(x)}`))));
    if (misc.length) out.push(h("h3", {}, "Other additions to the fermenter"), item("miscs", rows(misc.map(m => `${m.name} ${C.tidy(m.amount || 0, 2)} ${m.unit || ""}, ${m.use || "no stage given"}${m.day != null ? `, day ${m.day}` : ""}${m.time != null ? `, ${m.time} ${m.timeIsDays ? "days" : "min"}` : ""}${off(m)}`))));
    if (r.yeasts.length) out.push(h("h3", {}, "Yeast"), item("yeast", rows(r.yeasts.map(y => `${y.name}${y.laboratory ? `, ${y.laboratory}` : ""}: ${y.amount ?? "?"} ${y.unit || ""}${y.minTemp != null && y.maxTemp != null ? `, ${y.minTemp}–${y.maxTemp} °C` : ""}`))));
    out.push(h("h3", {}, "Brew day"));
    C.brewStages(r, cfg).forEach(s => out.push(item(`brew:${s.id}`, h("div", { class: "top" }, h("b", {}, s.name), h("span", { class: "meta" }, `${s.mins} min`)), s.info.length ? rows(s.info) : null)));
    out.push(h("p", { class: "muted" }, "Mash, boil and hop stand times are from the file. The other brew day times are from Settings."));
    if (r.fermentables.length) out.push(h("h3", {}, "Grain"), item("brew:prep", rows(r.fermentables.map(f => `${f.name} ${C.tidy(f.amount || 0, 2)} kg${off(f)}`))));
    if (r.notes) out.push(h("h3", {}, "Recipe notes"), h("div", { class: "item" }, h("p", { class: "pre" }, String(r.notes))));
    return out;
  }

  const when = (b, x) => `${nice(C.addDays(b.brewdate, x.day))}, ${niceTime(x.time)}`;
  function actCard(b, a, showDate) {
    const x = a.adj, rec = C.isRecipe(b), whole = C.isBrewDay(a), step = (n) => (e) => { e.stopPropagation(); if (whole) shiftBrew(b, n); else change(() => C.move(b, a, n, get(S.CAL, "move_mode"))); };
    const movedFrom = a.def && (a.def.day !== x.day || a.def.time !== x.time) ? (rec ? `Brewfather: ${dayName(a.def.day)}, ${niceTime(a.def.time)}` : `Recipe: ${dayName(a.def.day)}, ${when(b, a.def)}`) : (a.def ? "" : "Added by you");
    const clash = (rec ? [] : C.clashes(b, a, plan.events)).map(ev => `Clashes with ${ev.title} (${ev.allday ? "all day" : `${niceTime(ev.start)}–${niceTime(ev.end)}`})`);
    return h("div", { class: `item act${a.done ? " done" : ""}`, style: colour(b), "data-act": a.id, "data-src": [a.src, a.src2].filter(Boolean).join(" "), onclick: () => { if (!rec) { if (whole) moveBrewDay(b, a); else editAct(b, a); return; } linked = [a.src, a.src2].filter(Boolean); markLinks("src", a.id); } },
      h("div", { class: "top" },
        !rec && h("input", { type: "checkbox", checked: a.done, "aria-label": `Done: ${x.title}`, onclick: (e) => e.stopPropagation(), onchange: (e) => change(() => { a.done = e.target.checked; }) }),
        h("span", { class: "title" }, `${C.KINDS[x.kind].icon} ${x.title}`),
        h("span", { class: "btns" }, !(rec && whole) && btn("◀", step(-1), "", { "aria-label": whole ? "Whole batch one day earlier" : "One day earlier", title: whole ? "Whole batch one day earlier" : "One day earlier" }), !(rec && whole) && btn("▶", step(1), "", { "aria-label": whole ? "Whole batch one day later" : "One day later", title: whole ? "Whole batch one day later" : "One day later" }), btn("✎", (e) => { e.stopPropagation(); editAct(b, a); }, "", { "aria-label": "Edit", title: "Edit" }))),
      h("div", { class: "meta" }, `${showDate ? `${rec ? "" : `${b.name} · `}${dayName(x.day)} · ` : ""}${niceTime(x.time)}${x.mins ? ` · ${length(x.mins)}` : ""}`),
      whole && !rec && h("div", { class: "moved" }, "Tap to move the whole batch"),
      movedFrom && h("div", { class: "moved" }, movedFrom),
      a.flags.concat(C.outOfOrder(b, a), clash).map(t => h("div", { class: "flag" }, `⚠ ${t}`)),
      x.notes.length ? h("details", { onclick: (e) => e.stopPropagation() }, h("summary", {}, "Details"), h("p", { class: "pre muted" }, x.notes.join("\n"))) : null);
  }
  const byTime = (p, q) => p.adj.day - q.adj.day || (p.adj.time < q.adj.time ? -1 : p.adj.time > q.adj.time ? 1 : 0);
  function actsPane(b) {
    const out = [], live = b.acts.filter(a => a.adj).sort(byTime), gone = b.acts.filter(a => !a.adj), flags = live.filter(a => a.flags.length).length;
    if (flags) out.push(h("p", { class: "muted" }, `${flags} activit${flags === 1 ? "y has" : "ies have"} something to check (⚠).`));
    (b.report || []).forEach(t => out.push(h("div", { class: "flag" }, t)));
    let day = null;
    live.forEach(a => { if (a.adj.day !== day) { day = a.adj.day; out.push(h("div", { class: "dayhead" }, C.isRecipe(b) ? dayName(day) : `${nice(C.addDays(b.brewdate, day))} · ${dayName(day)}`)); } out.push(actCard(b, a)); });
    if (gone.length) out.push(h("h3", {}, "Removed"), gone.map(a => h("div", { class: "item top" }, h("span", {}, a.def.title), btn("Put back", () => change(() => { a.adj = C.copy(a.def); }), "small"))));
    return out;
  }
  // Highlight what matches on both sides, and scroll the other side to it
  function markLinks(scrollSide, actId) {
    const hit = (p, q) => p === q || (p === "brew:day" && q.startsWith("brew:") && q !== "brew:prep") || (q === "brew:day" && p.startsWith("brew:") && p !== "brew:prep");
    document.querySelectorAll("#review .item[data-src]").forEach(e => {
      const mine = e.dataset.src.split(" ").filter(Boolean);
      e.classList.toggle("on", !!linked && (actId && e.dataset.act ? e.dataset.act === actId : mine.some(m => linked.some(l => hit(m, l)))));
    });
    if (scrollSide) { const t = document.querySelector(`#review .pane.${scrollSide} .item.on`); if (t) t.scrollIntoView({ block: "center", behavior: "smooth" }); else if (scrollSide === "out") toast("No activity came from this"); }
  }

  // Divider: drag it, or right-click (long-press on a phone) for reset and default
  const wide = window.matchMedia("(min-width: 800px)");
  const splitKey = () => wide.matches ? "split_wide" : "split_tall";
  const setSplit = () => { const s = document.querySelector(".split"); if (s) s.style.setProperty("--split", get(S.WIN, splitKey()) + "%"); };
  wide.addEventListener("change", setSplit);
  function divider() {
    const d = h("div", { class: "divider", role: "separator", tabindex: "0", "aria-label": "Resize the two sides", title: "Drag to resize. Right-click for more." });
    const to = (v) => { set(S.WIN, splitKey(), Math.max(20, Math.min(80, Math.round(v)))); setSplit(); };
    d.addEventListener("pointerdown", (e) => { if (e.button) return; d.setPointerCapture(e.pointerId); });
    d.addEventListener("pointermove", (e) => { if (!d.hasPointerCapture(e.pointerId)) return; const r = d.parentElement.getBoundingClientRect(); to(wide.matches ? (e.clientX - r.left) / r.width * 100 : (e.clientY - r.top) / r.height * 100); });
    d.addEventListener("keydown", (e) => { const n = { ArrowLeft: -5, ArrowUp: -5, ArrowRight: 5, ArrowDown: 5 }[e.key]; if (n) { e.preventDefault(); to(get(S.WIN, splitKey()) + n); } });
    d.addEventListener("contextmenu", async (e) => {
      e.preventDefault(); const k = splitKey();
      const v = await ask("Divider position", "", [["Reset to default", "reset"], ["Save as default", "save"], ["Restore built-in", "built"]]);
      if (v === "reset") to(get(S.WIN, k + "_default"));
      if (v === "save") { set(S.WIN, k + "_default", get(S.WIN, k)); toast("Divider position saved as default"); }
      if (v === "built") { set(S.WIN, k + "_default", S.TABLE[S.WIN][k].def); to(S.TABLE[S.WIN][k].def); }
    });
    return d;
  }

  async function reinterpretBox(b) {
    const keep = h("input", { type: "checkbox", checked: true });
    const go = await popup("Reinterpret", (close) => [h("p", { class: "muted" }, "Change how the recipe is read, then work it out again. These choices are remembered for every recipe."),
      Object.keys(S.TABLE[S.INT]).map(k => settingRow(S.INT, k)), h("label", { class: "check", style: "margin-top:10px" }, keep, "Keep the changes I've made"),
      h("div", { class: "bar" }, btn("Work it out again", () => close(true), "primary"), btn("Close", () => close(null)))]);
    if (!go) return;
    let r; change(() => { r = applyInterpretation(b, keep.checked); });
    toast(r.kept.length ? `Done. Kept as your own activities, because nothing matches them now: ${r.kept.join(", ")}` : `Done: ${b.acts.length} activities. Undo brings back the last version.`);
  }

  // Add or edit one activity
  async function editAct(b, a, seed) {
    const rec = C.isRecipe(b), whole = !!a && C.isBrewDay(a), x = a ? a.adj : { kind: "other", title: "", day: 0, time: get(S.DAY, "task_start"), mins: 15, notes: [], ...seed };
    const kind = h("select", {}, Object.entries(C.KINDS).map(([k, v]) => h("option", { value: k, selected: k === x.kind }, `${v.icon} ${v.name}`)));
    const title = h("input", { type: "text", maxlength: "200", value: x.title }), date = h("input", { type: "date", value: C.addDays(b.brewdate, x.day) }), time = h("input", { type: "time", value: x.time });
    const num = h("input", { type: "number", min: "-3650", max: "3650", step: "1", value: String(x.day) });   // recipes: the day number, with the guide's date beside it
    num.addEventListener("input", () => { const n = Number(num.value); if (num.value !== "" && Number.isInteger(n) && Math.abs(n) <= 3650) date.value = C.addDays(b.brewdate, n); });
    date.addEventListener("input", () => { if (C.isDate(date.value)) num.value = String(C.daysBetween(b.brewdate, date.value)); });
    const len = h("input", { type: "number", min: "0", max: "1440", value: String(x.mins) }), notes = h("textarea", { rows: "6" }, x.notes.join("\n")), err = h("p", { class: "flag hidden" });
    const mode = h("select", {}, Object.entries(S.TABLE[S.CAL].move_mode.options).map(([k, v]) => h("option", { value: k, selected: k === get(S.CAL, "move_mode") }, v)));
    const field = (label, el) => h("label", { class: "f" }, label, el);
    const what = await popup(a ? "Edit activity" : "Add activity", (close) => [
      field("What", title), field("Type", kind), h("div", { class: "two" }, rec && !whole && field("Day (0 is brew day)", num), !(rec && whole) && field(rec ? "On the calendar guide" : "Date", date), field("Time", time), field("Minutes", len), a && !whole && field(rec ? "If the day changes, move" : "If the date changes, move", mode)), whole && h("p", { class: "muted" }, rec ? "Brew day is always day 0 in a recipe." : "Changing the date moves the whole batch."), field("Details", notes),
      a && a.def && h("p", { class: "muted" }, rec ? `Brewfather: ${a.def.title}, ${dayName(a.def.day)}, ${niceTime(a.def.time)}` : `Recipe: ${a.def.title}, ${dayName(a.def.day)}, ${when(b, a.def)}`), err,
      h("div", { class: "bar" }, btn("Save", () => {
        const m = Number(len.value), bad = !title.value.trim() ? "Type what the activity is." : rec && (num.value === "" || !Number.isInteger(Number(num.value)) || Math.abs(Number(num.value)) > 3650) ? "Day must be a whole number, such as 14." : !C.isDate(date.value) ? "Choose a date." : Math.abs(C.daysBetween(b.brewdate, date.value)) > 3650 ? "Choose a date within ten years of brew day." : !time.value ? "Choose a time." : len.value === "" || !Number.isInteger(m) || m < 0 || m > 1440 ? "Minutes must be a whole number from 0 to 1440." : "";
        if (bad) { err.textContent = bad; err.classList.remove("hidden"); } else close("save");
      }, "primary"), a && a.def && btn(rec ? "Back to Brewfather's" : "Back to the recipe's", () => close("reset")), a && btn("Copy", () => close("copy")), a && btn("Remove", () => close("remove"), "danger"), btn("Cancel", () => close(null)))]);
    if (!what) return;
    change(() => {
      if (what === "remove") { if (a.def) a.adj = null; else b.acts = b.acts.filter(z => z !== a); return; }
      if (what === "reset") { a.adj = C.copy(a.def); return; }
      if (what === "copy") { const id = C.uid(); b.acts.push({ id, key: "own:" + id, src: a.src, flags: [], done: false, def: null, adj: C.copy(a.adj) }); return; }
      const v = { kind: kind.value, title: title.value.trim(), time: time.value.slice(0, 5), mins: Number(len.value), notes: notes.value.split("\n").map(n => n.trimEnd().slice(0, 2000)).filter(Boolean) }, day = C.daysBetween(b.brewdate, date.value);
      if (a) { if (whole) { if (!rec) { C.shiftBrew(b, day - a.adj.day); goTo(main, date.value); } } else C.move(b, a, day - a.adj.day, mode.value); Object.assign(a.adj, v); }
      else { const id = C.uid(); b.acts.push({ id, key: "own:" + id, src: x.src || "own", flags: [], done: false, def: null, adj: { ...v, day } }); }
    });
  }

  // ---------- Calendar ----------
  async function editEvent(ev, iso) {
    const x = ev || { title: "", cat: "personal", date: iso, start: "18:00", end: "20:00", allday: false, repeat: "none", until: "" };
    const sel = (opts, v) => h("select", {}, Object.entries(opts).map(([k, t]) => h("option", { value: k, selected: k === v }, t)));
    const title = h("input", { type: "text", maxlength: "200", value: x.title }), cat = sel({ personal: "👤 Personal", work: "💼 Work" }, x.cat), date = h("input", { type: "date", value: x.date });
    const start = h("input", { type: "time", value: x.start }), end = h("input", { type: "time", value: x.end }), all = h("input", { type: "checkbox", checked: x.allday });
    const rep = sel({ none: "Doesn't repeat", weekly: "Every week" }, x.repeat), until = h("input", { type: "date", value: x.until || "" }), err = h("p", { class: "flag hidden" }), field = (t, el) => h("label", { class: "f" }, t, el);
    const what = await popup(ev ? "Edit personal or work event" : "Add personal or work event", (close) => [field("What", title), h("div", { class: "two" }, field("Calendar", cat), field("Date", date), field("From", start), field("To", end)),
      h("label", { class: "check" }, all, "All day"), h("div", { class: "two" }, field("Repeat", rep), field("Repeat until (optional)", until)), err,
      h("div", { class: "bar" }, btn("Save", () => {
        const bad = !title.value.trim() ? "Type what the event is." : !C.isDate(date.value) ? "Choose a date." : !all.checked && (!start.value || !end.value || end.value <= start.value) ? "The end time must be after the start time." : rep.value === "weekly" && until.value && until.value < date.value ? "The repeat must end after the first date." : "";
        if (bad) { err.textContent = bad; err.classList.remove("hidden"); } else close("save");
      }, "primary"), ev && btn(ev.repeat === "weekly" ? "Remove all repeats" : "Remove", () => close("remove"), "danger"), btn("Cancel", () => close(null)))]);
    if (!what) return;
    change(() => {
      if (what === "remove") { plan.events = plan.events.filter(z => z !== ev); return; }
      const v = { title: title.value.trim(), cat: cat.value, date: date.value, start: start.value || "00:00", end: end.value || "23:59", allday: all.checked, repeat: rep.value, until: rep.value === "weekly" ? until.value : "" };
      if (ev) Object.assign(ev, v); else plan.events.push({ id: C.uid(), ...v });
    });
  }

  // Everything showing on one day, in time order. With a recipe, its activities are in front and the batches sit behind as background.
  function itemsOn(iso, rec) {
    const out = [], showDef = get(S.CAL, "show_default"), showAdj = get(S.CAL, "show_adjusted");
    if (rec && showAdj) plan.brews.forEach(b => { const n = C.daysBetween(b.brewdate, iso); b.acts.forEach(a => { if (a.adj && a.adj.day === n) out.push({ layer: "behind", b, a, x: a.adj, time: a.adj.time }); }); });
    (rec ? [rec] : plan.brews).forEach(b => {
      const n = C.daysBetween(b.brewdate, iso);
      b.acts.forEach(a => {
        const showMine = !!rec || showAdj, unmoved = a.def && a.adj && a.def.day === a.adj.day && a.def.time === a.adj.time;
        if (showMine && a.adj && a.adj.day === n) out.push({ layer: "adj", b, a, x: a.adj, time: a.adj.time });
        if (showDef && a.def && a.def.day === n && !(showMine && unmoved)) out.push({ layer: "def", b, a, x: a.def, time: a.def.time });
      });
    });
    if (get(S.CAL, "show_personal")) plan.events.filter(ev => C.occurs(ev, iso)).forEach(ev => out.push({ layer: "per", ev, time: ev.allday ? "00:00" : ev.start }));
    return out.sort((p, q) => p.time < q.time ? -1 : p.time > q.time ? 1 : 0);
  }
  let dragging = null;
  function chip(i, long, rec) {
    const per = i.layer === "per", clash = !rec && i.layer === "adj" && C.clashes(i.b, i.a, plan.events).length > 0;
    const name = per ? `${i.ev.cat === "work" ? "💼" : "👤"} ${i.ev.title}` : `${clash ? "⚠ " : ""}${C.KINDS[i.x.kind].icon} ${i.x.title}`;
    const text = (long ? `${per && i.ev.allday ? "All day" : niceTime(i.time)} ` : "") + name + (long && !per && (i.layer === "behind" || (!rec && plan.brews.length > 1)) ? ` · ${i.b.name}` : "");
    const can = i.layer === "adj" || (per && i.ev.repeat === "none");
    return h("button", { type: "button", class: `chip ${i.layer}${i.a && i.a.done ? " done" : ""}`, style: i.b ? colour(i.b) : "", draggable: can, title: `${text}${i.layer === "def" ? (rec ? " (Brewfather had it here)" : " (the recipe had it here)") : i.layer === "behind" ? ` (batch: ${i.b.name})` : ""}${clash ? " (clashes with personal or work)" : ""}`,
      onclick: (e) => { e.stopPropagation(); if (i.layer === "behind") toast(`Batch "${i.b.name}": ${i.x.title}, ${when(i.b, i.x)}`); else if (!rec && i.a && C.isBrewDay(i.a)) moveBrewDay(i.b, i.a.adj ? i.a : null); else if (i.layer === "adj") editAct(i.b, i.a); else if (per) editEvent(i.ev); else toast(rec ? `Brewfather had ${i.x.title} on ${dayName(i.x.day)}` : `The recipe had ${i.x.title} on ${when(i.b, i.x)}`); },
      ondragstart: (e) => { dragging = i; e.dataTransfer.effectAllowed = "move"; e.dataTransfer.setData("text/plain", name); }, ondragend: () => { dragging = null; } }, text);
  }
  function cell(at, rec, iso, label, long, dim) {
    const today = C.localIso(new Date());
    const c = h("div", { class: `cell${dim ? " dim" : ""}${iso === today ? " today" : ""}${iso === at.selected ? " sel" : ""}`, "data-date": iso, onclick: () => { at.selected = iso; redraw(rec); } }, h("span", { class: "dn" }, label), itemsOn(iso, rec).map(i => chip(i, long, rec)));
    c.addEventListener("dragover", (e) => { if (dragging) { e.preventDefault(); c.classList.add("over"); } });
    c.addEventListener("dragleave", () => c.classList.remove("over"));
    c.addEventListener("drop", (e) => {
      e.preventDefault(); c.classList.remove("over"); const i = dragging; dragging = null; if (!i) return;
      if (rec && i.a && C.isBrewDay(i.a)) { setGuide(rec, iso); toast("Shown on different dates. The recipe's day numbers haven't changed."); return; }
      if (i.a && C.isBrewDay(i.a)) { shiftBrew(i.b, C.daysBetween(i.b.brewdate, iso) - i.a.adj.day); return; }
      at.selected = iso; change(() => { if (i.ev) i.ev.date = iso; else C.move(i.b, i.a, C.daysBetween(i.b.brewdate, iso) - i.a.adj.day, get(S.CAL, "move_mode")); });
    });
    return c;
  }
  const redraw = (rec) => rec ? renderReview() : renderCalendar();
  const renderCalendar = () => drawCalendar($("calendar"), main, null);
  function drawCalendar(box, at, rec) {
    const anchor = at.anchor, selected = at.selected, view = get(S.CAL, "view"), first = get(S.CAL, "week_start"), month = anchor.slice(0, 7), start1 = month + "-01";
    const go = (n) => () => {
      if (view === "week") goTo(at, C.addDays(anchor, 7 * n));
      else { const d = new Date(Date.UTC(+month.slice(0, 4), +month.slice(5) - 1 + n, 1)); goTo(at, d.toISOString().slice(0, 10)); }
      redraw(rec);
    };
    const pickSet = (key) => (v) => { set(S.CAL, key, v); redraw(rec); };
    const layer = (key, cls, text) => btn([h("span", { class: `key ${cls}` }), text], () => pickSet(key)(!get(S.CAL, key)), "layer", { "aria-pressed": String(get(S.CAL, key)) });
    const w0 = C.weekStart(anchor, first), heads = [0, 1, 2, 3, 4, 5, 6].map(i => DOW[C.weekday(C.addDays(w0, i))]);
    let body;
    if (view === "month") {
      const from = C.weekStart(start1, first), cells = heads.map(d => h("div", { class: "wd" }, d));
      for (let i = 0; i < 42; i++) { const iso = C.addDays(from, i); if (i % 7 === 0 && i > 27 && iso.slice(0, 7) !== month) break; cells.push(cell(at, rec, iso, String(+iso.slice(8)), false, iso.slice(0, 7) !== month)); }
      body = h("div", { class: "month" }, cells);
    } else if (view === "week") body = h("div", { class: "week" }, [0, 1, 2, 3, 4, 5, 6].map(i => { const iso = C.addDays(w0, i); return cell(at, rec, iso, nice(iso), true); }));
    else {
      const days = []; for (let iso = start1; iso.slice(0, 7) === month; iso = C.addDays(iso, 1)) if (itemsOn(iso, rec).length) days.push(cell(at, rec, iso, nice(iso), true));
      body = h("div", { class: "listview" }, days.length ? days : h("p", { class: "muted" }, "Nothing planned this month."));
    }
    const title = view === "week" ? `${nice(w0)} – ${nice(C.addDays(w0, 6), true)}` : `${MON[+month.slice(5) - 1]} ${month.slice(0, 4)}`;
    const adjs = itemsOn(selected, rec).filter(i => i.layer === "adj"), others = itemsOn(selected, rec).filter(i => i.layer !== "adj");
    box.replaceChildren(
      h("div", { class: "bar" }, btn("‹", go(-1), "", { "aria-label": "Earlier" }), h("span", { class: "calname" }, title), btn("›", go(1), "", { "aria-label": "Later" }), btn("Today", () => { goTo(at, C.localIso(new Date())); redraw(rec); }),
        rec && btn("Brew day", () => { goTo(at, rec.brewdate); redraw(rec); }), seg(S.TABLE[S.CAL].view.options, view, pickSet("view")),
        h("label", {}, "Week starts", h("select", { onchange: (e) => pickSet("week_start")(e.target.value) }, Object.entries(S.TABLE[S.CAL].week_start.options).map(([k, t]) => h("option", { value: k, selected: k === first }, t))))),
      h("div", { class: "bar" }, layer("show_adjusted", rec ? "behind" : "adj", rec ? "Batches, behind" : "Batches"), layer("show_default", "def", rec ? "Where Brewfather had it" : "Where the recipe had it"), layer("show_personal", "per", "Personal and work"), btn("+ Personal or work", () => editEvent(null, selected))),
      body,
      view === "month" ? h("div", { class: "daypanel" }, h("h2", {}, nice(selected, true)), adjs.map(i => actCard(i.b, i.a, true)), others.map(i => chip(i, true, rec)), adjs.length + others.length ? null : h("p", { class: "muted" }, "Nothing on this day.")) : "");
  }

  // ---------- Settings ----------
  function settingRow(sec, key) {
    const spec = S.TABLE[sec][key], v = get(sec, key); let el;
    if (spec.type === "boolean") el = h("input", { type: "checkbox", checked: v, onchange: (e) => set(sec, key, e.target.checked) });
    else if (spec.type === "choice") el = h("select", { onchange: (e) => set(sec, key, e.target.value) }, Object.entries(spec.options).map(([k, t]) => h("option", { value: k, selected: k === v }, t)));
    else el = h("input", { type: spec.type === "time" ? "time" : "number", min: spec.min, max: spec.max, value: String(v), onchange: (e) => {
      const n = spec.type === "time" ? e.target.value.slice(0, 5) : (e.target.value === "" ? NaN : Number(e.target.value));
      if (S.valid(spec, n)) set(sec, key, n); else { toast(`${spec.label} must be ${S.allowed(spec)}.`); e.target.value = String(get(sec, key)); }
    } });
    return h("label", { class: "set" }, h("span", {}, spec.label + (spec.unit ? ` (${spec.unit})` : "")), el);
  }
  function renderSettings() {
    const card = (title, note, ...kids) => h("div", { class: "card" }, h("h2", {}, title), note && h("p", { class: "muted" }, note), kids);
    const rows = (sec) => Object.keys(S.TABLE[sec]).filter(k => !S.TABLE[sec][k].hidden).map(k => settingRow(sec, k));
    const outFile = async (name, share) => { try { const f = Store.DOCS[name].file; if (Store.local(name) === null) Store.save(name, name === "config" ? cfg : plan);
      if (share) await F.share(f, Store.wrap(name)); else { F.download(f, Store.wrap(name)); toast(`${f} saved to your downloads`); } } catch (e) { if (e.name !== "AbortError") alertBox(e.message); } };
    const inFile = async () => { try {
      const f = (await inputFiles({ accept: ".json,application/json" }))[0]; if (!f) return; const t = await f.text();
      let kind = null; try { kind = JSON.parse(t).document; } catch (e) { /* unwrap below explains it */ }
      const name = kind === "config" ? "config" : "plan", d = Store.unwrap(name, t, f.name)[Store.DOCS[name].part]; checkDoc(name, d, f.name);
      if (!await ask("Import", `Replace ${name === "plan" ? "the whole plan" : "all settings"} on this device with ${f.name}?`, [["Replace", true, "primary"]])) return;
      if (name === "plan") change(() => { plan = d; }); else { cfg = S.check(d, f.name).values; Store.save("config", cfg); render(); }
      toast(`${f.name} imported`);
    } catch (e) { alertBox(e.message); } };
    $("settings").replaceChildren(
      card("Where it's saved", "Settings go in brew_planner_config.json and your plan in brew_planner_plan.json, both in the folder you choose. A copy also stays in this browser.",
        h("p", {}, Store.status.text), F.canFolder ? h("div", { class: "bar" }, btn(Store.folderName ? "Change folder…" : "Choose save folder…", chooseSave, "primary"), Store.folderName && btn("Stop using the folder", async () => { await Store.forget(); renderSettings(); })) : h("p", { class: "flag" }, "This browser can't save straight into a folder. Use Export and Import below, or open the app in Chrome or Edge."),
        h("div", { class: "bar" }, btn("Export settings", () => outFile("config")), btn("Export plan", () => outFile("plan")), F.canShare("x.json") && btn("Share plan…", () => outFile("plan", true)), btn("Import…", inFile))),
      card("Brew day dates", "Moving brew day moves everything in that batch. The recipe, and personal and work events, stay put.", plan.brews.length ? inOrder().map(b => h("div", { class: "set" }, h("span", {}, b.name, h("div", { class: "muted" }, nice(C.brewDayDate(b), true))), btn("Move brew day…", () => moveBrewDay(b)))) : h("p", {}, "No batches yet. Make one from a recipe on the Recipes screen.")),
      card("Calendar", "", rows(S.CAL), h("div", { class: "set" }, h("span", {}, "Import a personal or work calendar (.ics)"), btn("Not yet coded", null, "", { disabled: true })), h("div", { class: "set" }, h("span", {}, "Suggest moves around my calendar"), btn("Not yet coded", null, "", { disabled: true }))),
      card("Reading the recipe", "These apply when you open a file or use Reinterpret. Existing activities don't change until then.", rows(S.INT)),
      card("Brew day and timing", "The Brewfather file doesn't include these.", rows(S.DAY)),
      card("Time to allow for each job", "", rows(S.MIN)),
      h("div", { class: "bar" }, btn("Reset all settings", async () => { if (await ask("Reset settings", "Put every setting back to its built-in value? Your plan isn't affected.", [["Reset", true, "danger"]])) { cfg = S.defaults(); Store.save("config", cfg); render(); } }, "danger")));
  }

  // ---------- Saving and start-up ----------
  function checkDoc(name, d, file) {
    if (name === "plan") return C.checkPlan(d, file);
    const r = S.check(d, file); if (r.errors.length) throw new Error(r.errors.join(" ")); return r;
  }
  async function chooseSave() { try { await Store.choose(); renderSettings(); } catch (e) { if (e.name !== "AbortError") alertBox(e.message); } }
  const shown = (c) => JSON.stringify(Object.entries(S.TABLE).map(([s, keys]) => Object.keys(keys).filter(k => !keys[k].hidden).map(k => (c[s] || {})[k])));
  const handlers = {
    check: checkDoc,
    loaded(name, d) { if (name === "plan") { plan = d; undoStack.length = 0; atStart(); } else cfg = S.check(d, "").values; if (ready) { render(); toast(`Loaded the ${name === "plan" ? "plan" : "settings"} from your folder`); } },
    async conflict(name, d, fileTime, myTime) {
      if (name === "config" && shown(d) === shown(cfg)) return "device";   // only the open screen or a layer differs
      const t = (s) => { const x = new Date(s); return isNaN(x) ? "unknown time" : `${nice(C.localIso(x))}, ${niceTime(C.clock(x.getHours() * 60 + x.getMinutes()))}`; };
      return ask(`Two versions of your ${name === "plan" ? "plan" : "settings"}`, `The one in your folder was saved ${t(fileTime)}. The one on this device was changed ${t(myTime)}. Which do you want to keep? The other is replaced.`, [["Use the folder's", "file", "primary"], ["Use this device's", "device"]]);
    },
    status(s) { const b = $("saveState"); b.textContent = `${s.state === "folder" ? "✓ " : s.state === "browser" ? "" : "⚠ "}${s.text}`; b.classList.toggle("warn", s.state === "locked" || s.state === "problem"); },
    problem(list) { alertBox(list, btn("Try again", () => { $("alert").classList.add("hidden"); Store.reconnect(); }), btn("Replace the file with this device's version", async () => {
      if (!await ask("Replace the file", "This overwrites the file in your folder with what's on this device.", [["Replace", true, "danger"]])) return;
      $("alert").classList.add("hidden"); try { await Store.overwrite(); } catch (e) { alertBox(e.message); } })); },
    error: (t) => alertBox(t)
  };
  function showTab(t) { if (get(S.WIN, "tab") !== t) set(S.WIN, "tab", t); render(); }
  function render() {
    const tab = get(S.WIN, "tab");
    document.querySelectorAll(".tabs button").forEach(b => b.setAttribute("aria-selected", String(b.dataset.tab === tab)));
    ["review", "batches", "calendar", "settings"].forEach(t => $(t).classList.toggle("hidden", t !== tab));
    ({ review: renderReview, batches: renderBatches, calendar: renderCalendar, settings: renderSettings })[tab]();
    $("undo").disabled = !undoStack.length;
  }
  function atStart() { const r = recipeNow(), b = batchNow(); if (r) goTo(guide, r.brewdate); if (b) goTo(main, b.brewdate); }
  async function start() {
    let old = null;
    document.querySelectorAll(".tabs button").forEach(b => b.addEventListener("click", () => showTab(b.dataset.tab)));
    $("undo").addEventListener("click", undo);
    $("saveState").addEventListener("click", () => { if (["locked", "problem"].includes(Store.status.state)) Store.reconnect(); else showTab("settings"); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) Store.sync(); });
    // A bad stored copy stops here with a message; nothing is replaced unless you say so
    for (const name of ["config", "plan"]) {
      try {
        const d = Store.local(name); if (d === null) continue;
        if (name === "plan" && d && !Array.isArray(d.recipes)) {   // from before recipes and batches were separate: keep a copy, then convert it
          const before = JSON.stringify(d); old = C.upgrade(C.copy(d)); if (old && old.count) localStorage.setItem("brewPlanner.plan.before_v2", before); else old = null;
        }
        const r = checkDoc(name, d, Store.DOCS[name].file); if (name === "plan") plan = d; else { cfg = r.values; if (r.added.length) console.info("New settings given their defaults:", r.added.join("; ")); }
      } catch (e) {
        $("saveState").classList.add("hidden");
        alertBox([`Brew Planner stopped because of a problem in its saved ${name === "plan" ? "plan" : "settings"}.`, e.message],
          btn("Export it first", () => F.download(Store.DOCS[name].file, localStorage.getItem(Store.DOCS[name].key))),
          btn(name === "plan" ? "Start a new plan" : "Reset settings", () => { localStorage.removeItem(Store.DOCS[name].key); location.reload(); }, "danger"));
        return;
      }
    }
    atStart(); ready = true; render(); await Store.start(handlers);
    if (old) {
      Store.save("plan", plan);
      alertBox([`Recipes and batches are now separate. ${old.count === 1 ? "Your brew has" : `Each of your ${old.count} brews has`} become a recipe, plus a batch on the same dates.`,
        ...(old.fixed.length ? [`Fixed: brew day had moved without the rest in ${old.fixed.join(", ")}. Everything now follows brew day. Check the dates on the Batches screen.`] : [])]);
    }
    if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {});
  }
  start().catch(e => alertBox(`Brew Planner couldn't start: ${e.message}`));
})();
