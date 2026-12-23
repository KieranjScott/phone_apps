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
eq(C.filterQuery({ unread: true, age: "1y", type: "promotions", text: 'sale) OR (from:mum' }), "is:unread older_than:1y category:promotions (sale OR from:mum)");
eq(C.filterQuery({ age: "zz" }), "");
const g = [{ name: "B", addr: "b", count: 5, unread: 1, newest: 9 }, { name: "A", addr: "a", count: 2, unread: 2, newest: 0 }];
eq(["count", "unread", "never", "newest", "oldest", "name"].map(r => C.rank(g, r)[0].name), ["B", "A", "A", "A", "B", "A"]);
eq(C.cleanPreview("View this email in your browser &#847; &zwnj; Don&#39;t miss out https://x.y/z now"), "Don't miss out now");
const cmd = { "Bin it.": "bin", "been": "bin", "bin them all": "binAll", "Bin all": "binAll", "delete everything": "binAll", "bin them": "binAll", "don't bin it": "", "I put it in the bin": "", "next": "next", "Keep": "next", "yes": "yes", "yes please": "yes", "no": "no", "don't": "no", "undo that": "undo", "sort by unread": "rank:unread", "rank by number of emails": "rank:count", "older than a year": "filter:1y", "only unread": "filter:unread", "clear filter": "filter:off", "no filter": "filter:off", "never touch this sender": "never", "go back": "back", "next please": "next", "": "" };
for (const [k, v] of Object.entries(cmd)) eq([k, C.command(k)], [k, v]);
(async () => {   // pacing: 1,000 reads of 20 units can't beat 6,000 units a minute
  let t = 0; const take = C.pacer(90, 900, () => t, async ms => { t += ms; });
  for (let i = 0; i < 1000; i++) await take(20);
  const used = 20000 / (t / 60000); if (used > 6000) throw new Error("too fast " + used);
  console.log("core tests pass; pace " + Math.round(used) + " units a minute");
})();
