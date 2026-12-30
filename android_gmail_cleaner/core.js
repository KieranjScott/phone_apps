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
  // Protected subject phrases: lower case, words only, as Gmail ignores punctuation. Whole words must match, so "tax" isn't "taxi".
  const plain = t => String(t || "").toLowerCase().replace(/[^\p{L}\p{N}]+/gu, " ").trim();
  Core.cleanPhrase = t => { const p = plain(t); return p.length >= 2 && p.length <= 80 ? p : ""; };
  Core.hasPhrase = (subject, list) => { const t = " " + plain(subject) + " "; return list.some(p => t.includes(" " + p + " ")); };
  // Which phrases a subject holds, and where: { found: [phrases], parts: [[text, is it a match]] } for highlighting it.
  Core.phraseSpots = function (subject, list) {
    subject = String(subject || ""); const W = [...subject.matchAll(/[\p{L}\p{N}\p{M}]+/gu)].map(m => ({ w: plain(m[0]), a: m.index, z: m.index + m[0].length })), hit = [], found = [];
    list.forEach(p => { const q = p.split(" "); for (let i = 0; i + q.length <= W.length; i++) if (q.every((x, k) => W[i + k].w === x)) { hit.push([W[i].a, W[i + q.length - 1].z]); if (!found.includes(p)) found.push(p); } });
    const parts = []; let at = 0; hit.sort((x, y) => x[0] - y[0]).forEach(([a, z]) => { if (z <= at) return; if (a > at) parts.push([subject.slice(at, a), false]); parts.push([subject.slice(Math.max(a, at), z), true]); at = z; });
    if (at < subject.length) parts.push([subject.slice(at), false]); return { found, parts };
  };
  // Every dangerous site found in an email, each once. hits: [name, kind of danger]. The first is the one named in short messages.
  Core.riskOf = hits => { const all = []; hits.forEach(([n, what]) => { const site = n.split("/")[0]; if (!all.some(x => x.site === site)) all.push({ what, site }); }); return all.length ? { what: all[0].what, site: all[0].site, all } : ""; };
  Core.phraseQuery = list => list.length ? "{" + list.map(p => 'subject:"' + p + '"').join(" ") + "}" : "";
  // What every search starts with: never your own emails, chats or drafts, never anyone on the list.
  Core.baseQuery = (list, phrases) => ["-from:me", "-in:chats", "-in:drafts"].concat(list.map(e => "-from:" + e), (phrases || []).map(p => '-subject:"' + p + '"')).join(" ");

  // ---------- filters ----------
  Core.TYPES = { promotions: "Promotions", social: "Social", updates: "Updates", forums: "Forums" };
  Core.AGES = { "1m": "a month", "6m": "6 months", "1y": "a year", "2y": "2 years", "5y": "5 years" };
  Core.filterQuery = function (f, grey) {   // grey: the grey list, for "flagged only"
    const q = [];
    if (f.flag) q.push(Core.phraseQuery(grey || []));
    if (f.unread) q.push("is:unread");
    if (Core.AGES[f.age]) q.push("older_than:" + f.age);
    if (Core.TYPES[f.type]) q.push("category:" + f.type);
    const t = String(f.text || "").replace(/[(){}"\\]/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
    if (t) q.push("(" + t + ")");
    return q.join(" ");
  };
  Core.filterLabel = function (f) {
    const p = [];
    if (f.flag) p.push("flagged");
    if (f.unread) p.push("unread");
    if (Core.TYPES[f.type]) p.push(Core.TYPES[f.type].toLowerCase());
    if (Core.AGES[f.age]) p.push("older than " + Core.AGES[f.age]);
    if ((f.text || "").trim()) p.push("containing " + f.text.trim());
    return p.join(", ");
  };

  // ---------- browsing ----------
  // Each way to rank: [name, the normal way round, reversed]
  Core.SORTS = { date: ["Date", "Newest first", "Oldest first"], sender: ["Sender", "A to Z", "Z to A"], domain: ["Domain", "A to Z", "Z to A"], subject: ["Subject", "A to Z", "Z to A"], size: ["Size", "Biggest first", "Smallest first"], count: ["Emails from sender", "Most first", "Fewest first"] };
  Core.FILES = {
    pdf: { name: "PDF", ext: ["pdf"] }, image: { name: "Pictures", ext: ["jpg", "jpeg", "png", "gif", "heic", "webp"] }, doc: { name: "Documents", ext: ["doc", "docx", "odt", "rtf", "txt"] },
    sheet: { name: "Spreadsheets", ext: ["xls", "xlsx", "csv", "ods"] }, zip: { name: "Zip files", ext: ["zip", "rar", "7z"] }
  };
  // ids arrive newest first. Ties stay newest first whichever way round, and anything not known yet goes last.
  Core.sortEmails = function (ids, by, rev, x) {
    if (by === "date" || !Core.SORTS[by]) return rev ? ids.slice().reverse() : ids.slice();
    const n = new Map(), name = a => (x.names.get(a) || a).toLowerCase(); if (by === "count") ids.forEach(id => { const a = x.owner.get(id); n.set(a, (n.get(a) || 0) + 1); });
    const key = id => { const a = x.owner.get(id); if (by === "size") return x.size(id) || null; if (by === "subject") { const s = x.subject(id); return s == null ? null : s.toLowerCase().replace(/^((re|fwd?):\s*)+/, "").replace(/^[^\p{L}\p{N}]+/u, ""); } if (a === undefined) return null; return by === "count" ? n.get(a) : by === "domain" ? a.split("@")[1] || "" : name(a) + " " + a; };
    const col = new Intl.Collator("en-NZ", { numeric: true }), d = rev ? -1 : 1, down = by === "size" || by === "count";
    return ids.map((id, i) => ({ id, i, k: key(id), a: x.owner.get(id) || "" })).sort((p, q) => {
      if (p.k === null || q.k === null) return (p.k === null) - (q.k === null) || p.i - q.i;
      return d * (down ? q.k - p.k : col.compare(p.k, q.k)) || (by === "count" ? col.compare(p.a, q.a) : 0) || p.i - q.i;
    }).map(p => p.id);
  };
  // Words as typed, made safe for Gmail's search: "quoted phrases" stay together, -word leaves emails out, and nothing typed can act as a search command.
  Core.words = t => (String(t || "").slice(0, 200).replace(/[“”]/g, '"').match(/-?"[^"]*"|[^\s"]+/g) || []).map(w => { const no = w[0] === "-", p = w.replace(/[^\p{L}\p{N}@.'&-]+/gu, " ").replace(/^[-\s]+|\s+$/g, ""); return /[\p{L}\p{N}]/u.test(p) ? { no, w: p } : null; }).filter(Boolean);
  const dayAt = (k, add) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(k || ""); return m ? Math.floor(new Date(+m[1], m[2] - 1, +m[3] + add) / 1000) : 0; };
  Core.browseQuery = function (f) {   // the part Gmail has to answer. Dates are whole days where the phone is
    const q = [], W = Core.words(f.words), one = x => (f.where === "subject" ? "subject:" : "") + '"' + x.w + '"', yes = W.filter(x => !x.no).map(one);
    if (yes.length) q.push(f.match === "any" && yes.length > 1 ? "{" + yes.join(" ") + "}" : yes.join(" ")); W.filter(x => x.no).forEach(x => q.push("-" + one(x)));
    if (dayAt(f.from, 0)) q.push("after:" + (dayAt(f.from, 0) - 1)); if (dayAt(f.to, 1)) q.push("before:" + dayAt(f.to, 1));
    return q.join(" ");
  };
  // The whole of the filters as one Gmail search, for looking in every folder at once.
  // Drop-down filters, as in a spreadsheet. f.cols holds one for each column in use: { set: the values ticked } or, when nearly
  // everything is ticked, { not: true, set: the values unticked }. "" is a blank. Columns narrow each other.
  Core.COLS = { sender: "Sender", domain: "Domain", subject: "Subject", date: "Date", file: "Attachments", read: "Read or not" };
  Core.colHas = (c, k) => !c || c.set.has(k) !== !!c.not;
  Core.dateHas = (c, k) => !c || (c.set.has(k) || c.set.has(k.slice(0, 4))) !== !!c.not;   // a ticked year covers its months
  Core.dateSpan = k => { const y = +k.slice(0, 4), m = +k.slice(5, 7), t = (a, b) => Math.floor(new Date(a, b, 1) / 1000); return m ? [t(y, m - 1), t(y, m)] : [t(y, 0), t(y + 1, 0)]; };
  Core.dateName = k => k.length > 4 ? ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"][k.slice(5) - 1] + " " + k.slice(0, 4) : k;
  Core.fileQuery = k => k === "" ? "-has:attachment" : k === "other" ? "has:attachment" : "{" + Core.FILES[k].ext.map(x => "filename:" + x).join(" ") + "}";
  Core.everywhereQuery = function (f) {
    const col = (n, say) => { const c = f.cols[n], L = c ? [...c.set].filter(k => k || n === "file") : []; return !L.length || L.length > 60 || (c.not && n === "file") ? "" : c.not ? L.map(k => "-" + say(k)).join(" ") : c.set.size > L.length ? "" : L.length > 1 ? "{" + L.map(say).join(" ") + "}" : say(L[0]); };
    return [col("sender", k => "from:" + k), col("domain", k => "from:" + k), col("subject", k => 'subject:"' + plain(k) + '"'), col("date", k => { const [a, z] = Core.dateSpan(k); return "(after:" + (a - 1) + " before:" + z + ")"; }), col("file", Core.fileQuery), col("read", k => "is:" + k), Core.browseQuery(f)].filter(Boolean).join(" ");
  };
  // A folder's colour: always the same for the same folder. The name is always shown too.
  const TAGS = ["#7c3aed", "#b45309", "#0f766e", "#be185d", "#4d7c0f", "#0369a1", "#9f1239", "#57534e"];
  Core.tagColour = id => { if (id === "INBOX") return "#1d4ed8"; let h = 5381; for (const c of String(id)) h = (h * 33 ^ c.charCodeAt(0)) >>> 0; return TAGS[h % TAGS.length]; };
  Core.shortDay = k => { const p = k.split("-"); return +p[2] + "/" + +p[1] + "/" + p[0]; };
  Core.colName = (n, k, names) => k === "" ? (n === "file" ? "No attachment" : "(Blanks)") : n === "sender" ? names.get(k) || k : n === "date" ? Core.dateName(k) : n === "file" ? (k === "other" ? "Other attachments" : Core.FILES[k].name) : n === "read" ? (k === "read" ? "Read" : "Unread") : k;
  Core.colSay = function (n, c, names) { const L = [...c.set]; return L.length > 2 ? (c.not ? "all but " : "") + L.length.toLocaleString("en-NZ") + (c.not ? "" : " chosen") : (c.not ? "not " : "") + L.map(k => Core.colName(n, k, names)).join(c.not ? " or " : ", "); };
  Core.browseLabel = function (f, names) {   // for the history
    const o = Object.keys(Core.COLS).filter(n => f.cols[n]).map(n => Core.COLS[n].toLowerCase() + ": " + Core.colSay(n, f.cols[n], names));
    if (f.words.trim()) o.push("containing " + f.words.trim()); if (f.from) o.push("since " + Core.shortDay(f.from)); if (f.to) o.push("up to " + Core.shortDay(f.to));
    return o.join(", ").slice(0, 200);
  };
  // Answers a Gmail-style search for the practice mailbox. test(command, value) says whether one term fits.
  Core.matches = function (q, test) {
    const T = q.match(/-?[({]|[)}]|-?(?:[a-z_]+:)?(?:"[^"]*"|[^\s(){}"]+)/gi) || []; let i = 0;
    const group = any => {
      const r = [];
      while (i < T.length && !/^[)}]$/.test(T[i])) { let t = T[i++], v; const no = t.length > 1 && t[0] === "-"; if (no) t = t.slice(1); if (t === "(" || t === "{") { v = group(t === "{"); i++; } else { const m = /^([a-z_]+):(.*)$/i.exec(t); v = test(m ? m[1] : "", (m ? m[2] : t).replace(/"/g, "")); } r.push(no ? !v : v); }
      return !r.length || (any ? r.some(Boolean) : r.every(Boolean));
    };
    return group(false);
  };

  // ---------- reading one whole email ----------
  // Gmail's parts, turned into { text, html, to, cc, reply, files: [{ name, size }] }. Attached files are only named, never fetched.
  Core.readBody = function (payload) {
    const o = { text: "", html: "", files: [] }, head = (p, n) => { const h = (Array.isArray(p.headers) ? p.headers : []).find(x => x && String(x.name).toLowerCase() === n); return h ? String(h.value) : ""; };
    (function walk(p, deep) {
      if (!p || typeof p !== "object" || deep > 20) return; const type = String(p.mimeType || "").toLowerCase(), b = p.body || {};
      if (p.filename) { if (!/^inline/i.test(head(p, "content-disposition")) || !head(p, "content-id")) o.files.push({ name: decodeWords(p.filename).slice(0, 120), size: +b.size || 0 }); return; }
      if ((type === "text/plain" || type === "text/html") && typeof b.data === "string") {
        try { const cs = (/charset="?([^";\s]+)/i.exec(head(p, "content-type")) || [, "utf-8"])[1], raw = Uint8Array.from(atob(b.data.replace(/-/g, "+").replace(/_/g, "/")), c => c.charCodeAt(0)); let d; try { d = new TextDecoder(cs); } catch (e) { d = new TextDecoder(); } o[type === "text/html" ? "html" : "text"] += d.decode(raw) + "\n"; } catch (e) {}
      }
      (Array.isArray(p.parts) ? p.parts : []).forEach(x => walk(x, deep + 1));
    })(payload, 0);
    if (o.html && o.text.trim().length < 40) o.text = "";   // "please view this in a browser" isn't the email
    const people = n => decodeWords(payload ? head(payload, n) : "").replace(/\s+/g, " ").trim().slice(0, 2000);
    o.to = people("to"); o.cc = people("cc"); o.reply = people("reply-to");
    o.html = o.html.slice(0, 2e6); return o;
  };
  // ---------- unsubscribing ----------
  // Only ordinary web links, and emails to one plain address, with just a subject and message. Anything else is "".
  Core.webLink = function (s) { try { const u = new URL(String(s).trim()); return /^https?:$/.test(u.protocol) && u.hostname.includes(".") && !u.username && !u.password && u.href.length < 8000 ? u.href : ""; } catch (e) { return ""; } };
  Core.mailLink = function (s) {
    const m = /^mailto:([^?]+)\??(.*)$/i.exec(String(s).trim()); if (!m) return ""; let to; try { to = decodeURIComponent(m[1]).trim(); } catch (e) { return ""; }
    if (!/^[^\s@<>()"{},:;&?]+@([a-z0-9-]+\.)+[a-z0-9-]{2,}$/i.test(to)) return "";
    const q = new URLSearchParams(m[2].replace(/\+/g, "%2B")), get = n => { for (const [k, v] of q) if (k.toLowerCase() === n) return v; return ""; };
    return "mailto:" + encodeURIComponent(to).replace("%40", "@") + "?subject=" + encodeURIComponent((get("subject") || "unsubscribe").slice(0, 1000)) + (get("body") ? "&body=" + encodeURIComponent(get("body").slice(0, 2000)) : "");
  };
  // The sender's own List-Unsubscribe line: <https://...>, <mailto:...>
  Core.unsubHeader = function (payload) {
    const h = ((payload && Array.isArray(payload.headers) && payload.headers) || []).find(x => x && String(x.name).toLowerCase() === "list-unsubscribe"), o = { web: "", mail: "" };
    for (const [, u] of String((h && h.value) || "").matchAll(/<([^<>]+)>/g)) { const v = u.replace(/\s+/g, ""); o.web = o.web || Core.webLink(v); o.mail = o.mail || Core.mailLink(v); }
    return o;
  };
  // ---------- checking an unsubscribe link without opening it ----------
  // mail.shop.co.nz -> shop.co.nz: the part of an address somebody has to own.
  Core.owner = function (d) { const p = String(d || "").toLowerCase().replace(/\.$/, "").split("."), n = p.length > 2 && p[p.length - 1].length === 2 && /^(co|com|net|org|gov|govt|ac|edu|school|gen|geek|kiwi|maori|iwi|cri|mil|health|parliament|id|asn|ltd|plc|me|ne|or|go)$/.test(p[p.length - 2]) ? 3 : 2; return p.slice(-n).join("."); };
  // Google's own check on who really sent it. Only the top line counts, as Google adds its line above any the sender wrote.
  Core.senderCheck = function (payload, addr) {
    const top = ((payload && Array.isArray(payload.headers) && payload.headers) || []).find(x => x && String(x.name).toLowerCase() === "authentication-results"), v = top ? String(top.value).replace(/\([^()]*\)/g, " ") : "", o = { sender: "unknown", signed: [] };
    if (!/^\s*mx\.google\.com\s*;/i.test(v)) return o;
    const mine = Core.owner(String(addr || "").split("@")[1]), parts = v.split(";").map(x => x.trim());
    parts.forEach(x => { if (/^dkim=pass\b/i.test(x)) { const m = /\bheader\.(?:i=\S*?@|d=)([a-z0-9.-]+)/i.exec(x); if (m) o.signed.push(Core.owner(m[1])); } });
    const d = parts.find(x => /^dmarc=/i.test(x)) || "", from = (/\bheader\.from=([a-z0-9.-]+)/i.exec(d) || [])[1];
    if (/^dmarc=fail\b/i.test(d)) o.sender = "fake"; else if (mine && ((/^dmarc=pass\b/i.test(d) && Core.owner(from) === mine) || o.signed.includes(mine))) o.sender = "real";
    return o;
  };
  const MAILERS = "list-manage.com mailchimp.com mcsv.net mandrillapp.com sendgrid.net rs6.net constantcontact.com createsend.com createsend1.com cmail19.com cmail20.com klclick.com klaviyomail.com exacttarget.com exct.net hubspotemail.net hubspotlinks.com amazonses.com awstrack.me mailgun.org sparkpostmail.com responsys.net substack.com beehiiv.com convertkit-mail.com customeriomail.com mailerlite.com activehosted.com sendinblue.com brevo.com vision6.com.au mktoweb.com".split(" ");
  const SHORT = "bit.ly tinyurl.com t.co goo.gl ow.ly is.gd buff.ly rebrand.ly cutt.ly rb.gy".split(" ");
  // One link -> { level: "good" | "unsure" | "bad", why }. It says who the link belongs to, not whether they're honest.
  Core.checkLink = function (link, addr, chk) {
    const mail = /^mailto:/i.test(link); let host = ""; try { host = mail ? decodeURIComponent(link.slice(7).split("?")[0]).split("@")[1] : new URL(link).hostname; } catch (e) {}
    host = host.toLowerCase(); const own = Core.owner(host), from = Core.owner(String(addr || "").split("@")[1]), say = (level, why) => ({ level, why });
    if (chk.sender === "fake") return say("bad", "Google's check says this email may not really be from " + (from || "the sender shown") + ".");
    if (!host || /^[\d.]+$/.test(host) || host.startsWith("[")) return say("bad", "The link goes to a bare number address, which real companies don't use.");
    if (/(^|\.)xn--/.test(host)) return say("bad", "The link's address uses unusual letters that can imitate another site.");
    if (SHORT.includes(own)) return say("bad", "The link is shortened, which hides where it really goes.");
    if (chk.sender !== "real") return say("unsure", "Google has no proof of who sent this email.");
    if (!mail && !/^https:/i.test(link)) return say("unsure", "The sender is confirmed as " + from + ", but the link isn't a secure one.");
    if (own === from) return say("good", "Google confirms the email is from " + from + ", and the link is theirs.");
    if (chk.signed.includes(own)) return say("good", "Google confirms the email is from " + from + ", and the link belongs to the service that sent it for them.");
    if (MAILERS.includes(own)) return say("good", "Google confirms the email is from " + from + ", and the link goes to a well-known mailing service.");
    return say("unsure", "Google confirms the email is from " + from + ", but the link goes to a different site, " + own + ".");
  };
  // One-tap unsubscribing (RFC 8058): the sender says it takes a single fixed request, with no page to open.
  Core.oneTap = function (payload) {
    const h = (payload && Array.isArray(payload.headers) && payload.headers) || [], v = n => h.filter(x => x && String(x.name).toLowerCase() === n).map(x => String(x.value)), web = Core.unsubHeader(payload).web;
    return /^\s*List-Unsubscribe\s*=\s*One-Click\s*$/i.test(v("list-unsubscribe-post")[0] || "") && /^https:/.test(web) ? web : "";
  };
  // Who signed the email with its unsubscribe line included, so nobody could have swapped the link on the way.
  Core.signedLink = function (payload, chk) {
    return ((payload && Array.isArray(payload.headers) && payload.headers) || []).some(x => { if (!x || String(x.name).toLowerCase() !== "dkim-signature") return false; const v = String(x.value).replace(/\s+/g, ""), d = /(?:^|;)d=([^;]+)/i.exec(v), n = /(?:^|;)h=([^;]+)/i.exec(v); return !!d && !!n && n[1].toLowerCase().split(":").includes("list-unsubscribe") && chk.signed.includes(Core.owner(d[1])); });
  };
  // What Google's list of dangerous sites is asked about: the site and folder names in a link, which are turned into short codes first.
  Core.siteNames = function (link) {
    let u; try { u = new URL(link); } catch (e) { return []; } if (!/^https?:$/.test(u.protocol)) return [];
    const p = u.hostname.toLowerCase().replace(/\.+$/, "").split("."), hosts = [p.join(".")]; for (let n = Math.min(5, p.length - 1); n >= 2; n--) hosts.push(p.slice(-n).join("."));
    const path = u.pathname.replace(/\/{2,}/g, "/"), paths = u.search ? [path + u.search, path] : [path], dirs = path.split("/").slice(1, -1); let at = "/"; paths.push(at); dirs.slice(0, 3).forEach(d => { at += d + "/"; paths.push(at); });
    return [...new Set([...new Set(hosts)].flatMap(h => paths.map(x => h + x)))].slice(0, 30);
  };
  // Google's list answers in protobuf, a compact binary format. This reads the one reply used here, SearchHashesResponse:
  // full_hashes = 1 { full_hash = 1, full_hash_details = 2 { threat_type = 1, attributes = 2 } }. Anything malformed throws, so a
  // reply that can't be read is never taken as "nothing found". Returns [{ hash: bytes, details: [{ type, attrs }] }].
  Core.readHashes = function (bytes) {
    const bad = () => new Error("Google's answer couldn't be read");
    const fields = (b, each) => {
      let i = 0; const num = () => { let v = 0, m = 1; for (let k = 0; k < 10; k++) { if (i >= b.length) throw bad(); const c = b[i++]; v += (c & 127) * m; m *= 128; if (c < 128) return v; } throw bad(); };
      while (i < b.length) { const tag = num(), kind = tag % 8, id = Math.floor(tag / 8); let v; if (!id) throw bad(); if (kind === 0) v = num(); else { const n = kind === 2 ? num() : kind === 1 ? 8 : kind === 5 ? 4 : -1; if (n < 0 || i + n > b.length) throw bad(); v = b.subarray(i, i + n); i += n; } each(id, kind, v); }
    };
    const out = [];
    fields(bytes, (id, kind, v) => {
      if (id !== 1 || kind !== 2) return; const h = { hash: null, details: [] };
      fields(v, (id, kind, v) => {
        if (kind !== 2) return; if (id === 1) h.hash = v; if (id !== 2) return; const d = { type: 0, attrs: 0 };
        fields(v, (id, kind, v) => { if (id === 1 && kind === 0) d.type = v; if (id === 2) d.attrs += kind === 2 ? v.length : 1; }); h.details.push(d);
      });
      if (!h.hash || h.hash.length !== 32) throw bad(); out.push(h);
    });
    return out;
  };
  // How old a sender's web address is, in words. made: when it was first registered.
  Core.ageSay = function (made, now) {
    const d = Math.floor((now - made) / 864e5); if (d < 90) return { level: "bad", why: "was only set up " + (d < 1 ? "today" : Core.plural(d, "day") + " ago") + "." };
    if (d < 365) return { level: "unsure", why: "is " + Math.floor(d / 30.4) + " months old." };
    return { level: "", why: "has been around since " + new Date(made).getFullYear() + "." };
  };
  // The Gmail filter for a blocked sender: straight to the Bin, except emails with a protected or grey-listed phrase in the subject.
  Core.blockFilter = (addr, phrases) => { const criteria = { from: addr }; if (phrases.length) criteria.negatedQuery = Core.phraseQuery(phrases); return { criteria, action: { addLabelIds: ["TRASH"] } }; };
  // Is this filter one of that kind? Then it's the sender's address, otherwise "". Any other filter in Gmail is never touched.
  Core.blockedBy = function (f) {
    const c = (f && f.criteria) || {}, a = (f && f.action) || {}, set = o => Object.keys(o).filter(k => o[k] && !(Array.isArray(o[k]) && !o[k].length));
    return set(c).every(k => k === "from" || k === "negatedQuery") && Core.parseFrom(c.from || "").addr === c.from && set(a).join() === "addLabelIds" && a.addLabelIds.join() === "TRASH" ? c.from : "";
  };
  // The same name from a different owner's address, when you have plenty from the other and hardly any from this one. "" if not.
  Core.twin = function (addr, names, counts) {
    const n = (names.get(addr) || "").trim().toLowerCase(), mine = Core.owner(addr.split("@")[1]); if (n.length < 3 || n === addr || (counts.get(addr) || 0) > 2) return ""; let best = "", most = 4;
    counts.forEach((c, a) => { if (c > most && a.includes("@") && (names.get(a) || "").trim().toLowerCase() === n && Core.owner(a.split("@")[1]) !== mine) { best = Core.owner(a.split("@")[1]); most = c; } });
    return best;
  };
  // The suggestion. o: { chk, link, hist: { n, first }, threat, twin, asked, date, now }. only: act on this one email, not all of them.
  Core.advise = function (o) {
    const DAY = 864e5, h = o.hist || { n: 0, first: 0 }, known = h.n >= 5 || (h.first > 0 && o.now - h.first > 180 * DAY), say = (act, title, why, only) => ({ act, title, why, only: !!only });
    if (o.threat) return say("spam", "Report as spam", "Don't unsubscribe.", o.chk.sender === "fake");
    if (o.chk.sender === "fake") return say("bin", "Bin this email", "It may be pretending to be someone else, so don't unsubscribe.", true);
    if (o.twin) return say("bin", "Bin", "Your emails from this name usually come from " + o.twin + ", not this address.");
    if (o.made && o.now - o.made < 90 * DAY) return say("bin", "Bin", "Their web address is brand new, which is common with scams. Don't unsubscribe unless you're sure who they are.");
    if (o.link && o.link.level === "bad") return say("bin", "Bin", "Don't unsubscribe with this link.");
    if (o.asked && o.date > o.asked + 10 * DAY) return say("block", "Block", "You asked them to stop, and they're still emailing.");
    if (!o.link) return say("", "", "");
    if (o.chk.sender !== "real") return say("bin", "Bin", "Nobody can confirm who sent this. Unsubscribe only if you know them.");
    if (!known) return say("bin", "Bin", "They're new here. Unsubscribe only if you remember signing up.");
    return say("unsub", "Unsubscribe", o.link.level === "good" ? "If you know them, it looks safe." : "The sender is real, but check you know them first.");
  };
  // Easy to read on a phone: no invisible padding, no page-long web addresses, no big gaps.
  Core.tidyBody = t => String(t || "").replace(/[\u00ad\u034f\u061c\u115f\u1160\u17b4\u17b5\u180e\u200b-\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, "").replace(/\r\n?/g, "\n").replace(/https?:\/\/([^\s/<>"')\]]+)[^\s<>"')\]]*/gi, (u, h) => u.length > 50 ? "[link to " + h.replace(/^www\./, "") + "]" : u).replace(/[^\S\n]+/g, " ").replace(/ ?\n ?/g, "\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 60000);
  Core.fileSize = b => b >= 1e6 ? (b / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(b / 1e3)) + " KB";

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

  // Senders from most emails to fewest, each with its place (n) and the emails so far (sum). Starts from an empty point.
  Core.pareto = function (list) {
    let sum = 0;
    return [{ n: 0, sum: 0 }].concat(Core.rank(list, "count").map((g, i) => Object.assign({}, g, { n: i + 1, sum: sum += g.count })));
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
  // The next piece of a long text to read out, from letter number at, ending at a sentence or a word. next is 0 at the end.
  Core.piece = function (text, at, max) {
    const t = String(text || "").slice(at); if (t.length <= max) return { text: t.trim(), next: 0 };
    const head = t.slice(0, max), stop = [...head.matchAll(/[.!?](?=\s)|\n/g)].map(m => m.index + 1).filter(i => i > max / 2).pop(), cut = stop || head.lastIndexOf(" ") + 1 || max;
    return { text: head.slice(0, cut).trim(), next: at + cut };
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
  // For the folder tree, which covers all your email: the bands above, with more at the top, where the megabytes are.
  Core.WIDE = Core.BANDS.slice(0, -1).concat([[15e5, 22e5], [3e6, 42e5], [6e6, 78e5], [1e7, 125e5], [16e6, 2e7]]);
  // Folders inside folders, as Gmail shows them: "Money/2027" goes inside "Money" if there is one. lists: folder id -> its emails.
  // Each folder's figures include the folders inside it, and an email in several folders is counted once in the totals above them.
  Core.folderTree = function (all, folders, lists, size) {
    const node = (id, name, own) => ({ id, name, own, kids: [] }), here = new Set(all), got = id => (lists.get(id) || []).filter(x => here.has(x));
    const root = node("*", "All email", all), by = new Map(), filed = new Set();
    const L = folders.map(f => { const n = node(f.id, f.name, got(f.id)); n.path = f.name; n.own.forEach(x => filed.add(x)); by.set(f.name, n); return n; });
    L.forEach(n => {
      let up = null; const p = n.path.split("/"); for (let i = p.length - 1; i > 0 && !up; i--) { up = by.get(p.slice(0, i).join("/")); if (up === n) up = null; if (up) n.name = p.slice(i).join("/"); }
      (up || root).kids.push(n);
    });
    const rest = all.filter(x => !filed.has(x)); if (rest.length) root.kids.push(node("-", "Archived, not in a folder", rest));
    (function add(n) { const s = new Set(n.own); n.kids.forEach(k => add(k).forEach(x => s.add(x))); n.count = s.size; n.size = 0; s.forEach(x => { n.size += size(x); }); return s; })(root);
    return root;
  };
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
  // One line a day for each folder worked on. box is the folder's Gmail ID; lines without one are for all mail.
  Core.dayRow = function (days, key, box) {
    box = box || "ALL"; let r = days.find(x => x.day === key && (x.box || "ALL") === box);
    if (!r) { days.push(r = { day: key, binned: 0, kept: 0 }); if (box !== "ALL") r.box = box; days.sort((a, b) => a.day < b.day ? -1 : 1); if (days.length > 1000) days.shift(); }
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
    hold: { name: "Hold, no processing", about: "Off the list and never binned. Nothing needs doing.", said: "is on hold.", away: true },
    blocked: { name: "Blocked", about: "Their emails are binned each time the app opens.", said: "is blocked.", button: true }   // set from an opened email, after a yes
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
    ["more", /^(more|read more|tell me more|say more|more please|keep reading|read it|read it out|read this|read the email|details|more details)$/],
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
    ["browse", /^(browse|browse emails|browse my emails|open browse)$/],
    ["history", /^(history|show history|my history)$/],
    ["progress", /^(progress|my progress|show progress|how am i doing|how am i going)$/],
    ["rank:unread", /^(rank|sort)( them)? by (most )?unread$/],
    ["rank:never", /^(rank|sort)( them)? by least opened$/],
    ["rank:newest", /^(rank|sort)( them)? by (newest|latest|most recent)$/],
    ["rank:oldest", /^(rank|sort)( them)? by (oldest|longest)$/],
    ["rank:name", /^(rank|sort)( them)? by (name|alphabet|sender)$/],
    ["filter:flag", /^(only|just|filter|show)( by)? (flagged|flags|grey list|grey listed)$/],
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

  // ---------- sync between devices ----------
  // One file: { v, skip: { entry: { on, t } }, marks: { address: { mark, name, day, t } }, report: { v, t }, parts: { device: {...} } }.
  // For lists the newest change to each entry wins. Counts and deletions are kept per device, and only that device
  // changes its own part, so nothing is ever counted twice.
  const isObj = x => !!x && typeof x === "object" && !Array.isArray(x), nat = x => typeof x === "number" && isFinite(x) ? x : 0;
  const str = (x, n) => typeof x === "string" ? x.slice(0, n) : "", isDay = x => /^\d{4}-\d\d-\d\d$/.test(x), isId = x => typeof x === "string" && /^[0-9a-zA-Z]{1,40}$/.test(x);
  const sorted = (o, f) => { const out = {}; for (const k of Object.keys(isObj(o) ? o : {}).sort()) { const v = f(o[k], k); if (v) out[k] = v; } return out; };
  const isAddr = a => Core.parseFrom(a).addr === a;
  const isBox = x => typeof x === "string" && /^[\w-]{1,100}$/.test(x) && x !== "ALL";
  function cleanPart(p) {
    if (!isObj(p)) return null; const list = x => Array.isArray(x) ? x : [], opt = (o, x, keys) => { keys.forEach(k => { if (typeof x[k] === "number" && isFinite(x[k])) o[k] = x[k]; }); return o; };
    const o = { t: nat(p.t), backAt: nat(p.backAt),
      days: list(p.days).filter(x => isObj(x) && isDay(x.day)).slice(-1000).map(x => { const y = opt({ day: x.day, binned: nat(x.binned), kept: nat(x.kept) }, x, ["active", "total", "unread", "senders", "size", "t"]); if (isBox(x.box)) y.box = x.box; return y; }),
      lots: list(p.lots).filter(l => isObj(l) && nat(l.at)).slice(-5000).map(l => { const y = opt({ at: l.at, who: str(l.who, 80), n: nat(l.n), single: !!l.single }, l, ["back"]); if (l.filter) y.filter = str(l.filter, 200); return y; }),
      rest: list(p.rest).filter(x => Array.isArray(x) && nat(x[0]) && isId(x[1])).map(x => [x[0], x[1]]),
      undo: list(p.undo).filter(u => isObj(u) && nat(u.lot) && isDay(u.day)).map(u => { const y = { lot: u.lot, day: u.day, ids: list(u.ids).filter(isId) }; if (isAddr(u.a)) y.a = u.a; if (isBox(u.box)) y.box = u.box; return y; }) };
    const from = s => isObj(s) && isDay(s.day) ? opt({ day: s.day, total: nat(s.total), unread: nat(s.unread) }, s, ["senders", "size"]) : null, st = from(p.start); if (st) o.start = st;
    if (isObj(p.starts)) { const all = sorted(p.starts, (x, k) => isBox(k) && from(x)); if (Object.keys(all).length) o.starts = all; }
    return o;
  }
  Core.cleanDoc = d => isObj(d) && d.v === 1 ? { v: 1,
    skip: sorted(d.skip, (x, k) => isObj(x) && Core.cleanSkip(k) === k && { on: !!x.on, t: nat(x.t) }),
    phrases: sorted(d.phrases, (x, k) => isObj(x) && Core.cleanPhrase(k) === k && { on: !!x.on, t: nat(x.t) }),
    grey: sorted(d.grey, (x, k) => isObj(x) && Core.cleanPhrase(k) === k && { on: !!x.on, t: nat(x.t) }),
    marks: sorted(d.marks, (x, k) => isObj(x) && isAddr(k) && { mark: Core.MARKS[x.mark] ? x.mark : "", name: str(x.name, 80), day: str(x.day, 10), t: nat(x.t) }),
    report: isObj(d.report) ? { v: isAddr(d.report.v) ? d.report.v : "", t: nat(d.report.t) } : { v: "", t: 0 },
    parts: sorted(d.parts, (x, k) => /^[0-9a-f]{8}$/.test(k) && cleanPart(x)) } : null;
  Core.mergeDoc = function (a, b) {
    const newest = (x, y) => { const o = Object.assign({}, x); for (const k in y) if (!o[k] || y[k].t > o[k].t || (y[k].t === o[k].t && JSON.stringify(y[k]) > JSON.stringify(o[k]))) o[k] = y[k]; return sorted(o, v => v); };
    const m = { v: 1, skip: newest(a.skip, b.skip), phrases: newest(a.phrases, b.phrases), grey: newest(a.grey, b.grey), marks: newest(a.marks, b.marks), report: b.report.t > a.report.t ? b.report : a.report, parts: newest(a.parts, b.parts) };
    const T = Object.keys(m.marks).filter(k => m.marks[k].mark === "target").sort((x, y) => m.marks[y].t - m.marks[x].t);   // still only one current target
    T.slice(1).forEach(k => { m.marks[k] = Object.assign({}, m.marks[k], { mark: "" }); });
    return m;
  };
  // Every device's progress added together, for showing.
  Core.together = function (parts, box) {   // box: the folder to show progress for; the lots binned are always everything
    box = box || "ALL"; const days = new Map(), lots = new Map(), out = { days: [], lots: [] };
    parts.forEach(p => {
      p.days.filter(x => (x.box || "ALL") === box).forEach(x => {
        let o = days.get(x.day); if (!o) days.set(x.day, o = { day: x.day, binned: 0, kept: 0, active: 0, t: -1 });
        o.binned += x.binned || 0; o.kept += x.kept || 0; o.active += x.active || 0;
        if (x.total != null && (x.t || 0) > o.t) { o.t = x.t || 0; ["total", "unread", "senders", "size"].forEach(k => { if (x[k] != null) o[k] = x[k]; }); }   // what's left: whichever device looked last
      });
      p.lots.forEach(l => lots.set(l.at, Object.assign({}, l)));
      const st = box === "ALL" ? p.start : (p.starts || {})[box]; if (st && (!out.start || st.day < out.start.day || (st.day === out.start.day && st.total > out.start.total))) out.start = st;
    });
    parts.forEach(p => (p.rest || []).forEach(([at]) => { const l = lots.get(at); if (l) { l.n = Math.max(0, l.n - 1); l.back = (l.back || 0) + 1; } }));
    out.days = [...days.values()].sort((a, b) => a.day < b.day ? -1 : 1); out.days.forEach(o => { o.binned = Math.max(0, o.binned); });
    out.lots = [...lots.values()].sort((a, b) => a.at - b.at); return out;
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
