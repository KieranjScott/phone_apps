// Organizer: the jobs and the rules for sorting them. No screen code, so it can be tested on its own.
// A job: { id, text, kind: "" | "must" | "nice" | "low" | "hold", by: "" | "2026-12-26T19:00", slot: null | {d, p}, done, gone, made, mod, pos }
// start: when you'll do it, as a date and time; this is what the calendar shows. A job has a start or a slot, never both.
// by: when it has to be finished. mins: how long it takes; 0 = none given, just a placeholder.
// mod: when it was last changed, so the newest version wins when devices sync. pos: its place in the list.
// done: when it was finished or let go (0 = still to do). gone: true if it was let go rather than done.
// A slot is a rough time: a day (d) and a part of it (p). It's never a deadline; only "by" is.
//   p: am, pm, eve = that part of day d; week = any time up to Sunday d; later = no day at all;
//      now = straight away: no day either, so it stays at the top of the plan until it's done or moved.
// The family calendar's fields (all optional). whole: all day, from start's date to until ("" = the same day). rep: how it
// repeats, or null (see startsOn). skip: dates left out of a repeat. who: people's ids; none = everyone. alerts: minutes
// before the start. event: made in the calendar, so it's never a job to tick off and stays out of List.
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
  const PLAIN = () => ({ whole: false, until: "", rep: null, skip: [], who: [], where: "", note: "", alerts: [], event: false });
  function extras(j) {   // the family calendar's fields, checked
    const start = isBy(j.start), whole = start && j.whole === true, list = (v, ok, most) => [...new Set(Array.isArray(v) ? v.filter(ok) : [])].slice(0, most), text = v => typeof v === "string" ? v.slice(0, 1000) : "";
    return { whole, until: whole && isDay(j.until) && j.until > j.start.slice(0, 10) ? j.until : "", rep: start ? cleanRep(j.rep) : null, skip: list(j.skip, isDay, 400), who: list(j.who, x => typeof x === "string" && x.length < 40, 20),
      where: text(j.where), note: text(j.note), alerts: list(j.alerts, x => ALERTS.includes(x), 3).sort((a, b) => a - b), event: j.event === true };
  }
  // The people events can be for: { mod, name (the family's), all (the colour for everyone), list: [{ id, name, colour, email (only if given) }] }. The newest list wins when devices sync.
  const isEmail = s => typeof s === "string" && s.length <= 254 && /^[^\s@<>,;:"()]+@[^\s@<>,;:"()]+\.[^\s@<>,;:"().]{2,}$/.test(s);
  function cleanPeople(p) {
    const seen = new Set(), list = p && Array.isArray(p.list) ? p.list : [];
    return { name: p && typeof p.name === "string" ? p.name.trim().slice(0, 40) : "", all: p && /^#[0-9a-f]{6}$/.test(p.all) ? p.all : "", mod: p && typeof p.mod === "number" && isFinite(p.mod) && p.mod > 0 ? p.mod : 0, list: list.filter(x => x && typeof x.id === "string" && x.id.length < 40 && typeof x.name === "string" && x.name.trim() && /^#[0-9a-f]{6}$/.test(x.colour) && !seen.has(x.id) && seen.add(x.id)).slice(0, 20).map(x => ({ id: x.id, name: x.name.trim().slice(0, 30), colour: x.colour, ...(isEmail(x.email) ? { email: x.email } : {}) })) };
  }

  // Repeats. rep: { n, u, days, to, last (the last such weekday of the month, not the nth) }: every nth u, until the date in to ("" = no end). u is one of:
  //   day; weekday; week (on days, 0 = Sunday); month (same date); monthn (same week and day, such as the 4th Sunday); year; yearn.
  // A month without that date or 5th Sunday is missed out.
  const UNITS = ["day", "weekday", "week", "month", "monthn", "year", "yearn"], ALERTS = [0, 5, 10, 15, 30, 60, 120, 180, 360, 720, 1080, 1440, 2880];
  function cleanRep(r) {
    if (!r || !UNITS.includes(r.u) || !Number.isInteger(r.n) || r.n < 1 || r.n > 30) return null;
    return { n: r.n, u: r.u, days: r.u === "week" && Array.isArray(r.days) ? [0, 1, 2, 3, 4, 5, 6].filter(d => r.days.includes(d)) : [], to: isDay(r.to) ? r.to : "", last: r.u.endsWith("n") && r.last === true };
  }
  const isLast = d => plus(d, 7).slice(5, 7) !== d.slice(5, 7);   // the last Sunday (or whichever) of its month
  const num = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d) / 864e5; };   // days, free of daylight saving
  const nth = d => Math.ceil(+d.slice(8) / 7), weekday = s => day(s).getDay(), workdays = n => Math.floor((n + 3) / 7) * 5 + Math.min(5, ((n + 3) % 7));   // Mondays to Fridays before day n
  function startsOn(j, d) {   // does it, or one of its repeats, start on this day?
    const s = j.start.slice(0, 10), r = j.rep; if (!s || d < s || j.skip && j.skip.includes(d)) return false;
    if (!r) return d === s; if (r.to && d > r.to) return false;
    const a = num(s), b = num(d), months = (+d.slice(0, 4) - +s.slice(0, 4)) * 12 + +d.slice(5, 7) - +s.slice(5, 7), w = weekday(d);
    if (r.u === "day") return (b - a) % r.n === 0;
    if (r.u === "weekday") return w > 0 && w < 6 && (workdays(b) - workdays(a)) % r.n === 0;
    if (r.u === "week") return (r.days.length ? r.days : [weekday(s)]).includes(w) && (Math.floor((b + 3) / 7) - Math.floor((a + 3) / 7)) % r.n === 0;
    const yearly = r.u[0] === "y"; if (months % (yearly ? 12 * r.n : r.n)) return false;
    return r.u.endsWith("n") ? w === weekday(s) && (r.last ? isLast(d) : nth(d) === nth(s)) : d.slice(8) === s.slice(8);
  }
  // How many days it runs on past the one it starts on.
  const runsOn = j => j.whole ? (j.until ? num(j.until) - num(j.start.slice(0, 10)) : 0) : Math.floor(Math.max(0, minutes(j.start) + j.mins - 1) / 1440);
  // What's on a day: [{ job, day (when this one started), k (its how-manyth day) }], all-day ones first, then by time.
  function eventsOn(jobs, d) {
    const out = []; for (const j of jobs) if (live(j) && j.start) for (let k = 0, n = runsOn(j); k <= n; k++) { const s = plus(d, -k); if (startsOn(j, s)) { out.push({ job: j, day: s, k }); break; } }
    const at = e => e.job.whole ? -1 : e.k ? 0 : minutes(e.job.start); return out.sort((a, b) => at(a) - at(b) || byPos(a.job, b.job));
  }
  function nextStart(j, from) { for (let i = 0; i < 4000; i++) { const d = plus(from, i); if (j.rep && j.rep.to && d > j.rep.to) return ""; if (startsOn(j, d)) return d; } return ""; }
  // New Zealand's public holidays on a day, by name; canty adds Christchurch's Show Day. Matariki's dates are set by law up to 2052
  // (Te Kāhui o Matariki Public Holiday Act 2022, Schedule 1). A fixed date at a weekend also shows on the weekday it moves to, for people who don't work weekends.
  const MATARIKI = "0714 0628 0620 0710 0625 0714 0706 0621 0711 0702 0624 0707 0629 0718 0710 0625 0715 0706 0719 0711 0703 0624 0707 0629 0719 0703 0625 0715 0630 0621".split(" ");   // from 2023
  function easter(y) {   // Easter Sunday
    const a = y % 19, b = Math.floor(y / 100), c = y % 100, h = (19 * a + b - Math.floor(b / 4) - Math.floor((b - Math.floor((b + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (b % 4) + 2 * Math.floor(c / 4) - h - c % 4) % 7, n = h + l - 7 * Math.floor((a + 11 * h + 22 * l) / 451) + 114;
    return `${y}-${two(Math.floor(n / 31))}-${two(n % 31 + 1)}`;
  }
  const holidayYears = new Map();
  function holidaysIn(y) {
    const out = [], add = (d, name) => out.push([d, name]), first = (m, w) => { const d = `${y}-${m}-01`; return plus(d, (w - weekday(d) + 7) % 7); };   // first: the month's first such weekday
    const fixed = (md, name, pair) => { const d = `${y}-${md}`, w = weekday(d); add(d, name); if (w === 0 || w === 6) add(plus(d, pair || w === 6 ? 2 : 1), name + " (observed)"); };   // Christmas and New Year come in pairs, so a Sunday moves to Tuesday
    fixed("01-01", "New Year's Day", true); fixed("01-02", "Day after New Year's Day", true); fixed("02-06", "Waitangi Day"); fixed("04-25", "Anzac Day"); fixed("12-25", "Christmas Day", true); fixed("12-26", "Boxing Day", true);
    add(plus(easter(y), -2), "Good Friday"); add(plus(easter(y), 1), "Easter Monday"); add(first("06", 1), "King's Birthday"); add(plus(first("10", 1), 21), "Labour Day");
    const m = MATARIKI[y - 2023]; if (m) add(`${y}-${m.slice(0, 2)}-${m.slice(2)}`, "Matariki");
    const t = first("11", 2); add(plus(t, (5 - weekday(t) + 7) % 7 + 7), "Canterbury Anniversary Day"); return out;   // the second Friday after November's first Tuesday
  }
  function holidays(d, canty) {
    const y = +d.slice(0, 4); if (y < 2023) return []; if (!holidayYears.has(y)) holidayYears.set(y, holidaysIn(y));
    return holidayYears.get(y).filter(h => h[0] === d && (canty || !h[1].startsWith("Canterbury"))).map(h => h[1]);
  }
  const th = n => n + (n % 100 > 10 && n % 100 < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
  const every = r => r.n === 1 ? "Every" : r.n === 2 ? "Every other" : "Every " + th(r.n);
  const LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const nthName = (s, last) => last || nth(s) > 4 ? "last" : th(nth(s));
  function unitName(u, s, last) {   // "month (on the 4th Sunday)", for something starting on day s
    const w = DAYS[weekday(s)], m = LONG[+s.slice(5, 7) - 1];
    return { day: "day", weekday: "weekday", week: `week (on ${w})`, month: `month (on the ${th(+s.slice(8))})`, monthn: `month (on the ${nthName(s, last)} ${w})`, year: `year (on ${m} ${th(+s.slice(8))})`, yearn: `year (on the ${nthName(s, last)} ${w} in ${m})` }[u];
  }
  const daysName = (r, s) => (r.days.length ? r.days : [weekday(s)]).map(d => DAYS[d].slice(0, 3)).join(", ");
  // The repeat as a sentence, in pieces: plain words, or [what it is, its words] for each part that can be changed on its own.
  function repParts(r, s) {
    const w = ["wd", DAYS[weekday(s)]], m = ["mon", LONG[+s.slice(5, 7) - 1]], date = ["date", th(+s.slice(8))], n = ["nth", nthName(s, r.last)], unit = ["u", r.u.replace(/(month|year)n/, "$1")];
    return [["n", every(r)], " ", unit, ...({ week: [" on ", ["days", daysName(r, s)]], month: [" on the ", date], monthn: [" on the ", n, " ", w], year: [" on ", m, " ", date], yearn: [" on the ", n, " ", w, " in ", m] }[r.u] || [])];
  }
  const repName = (r, s) => !r ? "Never repeats" : repParts(r, s).map(p => typeof p === "string" ? p : p[1]).join("") + (r.to ? ", until " + dayName(r.to) : "");
  // What each part is now, and the first day from base on that fits once some of them are changed.
  const repNow = (r, s) => ({ nth: r.last || nth(s) > 4 ? "last" : nth(s), wd: weekday(s), date: +s.slice(8), mon: +s.slice(5, 7) });
  function repStart(base, r, s, change) {
    const x = Object.assign(repNow(r, s), change), fits = d => (r.u[0] !== "y" || +d.slice(5, 7) === x.mon) && (r.u.endsWith("n") ? weekday(d) === x.wd && (x.nth === "last" ? isLast(d) : nth(d) === x.nth) : +d.slice(8) === x.date);
    for (let i = 0, d = base; i < 1500; i++, d = plus(d, 1)) if (fits(d)) return d;
    x.date = 28; for (let d = base; ; d = plus(d, 1)) if (fits(d)) return d;   // no such date, such as 31 June
  }
  let last = 0;
  const newId = () => Date.now().toString(36) + (last++).toString(36) + Math.random().toString(36).slice(2, 8);
  const job = (text, now, pos) => ({ id: newId(), text, kind: "", mins: 0, start: "", ...PLAIN(), by: "", slot: null, done: 0, gone: false, made: +now, mod: +now, pos: pos || 0 });

  // Saved data is checked on the way in: anything that isn't a proper job is dropped.
  function clean(list) {
    const seen = new Set(), num = v => typeof v === "number" && isFinite(v) && v > 0 ? v : 0;
    return (Array.isArray(list) ? list : []).filter(j => j && typeof j.id === "string" && typeof j.text === "string" && j.text.trim() && !seen.has(j.id) && seen.add(j.id)).map((j, i) => ({
      id: j.id, text: j.text.slice(0, 500), kind: ["must", "nice", "low", "hold"].includes(j.kind) ? j.kind : "", mins: Number.isInteger(j.mins) && j.mins > 0 && j.mins <= 10080 ? j.mins : 0, start: isBy(j.start) ? j.start : "", ...extras(j), by: isBy(j.by) ? j.by : "",
      slot: isBy(j.start) ? null : j.slot && NODAY.includes(j.slot.p) ? { d: "", p: j.slot.p } : j.slot && PARTS.includes(j.slot.p) && isDay(j.slot.d) ? { d: j.slot.d, p: j.slot.p } : null,
      done: num(j.done), gone: !!num(j.done) && j.gone === true, made: num(j.made), mod: num(j.mod), pos: typeof j.pos === "number" && isFinite(j.pos) ? j.pos : i })).sort(byPos);
  }
  const byPos = (a, b) => a.pos - b.pos || (a.id < b.id ? -1 : 1);
  const endPos = jobs => jobs.reduce((m, j) => Math.max(m, j.pos), 0) + 1;

  // Syncing. A list is { jobs, dels }, where dels remembers when each deleted job was deleted, so another device's
  // older copy can't bring it back. The newest change to a job wins, whichever device made it.
  const YEAR = 366 * 864e5;
  function cleanDels(d) { return Object.fromEntries(Object.entries(d && typeof d === "object" && !Array.isArray(d) ? d : {}).filter(([k, v]) => k.length < 60 && typeof v === "number" && isFinite(v) && v > 0).sort((a, b) => a[0] < b[0] ? -1 : 1)); }
  function cleanDoc(d) {
    if (d === null) return { jobs: [], dels: {}, people: cleanPeople() };
    if (!d || d.app !== "organizer" || !Array.isArray(d.jobs)) throw new Error("The copy in Google Drive couldn't be read, so nothing was changed.");
    if (d.v !== 1) throw new Error("Another device has a newer version of this app. Reload this page to update.");
    return { jobs: clean(d.jobs), dels: cleanDels(d.dels), people: cleanPeople(d.people) };
  }
  // Two copies changed at the same moment are one job, seen by a device on an older version that dropped what it didn't know. Keep the fuller.
  const fuller = (a, b) => { const x = JSON.stringify(a), y = JSON.stringify(b); return x.length > y.length || (x.length === y.length && x > y); };
  function merge(a, b, now) {
    const dels = Object.assign({}, a.dels), best = new Map();
    for (const [k, v] of Object.entries(b.dels)) dels[k] = Math.max(v, dels[k] || 0);
    for (const j of [...clean(a.jobs), ...clean(b.jobs)]) {
      const o = best.get(j.id);
      if (!o || j.mod > o.mod || (j.mod === o.mod && fuller(j, o))) best.set(j.id, j);
    }
    const jobs = [...best.values()].filter(j => !(dels[j.id] >= j.mod)).sort(byPos);
    for (const j of jobs) delete dels[j.id];
    for (const k of Object.keys(dels)) if (dels[k] < now - YEAR) delete dels[k];
    const p = cleanPeople(a.people), q = cleanPeople(b.people);
    return { jobs, dels: cleanDels(dels), people: q.mod > p.mod || (q.mod === p.mod && fuller(q, p)) ? q : p };
  }
  const sameDoc = (a, b) => JSON.stringify([clean(a.jobs), cleanDels(a.dels), cleanPeople(a.people)]) === JSON.stringify([clean(b.jobs), cleanDels(b.dels), cleanPeople(b.people)]);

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
  const startName = (j, now) => j.whole ? byName(j.start, now).replace(/, [^,]*$/, "") + (j.until ? " to " + dayName(j.until) : "") + ", all day" : byName(j.start, now);
  const slotEnd = s => { const d = day(s.d); d.setHours(ENDS[s.p]); return d; };
  const past = (s, now) => !!s && !NODAY.includes(s.p) && slotEnd(s) <= now;
  const slotOfBy = by => { const h = +by.slice(11, 13); return { d: by.slice(0, 10), p: h < 12 ? "am" : h < 17 ? "pm" : "eve" }; };
  // Where a job sits in the plan: where you pencilled it in, or else the part of the day its set time falls in.
  const place = j => j.start ? slotOfBy(j.start) : j.slot || (j.by ? slotOfBy(j.by) : null);
  const sorted = j => !!(j.kind || j.by || j.slot || j.start);

  // Only "must" jobs ever warn.
  function warning(j, now) {
    if (j.kind !== "must" || !(j.by || j.start) || j.done) return "";
    const from = j.start && new Date(j.start), end = from && (j.whole ? +day(plus(j.until || j.start.slice(0, 10), 1)) : +from + j.mins * 60e3), due = j.by ? +new Date(j.by) : end;
    if (due <= now) return "Time has passed";
    if (from && j.by && end > due) return "Planned for later than its time";
    if ((j.by ? due : +from) - now <= SOON) return "Coming up soon";
    if (from) return "";
    const s = j.slot; if (!s || s.p === "now") return "";
    if (s.p === "later") return "Planned for later than its time";
    const start = day(s.d); start.setHours({ am: 0, pm: 12, eve: 17, week: 0 }[s.p]); if (s.p === "week") return "";
    return start > new Date(j.by) ? "Planned for later than its time" : "";
  }

  // The Plan page: [{ key, name, jobs }]. Inside a section: must, undecided, nice, low; then by set time; then as dumped.
  // Jobs on hold have their own section at the end, whatever their time, and stay off the calendar.
  function plan(jobs, now) {
    const open = jobs.filter(j => !j.done && !(j.event && j.start)), secs = new Map(), key = s => s.p === "now" ? " " : s.p === "later" ? "9" : s.d + PARTS.indexOf(s.p);
    const put = (k, name, slot, j) => { if (!secs.has(k)) secs.set(k, { key: k, name, slot, jobs: [] }); secs.get(k).jobs.push(j); };
    for (const j of open) {
      const s = place(j);
      if (j.kind === "hold") put("~~hold", "On hold", null, j);
      else if (!sorted(j)) put("~new", "Not sorted yet", null, j);
      else if (!s) put("~none", "No time yet", null, j);
      else if (past(s, now)) put("!", "From earlier", null, j);
      else put(key(s), slotName(s, now), s, j);
    }
    const rank = { must: 0, "": 1, nice: 2, low: 3, hold: 4 };
    const out = [...secs.values()].sort((a, b) => a.key < b.key ? -1 : 1);
    for (const s of out) if (s.key !== "~new") s.jobs = s.jobs.map((j, i) => [j, i]).sort(([a, x], [b, y]) => rank[a.kind] - rank[b.kind] || (a.start || a.by || "~").localeCompare(b.start || b.by || "~") || x - y).map(x => x[0]);
    return out;
  }

  // A day or time said while dumping ("drop the gear off at 7 tonight"). It's only ever offered, never applied by itself.
  // Counted from when it was said, so "tomorrow" still means the right day later on. Returns {start}, {by}, {slot} or null:
  // "by 7" and "before 7" are a deadline, any other time is when it starts.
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
      return { [/\b(by|before)\b/.test(s) ? "by" : "start"]: `${d}T${two(h)}:${min}` };
    }
    return d ? { slot: { d, p: part || (d === t ? "eve" : "am") } } : null;
  }

  // One day of the calendar: jobs with a start on that day, in minutes from midnight, side by side where they overlap.
  // A job with no duration is a thin placeholder; it's given room for one line of words.
  const LINE = 30, live = j => !j.done && j.kind !== "hold";
  function dayBlocks(jobs, d) {
    const out = eventsOn(jobs, d).filter(e => !e.job.whole).map(({ job: j, day: s, k }) => { const from = minutes(j.start) - k * 1440; return { job: j, day: s, k, from: Math.max(0, from), to: Math.min(1440, Math.max(from + j.mins, Math.max(0, from) + LINE)), lane: 0, lanes: 1 }; })
      .sort((a, b) => a.from - b.from || b.to - a.to || byPos(a.job, b.job));
    let group = [], ends = [], until = -1;
    const close = () => { for (const b of group) b.lanes = ends.length; group = []; ends = []; };
    for (const b of out) {
      if (b.from >= until) close();
      let lane = ends.findIndex(e => e <= b.from); if (lane < 0) lane = ends.length;
      ends[lane] = b.to; b.lane = lane; group.push(b); until = Math.max(...ends);
    }
    close(); return out;
  }
  const minutes = t => +t.slice(11, 13) * 60 + +t.slice(14);
  const at = (d, m) => { m = Math.max(0, Math.min(1425, m)); return `${d}T${two(Math.floor(m / 60))}:${two(m % 60)}`; };
  // Now, or the next half hour on from it.
  const nextHalf = now => { const x = new Date(Math.ceil(now / 1800e3) * 1800e3); return `${ymd(x)}T${two(x.getHours())}:${two(x.getMinutes())}`; };
  // The days on show. range: "1" or "3" days from d; "7" = d's week from Monday; "5" = Monday to Friday (the coming
  // week if d is at the weekend); "month" = whole weeks covering d's month.
  const RANGES = ["1", "3", "5", "7", "month"];
  const run = (d, n) => Array.from({ length: n }, (_, i) => plus(d, i));
  const monday = d => plus(d, -((day(d).getDay() + 6) % 7));
  function daysShown(d, range) {
    if (range === "1" || range === "3") return run(d, +range);
    if (range === "5") return run(monday([0, 6].includes(day(d).getDay()) ? plus(d, 2) : d), 5);
    if (range === "7") return run(monday(d), 7);
    const from = monday(d.slice(0, 8) + "01"), last = plus(turned(d, "month", 1), -1); let n = 28; while (plus(from, n) <= last) n += 7;
    return run(from, n);
  }
  // The day to show after going forward (n = 1) or back (n = -1).
  function turned(d, range, n) {
    if (range !== "month") return plus(d, n * (range === "1" ? 1 : range === "3" ? 3 : 7));
    const x = day(d.slice(0, 8) + "01"); x.setMonth(x.getMonth() + n); return ymd(x);
  }
  const monthName = d => day(d).toLocaleDateString("en-NZ", { month: "long", year: "numeric" });

  // Auto schedule: the first gap each job fits in, between 8 am and 9 pm, kept to its rough time and before its deadline.
  // It never moves a job that already has a start. ids: just these jobs; otherwise every job you've sorted, except Later and on hold.
  // Returns { starts: Map of id to start, missed: [jobs that didn't fit] }.
  const DAY = [8 * 60, 21 * 60], HOURS = { am: [8 * 60, 12 * 60], pm: [12 * 60, 17 * 60], eve: [17 * 60, 21 * 60] }, AHEAD = 28, STEP = 15;
  const wantsAuto = j => live(j) && !j.start && sorted(j) && !(j.slot && j.slot.p === "later");
  function autoSchedule(jobs, now, ids) {
    const chosen = jobs.filter(j => ids ? ids.includes(j.id) : wantsAuto(j)), today = ymd(now), soonest = Math.ceil((now.getHours() * 60 + now.getMinutes()) / STEP) * STEP;
    const busy = new Map(), starts = new Map(), missed = [];
    const taken = d => { if (!busy.has(d)) busy.set(d, dayBlocks(jobs.filter(j => !chosen.includes(j)), d).map(b => [b.from, b.to])); return busy.get(d); };
    const first = j => j.kind === "must" ? 0 : j.slot && j.slot.p === "now" ? 1 : ({ nice: 3, low: 4 })[j.kind] || 2;
    for (const j of chosen.slice().sort((a, b) => first(a) - first(b) || (a.by || "~").localeCompare(b.by || "~") || byPos(a, b))) {
      const need = Math.max(j.mins, LINE), s = j.slot && HOURS[j.slot.p] && !past(j.slot, now) ? j.slot : null, week = j.slot && j.slot.p === "week" && !past(j.slot, now) ? j.slot : null;
      let d = s ? s.d : week && plus(week.d, -6) > today ? plus(week.d, -6) : today;
      const last = s ? s.d : week ? week.d : plus(today, AHEAD); let found = "";
      for (; !found && d <= last && !(j.by && d > j.by.slice(0, 10)); d = plus(d, 1)) {
        const [open, shut] = s ? HOURS[s.p] : DAY, end = j.by && j.by.slice(0, 10) === d ? Math.min(shut, minutes(j.by)) : shut;
        for (let m = Math.max(open, d === today ? soonest : 0); !found && m + need <= end; m += STEP) if (!taken(d).some(([a, b]) => m < b && m + need > a)) { found = at(d, m); taken(d).push([m, m + need]); }
      }
      if (found) starts.set(j.id, found); else missed.push(j);
    }
    return { starts, missed };
  }

  const api = { holidays, UNITS, ALERTS, cleanPeople, isEmail, startsOn, eventsOn, nextStart, runsOn, every, unitName, repParts, repNow, repStart, LONG, repName, startName, th, day, isDay, newId, nextHalf, live, autoSchedule, dayBlocks, minutes, at, daysShown, turned, monthName, RANGES, plus, ymd, dayName, clock, LENGTHS, lengthName, total, byPos, endPos, cleanDels, cleanDoc, merge, sameDoc, split, job, clean, slots, slotName, byName, past, place, sorted, warning, plan, hint, same, isBy };
  if (typeof module !== "undefined") module.exports = api; else root.OrganizerCore = api;
})(typeof window !== "undefined" ? window : globalThis);
