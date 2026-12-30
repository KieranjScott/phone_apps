// brew_core.js - reads a Brewfather export and turns it into recipes (day numbers only) and batches (real dates). No screen code in here. See README.md.
(function () {
  "use strict";
  const S = window.BrewSettings;

  // ---------- Dates: "YYYY-MM-DD" text, worked out in UTC so daylight saving can't shift a day ----------
  const DAY_MS = 86400000;
  const toMs = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const fromMs = (ms) => new Date(ms).toISOString().slice(0, 10);
  const addDays = (iso, n) => fromMs(toMs(iso) + n * DAY_MS);
  const daysBetween = (a, b) => Math.round((toMs(b) - toMs(a)) / DAY_MS);
  const weekday = (iso) => new Date(toMs(iso)).getUTCDay();   // 0 = Sunday
  const isDate = (s) => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(toMs(s)) && fromMs(toMs(s)) === s;
  const localIso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const weekStart = (iso, first) => addDays(iso, -((weekday(iso) - { sun: 0, mon: 1, sat: 6 }[first] + 7) % 7));
  const nextSaturday = (iso) => addDays(iso, ((6 - weekday(iso) + 6) % 7) + 1);
  const mins = (t) => +t.slice(0, 2) * 60 + +t.slice(3, 5);
  const clock = (m) => { m = Math.max(0, Math.min(1439, Math.round(m))); return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`; };

  const KINDS = {
    prep: { name: "Preparation", icon: "🧺" }, starter: { name: "Yeast starter", icon: "🧫" }, brewday: { name: "Brew day", icon: "🍺" },
    dryhop: { name: "Dry hop", icon: "🌿" }, dump: { name: "Dump trub or yeast", icon: "⏬" }, reading: { name: "Reading", icon: "🧪" },
    temp: { name: "Temperature", icon: "🌡️" }, pressure: { name: "Pressure", icon: "🎈" }, crash: { name: "Cold crash", icon: "❄️" },
    finings: { name: "Finings", icon: "💧" }, addition: { name: "Addition", icon: "➕" }, package: { name: "Package", icon: "📦" },
    ready: { name: "Ready to drink", icon: "🍻" }, other: { name: "Other", icon: "📌" }
  };

  const numOr = (v, d) => (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) && isFinite(Number(v)) ? Number(v) : d;
  const tidy = (n, dp) => String(+Number(n).toFixed(dp === undefined ? 1 : dp));
  const list = (x) => Array.isArray(x) ? x.filter(i => i && typeof i === "object") : [];
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

  // ---------- Reading the file ----------
  // Returns [{ recipe, name, brewDate }]: one for a recipe, one for each brew in a batch export.
  function readFile(text, fileName) {
    let data;
    try { data = JSON.parse(text); } catch (e) { throw new Error(`${fileName} isn't a readable JSON file (${e.message}). Export it again from Brewfather with "Export JSON".`); }
    const items = Array.isArray(data) ? data : [data];
    const out = items.map((item, i) => {
      const isBatch = !!(item && typeof item === "object" && item.recipe && typeof item.recipe === "object");
      const r = isBatch ? item.recipe : item;
      if (!r || typeof r !== "object" || !(r.fermentation || r.mash || Array.isArray(r.hops) || Array.isArray(r.fermentables)))
        throw new Error(`${fileName}${items.length > 1 ? `, item ${i + 1},` : ""} doesn't look like a Brewfather recipe or batch: it has no mash, fermentation, hops or fermentables.`);
      const ms = isBatch ? numOr(item.brewDate, 0) : 0;
      const label = r.name || "Unnamed recipe";
      return { recipe: trim(r), name: String(isBatch && item.batchNo ? `#${item.batchNo} ${label}` : label).trim().slice(0, 120), brewDate: ms > 0 ? localIso(new Date(ms)) : null };
    });
    if (!out.length) throw new Error(`${fileName} is an empty list. Export the recipe or batch again from Brewfather.`);
    return out;
  }
  // Keep the parts the app shows or uses; the rest of the export is large and never read.
  function trim(r) {
    const part = (o, keys) => { const x = {}; for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) x[k] = o[k]; return x; };
    const out = part(r, ["name", "author", "type", "batchSize", "boilSize", "boilTime", "hopStandMinutes", "og", "fg", "abv", "ibu", "carbonation", "notes"]);
    out.style = part(r.style, ["name"]);
    out.defaults = part(r.defaults, ["temp", "pressure"]);
    out.equipment = part(r.equipment, ["name", "bottlingVolume"]);
    out.water = part(r.water, ["mashWaterAmount", "spargeWaterAmount"]);
    const step = ["name", "type", "stepTemp", "displayStepTemp", "stepTime", "ramp", "rampTime", "pressure", "displayPressure"];
    if (r.mash) out.mash = { name: r.mash.name || "", steps: list(r.mash.steps).map(s => part(s, step)) };
    if (r.fermentation) out.fermentation = { name: r.fermentation.name || "", steps: list(r.fermentation.steps).map(s => part(s, step)) };
    out.hops = list(r.hops).map(h => part(h, ["name", "amount", "use", "time", "day", "temp", "excluded"]));
    out.miscs = list(r.miscs).map(m => part(m, ["name", "amount", "unit", "use", "time", "timeIsDays", "day", "type", "excluded"]));
    out.fermentables = list(r.fermentables).map(f => part(f, ["name", "amount", "excluded"]));
    out.yeasts = list(r.yeasts).map(y => part(y, ["name", "laboratory", "amount", "unit", "form", "minTemp", "maxTemp"]));
    out.yeast = part(r.yeast, ["mode", "rehydrate"]);
    return out;
  }

  // ---------- The fermentation profile ----------
  function fermentSteps(recipe) {
    let day = 0;
    return list(recipe.fermentation && recipe.fermentation.steps).map((s, i) => {
      const days = numOr(s.stepTime, null);
      const step = {
        i, start: day, days, type: String(s.type || ""), name: String(s.name || "").trim(),
        temp: numOr(s.displayStepTemp, numOr(s.stepTemp, null)), pressure: numOr(s.displayPressure, numOr(s.pressure, null)), ramp: numOr(s.ramp, 0)
      };
      step.written = writtenDays(step.name);
      day += days || 0;
      return step;
    });
  }
  // "eg day 3 or 4" -> [3, 4]; "3 days after dry hop" -> null
  function writtenDays(text) {
    const m = /\bday\s*(\d{1,3})(?:\s*(?:or|to|-|\/)\s*(\d{1,3})(?!\s*days?\b))?/i.exec(text);
    if (!m) return null;
    const a = +m[1], b = m[2] ? +m[2] : a;
    return [Math.min(a, b), Math.max(a, b)];
  }
  const tempUnit = (r) => (r.defaults && String(r.defaults.temp).toLowerCase() === "f") ? "°F" : "°C";
  const pressUnit = (r) => (r.defaults && r.defaults.pressure) || "psi";

  // ---------- Understanding a step's name ----------
  const RULES = [
    ["dryhop", /dry[\s-]*hop|\badd\b.*\bhops\b/i],
    ["dump", /\b(trub|yeast)\b.*\b(dump|drop|remove|harvest)|\b(dump|drop|run[\s-]*off|remove|harvest)\b.*\b(trub|yeast)\b/i],
    ["pitch", /\bpitch/i],
    ["finings", /\bfinings?\b|gelatin|biofine|isinglass|\bbrewclear\b/i],
    ["crash", /\bcrash/i],
    ["reading", /\b(take|check|measure|test|record)\b.*\b(fg|sg|og|ph|gravity|sample|readings?)\b|\b(fg|sg|ph|gravity)\s*(test|reading|check)/i],
    ["pressure", /\bpressur|\d\s*(psi|bar|kpa)\b|\bsp[uo]+n[dg]/i],
    ["package", /\b(keg|kegging|bottle|bottling|package|packaging)\b/i],
    ["temp", /\btemp|\d\s*°?\s*[cf]\b|free\s*rise|diacetyl|\bd[\s-]rest\b/i]
  ];
  // Words that say when, not what: "3 days after dry hop", "before dry hopping"
  const WHEN = /\b\d+\s*(?:days?|hrs?|hours?)\s*(?:after|before)\b.*$|\b(?:before|after|prior to|until|once|when)\b.*$/i;
  function kindOf(text) {
    const what = text.replace(WHEN, " ");
    for (const [kind, re] of RULES) if (re.test(what)) return kind;
    return null;
  }
  function pieces(text) {   // break a step name where a new job starts, but never inside brackets
    const held = [];
    return text.replace(/\([^)]*\)/g, (m) => { held.push(m); return `\u0001${held.length - 1}\u0002`; })
      .split(/\s*-{2,}>?\s*|\s+-(?=[a-z])|(?<=\u0002)-(?=[a-z])|\s*[,;\n]\s*|\s+then\s+/i)
      .map(p => p.replace(/\u0001(\d+)\u0002/g, (m, n) => held[+n]).trim()).filter(Boolean);
  }
  function cleanTitle(text) {
    const t = text.replace(/\(\s*(?:eg|e\.g\.)?\s*day[^)]*\)/ig, " ").replace(/\b(?:eg|e\.g\.)?\s*day\s*\d+(?:\s*(?:or|to|-|\/)\s*\d+)?/ig, " ")
      .replace(/\s+/g, " ").replace(/^[\s\-–:]+|[\s\-–:]+$/g, "");
    return cap(t).slice(0, 120);
  }
  // A step's name -> [{ kind, title, notes }], in the order the jobs are done
  function jobsIn(text) {
    const jobs = [], loose = [];
    for (const p of pieces(text)) {
      const kind = kindOf(p), title = cleanTitle(p);
      if (kind && title) jobs.push({ kind, title, notes: [], first: /\b(before|prior to)\b/i.test(p) });
      else if (title) { if (jobs.length) jobs[jobs.length - 1].notes.push(title); else loose.push(title); }
    }
    if (!jobs.length) return loose.length ? [{ kind: "other", title: loose[0], notes: loose.slice(1) }] : [];
    jobs[0].notes.unshift(...loose);
    const crash = jobs.find(j => j.kind === "crash");   // "Cold crash, drop temp 2C" is one job
    const out = crash ? jobs.filter(j => { if (j.kind !== "temp") return true; crash.notes.push(j.title, ...j.notes); return false; }) : jobs;
    return out.filter(j => j.first).concat(out.filter(j => !j.first));
  }

  // ---------- Brew day ----------
  const amount = (x, unit) => `${x.name || "Unnamed"}${numOr(x.amount, null) === null ? "" : ` ${tidy(x.amount, 2)} ${unit}`}`;
  const use = (x) => String(x.use || "").toLowerCase();
  function brewStages(r, cfg) {
    const D = cfg[S.DAY], T = tempUnit(r), hops = r.hops.filter(h => !h.excluded), miscs = r.miscs.filter(m => !m.excluded);
    const misc = (u) => miscs.filter(m => use(m) === u).map(m => amount(m, m.unit || ""));
    const st = [], litres = (v) => numOr(v, 0) > 0 ? `${tidy(v)} L` : "";
    const strike = litres(r.water.mashWaterAmount), sparge = litres(r.water.spargeWaterAmount);
    const mashSteps = list(r.mash && r.mash.steps);
    if (mashSteps.length) {
      st.push({ id: "heat", name: "Set up and heat strike water", mins: D.heat_minutes, info: strike ? [strike] : [] });
      st.push({ id: "mash", name: "Mash", mins: mashSteps.reduce((t, s) => t + numOr(s.stepTime, 0) + numOr(s.rampTime, 0), 0),
        info: mashSteps.map(s => `${s.name || "Step"}: ${tidy(numOr(s.displayStepTemp, numOr(s.stepTemp, 0)))} ${T} for ${numOr(s.stepTime, 0)} min`).concat(misc("mash").map(m => `Add ${m}`)) });
      st.push({ id: "sparge", name: "Sparge", mins: D.sparge_minutes, info: (sparge ? [sparge] : []).concat(misc("sparge").map(m => `Add ${m}`)) });
    }
    const adds = hops.filter(h => use(h) === "boil" || use(h) === "first wort").map(h => ({ t: use(h) === "first wort" ? Infinity : numOr(h.time, 0), what: amount(h, "g") }))
      .concat(miscs.filter(m => use(m) === "boil").map(m => ({ t: numOr(m.time, 0), what: amount(m, m.unit || "") }))).sort((a, b) => b.t - a.t);
    st.push({ id: "boilup", name: "Heat to the boil", mins: D.boil_up_minutes, info: adds.filter(a => a.t === Infinity).map(a => `First wort: ${a.what}`) });
    st.push({ id: "boil", name: "Boil", mins: numOr(r.boilTime, 0), info: adds.filter(a => a.t !== Infinity).map(a => `${a.t} min left: ${a.what}`) });
    const stand = hops.filter(h => ["aroma", "whirlpool", "hopstand", "flameout"].includes(use(h))), standMiscs = misc("flameout").concat(misc("whirlpool"));
    if (stand.length || standMiscs.length) st.push({ id: "stand", name: "Hop stand", mins: Math.max(numOr(r.hopStandMinutes, 0), ...stand.map(h => numOr(h.time, 0)), 0),
      info: stand.map(h => `${amount(h, "g")}${numOr(h.temp, null) !== null ? ` at ${tidy(h.temp)} ${T}` : ""}`).concat(standMiscs) });
    st.push({ id: "chill", name: "Chill", mins: D.chill_minutes, info: [] });
    const yeast = r.yeasts.map(y => `Pitch ${amount(y, y.unit || "")}`);
    if (r.yeast.rehydrate === true) yeast.unshift("Rehydrate the yeast");
    st.push({ id: "pitch", name: "Transfer, take OG and pitch", mins: D.pitch_minutes, info: (numOr(r.og, 0) ? [`Target OG ${Number(r.og).toFixed(3)}`] : []).concat(yeast) });
    st.push({ id: "clean", name: "Clean up", mins: D.clean_minutes, info: [] });
    return st;
  }

  // ---------- Recipe -> activities ----------
  // Returns { acts, report }. Each act: { key, src, kind, title, day, time, mins, notes, flags }.
  // key stays the same between interpretations, so your adjustments can be carried over.
  function interpret(r, cfg) {
    const I = cfg[S.INT], D = cfg[S.DAY], M = cfg[S.MIN], acts = [], report = [], T = tempUnit(r), P = pressUnit(r);
    const put = (key, src, kind, title, day, extra) => {
      const a = Object.assign({ key, src, kind, title: title.slice(0, 200), day, time: null, mins: M[kind] || 0, notes: [], flags: [] }, extra || {});
      a.day = Math.round(a.day); a.mins = Math.round(a.mins);   // part-days in a profile go to the nearest whole day
      acts.push(a); return a;
    };
    const steps = fermentSteps(r), byText = I.day_source === "written";
    steps.forEach((s) => {
      s.day = s.start;
      if (s.days === null) report.push(`Fermentation step ${s.i + 1} has no length in the file, so it counts as 0 days.`);
      if (byText) {
        if (s.written) s.day = s.written[0];
        else if (s.i) { const p = steps[s.i - 1]; s.day = p.day + (p.days || 0); }
      }
    });
    const last = steps[steps.length - 1];
    const total = last ? last.day + (last.days || 0) : 0;

    // Brew day
    const stages = brewStages(r, cfg), dayMins = stages.reduce((t, s) => t + s.mins, 0), start = mins(D.brew_start);
    let at = start, pitchAct;
    const pitchInfo = stages.find(s => s.id === "pitch").info;
    const step0 = steps[0];
    if (step0 && step0.temp !== null) pitchInfo.push(`Set the fermenter to ${tidy(step0.temp)} ${T}`);
    const primary = r.miscs.filter(m => !m.excluded && use(m) === "primary" && !(m.timeIsDays && numOr(m.time, null) !== null) && numOr(m.day, null) === null);
    primary.forEach(m => pitchInfo.push(`Add ${amount(m, m.unit || "")}`));
    const primaryFlag = primary.length ? [`The file gives no day for ${primary.map(m => m.name).join(" or ")}, so it's assumed to go in with the yeast.`] : [];
    if (start + dayMins > 1439) report.push(`Brew day starts at ${D.brew_start} and takes ${dayMins} minutes, so it runs past midnight. Start it earlier in Settings.`);
    if (I.brew_day_layout === "stages") {
      stages.forEach(s => { if (!s.mins && !s.info.length) return;
        const a = put(`brew:${s.id}`, `brew:${s.id}`, "brewday", s.name, 0, { time: clock(at), mins: s.mins, notes: s.info.slice() }); at += s.mins; if (s.id === "pitch") pitchAct = a; });
    } else {
      const notes = [];
      stages.forEach(s => { notes.push(`${clock(at)} ${s.name}${s.mins ? ` (${s.mins} min)` : ""}`); s.info.forEach(x => notes.push(`  • ${x}`)); at += s.mins; });
      pitchAct = put("brew:day", "brew:day", "brewday", "Brew day", 0, { time: D.brew_start, mins: dayMins, notes });
    }
    pitchAct.flags.push(...primaryFlag);
    if (D.prep_days > 0) {
      const grain = r.fermentables.filter(f => !f.excluded).map(f => amount(f, "kg"));
      put("prep", "brew:prep", "prep", "Prepare for brew day", -D.prep_days, { notes: ["Weigh out grain, hops and water salts; clean the gear"].concat(grain) });
    }
    if (/starter/i.test(String(r.yeast.mode || ""))) put("starter", "yeast", "starter", "Make yeast starter", -D.starter_days);

    // Fermentation steps
    if (!steps.length) report.push("There's no fermentation profile in this file, so nothing after brew day could be worked out. Add activities by hand, or pick a profile in Brewfather and export again.");
    const psiSeen = new Set();
    steps.forEach((s, n) => {
      const prev = steps[n - 1], src = `step:${s.i}`, plain = /^(primary|secondary|tertiary|)$/i.test(s.type);
      const text = s.name || (plain ? "" : s.type);
      let jobs = jobsIn(text);
      const flags = [];
      if (s.written && (s.start < s.written[0] || s.start > s.written[1]))
        flags.push(`The step name says day ${s.written[0]}${s.written[1] !== s.written[0] ? `–${s.written[1]}` : ""}, but the step lengths make it day ${s.start}. Using day ${s.day}.`);
      if (n === 0 && s.day === 0) {   // pitching is part of brew day
        const p = jobs.filter(j => j.kind === "pitch");
        p.forEach(j => pitchAct.notes.push(`Profile: ${j.title}`, ...j.notes));
        if (p.length) pitchAct.src2 = src;
        jobs = jobs.filter(j => j.kind !== "pitch");
      }
      jobs.forEach(j => { if (j.kind === "pitch") j.kind = "other"; });
      if (I.setpoint_changes && prev) {
        const target = /(-?\d+(?:\.\d+)?)\s*°?\s*[cf]\b/i;
        if (s.temp !== null && prev.temp !== null && s.temp !== prev.temp && !jobs.some(j => j.kind === "temp" || j.kind === "crash"))
          jobs.push({ kind: "temp", title: `Set temperature to ${tidy(s.temp)} ${T}`, notes: [`Was ${tidy(prev.temp)} ${T}`], extra: true });
        jobs.filter(j => (j.kind === "temp" || j.kind === "crash") && !j.extra).forEach(j => {
          const m = target.exec([j.title].concat(j.notes).join(" "));
          if (m && s.temp !== null && Math.abs(+m[1] - s.temp) > 0.5) flags.push(`The step name says ${m[1]}°, but the profile is set to ${tidy(s.temp)} ${T}.`);
        });
        if (s.pressure !== null && s.pressure !== (prev.pressure || 0) && !jobs.some(j => j.kind === "pressure") && !psiSeen.has(s.pressure))
          jobs.push({ kind: "pressure", title: `Set pressure to ${tidy(s.pressure)} ${P}`, notes: [`Was ${tidy(prev.pressure || 0)} ${P}`], extra: true });
      }
      for (const m of s.name.matchAll(/(\d+(?:\.\d+)?)\s*(?:psi|bar|kpa)\b/ig)) psiSeen.add(+m[1]);
      jobs.forEach(j => { if (j.extra) j.flags = ["This change is in the profile's numbers but not in the step's name."]; });
      if (!jobs.length) {
        if (n > 0 || (text && s.day !== 0)) report.push(`Fermentation step ${s.i + 1} ("${s.name || s.type || "no name"}") has nothing to do in it, so it has no activity.`);
        return;
      }
      const setting = [s.temp !== null ? `${tidy(s.temp)} ${T}` : "", s.pressure ? `${tidy(s.pressure)} ${P}` : ""].filter(Boolean).join(", ");
      if (setting) jobs[0].notes.push(`Profile at this step: ${setting}`);
      if (s.ramp) jobs[0].notes.push(`The profile ramps to this over ${s.ramp} day${s.ramp === 1 ? "" : "s"}`);
      if (I.split_steps) {
        const seen = {};
        jobs.forEach((j, k) => { const c = seen[j.kind] = (seen[j.kind] || 0) + 1;
          put(`${src}:${j.kind}:${c}`, src, j.kind, j.title, s.day, { notes: j.notes, flags: (j.flags || []).concat(k ? [] : flags) }); });
      } else {
        const rank = ["package", "dryhop", "finings", "crash", "dump", "reading", "temp", "pressure", "other"];
        const main = jobs.slice().sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind))[0];
        put(`${src}:all`, src, main.kind, jobs.map(j => j.title).join(" + "), s.day, { jobs: jobs.map(j => j.kind), mins: jobs.reduce((t, j) => t + (M[j.kind] || 0), 0),
          notes: jobs.flatMap(j => j.notes), flags: flags.concat(jobs.flatMap(j => j.flags || [])) });
      }
    });

    // Dry hops: amounts come from the hop list, the day from the chosen source
    const groups = [];
    r.hops.filter(h => !h.excluded && use(h) === "dry hop").forEach(h => {
      const t = numOr(h.time, null), day = numOr(h.day, null) !== null ? Math.round(+h.day) : (t !== null ? Math.round(Math.max(0, total - t)) : null);
      let g = groups.find(x => x.day === day && x.time === t);
      if (!g) groups.push(g = { day, time: t, hops: [] });
      g.hops.push(amount(h, "g"));
    });
    groups.sort((a, b) => (a.day === null ? 1e9 : a.day) - (b.day === null ? 1e9 : b.day));
    const dry = acts.filter(a => a.kind === "dryhop" || (a.jobs || []).includes("dryhop"));
    if (dry.length && !groups.length) dry[0].flags.push("The profile mentions a dry hop, but the hop list has none.");
    groups.forEach((g, n) => {
      const paired = dry.length === groups.length, a = dry.length ? dry[paired ? n : 0] : null;
      const where = g.day === null ? "with no day" : `on day ${g.day}`;
      const contact = g.time ? [`Hop list contact time: ${tidy(g.time)} days`] : [];
      if (!a) { put(`hops:${n}`, "hops", "dryhop", "Dry hop", g.day === null ? 0 : g.day, { notes: g.hops.concat(contact), flags: steps.length ? ["The fermentation profile doesn't mention this dry hop. The day comes from the hop list."] : [] }); return; }
      a.notes.push(...g.hops, ...contact); a.src2 = "hops";
      if (!paired) a.flags.push(`The hop list has ${groups.length} dry hop${groups.length === 1 ? "" : "s"} but the profile mentions ${dry.length}. Check which hops go in when.`);
      if (g.day !== null && g.day !== a.day) {
        const useHops = I.dry_hop_source === "hops" && I.split_steps;
        a.flags.push(`The hop list puts this dry hop ${where}, but the profile puts it on day ${a.day}. Using ${useHops ? "the hop list" : "the profile"}.`);
        if (useHops) a.day = g.day;
        else if (I.dry_hop_source === "hops") a.flags.push("To use the hop list's day, turn on splitting steps into separate activities.");
      }
    });

    // Packaging and conditioning
    let packAct = acts.find(a => a.kind === "package");
    if (steps.length && !packAct) {
      const late = steps.find((s, n) => n > 0 && /carbonat|condition/i.test(s.type));
      const vol = numOr(r.equipment.bottlingVolume, null), carb = numOr(r.carbonation, null);
      packAct = put("package", "end", "package", "Package (keg or bottle)", late ? late.day : total, {
        notes: [vol ? `${tidy(vol)} L` : "", carb ? `Carbonate to ${tidy(carb)} volumes` : "", numOr(r.fg, 0) ? `Check it has reached FG ${Number(r.fg).toFixed(3)}` : ""].filter(Boolean),
        flags: ["The file has no packaging step. This is " + (late ? `the start of its ${late.type.toLowerCase()} step.` : "the day the fermentation profile ends.")] });
    }
    if (packAct && D.condition_days > 0) put("ready", "end", "ready", "Ready to drink", packAct.day + D.condition_days, { mins: 0, flags: [`Assumes ${D.condition_days} days of conditioning, from Settings. The file doesn't say.`] });

    // Everything else that goes in the fermenter
    r.miscs.filter(m => !m.excluded && !primary.includes(m) && !["mash", "sparge", "boil", "flameout", "whirlpool"].includes(use(m))).forEach((m, n) => {
      const what = amount(m, m.unit || ""), fining = acts.find(a => a.kind === "finings" && a.src.startsWith("step"));
      if (kindOf(m.name || "") === "finings" && fining) { fining.notes.push(what); fining.src2 = "miscs"; return; }
      const t = m.timeIsDays ? numOr(m.time, null) : null, known = numOr(m.day, null) !== null ? +m.day : (t !== null ? Math.max(0, total - t) : null);
      if (use(m) === "bottling" && packAct) { packAct.notes.push(what); packAct.src2 = "miscs"; return; }
      put(`misc:${n}`, "miscs", kindOf(m.name || "") === "finings" ? "finings" : "addition", `Add ${what}`, known === null ? Math.max(0, total - 1) : known,
        { flags: known === null ? [`The file says "${m.use || "no stage"}" but gives no day, so this is a guess: the day before the profile ends.`] : [] });
    });
    const skipped = r.hops.concat(r.miscs, r.fermentables).filter(x => x.excluded).map(x => x.name);
    if (skipped.length) report.push(`Left out because they're switched off in Brewfather: ${skipped.join(", ")}.`);

    // Put each day's activities one after another
    acts.forEach((a, n) => { a.order = n; });
    acts.sort((a, b) => a.day - b.day || (a.time ? 0 : 1) - (b.time ? 0 : 1) || a.order - b.order);
    const next = {};
    acts.forEach(a => {
      if (a.time) { next[a.day] = Math.max(next[a.day] || 0, mins(a.time) + a.mins); }
      else { const t = Math.max(next[a.day] || 0, mins(D.task_start)); a.time = clock(t); next[a.day] = t + a.mins; }
      delete a.order; delete a.jobs;
    });
    return { acts, report };
  }

  // ---------- Recipes and batches ----------
  // A recipe knows only day numbers, counted from brew day (day 0). Its brewdate is just a guide, for seeing it on a calendar.
  // A batch is one brew made from a recipe. Its brewdate is real: move it and every activity moves with it.
  const isRecipe = (x) => !!x && typeof x.recipe === "object";
  const savedPart = (r) => copy({ recipe: r.recipe, report: r.report, acts: r.acts });
  const unsaved = (r) => !r.saved || !same(r.saved, savedPart(r));
  function saveRecipe(r) { r.saved = savedPart(r); }
  function discard(r) { Object.assign(r, copy(r.saved)); }
  // The working version becomes a new recipe; the original goes back to how it was last saved
  function saveAs(r, name, colour) {
    const n = Object.assign(copy(r), { id: uid(), name, colour }); n.acts.forEach(a => { a.id = uid(); }); saveRecipe(n);
    if (r.saved) discard(r);
    return n;
  }
  // The recipe's saved version, on a real date. "def" is what the recipe said, so changes to the batch show against it.
  function makeBatch(r, name, brewdate, colour) {
    const acts = r.saved.acts.filter(a => a.adj).map(a => { const x = { id: uid(), key: a.key, src: a.src, flags: [], done: false, def: copy(a.adj), adj: copy(a.adj) }; if (a.src2) x.src2 = a.src2; return x; });
    return { id: uid(), recipeid: r.id, name, colour, brewdate, acts };
  }
  // Brew day is always day 0. If a move has shifted it, count from its new date instead. No activity changes date.
  function rebase(b) {
    const a = brewDayAct(b), n = a ? a.adj.day : 0; if (!n) return 0;
    b.brewdate = addDays(b.brewdate, n); b.acts.forEach(x => { if (x.adj) x.adj.day -= n; });
    return n;
  }
  // Repairs a plan from version 1.1 or earlier, where moving brew day left the rest of the brew behind ("26 days before brew day").
  // Everything follows brew day, keeping its own day number.
  function settle(b) {
    const a = brewDayAct(b), n = a ? a.adj.day : 0; if (!n) return 0;
    const rest = b.acts.filter(x => x.def && x.adj && !isBrewDay(x));
    if (rest.filter(x => x.adj.day - x.def.day === n).length * 2 > rest.length) return rebase(b);   // the rest had moved too
    b.brewdate = addDays(b.brewdate, n); b.acts.forEach(x => { if (isBrewDay(x) && x.adj) x.adj.day -= n; });
    return n;
  }
  // Plans from before version 2 held one kind of brew. Each becomes a recipe and a batch on the same date. Returns what was done, or null.
  function upgrade(p) {
    if (!p || typeof p !== "object" || Array.isArray(p.recipes) || !Array.isArray(p.brews)) return null;
    const fixed = [], batches = [];
    p.brews.forEach(b => {
      if (settle(b)) fixed.push(b.name);
      const done = new Set(b.acts.filter(a => a.done).map(a => a.key)); b.acts.forEach(a => { a.done = false; });
      saveRecipe(b);
      const batch = makeBatch(b, b.name, b.brewdate, b.colour); batch.acts.forEach(a => { a.done = done.has(a.key); });
      batches.push(batch);
    });
    p.recipes = p.brews; p.brews = batches; p.batch = null;
    return { count: batches.length, fixed };
  }

  // ---------- As worked out, and as changed by you ----------
  // A saved activity is { id, key, src, src2, flags, done, def, adj }. def is Brewfather's version and is never edited;
  // adj is yours (in a batch, def is what the recipe said). def is null for one you added. adj is null for one you removed.
  const FIELDS = ["kind", "title", "day", "time", "mins", "notes"];
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
  const edited = (a) => !a.def || !a.adj || FIELDS.some(f => !same(a.def[f], a.adj[f]));
  function toSaved(act) {
    const def = {}; FIELDS.forEach(f => { def[f] = copy(act[f]); });
    const a = { id: uid(), key: act.key, src: act.src, flags: act.flags, done: false, def, adj: copy(def) };
    if (act.src2) a.src2 = act.src2;
    return a;
  }
  // New interpretation in, your edits carried across. Edited activities with no match are kept as your own.
  function reinterpret(brew, cfg, keep) {
    const res = interpret(brew.recipe, cfg), acts = res.acts.map(toSaved), kept = [];
    if (keep) {
      const old = new Map(brew.acts.filter(a => a.def).map(a => [a.key, a]));
      acts.forEach(n => {
        const o = old.get(n.key); if (!o) return;
        old.delete(n.key); n.id = o.id; n.done = o.done;
        if (!o.adj) { n.adj = null; return; }
        FIELDS.forEach(f => { if (!same(o.adj[f], o.def[f])) n.adj[f] = copy(o.adj[f]); });
      });
      brew.acts.filter(a => !a.def).forEach(a => acts.push(a));
      old.forEach(o => { if (o.adj && (edited(o) || o.done)) { acts.push(Object.assign(copy(o), { def: null, key: "own:" + o.id, flags: [] })); kept.push(o.adj.title); } });
    }
    return { acts, report: res.report, kept };
  }
  function move(brew, act, days, mode) {
    if (!act.adj || !days) return 0;
    const from = act.adj.day, at = act.adj.time;
    const hit = mode === "later" ? brew.acts.filter(a => a.adj && (a === act || a.adj.day > from || (a.adj.day === from && a.adj.time >= at))) : [act];
    hit.forEach(a => { a.adj.day += days; }); rebase(brew);
    return hit.length;
  }
  // Brew day itself, whether it's one entry or one for each stage. Moving it moves the whole brew.
  const isBrewDay = (a) => a.key.startsWith("brew:");
  function brewDayAct(brew) { return brew.acts.find(a => isBrewDay(a) && a.adj) || null; }
  function brewDayDate(brew) { const a = brewDayAct(brew); return addDays(brew.brewdate, a ? a.adj.day : 0); }
  function shiftBrew(brew, days) { brew.brewdate = addDays(brew.brewdate, days); }   // activities are stored as days from this date
  // Activities whose adjusted day has swapped order with something that came earlier or later by default
  function outOfOrder(brew, act) {
    if (!act.def || !act.adj || act.adj.day === act.def.day) return [];
    return brew.acts.filter(b => b !== act && b.def && b.adj && (b.def.day - act.def.day) * (b.adj.day - act.adj.day) < 0)
      .map(b => `Now ${b.adj.day < act.adj.day ? "after" : "before"} "${b.adj.title}"`);
  }

  // ---------- Personal and work ----------
  function occurs(ev, iso) {
    if (iso < ev.date || (ev.until && iso > ev.until)) return false;
    return ev.repeat === "weekly" ? daysBetween(ev.date, iso) % 7 === 0 : iso === ev.date;
  }
  function clashes(brew, act, events) {
    if (!act.adj || act.done || act.adj.kind === "ready") return [];
    const iso = addDays(brew.brewdate, act.adj.day), s = mins(act.adj.time), e = s + Math.max(1, act.adj.mins);
    return events.filter(ev => occurs(ev, iso) && (ev.allday || (mins(ev.start) < e && mins(ev.end) > s)));
  }

  // ---------- Checking a plan file ----------
  function checkPlan(p, fileName) {
    const bad = (what) => { throw new Error(`${fileName}: ${what}. The file wasn't loaded.`); };
    const text = (v, max) => typeof v === "string" && v.length <= max;
    const isTime = (v) => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
    const lines = (v) => Array.isArray(v) && v.every(x => text(x, 2000));
    try { upgrade(p); } catch (e) { bad(`a brew from an older version can't be read (${e.message})`); }
    if (!p || typeof p !== "object" || !Array.isArray(p.recipes) || !Array.isArray(p.brews) || !Array.isArray(p.events)) bad("the list of recipes, batches or personal events is missing");
    const isObj = (x) => !!x && typeof x === "object";
    const raw = (r, w) => { if (!isObj(r) || ["style", "defaults", "equipment", "water", "yeast"].some(k => !isObj(r[k])) || ["hops", "miscs", "fermentables", "yeasts"].some(k => !Array.isArray(r[k]))) bad(`${w} has no usable recipe`); };
    const acts = (list, w) => {
      if (!Array.isArray(list)) bad(`${w} has no activities`);
      list.forEach((a, n) => {
        const at = `activity ${n + 1} of ${w}`;
        if (!a || !text(a.id, 60) || !text(a.key, 100) || !text(a.src, 60) || !lines(a.flags) || (!a.def && !a.adj)) bad(`${at} is incomplete`);
        [a.def, a.adj].forEach(x => { if (x && (!KINDS[x.kind] || !text(x.title, 200) || !Number.isInteger(x.day) || Math.abs(x.day) > 3650 || !isTime(x.time) || !Number.isInteger(x.mins) || x.mins < 0 || !lines(x.notes))) bad(`${at} has a value that isn't allowed`); });
      });
    };
    const common = (b, what) => {
      if (!b || !text(b.id, 60) || !text(b.name, 200)) bad(`${what} has no name`);
      const w = `${what} ("${b.name}")`;
      if (!isDate(b.brewdate)) bad(`${w} has the brew date ${JSON.stringify(b.brewdate)}, which isn't a date like 2027-01-09`);
      if (!Number.isInteger(b.colour) || b.colour < 0 || b.colour > 5) bad(`${w} has a colour that isn't 0 to 5`);
      acts(b.acts, w); return w;
    };
    p.recipes.forEach((b, i) => {
      const w = common(b, `recipe ${i + 1}`);
      if (!text(b.file, 300) || !lines(b.report)) bad(`${w} is incomplete`);
      raw(b.recipe, w);
      if (b.saved) { raw(b.saved.recipe, `${w}, saved version,`); acts(b.saved.acts, `${w}, saved version`); if (!lines(b.saved.report)) bad(`${w}, saved version, is incomplete`); }
    });
    p.brews.forEach((b, i) => { const w = common(b, `batch ${i + 1}`); if (!text(b.recipeid, 60)) bad(`${w} doesn't say which recipe it came from`); });
    p.events.forEach((e, i) => { if (!e || !text(e.id, 60) || !text(e.title, 200) || !["personal", "work"].includes(e.cat) || !isDate(e.date) || !isTime(e.start) || !isTime(e.end) || !["none", "weekly"].includes(e.repeat) || (e.until && !isDate(e.until))) bad(`personal or work event ${i + 1} has a value that isn't allowed`); });
    return p;
  }

  window.BrewCore = { KINDS, addDays, daysBetween, weekday, isDate, localIso, weekStart, nextSaturday, mins, clock, readFile, fermentSteps, writtenDays, kindOf, jobsIn,
    brewStages, interpret, toSaved, reinterpret, move, isBrewDay, brewDayAct, brewDayDate, shiftBrew, edited, isRecipe, unsaved, saveRecipe, discard, saveAs, makeBatch, settle, upgrade, outOfOrder, occurs, clashes, checkPlan, tempUnit, pressUnit, tidy, copy, uid };
})();
