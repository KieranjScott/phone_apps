// node android_gmail_cleaner/tests/test_core.js
const C = require("../core.js"), eq = require("assert").deepStrictEqual;
eq(C.parseFrom('"Trade Me" <No-Reply@TradeMe.co.nz>'), { name: "Trade Me", addr: "no-reply@trademe.co.nz" });
eq(C.parseFrom("a@b.nz"), { name: "a@b.nz", addr: "a@b.nz" });
eq(C.parseFrom("=?utf-8?B?S8SBa8WN?= <k@b.nz>").name, "Kākō");
eq(C.parseFrom("x <bad addr) from:me>").addr, "");
eq(C.cleanSkip(" @BNZ.co.nz "), "bnz.co.nz"); eq(C.cleanSkip("bank"), ""); eq(C.cleanSkip("a b@c.nz"), ""); eq(C.cleanSkip("Mum@x.nz"), "mum@x.nz");
const L = ["bnz.co.nz", "mum@x.nz"];
eq(["a@bnz.co.nz", "a@mail.bnz.co.nz", "mum@x.nz", "a@notbnz.co.nz", "dad@x.nz"].map(a => C.isSkipped(a, L)), [true, true, true, false, false]);
eq(C.baseQuery(L), "-from:me -in:chats -in:drafts -from:bnz.co.nz -from:mum@x.nz");
eq([C.cleanPhrase(' "Tax-Return" '), C.cleanPhrase("!"), C.cleanPhrase('a" OR from:x')], ["tax return", "", "a or from x"]); eq(["Your TAX return: 2026", "Taxi return", "tax returns"].map(t => C.hasPhrase(t, ["tax return"])), [true, false, false]);
eq(C.baseQuery([], ["tax return"]), '-from:me -in:chats -in:drafts -subject:"tax return"'); eq(C.phraseQuery(["a b", "cd"]), '{subject:"a b" subject:"cd"}');
eq(C.filterQuery({ unread: true, age: "1y", type: "promotions", text: 'sale) OR (from:mum' }), "is:unread older_than:1y category:promotions (sale OR from:mum)");
eq(C.filterQuery({ age: "zz" }), ""); eq(C.filterQuery({ flag: true, unread: true }, ["tax"]), '{subject:"tax"} is:unread');
const g = [{ name: "B", addr: "b", count: 5, unread: 1, newest: 9 }, { name: "A", addr: "a", count: 2, unread: 2, newest: 0 }];
eq(["count", "unread", "never", "newest", "oldest", "name"].map(r => C.rank(g, r)[0].name), ["B", "A", "A", "A", "B", "A"]);
eq(C.cleanPreview("View this email in your browser &#847; &zwnj; Don&#39;t miss out https://x.y/z now"), "Don't miss out now");
const cmd = { "Bin it.": "bin", "been": "bin", "bin them all": "binAll", "Bin all": "binAll", "delete everything": "binAll", "bin them": "binAll", "don't bin it": "", "I put it in the bin": "", "next": "next", "Keep": "next", "yes": "yes", "yes please": "yes", "no": "no", "don't": "no", "undo that": "undo", "sort by unread": "rank:unread", "rank by number of emails": "rank:count", "older than a year": "filter:1y", "only unread": "filter:unread", "only flagged": "filter:flag", "clear filter": "filter:off", "no filter": "filter:off", "never touch this sender": "never", "go back": "back", "next please": "next", "park it": "mark:laptop", "save for the laptop": "mark:laptop", "hold": "mark:hold", "no processing required": "mark:hold", "partially processed": "mark:part", "current target": "mark:target", "clear mark": "mark:none", "clear filter": "filter:off", "how am I doing": "progress", "history": "history", "rank by size": "rank:size", "rank by percentage": "rank:size", "": "" };
Object.assign(cmd, { "more": "more", "read it out": "more", "tell me more": "more", "read them": "open", "no more": "" });
{ const p = C.piece("One two. Three four. Five six seven.", 0, 22); eq(p, { text: "One two. Three four.", next: 20 }); eq(C.piece("One two. Three four. Five six seven.", 20, 22), { text: "Five six seven.", next: 0 }); eq(C.piece("x".repeat(30), 0, 10).next, 10); }
{ const t = C.folderTree(["1", "2", "3", "4", "5"], [{ id: "INBOX", name: "Inbox" }, { id: "a", name: "Money" }, { id: "b", name: "Money/2027" }, { id: "c", name: "Money/2027/Tax" }, { id: "d", name: "Gone/Old" }], new Map([["INBOX", ["1", "2"]], ["a", ["2"]], ["b", ["2", "3"]], ["c", ["4", "binned"]], ["d", []]]), () => 10);
  const f = n => [n.name, n.count, n.size, n.kids.map(f)]; eq(f(t), ["All email", 5, 50, [["Inbox", 2, 20, []], ["Money", 3, 30, [["2027", 3, 30, [["Tax", 1, 10, []]]]]], ["Gone/Old", 0, 0, []], ["Archived, not in a folder", 1, 10, []]]]); }
for (const [k, v] of Object.entries(cmd)) eq([k, C.command(k)], [k, v]);
eq([C.mb(25e7), C.mb(2.34e6), C.mb(12e8), C.pct(8, 100), C.pct(12, 100), C.pct(0, 0)], ["250 MB", "2.3 MB", "1.2 GB", "8.0%", "12%", "under 0.1%"]);
eq(C.mailto("a@b.nz", "Hi & bye", ["x=1"]), "mailto:a@b.nz?subject=Hi%20%26%20bye&body=x%3D1%0D%0A"); eq(C.mailto("a@b.nz", "s", Array(999).fill("long line here")).length < 6200, true);
const lots = [], T = new Date(2026, 11, 24, 12).getTime(); const l1 = C.addLot(lots, T, "A", 30); C.addLot(lots, T, "B", 1, true); const l2 = C.addLot(lots, T + 9, "B", 1, true); eq(lots.map(l => [l.who, l.n]), [["A", 30], ["B", 2]]); C.undoLot(lots, l2, 1); C.undoLot(lots, l1, 30); eq(lots.map(l => [l.who, l.n, l.back]), [["A", 0, 30], ["B", 1, 1]]); C.addLot(lots, T + 20, "B", 1, true, "unread"); eq(lots.length, 3);
eq([C.mins(0), C.mins(20), C.mins(1500), C.mins(3900)], ["0m", "under 1m", "25m", "1h 5m"]);
const D = []; C.dayRow(D, "2026-12-25").binned = 4; C.dayRow(D, "2026-12-24"); eq(D.map(x => [x.day, x.binned]), [["2026-12-24", 0], ["2026-12-25", 4]]);
eq(C.csv([["=1+1", "a,b", -5]]), "\ufeff'=1+1,\"a,b\",-5\r\n");
eq(C.pareto([{ addr: "a", count: 2 }, { addr: "b", count: 7 }, { addr: "c", count: 1 }]).map(p => [p.n, p.sum]), [[0, 0], [1, 7], [2, 9], [3, 10]]);
{ // sync: two devices end up the same whichever way round they merge
  const part = (t, o) => Object.assign({ t, days: [], lots: [], undo: [], rest: [] }, o), doc = o => C.cleanDoc(Object.assign({ v: 1, skip: {}, phrases: {}, grey: { "tax": { on: true, t: 1 } }, marks: {}, report: {}, parts: {} }, o));
  const a = doc({ skip: { "bnz.co.nz": { on: true, t: 5 }, "x.nz": { on: true, t: 1 } }, marks: { "a@b.nz": { mark: "target", t: 3 } }, parts: { aaaaaaaa: part(9, { start: { day: "2026-12-24", total: 100, unread: 5 }, days: [{ day: "2026-12-24", binned: 30, kept: 1, total: 70, unread: 4, t: 5, active: 60 }], lots: [{ at: 7, who: "A", n: 30 }] }) } });
  const b = doc({ skip: { "x.nz": { on: false, t: 2 }, "bad entry": { on: true, t: 9 } }, marks: { "c@d.nz": { mark: "target", t: 4 } }, parts: { aaaaaaaa: part(2, {}), bbbbbbbb: part(3, { days: [{ day: "2026-12-24", binned: -2, kept: 0, total: 72, unread: 4, t: 8, active: 30 }], rest: [[7, "i1"], [7, "i2"]] }) } });
  const m = C.mergeDoc(a, b); eq(JSON.stringify(m), JSON.stringify(C.mergeDoc(b, a))); eq(JSON.stringify(C.mergeDoc(m, a)), JSON.stringify(m)); eq(C.cleanDoc(JSON.parse(JSON.stringify(m))), m);
  eq(m.skip, { "bnz.co.nz": { on: true, t: 5 }, "x.nz": { on: false, t: 2 } }); eq([m.marks["a@b.nz"].mark, m.marks["c@d.nz"].mark], ["", "target"]);
  const v = C.together(Object.values(m.parts)); eq([v.start.total, v.days[0].binned, v.days[0].total, v.days[0].active, v.lots[0].n, v.lots[0].back], [100, 28, 72, 90, 28, 2]); eq(C.cleanDoc({ v: 2 }), null);
}
{ // browsing
  const B = o => Object.assign({ senders: [], domains: [], words: "", where: "", match: "", from: "", to: "", att: "", unread: "" }, o);
  eq(C.browseQuery(B({ words: 'invoice “power bill” -reminder from:mum OR {x} -' })), '"invoice" "power bill" "from mum" "OR" "x" -"reminder"');
  eq(C.browseQuery(B({ words: "a1 b2", where: "subject", match: "any" })), '{subject:"a1" subject:"b2"}');
  const Q = cols => C.everywhereQuery(Object.assign(B({}), { cols })), St = (...a) => ({ set: new Set(a) }), Nt = (...a) => ({ not: true, set: new Set(a) });
  eq([Q({ sender: St("a@x.nz", "b@x.nz"), read: St("unread") }), Q({ sender: Nt("a@x.nz"), file: St("zip", "") }), Q({ sender: St("", "a@x.nz") }), Q({ date: St("2025-03") })], ["{from:a@x.nz from:b@x.nz} is:unread", "-from:a@x.nz {{filename:zip filename:rar filename:7z} -has:attachment}", "", "(after:" + (new Date(2025, 2, 1) / 1000 - 1) + " before:" + new Date(2025, 3, 1) / 1000 + ")"]);
  eq([C.colHas(St("a"), "b"), C.colHas(Nt("a"), "b"), C.colHas(undefined, "z"), C.dateHas(St("2025"), "2025-03"), C.dateHas(Nt("2025"), "2025-03"), C.dateHas(St("2025-03"), "2025-04")], [false, true, true, true, false, false]);
  eq(C.browseLabel(Object.assign(B({}), { words: "bill", cols: { sender: Nt("a@x.nz"), subject: St(""), date: St("2025-03", "2024") } }), new Map([["a@x.nz", "Ann"]])), "sender: not Ann, subject: (Blanks), date: March 2025, 2024, containing bill");
  const day = new Date(2026, 11, 24) / 1000; eq(C.browseQuery(B({ from: "2026-12-24", to: "2026-12-24" })), "after:" + (day - 1) + " before:" + new Date(2026, 11, 25) / 1000);
  const own = new Map([["1", "z@a.nz"], ["2", "b@b.nz"], ["3", "z@a.nz"]]), X = { owner: own, names: new Map([["z@a.nz", "Zed"], ["b@b.nz", "bee"]]), size: i => ({ 1: 5, 2: 9, 3: 5 })[i] || 0, subject: i => ({ 1: "Re: Beta", 2: "alpha 10", 3: "Alpha 9" })[i] }, I = ["1", "2", "3", "4"], S = (by, r) => C.sortEmails(I, by, r, X).join("");
  eq([S("date"), S("date", true), S("sender"), S("sender", true), S("domain"), S("size"), S("size", true), S("count"), S("count", true), S("subject"), S("subject", true)], ["1234", "4321", "2134", "1324", "1324", "2134", "1324", "1324", "2134", "3214", "1234"]);
  const t = (q, subj) => C.matches(q, (k, v) => k === "subject" ? subj.includes(v) : k === "" ? subj.includes(v) : false); eq([t('{subject:"a" subject:"b"} -in:chats', "b"), t('"a" "b"', "b"), t('-"c" (a b)', "a b"), t("", "x")], [true, false, true, true]);
  const b64 = (x, e) => Buffer.from(x, e).toString("base64url"), r = C.readBody({ mimeType: "multipart/mixed", parts: [{ mimeType: "multipart/alternative", parts: [{ mimeType: "text/plain", headers: [{ name: "Content-Type", value: 'text/plain; charset="iso-8859-1"' }], body: { data: b64("Caf\u00e9 and a good long line of ordinary words here", "latin1") } }, { mimeType: "text/html", body: { data: b64("<p>K\u0101k\u014d</p>") } }] }, { filename: "a.pdf", mimeType: "application/pdf", body: { size: 9 } }, { filename: "logo.png", headers: [{ name: "Content-ID", value: "<1>" }, { name: "Content-Disposition", value: "inline" }], body: {} }] });
  eq([r.text.trim().slice(0, 4), r.html.trim(), r.files], ["Caf\u00e9", "<p>K\u0101k\u014d</p>", [{ name: "a.pdf", size: 9 }]]); eq(C.readBody(null), { text: "", html: "", files: [], to: "", cc: "", reply: "" });
  const au = (v, a) => C.senderCheck({ headers: [{ name: "Authentication-Results", value: v }, { name: "Authentication-Results", value: "mx.google.com; dmarc=pass header.from=" + a.split("@")[1] }] }, a), lv = (l, a, v) => C.checkLink(l, a, au(v, a)).level;
  const ok = "mx.google.com;\r\n dkim=pass header.i=@shop.co.nz header.s=s1;\r\n dkim=pass header.i=@mta.esp.com; spf=pass (google.com: x; y) smtp.mailfrom=b@esp.com; dmarc=pass (p=REJECT) header.from=shop.co.nz", me = "news@e.shop.co.nz";
  eq(["https://www.shop.co.nz/u", "https://click.esp.com/u", "https://x.list-manage.com/u", "mailto:u@shop.co.nz?subject=x", "http://shop.co.nz/u", "https://other.co.nz/u", "https://shop.co.nz.evil.com/u", "https://bit.ly/x", "https://1.2.3.4/u", "https://xn--shp-xna.nz/u"].map(l => lv(l, me, ok)), ["good", "good", "good", "good", "unsure", "unsure", "unsure", "bad", "bad", "bad"]);
  eq([lv("https://shop.co.nz/u", me, "mx.google.com; dmarc=fail header.from=shop.co.nz"), lv("https://shop.co.nz/u", me, "evil.com; dmarc=pass header.from=shop.co.nz"), lv("https://shop.co.nz/u", me, "mx.google.com; dkim=pass header.i=@evil.com; dmarc=pass header.from=evil.com"), C.senderCheck(null, me).sender], ["bad", "unsure", "unsure", "unknown"]);
  const D = 864e5, now = 1e4 * D, rl = { sender: "real", signed: ["x.nz"] }, ad = o => { const r = C.advise(Object.assign({ chk: rl, link: { level: "good" }, hist: { n: 9, first: 1 }, threat: "", twin: "", asked: 0, date: now, now }, o)); return r.act + (r.only ? "1" : ""); };
  eq([ad({}), ad({ hist: { n: 1, first: now - D } }), ad({ threat: "scams" }), ad({ chk: { sender: "fake", signed: [] } }), ad({ twin: "y.nz" }), ad({ link: { level: "bad" } }), ad({ asked: now - 20 * D }), ad({ asked: now - 2 * D }), ad({ link: null }), ad({ chk: { sender: "unknown", signed: [] } })], ["unsub", "bin", "spam", "bin1", "bin", "bin", "block", "unsub", "", "bin"]);
  const hd = (...h) => ({ headers: h.map(([name, value]) => ({ name, value })) }), lu = ["List-Unsubscribe", "<https://x.nz/u>"], po = ["List-Unsubscribe-Post", "List-Unsubscribe=One-Click"];
  eq([C.oneTap(hd(lu, po)), C.oneTap(hd(lu)), C.oneTap(hd(["List-Unsubscribe", "<http://x.nz/u>"], po))], ["https://x.nz/u", "", ""]);
  eq([C.signedLink(hd(["DKIM-Signature", "v=1; d=m.x.nz; h=From:\r\n List-Unsubscribe; b=1"]), rl), C.signedLink(hd(["DKIM-Signature", "v=1; d=x.nz; h=From; b=1"]), rl), C.signedLink(hd(["DKIM-Signature", "v=1; d=evil.nz; h=List-Unsubscribe"]), rl)], [true, false, false]);
  eq(C.siteNames("https://a.b.co.nz/1/2.html?p=3").sort(), ["a.b.co.nz", "b.co.nz", "co.nz"].flatMap(h => ["/1/2.html?p=3", "/1/2.html", "/", "/1/"].map(x => h + x)).sort());
  const nm = new Map([["a@tm.nz", "Trade Me"], ["b@evil.nz", "trade me"], ["c@mail.tm.nz", "Trade Me"]]), ct = new Map([["a@tm.nz", 50], ["b@evil.nz", 1], ["c@mail.tm.nz", 1]]); eq([C.twin("b@evil.nz", nm, ct), C.twin("a@tm.nz", nm, ct), C.twin("c@mail.tm.nz", nm, ct)], ["tm.nz", "", ""]);
  const bf = C.blockFilter("a@x.nz", ["tax return"]); eq(bf, { criteria: { from: "a@x.nz", negatedQuery: '{subject:"tax return"}' }, action: { addLabelIds: ["TRASH"] } });
  eq([bf, C.blockFilter("a@x.nz", []), { criteria: { from: "a@x.nz", subject: "hi" }, action: { addLabelIds: ["TRASH"] } }, { criteria: { from: "a@x.nz" }, action: { addLabelIds: ["TRASH"], forward: "b@x.nz" } }, { criteria: { from: "a@x.nz" }, action: { addLabelIds: ["STARRED"] } }, { criteria: { from: "a@x.nz OR b@x.nz" }, action: { addLabelIds: ["TRASH"] } }].map(C.blockedBy), ["a@x.nz", "a@x.nz", "", "", "", ""]);
  eq([ad({ made: now - 20 * D }), ad({ made: now - 900 * D }), C.ageSay(now - 20 * D, now).level, C.ageSay(now - 200 * D, now).why, C.ageSay(Date.UTC(2003, 5), Date.UTC(2026, 1)).why], ["bin", "unsub", "bad", "is 6 months old.", "has been around since 2003."]);
  const H = [...Array(32).keys()], one = (t, ...at) => [10, 36 + 2 + at.length, 10, 32, ...H, 18, 2 + at.length, 8, t, ...at], rd = a => C.readHashes(new Uint8Array(a)).map(x => [x.hash.length, x.details]);
  eq([rd([]), rd([18, 3, 8, 172, 2]), rd([...one(2), ...one(1, 16, 1), 18, 3, 8, 172, 2]), rd(one(3, 18, 1, 2))], [[], [], [[32, [{ type: 2, attrs: 0 }]], [32, [{ type: 1, attrs: 1 }]]], [[32, [{ type: 3, attrs: 1 }]]]]);
  for (const b of [one(2).slice(0, -1), [123, 34], [10, 3, 10, 1, 5], [10]]) { let threw = false; try { rd(b); } catch (e) { threw = true; } eq(threw, true); }
  eq(C.phraseSpots("Re: Your TAX-return, and tax return 2", ["tax return", "nope"]), { found: ["tax return"], parts: [["Re: Your ", false], ["TAX-return", true], [", and ", false], ["tax return", true], [" 2", false]] }); eq(C.phraseSpots("Taxi returns", ["tax return"]), { found: [], parts: [["Taxi returns", false]] });
  const un = v => C.unsubHeader({ headers: [{ name: "List-Unsubscribe", value: v }] });
  eq(un("<mailto:u@x.nz?subject=stop%20me&bcc=evil@x.nz>, <https://x.nz/u?a=1>"), { web: "https://x.nz/u?a=1", mail: "mailto:u@x.nz?subject=stop%20me" });
  eq(un("<javascript:alert(1)>, <data:text/html,x>, <mailto:a@x.nz,b@x.nz>, <https://bank.nz@evil.nz/>"), { web: "", mail: "" }); eq(C.unsubHeader(null), { web: "", mail: "" });
  eq(C.tidyBody("a\r\n\r\n\r\n\r\nb \u200b https://www.shop.nz/" + "x".repeat(60) + " https://b.nz/1"), "a\n\nb [link to shop.nz] https://b.nz/1"); eq(C.command("Browse"), "browse"); eq(C.riskOf([["a.nz/", "malware"], ["b.nz/x", "phishing"], ["a.nz/y", "malware"]]), { what: "malware", site: "a.nz", all: [{ what: "malware", site: "a.nz" }, { what: "phishing", site: "b.nz" }] }); eq(C.riskOf([]), "");
}
(async () => {   // pacing: 1,000 reads of 20 units can't beat 6,000 units a minute
  let t = 0; const take = C.pacer(90, 900, () => t, async ms => { t += ms; });
  for (let i = 0; i < 1000; i++) await take(20);
  const used = 20000 / (t / 60000); if (used > 6000) throw new Error("too fast " + used);
  console.log("core tests pass; pace " + Math.round(used) + " units a minute");
})();
