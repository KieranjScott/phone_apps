// Android Gmail cleaner: the Browse screen. Filter by sender, domain, words, dates and attachments, rank either way
// round, scroll through what matches, tick emails, and read one as plain text. It shares the page's index and rules:
// never-touch senders and protected subjects aren't in the index at all, and binning goes through the page's own checks.
(function () {
  "use strict";
  const C = window.GmailCore;

  // An email that only comes as a web page, turned into plain text. The page it's read into is never shown: nothing in it
  // runs and no picture or address in it is loaded.
  const BLOCK = /^(P|DIV|TR|TABLE|LI|UL|OL|H[1-6]|SECTION|ARTICLE|HEADER|FOOTER|BLOCKQUOTE|PRE|HR|CENTER)$/;
  function htmlText(html) {
    const d = new DOMParser().parseFromString(html, "text/html"); let out = "";
    d.querySelectorAll('script,style,head,title,template,noscript,[hidden],[style*="display:none" i],[style*="display: none" i]').forEach(e => e.remove());
    (function walk(n) {
      for (const c of n.childNodes) {
        if (c.nodeType === 3) out += c.data.replace(/\s+/g, " ");
        else if (c.nodeType === 1) { const b = BLOCK.test(c.tagName); if (b || c.tagName === "BR") out += "\n"; walk(c); if (b) out += "\n"; else if (c.tagName === "TD") out += " "; }
      }
    })(d.body);
    return out;
  }

  // The unsubscribe link written in the email itself, usually in the small print at the end. Nothing is opened here.
  function bodyLink(html, text) {
    const WORD = /unsubscribe|opt[\s-]?out|stop (receiving|getting) (these|our|this)/i; let best = "", near = "";
    if (html) new DOMParser().parseFromString(html, "text/html").querySelectorAll("a[href]").forEach(a => {
      const u = C.webLink(a.getAttribute("href")); if (!u) return;
      if (WORD.test(a.textContent)) best = u;
      else { const t = a.parentNode.textContent; if (t.length < 400 && WORD.test(t) && /^\W*(click |tap )?(here|this link|link)\W*$/i.test(a.textContent.trim())) near = u; }
    });
    if (best || near) return best || near;
    const L = String(text || "").split(/\r?\n/);
    for (let i = L.length - 1; i >= 0; i--) if (WORD.test(L[i])) { const m = /https?:\/\/[^\s<>"')\]]+/i.exec(L[i].slice(L[i].search(WORD))) || /https?:\/\/[^\s<>"')\]]+/i.exec(L[i]) || /^\s*[<(]?(https?:\/\/[^\s<>"')\]]+)/i.exec(L[i + 1] || ""); if (m) return C.webLink((m[1] || m[0]).replace(/[.,;]+$/, "")); }
    return "";
  }

  // Every web link in an email, to check against Google's list. Nothing is opened.
  function allLinks(html, text) {
    const L = new Set(), add = u => { const w = C.webLink(u); if (w) L.add(w); };
    if (html) new DOMParser().parseFromString(html, "text/html").querySelectorAll("a[href], area[href], form[action]").forEach(e => add(e.getAttribute("href") || e.getAttribute("action")));
    (String(text || "").match(/https?:\/\/[^\s<>"')\]]+/gi) || []).forEach(u => add(u.replace(/[.,;]+$/, ""))); return [...L];
  }
  window.GmailLinksIn = allLinks;
  window.GmailBrowse = function (P) {   // P: what the page shares, see index.html
    const { $, mk, num, cfg, S } = P, ROW = 84, el = $("browse"), view = $("bView"), inner = $("bRows");
    const blank = () => ({ senders: [], domains: [], words: "", where: "", match: "", from: "", to: "", att: "", unread: "", risky: "" });
    let f = blank(), hits = null, hitKey = "", att = null, attFor = null, rows = [], picked = new Set(), cur = "", step = 0, look = 0, asking = false, working = false, lastUndo = null, locked = false, direct = false, wide = false, extra = new Set(), order = null, texts = new Map(), box = null, loading = "", bad = "";
    const by = () => C.SORTS[cfg.browseBy] ? cfg.browseBy : "date", rev = () => !!cfg.browseRev;
    const domain = a => a.split("@")[1] || "";

    // ---------- working out the list ----------
    const fits = id => {
      const a = S.owner.get(id); if (a !== undefined && P.off(a)) return false;
      if (P.hidden(id)) return false;
      if (hits && !hits.has(id)) return false;
      if (f.risky && !P.riskOf(id)) return false;
      if (f.unread && S.unread.has(id) !== (f.unread === "yes")) return false;
      if (f.att && att && att.has(id) !== (f.att !== "no")) return false;
      if (f.senders.length || f.domains.length) { if (a === undefined) return false; return f.senders.some(s => s.includes("@") ? a === s : (a + " " + (S.names.get(a) || "")).toLowerCase().includes(s)) || f.domains.some(d => C.isSkipped(a, [d])); }
      return true;
    };
    function rebuild(stay) {
      const top = view.scrollTop, mine = new Set(S.ids); let L = S.ids.filter(fits);
      if (wide && order) { const seen = new Set(order); L = L.filter(id => !seen.has(id)).concat(order.filter(id => mine.has(id) ? fits(id) : extra.has(id) && !P.hidden(id))); }
      rows = C.sortEmails(L, by(), rev(), { owner: S.owner, names: S.names, size: P.sizeOf, subject: id => (S.meta.get(id) || {}).subject });
      if (wide && cfg.hereFirst !== false) rows = rows.filter(id => !extra.has(id)).concat(rows.filter(id => extra.has(id)));   // the folder being worked on first
      const now = new Set(rows); picked = new Set([...picked].filter(x => now.has(x)));
      inner.style.height = rows.length * ROW + "px"; view.scrollTop = stay ? top : 0; paint();
    }
    async function apply(stay) {   // words, dates and kinds of attachment are looked up by Gmail; the rest is worked out here
      const me = ++step, q = C.browseQuery(f), k = q + "|" + P.base(); bad = ""; asking = false; head();
      try {
        if (attFor !== S.mail && f.att) { loading = "Asking Gmail…"; head(); await attached(); if (me !== step) return; }
        if (!q) { hits = null; hitKey = ""; }
        else if (k !== hitKey || Date.now() - look > 3e5) { loading = "Asking Gmail…"; head(); const r = new Set(await S.mail.list(P.base() + " " + q, true, () => me === step)); if (me !== step) return; hits = r; hitKey = k; look = Date.now(); }
        if (wide && P.hasFolders() && P.folderId() !== "ALL") {   // the same filters, asked of every folder
          loading = "Looking in all folders…"; head(); const L = await S.mail.list(P.base() + " " + C.everywhereQuery(f), true, () => me === step, true); if (me !== step) return; await P.folders().catch(() => {}); if (me !== step) return;
          const mine = new Set(S.ids), one = f.senders.length === 1 && !f.domains.length && f.senders[0].includes("@") ? f.senders[0] : ""; order = L; extra = new Set(L.filter(id => !mine.has(id)));
          extra.forEach(id => { const m = S.meta.get(id); if (m && (!m.boxes || m.boxes.includes(P.folderId()))) S.meta.delete(id); if (one && !S.owner.has(id)) S.owner.set(id, one); });
        } else { order = null; extra = new Set(); }
        if (by() === "subject") {   // Gmail can't rank by subject, so each one has to be fetched first
          const need = S.ids.filter(fits).concat([...extra]).filter(id => !S.meta.has(id));
          if (need.length > 500) { cfg.browseBy = "date"; cfg.browseRev = false; bad = "Ranking by subject means fetching every subject. Filter down to about 500 emails first."; }
          else for (let i = 0; i < need.length; i += 20) { loading = "Getting subjects, " + num(need.length - i) + " to go…"; head(); await P.need(need.slice(i, i + 20)); if (me !== step) return; }
        }
      } catch (e) { if (me !== step) return; if (fail(e)) return; }
      loading = ""; rebuild(stay);
    }
    function fail(e) { if (e && e.signIn) { el.close(); P.problem(e); return true; } bad = (e && e.message) || "Something went wrong."; loading = ""; head(); return false; }
    async function attached() { const m = S.mail; const s = new Set(await m.list(P.base() + " has:attachment", true)); if (m === S.mail) { att = s; attFor = m; } }

    // ---------- drawing ----------
    function chips() {
      const L = [], add = (t, undo) => L.push([t, undo]);
      f.senders.forEach(s => add("Sender: " + (s.includes("@") ? S.names.get(s) || s : "“" + s + "”"), () => { f.senders = f.senders.filter(x => x !== s); }));
      f.domains.forEach(s => add("Domain: " + s, () => { f.domains = f.domains.filter(x => x !== s); }));
      if (f.risky) add("Dangerous links", () => { f.risky = ""; });
      if (f.words.trim()) add((f.where ? "Words in subject: " : "Words: ") + f.words.trim() + (f.match === "any" ? " (any)" : ""), () => { f.words = ""; });
      if (f.from) add("From " + C.shortDay(f.from), () => { f.from = ""; }); if (f.to) add("To " + C.shortDay(f.to), () => { f.to = ""; });
      if (f.att) add((/^(yes|no)$/.test(f.att) ? "" : "Attachment: ") + C.FILES[f.att].name, () => { f.att = ""; }); if (f.unread) add(f.unread === "yes" ? "Unread" : "Read", () => { f.unread = ""; });
      return L;
    }
    function head() {
      const only = f.senders.length === 1 && f.senders[0].includes("@") ? f.senders[0] : ""; $("bName").textContent = only ? "" : "Browse emails"; if (only) $("bName").append(mk("span", "pre", "Emails from "), S.names.get(only) || only);
      const can = P.hasFolders() && P.folderId() !== "ALL"; const fl = P.flagTotal(); $("bWide").hidden = !can && !fl; $("bEvery").hidden = !can; $("bFlags").hidden = !fl; $("bFlags").textContent = "⚑ Flagged " + (cfg.hideFlagged ? "hidden" : "shown"); $("bFlags").setAttribute("aria-pressed", String(!cfg.hideFlagged)); $("bFlags").setAttribute("aria-label", (cfg.hideFlagged ? "Show" : "Hide") + " flagged emails"); $("bEvery").setAttribute("aria-pressed", String(wide)); $("bFirst").hidden = !wide; $("bFirst").textContent = P.folderName() + " first"; $("bFirst").setAttribute("aria-pressed", String(cfg.hereFirst !== false));
      const L = chips(), n = rows.length, open = !$("bPanel").hidden;
      $("bFilter").textContent = "Filters" + (L.length ? " (" + L.length + ")" : "") + (open ? " ▴" : " ▾"); $("bFilter").setAttribute("aria-expanded", String(open));
      $("bSort").value = by(); $("bDir").textContent = "⇅ " + C.SORTS[by()][rev() ? 2 : 1]; $("bDir").setAttribute("aria-label", "Reverse the order. Now: " + C.SORTS[by()][rev() ? 2 : 1]);
      const known = S.ids.reduce((k, id) => k + (S.owner.has(id) ? 1 : 0), 0), part = known < S.ids.length && (f.senders.length || f.domains.length || by() === "sender" || by() === "domain" || by() === "count");
      $("bCount").textContent = bad || loading || (L.length ? num(n - rows.filter(id => extra.has(id)).length) + " of " : "") + C.plural(S.ids.length, "email") + (P.folderName() ? " in " + P.folderName() : "") + (wide && order ? ", plus " + num(extra.size) + " in other folders" : "") + (part ? " · only " + Math.floor(known / S.ids.length * 100) + "% sorted by sender so far" : "");
      $("bCount").classList.toggle("warn", !!bad); $("bShow").textContent = loading || "Show " + C.plural(n, "email");
      const c = $("bChips"); c.textContent = ""; c.hidden = !L.length; if (L.length) c.append(mk("span", "muted", "Filters:"));
      L.forEach(([t, undo]) => { const b = mk("button", "chip", t + "  ✕"); b.setAttribute("aria-label", "Remove filter " + t); b.onclick = () => { undo(); fill(); apply(); }; c.append(b); });
      if (L.length > 1) { const b = mk("button", "link", "Clear all"); b.style.margin = "0"; b.onclick = clear; c.append(b); }
      bar();
    }
    function bar() {   // what's ticked, and what can be done with it
      const n = picked.size, all = rows.filter(free), b = $("bBar"); $("bAll").checked = n > 0 && all.length > 0 && all.every(x => picked.has(x)); $("bAll").indeterminate = n > 0 && !$("bAll").checked; $("bAll").disabled = !all.length || working;
      $("bPicked").textContent = n ? num(n) + " selected" + (P.sized() ? " · " + C.mb([...picked].reduce((t, id) => t + P.sizeOf(id), 0)) : "") : "Select all";
      $("bBin").hidden = !n || asking; $("bBin").disabled = working; $("bNone").hidden = !n || asking; b.hidden = asking; $("bAsk").hidden = !asking; $("bUndo").hidden = !!n || !lastUndo; $("bUndo").disabled = working;
    }
    // "Select all" leaves grey-listed emails and parked or held senders; a flagged email can still be ticked by itself.
    const parked = id => { const a = S.owner.get(id); return a !== undefined && P.held(a); }, heldId = id => extra.has(id) || parked(id), free = id => !heldId(id) && !P.isFlag(id) && !P.isFiled(id);
    const tagged = list => P.tags(list).map(x => { const e = mk("span", "tag", x.name); e.style.background = x.colour; return e; });
    let want = 0;
    function paint() {
      head(); if (!el.open) return;
      const h = view.clientHeight, from = Math.max(0, Math.floor(view.scrollTop / ROW) - 4), to = Math.min(rows.length, Math.ceil((view.scrollTop + h) / ROW) + 4), focus = document.activeElement && inner.contains(document.activeElement) ? [document.activeElement.dataset.id, document.activeElement.className] : null;
      inner.textContent = ""; $("bEmpty").hidden = !!rows.length || !!loading; $("bEmpty").textContent = S.ids.length ? "Nothing matches these filters." : "No emails yet. Let the first scan count them.";
      rows.slice(from, to).forEach((id, i) => {
        const m = S.meta.get(id), r = mk("div", "bRow" + (id === cur ? " now" : "") + (S.unread.has(id) || (extra.has(id) && m && m.boxes && m.boxes.includes("UNREAD")) ? " new" : "")), l = mk("label", "bTick"), c = mk("input"), b = mk("button", "bOpen"), a = S.owner.get(id);
        r.style.top = (from + i) * ROW + "px"; c.type = "checkbox"; c.checked = picked.has(id); c.disabled = heldId(id) || working; c.dataset.id = id; c.setAttribute("aria-label", "Select " + (m ? m.subject : "email")); c.onchange = () => { c.checked ? picked.add(id) : picked.delete(id); asking = false; if (id === cur) $("bpTick").checked = c.checked; bar(); }; l.append(c);
        const t = mk("span", "bL1"); t.append(mk("b", "", (m && m.name) || (a !== undefined && S.names.get(a)) || a || "…"), mk("span", "s", m ? C.when(m.date) : ""));
        const s = mk("span", "bL2"); if (P.isFlag(id)) s.append(mk("span", "badge flag", "⚑")); if (P.riskOf(id)) s.append(mk("span", "badge flag", "⚠ Dangerous link")); if (parked(id)) s.append(mk("span", "badge", C.MARKS[P.markOf(a)].name)); s.append(m ? (P.isFlag(id) ? P.marked(m.subject) : m.subject) : "…");
        const p = mk("span", "bL3"); if (m && P.hasFolders() && (wide || P.isFiled(id))) p.append(...tagged(m.boxes || [P.folderId()])); p.append((att && att.has(id) ? "📎 " : "") + (P.sizeOf(id) && by() === "size" ? C.mb(P.sizeOf(id)) + " · " : "") + (m ? m.preview : ""));
        b.append(t, s, p); b.dataset.id = id; b.onclick = () => read(id); r.append(l, b); inner.append(r);
      });
      if (focus && focus[0]) { const x = [...inner.querySelectorAll("[data-id]")].find(e => e.dataset.id === focus[0] && e.className === focus[1]); if (x) x.focus({ preventScroll: true }); }
      clearTimeout(want); want = setTimeout(() => fetchRows(from, to), 160);   // once the scrolling settles, not for every row flown past
    }
    const asked = new Set();
    async function fetchRows(from, to) {
      const list = rows.slice(from, to + 6).filter(id => !S.meta.has(id) && !asked.has(id)); if (!list.length || !el.open) return; list.forEach(x => asked.add(x));
      try { await P.need(list); const s = new Set(S.ids); if (list.some(id => !extra.has(id) && (!s.has(id) || !fits(id)))) rebuild(true); else if (el.open) paint(); } catch (e) { fail(e); } finally { list.forEach(x => asked.delete(x)); }
    }

    // ---------- filters ----------
    function people() { const m = new Map(); S.ids.forEach(id => { const a = S.owner.get(id); if (a && !P.off(a)) m.set(a, (m.get(a) || 0) + 1); }); return m; }
    let typing = "";   // suggestions show only under the box in use, so the other filters stay in reach
    function suggest(kind) {   // known senders or domains that fit what's typed, most emails first
      const inp = $(kind === "senders" ? "bSender" : "bDomain"), out = $(kind === "senders" ? "bSenderList" : "bDomainList"), t = inp.value.trim().toLowerCase().replace(kind === "domains" ? /^@/ : /^$/, ""), m = new Map(); out.textContent = ""; if (typing !== kind) return;
      people().forEach((n, a) => { const k = kind === "senders" ? a : domain(a); if (k) m.set(k, (m.get(k) || 0) + n); });
      [...m].filter(([k]) => !f[kind].includes(k) && (!t || (k + " " + (kind === "senders" ? S.names.get(k) || "" : "")).toLowerCase().includes(t))).sort((a, b) => b[1] - a[1]).slice(0, t ? 8 : 5).forEach(([k, n]) => {
        const b = mk("button", "bSug"), g = mk("span", "g"); g.append(mk("b", "", kind === "senders" ? S.names.get(k) || k : k)); if (kind === "senders") g.append(mk("span", "s", k)); b.append(g, mk("span", "", num(n))); b.onclick = () => add(kind, k); out.append(b);
      });
      if (t && kind === "senders" && !t.includes("@")) { const b = mk("button", "bSug"); b.append(mk("span", "g", "Every sender with “" + t + "” in the name or address")); b.onclick = () => add(kind, t); out.prepend(b); }
    }
    function add(kind, v) {
      v = v.trim().toLowerCase(); if (kind === "domains") { v = C.cleanSkip(v); if (v.includes("@")) v = domain(v); }
      if (!v) { bad = "Type a domain like trademe.co.nz."; head(); return; }
      if (!f[kind].includes(v)) f[kind].push(v); $(kind === "senders" ? "bSender" : "bDomain").value = ""; typing = ""; document.activeElement.blur(); fill(); apply();
    }
    function fill() {   // show the filters as they stand
      suggest("senders"); suggest("domains");
      [["bWords", "words"], ["bWhere", "where"], ["bMatch", "match"], ["bFrom", "from"], ["bTo", "to"], ["bAtt", "att"], ["bUnread", "unread"]].forEach(([i, k]) => { if ($(i).value !== f[k]) $(i).value = f[k]; });
    }
    function clear() { f = blank(); $("bSender").value = $("bDomain").value = ""; fill(); apply(); }
    function panel(on) { $("bPanel").hidden = !on; typing = ""; if (on) fill(); head(); }

    // ---------- reading one email ----------
    async function read(id, keep) {
      shown = null; if (!keep) tellDone = "";
      cur = id; el.classList.add("reading"); const i = rows.indexOf(id), m = S.meta.get(id), body = $("bpBody"); paint();
      $("bpPrev").disabled = i <= 0; $("bpNext").disabled = i < 0 || i >= rows.length - 1; $("bpTick").checked = picked.has(id); $("bpTick").disabled = heldId(id); $("bpPos").textContent = i < 0 ? "" : num(i + 1) + " of " + num(rows.length);
      header(id, m); sure = ""; all1 = false; sheet(false); leave(id, m, null); lower(id, m);
      body.textContent = m ? m.preview : ""; $("bpNote").textContent = "Getting the email…"; $("bpMail").scrollTop = 0; $("bpWeb").href = "https://mail.google.com/mail/#all/" + id;
      try {
        if (!m) { await P.need([id]); if (cur !== id) return; if (!S.meta.has(id) || !(extra.has(id) || fits(id))) { shut(); return rebuild(true); } return read(id, keep); }
        let t = texts.get(id); if (!t) { const r = await S.mail.full(id, m.addr); if (!r) { if (cur === id) $("bpNote").textContent = "This email is no longer in Gmail."; return; } const w = bodyLink(r.html, r.text), u = r.unsub || {}; const RANK = { good: 0, unsure: 1, bad: 2 }; const chk = r.check || { sender: "unknown", signed: [] }; t = { where: await P.whereIs(r.boxes), boxes: r.boxes || [], check: chk, links: allLinks(r.html, r.text), unsub: [w, u.web !== w && u.web, u.mail].filter(Boolean).map(x => { const k = C.checkLink(x, m.addr, chk); if (x === u.web && r.signedLink && k.level === "unsure" && chk.sender === "real") Object.assign(k, { level: "good", why: "Google confirms the email is from " + C.owner(domain(m.addr)) + ", and the link was signed as part of it." }); return Object.assign({ u: x, one: x === r.one && chk.sender === "real" }, k); }).sort((a, b) => RANK[a.level] - RANK[b.level] || b.one - a.one), files: r.files, to: r.to, cc: r.cc, reply: r.reply, text: C.tidyBody(r.text || htmlText(r.html)) }; texts.set(id, t); if (texts.size > 30) texts.delete(texts.keys().next().value); }
        if (cur !== id) return; body.textContent = t.text || m.preview || "(No text in this email.)"; $("bpNote").textContent = t.text ? "" : "This email has no text, only pictures. This is Gmail's own preview.";
        header(id, m, t); shown = [id, m, t]; leave(id, m, t); lower(id, m); checks(id, m, t);
      } catch (e) { if (cur === id && !fail(e)) $("bpNote").textContent = "Couldn't get the whole email. " + e.message; }
    }
    function why(id, m) {   // why it's flagged, in words. The matching words are highlighted in the subject
      const w = $("bpWhy"), risk = m && P.riskOf(id); w.textContent = ""; w.hidden = !m || !(P.isFlag(id) || risk); if (w.hidden) return;
      if (P.isFlag(id)) { const f = C.phraseSpots(m.subject, cfg.grey).found, p = mk("p"); p.append(mk("b", "", "⚑ Flagged. ")); if (f.length) { p.append("The subject has "); f.forEach((x, i) => p.append(i ? (i === f.length - 1 ? " and " : ", ") : "", mk("mark", "", x))); p.append(", from your grey list."); } else p.append("Gmail matched the subject to a phrase on your grey list."); w.append(p); }
      if (risk) { const p = mk("p"); p.append(mk("b", "", "⚠ Dangerous link. "), "Google lists " + risk.site + " as suspected of " + risk.what + "."); w.append(p); }
    }
    function header(id, m, t) {   // who, when and what, one labelled line each. To, Cc and attachments arrive with the whole email
      const h = $("bpInfo"), who = $("bpFrom"); h.textContent = who.textContent = ""; why(id, m); if (!m) return;   // who it's from stays put while the rest scrolls
      who.append(mk("b", "", m.name || m.addr || "Unknown sender"), mk("span", "", m.addr || "No address given"), (() => { const e = mk("span", "", "Folder: "); if (t && P.hasFolders()) e.append(...tagged(t.boxes)); else e.append(t ? t.where : "…"); return e; })());
      const line = (k, v) => { if (!v) return; const d = mk("dd"); d.append(v); h.append(mk("dt", "", k), d); };
      if (t) { line("To", t.to); line("Cc", t.cc); if (t.reply && C.parseFrom(t.reply).addr !== m.addr) line("Reply to", t.reply); }
      line("Date", m.date ? new Date(m.date).toLocaleString("en-NZ", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : ""); { const b = mk("b"); b.append(P.isFlag(id) ? P.marked(m.subject) : m.subject); line("Subject", b); } line("Status", S.unread.has(id) || (extra.has(id) && t && t.boxes.includes("UNREAD")) ? "Unread" : "Read"); if (P.sizeOf(id)) line("Size", C.fileSize(P.sizeOf(id)));
      if (t && t.files.length) { const g = mk("span"); t.files.forEach(x => g.append(mk("span", "bFile", "📎 " + x.name + (x.size ? " · " + C.fileSize(x.size) : "")))); line("Attached", g); }
    }
    // Unsubscribe, bin, report or block: the checks, a suggestion, then you choose. Nothing happens until it's tapped.
    // The choices stay out of the way behind one button, which keeps its place while the email scrolls.
    function sheet(on) { $("bpSheet").hidden = !on; $("bpGo").textContent = on ? "✕ Close" : "Process ▴"; $("bpGo").setAttribute("aria-expanded", String(on)); if (on) $("bpSheet").scrollTop = 0; }
    $("bpGo").onclick = () => { sure = ""; if (shown) leave(...shown); sheet($("bpSheet").hidden); };
    let shown = null, tellDone = "";   // the email whose choices are ready, and what was just binned
    function lower(id, m) {   // the buttons along the bottom
      const n = m ? P.theirs(m.addr).length : 0, no = !m || working || heldId(id); $("bpBin1").disabled = no; $("bpMove").hidden = !P.hasFolders(); $("bpMove").disabled = !m || working || !shown || extra.has(id); $("bpBinAll").disabled = no || !shown || !m.addr; $("bpBinAll").textContent = "Bin all" + (n ? " " + num(n) : "");
      const d = $("bpDone"); d.hidden = !tellDone; d.textContent = tellDone; if (tellDone && lastUndo) { const b = mk("button", "link", "Undo"); b.id = "bpUndo"; b.onclick = undoOne; d.append(b); }
    }
    $("bpBinAll").onclick = () => { if (!shown || working) return; sure = "bin"; all1 = true; leave(...shown); sheet(true); };
    $("bpBin1").onclick = async () => {   // straight away, then on to the next one. Undo is right there
      const id = cur, i = rows.indexOf(id), m = S.meta.get(id); if (!id || !m || working) return; working = true; lower(id, m); let r = null, e = null;
      try { r = await P.act("bin", m.addr, id, true); } catch (x) { e = x; } working = false;
      if (e) { if (!fail(e)) { tellDone = e.message; lastUndo = null; lower(id, m); } return; }
      lastUndo = r.undo; back1 = id; picked.delete(id); rebuild(true); tellDone = "Binned: " + m.subject.slice(0, 40) + "."; const next = rows[Math.min(Math.max(i, 0), rows.length - 1)];
      if (cur !== id) { bar(); return; } if (next) read(next, true); else { direct = false; shut(); $("bCount").textContent = "Binned 1. " + $("bCount").textContent; }
    };
    $("bpMove").onclick = () => {
      if (!shown || working) return; const [id, m, t] = shown; sheet(false);
      P.pickFolder(async to => {   // moved, then on to the next one, with the same Undo
        if (working) return; working = true; const i = rows.indexOf(id); lower(id, m); let u = null, e = null; try { u = await P.moveOne(id, to, t.boxes); } catch (x) { e = x; } working = false;
        if (e) { if (!fail(e)) { tellDone = e.message; lastUndo = null; lower(id, m); } return; }
        texts.delete(id); lastUndo = u; back1 = id; picked.delete(id); extra.delete(id); if (order) order = order.filter(x => x !== id); rebuild(true); tellDone = "Moved to " + to.name + "."; const next = rows.includes(id) ? id : rows[Math.min(Math.max(i, 0), rows.length - 1)];
        if (cur !== id) { bar(); return; } if (next) read(next, true); else { direct = false; shut(); $("bCount").textContent = tellDone + " " + $("bCount").textContent; }
      });
    };
    let back1 = "", all1 = false;
    async function undoOne() {
      if (working || !lastUndo) return; working = true; const u = lastUndo; let n = 0;
      try { n = await P.undo(u); lastUndo = null; texts.delete(back1); } catch (e) { working = false; fail(e); return; } working = false; tellDone = n ? "Brought back." : ""; rebuild(true); if (rows.includes(back1)) read(back1, true); else lower(cur, S.meta.get(cur));
    }
    let sure = "";   // the choice waiting for a yes
    function leave(id, m, t) {
      const h = $("bpUnsub"); h.textContent = ""; $("bpGo").hidden = !m || !m.addr; if ($("bpGo").hidden) return; if (!t) { h.append(mk("p", "muted", "Checking how to unsubscribe…")); return; }
      const a = m.addr, x = t.info || {}, L = t.unsub, top = L[0] || null, mail = u => u.startsWith("mailto:"), site = u => new URL(u).hostname.replace(/^www\./, ""), asked = (cfg.asked || {})[a] || 0;
      const adv = C.advise({ chk: t.check, link: top, hist: x.hist, threat: x.threat, made: x.made, twin: x.twin, asked, date: m.date, now: Date.now() }), all = P.theirs(a), risky = !!x.threat || (top && top.level === "bad") || t.check.sender === "fake";
      if (x.hist && adv.act) { const v = mk("p", "chk " + (adv.act === "unsub" ? "good" : "bad")); v.append(mk("b", "", "Suggestion: " + adv.title), " " + adv.why); h.append(v); }
      const ul = mk("ul", "checks"), row = (s, w) => { const li = mk("li", s); li.append(mk("span", "i", { good: "✓", bad: "⚠", unsure: "?", "": "·" }[s]), mk("span", "", w)); ul.append(li); };
      if (top) row(top.level, top.why); else row("", "No unsubscribe link in this email.");
      const sites = new Set(t.links.map(u => new URL(u).hostname)).size;
      x.threat ? row("bad", "Google lists " + x.threat.site + " as suspected of " + x.threat.what + ". It's linked in this email, or is the sender's own site.") : x.threat === "" ? row("good", "Not on Google's list of dangerous sites: the sender" + (sites ? " and " + C.plural(sites, "linked site") : "") + ".") : row("", x.lookup ? "Google's list of dangerous sites " + x.lookup + "." : P.siteKey() ? "Checking Google's list of dangerous sites…" : "Google's list of dangerous sites isn't set up. See Settings.");
      if (P.ageOn()) { const own = C.owner(domain(a)); if (x.made) { const g = C.ageSay(x.made, Date.now()); row(g.level, own + " " + g.why); } else row("", x.made === 0 ? "Couldn't find out how old " + own + " is." : "Checking how old " + own + " is…"); }
      row("", x.hist ? C.plural(x.hist.n, "email") + " from this address here" + (x.hist.first ? ", the oldest from " + new Date(x.hist.first).toLocaleDateString("en-NZ", { month: "long", year: "numeric" }) : "") + "." : "Looking up your history with them…");
      if (asked) row("", "You asked them to stop on " + new Date(asked).toLocaleDateString("en-NZ", { day: "numeric", month: "short", year: "numeric" }) + ".");
      const note = w => h.append(mk("p", "muted", w)), main = k => "btn" + (adv.act === k && x.hist ? " main" : "");
      const mark = () => { if (S.mail && !S.mail.demo) { cfg.asked = Object.assign({}, cfg.asked, { [a]: Date.now() }); P.saveCfg(); } };
      const link = (u, cls, words) => { const e = mk("a", cls, words); e.href = u; if (!mail(u)) { e.target = "_blank"; e.rel = "noopener noreferrer"; } e.addEventListener("click", mark); return e; };
      if (sure) {
        const one = adv.only && !all1, n = one ? 1 : all.length, who = one ? "this email" : (n === 1 ? "the 1 email" : "all " + num(n) + " emails") + " from " + (S.names.get(a) || a);
        h.append(mk("p", "ask", sure === "spam" ? "Move " + who + " to Gmail's Spam?" : sure === "block" ? "Block them? This bins " + who + " now, and " + (P.canFilter() ? "Gmail bins new ones as they arrive, even with this app closed." : "any new ones each time you open this app.") : "Bin " + who + "?"));
        const r = mk("div", "row"), y = mk("button", "btn main", "Yes"), no = mk("button", "btn", "No"); y.id = "bpYes"; no.id = "bpNo"; y.disabled = no.disabled = working; no.onclick = () => { sure = ""; if (all1) { all1 = false; sheet(false); } leave(id, m, t); }; y.onclick = () => act(sure, id, m, t, one); r.append(y, no); h.append(r); if (t.said) note(t.said); return;
      }
      if (top) {
        const words = risky ? "Unsubscribe anyway" : "Unsubscribe";
        if (top.one && !risky) { const b = mk("button", main("unsub"), t.sent ? "✓ Request sent" : words); b.id = "bpOne"; b.disabled = !!t.sent || t.sending; b.onclick = () => tap(id, m, t, top, mark); h.append(b); note(t.said || "One tap: sends the request to " + site(top.u) + " and no page opens. Only for senders you know."); }
        else { h.append(link(top.u, main("unsub"), words)); note(mail(top.u) ? "Opens your mail app with the request filled in. Tap Send there." : "Opens " + site(top.u) + " in a new tab. Never type a password there."); }
      }
      if (extra.has(id)) note("This one is kept in " + (t.where || "another folder") + ", so it can't be binned from here. To work on that folder, change folder in Settings.");
      else if (P.held(a)) note("This sender is parked or on hold, so their emails can't be binned.");
      else {
        const r = mk("div", "row"), b = (k, w) => { const e = mk("button", main(k), w); e.dataset.act = k; e.onclick = () => { sure = k; all1 = false; t.said = ""; leave(id, m, t); }; r.append(e); };
        b("bin", adv.only ? "Bin this one" : all.length < 2 ? "Bin" : "Bin all " + num(all.length)); b("spam", "Report spam"); if (!adv.only && P.markOf(a) !== "blocked") b("block", "Block"); h.append(r);
      }
      h.append(ul); if (top) { if (top.one && !risky) h.append(link(top.u, "alt", "Or open their page, " + site(top.u))); L.slice(1).forEach(y => h.append(link(y.u, "alt", (mail(y.u) ? "Or unsubscribe by email" : "Or try the other link, " + site(y.u)) + { good: "", unsure: " (not sure about it)", bad: " (be careful)" }[y.level]))); }
    }
    async function tap(id, m, t, x, mark) {
      const show = () => { if (cur === id) leave(id, m, t); }; t.sending = true; t.said = "Sending…"; show();
      const ok = await P.oneTap(x.u); t.sending = false; t.sent = ok; if (ok) mark();
      t.said = ok ? "Sent. Senders don't confirm it to the app, so watch whether their emails stop over the next few days. You can bin the ones you have now." : "Couldn't reach them. Try the link to their page below."; show();
    }
    async function act(k, id, m, t, only) {
      if (working) return; working = true; t.said = "Working…"; leave(id, m, t); let r = null, e = null;
      try { r = await P.act(k, m.addr, id, only); } catch (x) { e = x; }
      working = false; sure = ""; t.said = ""; if (e) { if (fail(e)) return; leave(id, m, t); $("bpNote").textContent = e.message; return; }
      lastUndo = r.undo; picked = new Set(); bad = ""; loading = ""; direct = false; shut(); rebuild(true);
      $("bCount").textContent = (k === "spam" ? "Reported " + num(r.n) + " as spam. " : k === "block" ? "Blocked" + (r.rule ? " in Gmail too" : "") + ", and binned " + num(r.n) + ". " + (r.note ? r.note + " " : "") : "Binned " + num(r.n) + ". ") + $("bCount").textContent;
    }
    async function checks(id, m, t) {   // your history with the sender, and Google's list. Each shows as it arrives
      const x = t.info = t.info || {}, show = () => { if (cur === id && !sure) leave(id, m, t); };
      if (!x.hist) P.history(m.addr).then(h => { x.twin = C.twin(m.addr, S.names, P.counts()); x.hist = h; show(); }, () => { x.hist = { n: P.theirs(m.addr).length, first: 0 }; show(); });
      const web = t.links.concat(t.unsub.map(y => y.u).filter(u => !u.startsWith("mailto:"))), key = P.siteKey();
      if (P.ageOn() && x.made === undefined) P.siteAge(C.owner(domain(m.addr))).then(n => { x.made = n; show(); });
      if (key && x.threat === undefined) try { const was = x.threat = await P.badSite(key, ["https://" + domain(m.addr) + "/"].concat(web)); P.setRisk(id, was); if (cur === id) why(id, m); show(); } catch (e) { x.lookup = e.message; show(); }
    }
    function shut() { if (direct) { direct = false; el.close(); } cur = ""; el.classList.remove("reading"); paint(); }
    function move(d) { const i = rows.indexOf(cur) + d; if (i < 0 || i >= rows.length) return; const y = i * ROW; if (view.clientHeight && (y < view.scrollTop || y + ROW > view.scrollTop + view.clientHeight)) view.scrollTop = y - view.clientHeight / 2 + ROW / 2; read(rows[i]); }

    // ---------- binning what's ticked ----------
    function ask() {
      const L = [...picked], who = new Set(L.map(id => S.owner.get(id))); asking = true;
      $("bAskText").textContent = "Bin " + C.plural(L.length, "email") + (who.size > 1 ? " from " + C.plural(who.size, "sender") : "") + "?"; bar();
    }
    async function bin() {
      if (working) return; const L = [...picked], at = rows.indexOf(cur), gone = new Set(L); working = true; asking = false; loading = "Binning…"; paint();
      try { const r = await P.bin(L, C.browseLabel(f, S.names)); lastUndo = r.undo; picked = new Set(); bad = ""; loading = "";
        const next = gone.has(cur) ? rows.slice(at).find(x => !gone.has(x)) || "" : cur; working = false; rebuild(true); if (next !== cur) next ? read(next) : shut();
        $("bCount").textContent = "Binned " + num(r.n) + (r.n < L.length ? ". " + num(L.length - r.n) + " protected, so left alone" : "") + ". " + $("bCount").textContent;
      } catch (e) { working = false; if (!fail(e)) { rebuild(true); } } finally { working = false; loading = ""; bar(); }
    }
    async function undo() {
      if (working || !lastUndo) return; working = true; loading = "Bringing them back…"; head();
      try { const n = await P.undo(lastUndo); lastUndo = null; loading = ""; working = false; rebuild(true); $("bCount").textContent = "Brought back " + C.plural(n, "email") + ". " + $("bCount").textContent; } catch (e) { working = false; fail(e); } finally { working = false; loading = ""; bar(); }
    }

    // ---------- buttons ----------
    Object.entries(C.SORTS).forEach(([k, v]) => $("bSort").add(new Option(v[0], k))); $("bAtt").add(new Option("Any", "")); Object.entries(C.FILES).forEach(([k, v]) => $("bAtt").add(new Option(v.name, k)));
    $("bSort").onchange = e => { cfg.browseBy = e.target.value; cfg.browseRev = false; P.saveCfg(); apply(); }; $("bDir").onclick = () => { cfg.browseRev = !rev(); P.saveCfg(); rebuild(); };
    $("bFilter").onclick = () => panel($("bPanel").hidden); $("bShow").onclick = () => panel(false); $("bClear").onclick = clear;
    $("bFlags").onclick = () => { P.flagsShown(!!cfg.hideFlagged); rebuild(true); };
    $("bEvery").onclick = () => { wide = !wide; apply(); }; $("bFirst").onclick = () => { cfg.hereFirst = cfg.hereFirst === false; P.saveCfg(); rebuild(); };
    let typeT = 0; $("bWords").oninput = e => { f.words = e.target.value; clearTimeout(typeT); typeT = setTimeout(apply, 700); }; $("bWords").onkeydown = e => { if (e.key === "Enter") { clearTimeout(typeT); panel(false); apply(); } };
    ["bWords", "bFrom", "bTo"].forEach(i => { $(i).onfocus = () => { typing = ""; suggest("senders"); suggest("domains"); }; });
    [["bWhere", "where"], ["bMatch", "match"], ["bFrom", "from"], ["bTo", "to"], ["bAtt", "att"], ["bUnread", "unread"]].forEach(([i, k]) => { $(i).onchange = e => { f[k] = e.target.value; apply(); }; });
    [["bSender", "senders"], ["bDomain", "domains"]].forEach(([i, k]) => { $(i).onfocus = () => { typing = k; suggest("senders"); suggest("domains"); }; $(i).oninput = () => suggest(k); $(i).onkeydown = e => { if (e.key === "Enter" && e.target.value.trim()) add(k, e.target.value); }; });
    let raf = 0; view.onscroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }; addEventListener("resize", () => { if (el.open) paint(); });
    $("bAll").onchange = e => { asking = false; if (e.target.checked) { rows.filter(free).forEach(x => picked.add(x)); const left = rows.length - rows.filter(free).length; if (left) { bad = "Left out " + C.plural(left, "flagged, parked or held email") + "."; } } else { picked = new Set(); bad = ""; } $("bpTick").checked = picked.has(cur); paint(); };
    $("bNone").onclick = () => { picked = new Set(); bad = ""; $("bpTick").checked = false; paint(); }; $("bBin").onclick = ask; $("bYes").onclick = bin; $("bNo").onclick = () => { asking = false; bar(); }; $("bUndo").onclick = undo;
    $("bpBack").onclick = shut; $("bpPrev").onclick = () => move(-1); $("bpNext").onclick = () => move(1); $("bpTick").onchange = e => { e.target.checked ? picked.add(cur) : picked.delete(cur); asking = false; paint(); };
    el.addEventListener("cancel", e => { if (el.classList.contains("reading")) { e.preventDefault(); if ($("bpSheet").hidden) shut(); else sheet(false); } else if (!$("bPanel").hidden) { e.preventDefault(); panel(false); } });   // the phone's back button closes one layer at a time
    el.addEventListener("close", () => { clearTimeout(want); step++; loading = ""; P.closed(); });
    el.addEventListener("keydown", e => { if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== "checkbox") return; if (cur && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); move(e.key === "ArrowDown" ? 1 : -1); } });

    let tickT = 0;
    return {
      show(o) {   // o: { sender, id } when it's opened from one sender's emails, or from one of the emails itself
        if (box !== S.mail) { box = S.mail; f = blank(); hits = null; hitKey = ""; att = null; attFor = null; picked = new Set(); lastUndo = null; texts = new Map(); }
        if (o && o.sender) { f = blank(); f.senders = [o.sender]; locked = true; } else if (o && o.risky) { f = blank(); f.risky = "yes"; locked = true; } else if (locked || (o && o.id)) { f = blank(); locked = false; }
        wide = !!(o && o.all); extra = new Set(); order = null; if (P.hasFolders()) P.folders().then(() => { if (el.open) paint(); }, () => {}); direct = !!(o && o.id); cur = ""; bad = ""; el.classList.remove("reading"); $("bPanel").hidden = true; if (!el.open) el.showModal(); fill(); const go = apply(); if (direct) go.then(() => { if (el.open && direct) read(o.id); });
        if (attFor !== S.mail) attached().then(() => { if (el.open) paint(); }).catch(fail);
      },
      tick() { if (el.open && !tickT && !working) tickT = setTimeout(() => { tickT = 0; if (el.open && !working && !loading) rebuild(true); }, 1200); }   // the scan is still filling in senders
    };
  };
})();
