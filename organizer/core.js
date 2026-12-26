// Organizer: the jobs and the rules for sorting them. No screen code, so it can be tested on its own.
// A job: { id, text, kind: "" | "must" | "nice", by: "" | "2026-12-26T19:00", slot: null | {d, p}, done, gone, made, mod, pos }
// mins: how long it takes; 0 = none given, just a placeholder. It sits straight after kind so that, when two copies tie,
// the one from a device still on a version without durations loses (see merge).
// mod: when it was last changed, so the newest version wins when devices sync. pos: its place in the list.
// done: when it was finished or let go (0 = still to do). gone: true if it was let go rather than done.
// A slot is a rough time: a day (d) and a part of it (p). It's never a deadline; only "by" is.
//   p: am, pm, eve = that part of day d; week = any time up to Sunday d; later = no day at all;
//      now = straight away: no day either, so it stays at the top of the plan until it's done or moved.
(function (root) {
  "use strict";
  const PARTS = ["am", "pm", "eve", "week"], NODAY = ["now", "later"], ENDS = { am: 12, pm: 17, eve: 24, week: 24 };
  const SOON = 2 * 3600e3;   // a "must" is flagged this long before its time
  const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const two = n => String(n).padStart(2, "0");
  const ymd = d => `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  const day = s => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const plus = (s, n) => { const d = day(s); d.setDate(d.getDate() + n); return ymd(d); };
  const isDay = s => typeof s === "string" && /^\d{4}-\d\d-\d\d$/.test(s) && ymd(day(s)) === s;
  const isBy = s => typeof s === "string" && /^\d{4}-\d\d-\d\dT([01]\d|2[0-3]):[0-5]\d$/.test(s) && isDay(s.slice(0, 10));
  const same = (a, b) => (!a && !b) || !!(a && b && a.d === b.d && a.p === b.p);

  // Split what was dumped into jobs, one per line, dropping bullets and blank lines.
  const split = t => String(t).split(/\r?\n/).map(s => s.replace(/^\s*[-*•]\s+/, "").trim().slice(0, 500)).filter(Boolean);
  let last = 0;
  const newId = () => Date.now().toString(36) + (last++).toString(36) + Math.random().toString(36).slice(2, 8);
  const job = (text, now, pos) => ({ id: newId(), text, kind: "", mins: 0, by: "", slot: null, done: 0, gone: false, made: +now, mod: +now, pos: pos || 0 });

  // Saved data is checked on the way in: anything that isn't a proper job is dropped.
  function clean(list) {
    const seen = new Set(), num = v => typeof v === "number" && isFinite(v) && v > 0 ? v : 0;
    return (Array.isArray(list) ? list : []).filter(j => j && typeof j.id === "string" && typeof j.text === "string" && j.text.trim() && !seen.has(j.id) && seen.add(j.id)).map((j, i) => ({
      id: j.id, text: j.text.slice(0, 500), kind: ["must", "nice"].includes(j.kind) ? j.kind : "", mins: Number.isInteger(j.mins) && j.mins > 0 && j.mins <= 10080 ? j.mins : 0, by: isBy(j.by) ? j.by : "",
      slot: j.slot && NODAY.includes(j.slot.p) ? { d: "", p: j.slot.p } : j.slot && PARTS.includes(j.slot.p) && isDay(j.slot.d) ? { d: j.slot.d, p: j.slot.p } : null,
      done: num(j.done), gone: !!num(j.done) && j.gone === true, made: num(j.made), mod: num(j.mod), pos: typeof j.pos === "number" && isFinite(j.pos) ? j.pos : i })).sort(byPos);
  }
  const byPos = (a, b) => a.pos - b.pos || (a.id < b.id ? -1 : 1);
  const endPos = jobs => jobs.reduce((m, j) => Math.max(m, j.pos), 0) + 1;

  // Syncing. A list is { jobs, dels }, where dels remembers when each deleted job was deleted, so another device's
  // older copy can't bring it back. The newest change to a job wins, whichever device made it.
  const YEAR = 366 * 864e5;
  function cleanDels(d) { return Object.fromEntries(Object.entries(d && typeof d === "object" && !Array.isArray(d) ? d : {}).filter(([k, v]) => k.length < 60 && typeof v === "number" && isFinite(v) && v > 0).sort((a, b) => a[0] < b[0] ? -1 : 1)); }
  function cleanDoc(d) {
    if (d === null) return { jobs: [], dels: {} };
    if (!d || d.app !== "organizer" || !Array.isArray(d.jobs)) throw new Error("The copy in Google Drive couldn't be read, so nothing was changed.");
    if (d.v !== 1) throw new Error("Another device has a newer version of this app. Reload this page to update.");
    return { jobs: clean(d.jobs), dels: cleanDels(d.dels) };
  }
  function merge(a, b, now) {
    const dels = Object.assign({}, a.dels), best = new Map();
    for (const [k, v] of Object.entries(b.dels)) dels[k] = Math.max(v, dels[k] || 0);
    for (const j of [...clean(a.jobs), ...clean(b.jobs)]) {
      const o = best.get(j.id);
      if (!o || j.mod > o.mod || (j.mod === o.mod && JSON.stringify(j) > JSON.stringify(o))) best.set(j.id, j);
    }
    const jobs = [...best.values()].filter(j => !(dels[j.id] >= j.mod)).sort(byPos);
    for (const j of jobs) delete dels[j.id];
    for (const k of Object.keys(dels)) if (dels[k] < now - YEAR) delete dels[k];
    return { jobs, dels: cleanDels(dels) };
  }
  const sameDoc = (a, b) => JSON.stringify([clean(a.jobs), cleanDels(a.dels)]) === JSON.stringify([clean(b.jobs), cleanDels(b.dels)]);

  // The rough times on offer right now, soonest first.
  function slots(now) {
    const t = ymd(now), h = now.getHours(), dow = now.getDay(), out = [{ d: "", p: "now" }];
    if (h < ENDS.am) out.push({ d: t, p: "am" });
    if (h < ENDS.pm) out.push({ d: t, p: "pm" });
    out.push({ d: t, p: "eve" }, { d: plus(t, 1), p: "am" }, { d: plus(t, 1), p: "pm" });
    const sunday = plus(t, (7 - dow) % 7);
    out.push({ d: dow === 6 || dow === 0 ? plus(sunday, 7) : sunday, p: "week" }, { d: "", p: "later" });   // at the weekend, "next week"
    return out;
  }
  function slotName(s, now) {
    if (!s) return "No time yet";
    if (s.p === "later") return "Later";
    if (s.p === "now") return "ASAP";
    const t = ymd(now);
    if (s.p === "week") { const sun = plus(t, (7 - now.getDay()) % 7); return s.d === sun ? "This week" : s.d === plus(sun, 7) ? "Next week" : "Week to " + dayName(s.d); }
    const part = { am: "morning", pm: "afternoon", eve: "evening" }[s.p];
    if (s.d === t) return s.p === "eve" ? "Tonight" : "This " + part;
    if (s.d === plus(t, 1)) return "Tomorrow " + part;
    return dayName(s.d) + " " + part;
  }
  const dayName = s => { const d = day(s); return `${DAYS[d.getDay()].slice(0, 3)} ${d.getDate()} ${MONTHS[d.getMonth()]}`; };
  // The durations on offer, in minutes, and how one is written: "45 min", "1½ hours", "1 h 45 min".
  const LENGTHS = [0, 5, 10, 15, 30, 45, 60, 90, 120, 180, 240, 480];
  function lengthName(m) {
    const h = Math.floor(m / 60), r = m % 60;
    if (!h) return m + " min"; if (!r) return h + (h === 1 ? " hour" : " hours"); return r === 30 ? h + "½ hours" : h + " h " + r + " min";
  }
  const total = jobs => jobs.reduce((n, j) => n + j.mins, 0);
  const clock = (h, m) => `${h % 12 || 12}:${two(m)} ${h < 12 ? "am" : "pm"}`;
  function byName(by, now) {
    const d = by.slice(0, 10), t = ymd(now), c = clock(+by.slice(11, 13), +by.slice(14));
    return (d === t ? "today" : d === plus(t, 1) ? "tomorrow" : dayName(d)) + ", " + c;
  }
  const slotEnd = s => { const d = day(s.d); d.setHours(ENDS[s.p]); return d; };
  const past = (s, now) => !!s && !NODAY.includes(s.p) && slotEnd(s) <= now;
  const slotOfBy = by => { const h = +by.slice(11, 13); return { d: by.slice(0, 10), p: h < 12 ? "am" : h < 17 ? "pm" : "eve" }; };
  // Where a job sits in the plan: where you pushed it, or else the part of the day its set time falls in.
  const place = j => j.slot || (j.by ? slotOfBy(j.by) : null);
  const sorted = j => !!(j.kind || j.by || j.slot);

  // Only "must" jobs ever warn.
  function warning(j, now) {
    if (j.kind !== "must" || !j.by || j.done) return "";
    const left = new Date(j.by) - now;
    if (left <= 0) return "Time has passed";
    if (left <= SOON) return "Coming up soon";
    const s = j.slot; if (!s || s.p === "now") return "";
    if (s.p === "later") return "Planned for later than its time";
    const start = day(s.d); start.setHours({ am: 0, pm: 12, eve: 17, week: 0 }[s.p]); if (s.p === "week") return "";
    return start > new Date(j.by) ? "Planned for later than its time" : "";
  }

  // The Plan page: [{ key, name, jobs }]. Inside a section: must, then undecided, then nice; then by set time; then as dumped.
  function plan(jobs, now) {
    const open = jobs.filter(j => !j.done), secs = new Map(), key = s => s.p === "now" ? " " : s.p === "later" ? "9" : s.d + PARTS.indexOf(s.p);
    const put = (k, name, slot, j) => { if (!secs.has(k)) secs.set(k, { key: k, name, slot, jobs: [] }); secs.get(k).jobs.push(j); };
    for (const j of open) {
      const s = place(j);
      if (!sorted(j)) put("~new", "Not sorted yet", null, j);
      else if (!s) put("~none", "No time yet", null, j);
      else if (past(s, now)) put("!", "From earlier", null, j);
      else put(key(s), slotName(s, now), s, j);
    }
    const rank = { must: 0, "": 1, nice: 2 };
    const out = [...secs.values()].sort((a, b) => a.key < b.key ? -1 : 1);
    for (const s of out) if (s.key !== "~new") s.jobs = s.jobs.map((j, i) => [j, i]).sort(([a, x], [b, y]) => rank[a.kind] - rank[b.kind] || (a.by || "~").localeCompare(b.by || "~") || x - y).map(x => x[0]);
    return out;
  }

  // A day or time said while dumping ("drop the gear off at 7 tonight"). It's only ever offered, never applied by itself.
  // Counted from when it was said, so "tomorrow" still means the right day later on. Returns {by}, {slot} or null.
  function hint(j) {
    const said = new Date(j.made), t = ymd(said), s = " " + j.text.toLowerCase().replace(/[’']/g, "'") + " ";
    let d = "", part = "";
    if (/\btonight\b/.test(s)) { d = t; part = "eve"; }
    else if (/\btomorrow\b/.test(s)) d = plus(t, 1);
    else if (/\b(today|this (morning|afternoon|evening))\b/.test(s)) d = t;
    else { const m = /\b(?:on|by|before|this|next)\s+(sun|mon|tues|wednes|thurs|fri|satur)day\b/.exec(s);
      if (m) d = plus(t, ((DAYS.findIndex(n => n.toLowerCase().startsWith(m[1])) - said.getDay() + 7) % 7) || 7); }
    if (/\bmorning\b/.test(s)) part = "am"; else if (/\bafternoon\b/.test(s)) part = "pm"; else if (/\b(evening|night)\b/.test(s)) part = "eve";
    // "7pm", "7:30 pm", "8 o'clock" anywhere; a bare "at 7" only when no other word follows that it could be counting.
    const m = /\b(\d{1,2})(?:[:.](\d\d))?\s*(am|pm|a\.m\.|p\.m\.|o'?clock)(?=\W)/.exec(s)
      || /\b(?:at|by|before|around)\s+(\d{1,2})(?:[:.](\d\d))?()(?=\s*(?:$|[,.;!?]|tonight|today|tomorrow|this|in the|on))/.exec(s);
    if (m && +m[1] <= 23 && +(m[2] || 0) < 60) {
      let h = +m[1]; const ap = (m[3] || "")[0], min = two(+(m[2] || 0));
      if (ap === "a" || ap === "p") { if (h < 1 || h > 12) return null; h = h % 12 + (ap === "p" ? 12 : 0); }
      else if (h >= 1 && h <= 12) {   // no am or pm said: go by the part of day, else the likelier one
        if (part === "am") h %= 12; else if (part) h = h % 12 + 12; else if (h < 7) h += 12;
        if (!part && h < 12 && (!d || d === t) && new Date(`${t}T${two(h)}:${min}`) <= said) h += 12;
      }
      if (!d) d = new Date(`${t}T${two(h)}:${min}`) <= said ? plus(t, 1) : t;
      return { by: `${d}T${two(h)}:${min}` };
    }
    return d ? { slot: { d, p: part || (d === t ? "eve" : "am") } } : null;
  }

  const api = { LENGTHS, lengthName, total, byPos, endPos, cleanDels, cleanDoc, merge, sameDoc, split, job, clean, slots, slotName, byName, past, place, sorted, warning, plan, hint, same, isBy };
  if (typeof module !== "undefined") module.exports = api; else root.OrganizerCore = api;
})(typeof window !== "undefined" ? window : globalThis);
