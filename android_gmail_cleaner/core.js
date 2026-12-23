// Android Gmail cleaner: the parts with no screen, sound or network in them, so they can be tested on their own
// (node android_gmail_cleaner/tests/test_core.js).
(function (root) {
  "use strict";
  const Core = {};

  // ---------- senders ----------
  function decodeWords(s) {   // =?utf-8?B?...?= style names
    return String(s || "").replace(/=\?([^?]+)\?([bq])\?([^?]*)\?=(\s+(?==\?))?/gi, (all, cs, enc, txt) => {
      try {
        const bin = enc.toLowerCase() === "b" ? atob(txt) : txt.replace(/_/g, " ").replace(/=([0-9a-f]{2})/gi, (m, h) => String.fromCharCode(parseInt(h, 16)));
        return new TextDecoder(cs).decode(Uint8Array.from(bin, c => c.charCodeAt(0)));
      } catch (e) { return all; }
    });
  }
  Core.decodeWords = decodeWords;
  // "Trade Me" <no-reply@trademe.co.nz>  ->  { name, addr }. addr is "" when there's no usable address.
  Core.parseFrom = function (h) {
    const s = decodeWords(h).trim();
    const m = /^(.*)<([^<>]*)>[^<>]*$/.exec(s);
    const addr = (m ? m[2] : s).trim().toLowerCase();
    const ok = /^[^\s@<>()"{},:;]+@[a-z0-9.-]+$/.test(addr);
    const name = (m ? m[1] : "").trim().replace(/^["']+|["']+$/g, "").trim();
    return { name: (name || (ok ? addr : "Unknown sender")).slice(0, 80), addr: ok ? addr : "" };
  };

  // ---------- never-touch list ----------
  // One entry is an address (mum@example.com) or a domain (bnz.co.nz, which also covers mail.bnz.co.nz).
  Core.cleanSkip = function (t) {
    const s = String(t || "").trim().toLowerCase().replace(/^mailto:/, "").replace(/^@/, "");
    return /^([^\s@<>()"{},:;]+@)?([a-z0-9-]+\.)+[a-z0-9-]{2,}$/.test(s) ? s : "";
  };
  Core.isSkipped = function (addr, list) {
    const a = String(addr || "").toLowerCase(), dom = a.split("@")[1] || "";
    return list.some(e => e.includes("@") ? a === e : dom === e || dom.endsWith("." + e));
  };
  // What every search starts with: never your own emails, chats or drafts, never anyone on the list.
  Core.baseQuery = list => ["-from:me", "-in:chats", "-in:drafts"].concat(list.map(e => "-from:" + e)).join(" ");

  // ---------- filters ----------
  Core.TYPES = { promotions: "Promotions", social: "Social", updates: "Updates", forums: "Forums" };
  Core.AGES = { "1m": "a month", "6m": "6 months", "1y": "a year", "2y": "2 years", "5y": "5 years" };
  Core.filterQuery = function (f) {
    const q = [];
    if (f.unread) q.push("is:unread");
    if (Core.AGES[f.age]) q.push("older_than:" + f.age);
    if (Core.TYPES[f.type]) q.push("category:" + f.type);
    const t = String(f.text || "").replace(/[(){}"\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
    if (t) q.push("(" + t + ")");
    return q.join(" ");
  };
  Core.filterLabel = function (f) {
    const p = [];
    if (f.unread) p.push("unread");
    if (Core.TYPES[f.type]) p.push(Core.TYPES[f.type].toLowerCase());
    if (Core.AGES[f.age]) p.push("older than " + Core.AGES[f.age]);
    if ((f.text || "").trim()) p.push("containing " + f.text.trim());
    return p.join(", ");
  };

  // ---------- ranking ----------
  Core.RANKS = { count: "Most emails", size: "Most megabytes", unread: "Most unread", never: "Least opened", newest: "Newest", oldest: "Longest since last email", name: "Name, A to Z" };
  // groups: [{ name, addr, count, unread, newest }], where newest is the place in the mailbox (0 = latest email).
  Core.rank = function (groups, by) {
    const f = {
      count: (a, b) => b.count - a.count,
      size: (a, b) => (b.size || 0) - (a.size || 0),
      unread: (a, b) => b.unread - a.unread,
      never: (a, b) => b.unread / b.count - a.unread / a.count,
      newest: (a, b) => a.newest - b.newest,
      oldest: (a, b) => b.newest - a.newest,
      name: (a, b) => a.name.localeCompare(b.name)
    }[by] || (() => 0);
    return groups.slice().sort((a, b) => f(a, b) || b.count - a.count || a.addr.localeCompare(b.addr));
  };

  // ---------- words ----------
  const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", zwnj: "" };
  // Gmail's preview, tidied: no codes, web addresses, invisible padding or "view in browser" openers.
  Core.cleanPreview = function (s) {
    let t = String(s || "").replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, c) => {
      if (c[0] !== "#") return c.toLowerCase() in ENT ? ENT[c.toLowerCase()] : m;
      const n = /^#x/i.test(c) ? parseInt(c.slice(2), 16) : parseInt(c.slice(1), 10);
      try { return String.fromCodePoint(n); } catch (e) { return ""; }
    });
    t = t.replace(/[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "")
      .replace(/https?:\/\/\S+|www\.\S+/gi, " ")
      .replace(/(having )?(trouble|problems?|difficulty) (viewing|reading) this (e-?mail|message)\??/gi, " ")
      .replace(/(click here to )?(view|read|open|see) (this )?(e-?mail |message |newsletter |it )?(online|in (your |a |the )?(web )?browser)/gi, " ");
    return t.replace(/[-=_*~|•·\s]{3,}/g, " ").replace(/\s+/g, " ").replace(/^[\s|:.,;>-]+/, "").trim();
  };
  // For the voice: short, and without emoji or bracket noise.
  Core.sayable = function (s, max) {
    let t = String(s || "").replace(/\p{Extended_Pictographic}|\ufe0f/gu, " ").replace(/[<>\[\]{}|#*_~^]+/g, " ").replace(/\s+/g, " ").trim();
    if (max && t.length > max) t = t.slice(0, max).replace(/\s+\S*$/, "") + "…";
    return t;
  };
  Core.when = function (ms, now) {
    if (!ms) return "";
    const d = new Date(ms), n = new Date(now || Date.now());
    const days = Math.round((new Date(n.getFullYear(), n.getMonth(), n.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 864e5);
    if (days <= 0) return "today";
    if (days === 1) return "yesterday";
    if (days < 7) return days + " days ago";
    const mon = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][d.getMonth()];
    return d.getDate() + " " + mon + (d.getFullYear() === n.getFullYear() ? "" : " " + d.getFullYear());
  };
  Core.plural = (n, w) => n.toLocaleString("en-NZ") + " " + w + (n === 1 ? "" : "s");

  // ---------- sizes ----------
  // Asking Gmail for every email's exact size would be slow, so emails are put in size bands with a few quick searches,
  // and only the biggest are looked up exactly. [over this many bytes, best guess for an email in the band]
  Core.BANDS = [[0, 8e3], [15e3, 25e3], [40e3, 62e3], [1e5, 15e4], [25e4, 4e5], [6e5, 9e5], [15e5, 25e5]];
  Core.mb = function (b) {
    const m = (b || 0) / 1e6;
    return m >= 1000 ? (m / 1000).toFixed(1) + " GB" : m >= 10 ? Math.round(m) + " MB" : m >= 0.1 ? m.toFixed(1) + " MB" : "under 0.1 MB";
  };
  Core.pct = (part, all) => { const p = all ? part / all * 100 : 0; return p >= 9.95 ? Math.round(p) + "%" : p >= 0.1 ? p.toFixed(1) + "%" : "under 0.1%"; };

  // ---------- daily progress ----------
  // One line a day: { day, total, unread, senders, size, binned, kept }. A new day starts with nothing binned or kept.
  Core.dayKey = ms => { const d = new Date(ms); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); };
  Core.mins = s => { const m = Math.round((s || 0) / 60); return m >= 60 ? Math.floor(m / 60) + "h " + (m % 60) + "m" : m || !s ? m + "m" : "under 1m"; };
  // A lot is one go at a sender: a "bin all", or a run of single emails binned from the same sender on the same day.
  Core.addLot = function (lots, now, who, n, single, filter) {
    const l = lots[lots.length - 1];
    if (single && l && l.single && l.who === who && (l.filter || "") === (filter || "") && Core.dayKey(l.at) === Core.dayKey(now)) { l.n += n; return l.at; }
    const at = l && l.at >= now ? l.at + 1 : now; lots.push(Object.assign({ at, who, n, single: !!single }, filter ? { filter } : {})); if (lots.length > 5000) lots.shift(); return at;
  };
  // n is how many are still binned; back is how many were restored. A fully restored lot stays in the history.
  Core.undoLot = function (lots, at, n) { const l = lots.find(x => x.at === at); if (l) { l.n = Math.max(0, l.n - n); l.back = (l.back || 0) + n; } };
  Core.dayRow = function (days, key) {
    let r = days.find(x => x.day === key);
    if (!r) { days.push(r = { day: key, binned: 0, kept: 0 }); days.sort((a, b) => a.day < b.day ? -1 : 1); if (days.length > 1000) days.shift(); }
    return r;
  };

  // ---------- emailing a report ----------
  // Fills in a new message in the phone's own mail app; nothing goes until Send is tapped there. Long reports are cut to fit.
  Core.mailto = function (to, subject, lines) {
    let body = "", cut = false;
    for (const l of lines) { if (encodeURIComponent(body + l).length > 6000) { cut = true; break; } body += l + "\r\n"; }
    if (cut) body += "(Cut short. Save the file for the full list.)";
    return "mailto:" + encodeURIComponent(to).replace("%40", "@") + "?subject=" + encodeURIComponent(subject) + "&body=" + encodeURIComponent(body);
  };

  // ---------- marks a sender can carry ----------
  // away: taken off the list, never read out and never binned, until the mark is changed.
  Core.MARKS = {
    target: { name: "Current target", about: "Goes to the top of the list. One sender at a time.", said: "is your current target." },
    part: { name: "Partly processed", about: "Stays on the list with a label, so you know you've started.", said: "is marked partly processed." },
    laptop: { name: "Parked for laptop", about: "Off the list and never binned, to deal with on the laptop.", said: "is parked for the laptop.", away: true },
    hold: { name: "Hold, no processing", about: "Off the list and never binned. Nothing needs doing.", said: "is on hold.", away: true }
  };

  // ---------- marked senders file ----------
  Core.csv = rows => "\ufeff" + rows.map(r => r.map(v => {
    let s = v == null ? "" : String(v); if (typeof v !== "number" && /^[=+\-@\t\r]/.test(s)) s = "'" + s;   // so Excel can't run it as a formula
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  }).join(",")).join("\r\n") + "\r\n";

  // ---------- spoken commands ----------
  // Whole-phrase matches only, so chatter in the room or a half-heard sentence does nothing.
  const CMDS = [
    ["binAll", /^(bin|delete|trash|clear)( (them|it))? all( of (them|it|these|those))?$|^(bin|delete|trash|clear) (them|everything|the lot|the whole lot|all of them|these|those)$/],
    ["bin", /^(bin|been|bean|ben|pin|delete|trash)( (it|this|that|this one|that one))?$/],
    ["next", /^(next|next one|skip|skip it|keep|keep it|keep this|keep them|leave it|move on|carry on)$/],
    ["prev", /^(previous|previous one|go back one|last one|back one)$/],
    ["open", /^(open|open it|open them|go in|one by one|one at a time|show me|read them)$/],
    ["back", /^(back|go back|close|senders|back to senders|go back to senders)$/],
    ["repeat", /^(repeat|again|say again|say that again|repeat that|pardon|what)$/],
    ["undo", /^(undo|undo that|bring it back|bring them back|put it back|put them back)$/],
    ["never", /^(never touch|never touch this|never touch them|never touch this sender|protect|protect this|protect this sender|protect them)$/],
    ["stop", /^(stop|pause|quiet|be quiet|stop listening|that's enough|finish|finished)$/],
    ["help", /^(help|what can i say|commands|options)$/],
    ["yes", /^(yes|yep|yeah|yes please|confirm|do it|yes do it)$/],
    ["no", /^(no|nope|nah|cancel|don't|no don't|no thanks)$/],
    ["rank:count", /^(rank|sort)( them)? by (most emails|number|number of emails|count|most)$/],
    ["rank:size", /^(rank|sort)( them)? by (size|storage|megabytes|most megabytes|biggest|percentage|percent)$/],
    ["mark:laptop", /^(park|park it|park this|park them|park this sender|laptop|(park|save|keep) (it |this |them )?for (the )?laptop)$/],
    ["mark:hold", /^(hold|hold it|hold this|hold them|just hold|no processing( required| needed)?)$/],
    ["mark:part", /^(mark (it |this |them )?(as )?)?(part|partly|partially) (processed|done)$/],
    ["mark:target", /^(mark (it |this |them )?(as )?|make (it |this |them )?(the |my )?)?(current )?target$/],
    ["mark:none", /^(clear|remove|no)( the)? mark$|^unmark( it| this| them)?$/],
    ["history", /^(history|show history|my history)$/],
    ["progress", /^(progress|my progress|show progress|how am i doing|how am i going)$/],
    ["rank:unread", /^(rank|sort)( them)? by (most )?unread$/],
    ["rank:never", /^(rank|sort)( them)? by least opened$/],
    ["rank:newest", /^(rank|sort)( them)? by (newest|latest|most recent)$/],
    ["rank:oldest", /^(rank|sort)( them)? by (oldest|longest)$/],
    ["rank:name", /^(rank|sort)( them)? by (name|alphabet|sender)$/],
    ["filter:unread", /^(only|just|filter|show)( by)? unread$/],
    ["filter:promotions", /^(only|just|filter|show)( by)? promotions$/],
    ["filter:social", /^(only|just|filter|show)( by)? social$/],
    ["filter:updates", /^(only|just|filter|show)( by)? updates$/],
    ["filter:1y", /^(only |just |filter |show )?older than (a|one|1) year$/],
    ["filter:2y", /^(only |just |filter |show )?older than (two|2) years$/],
    ["filter:5y", /^(only |just |filter |show )?older than (five|5) years$/],
    ["filter:off", /^(clear|remove|no|turn off)( the)? filters?$|^show (everything|all)$/]
  ];
  Core.command = function (said) {
    const t = String(said || "").toLowerCase().replace(/’/g, "'").replace(/[^a-z0-9' ]+/g, " ").replace(/\s+/g, " ").trim()
      .replace(/^(please|ok|okay|um|uh) /, "").replace(/ please$/, m => /^yes/.test(said.toLowerCase()) ? m : "");
    const hit = CMDS.find(c => c[1].test(t));
    return hit ? hit[0] : "";
  };

  // ---------- pacing ----------
  // Google allows each person 6,000 "units" a minute. This hands out 90 a second, and lets what you're
  // waiting for go ahead of the background scan.
  Core.pacer = function (perSec, burst, clock, sleep) {
    clock = clock || (() => Date.now()); sleep = sleep || (ms => new Promise(r => setTimeout(r, ms)));
    let have = burst, last = clock(), urgent = 0;
    return async function take(units, isUrgent) {
      if (isUrgent) urgent++;
      try {
        for (;;) {
          const t = clock(); have = Math.min(burst, have + (t - last) / 1000 * perSec); last = t;
          if ((isUrgent || !urgent) && have >= units) { have -= units; return; }
          await sleep(isUrgent || !urgent ? Math.max(20, (units - have) / perSec * 1000) : 60);
        }
      } finally { if (isUrgent) urgent--; }
    };
  };

  if (typeof module !== "undefined") module.exports = Core; else root.GmailCore = Core;
})(this);
