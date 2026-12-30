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
    const blank = () => ({ cols: {}, words: "", where: "", match: "", from: "", to: "", risky: "" });
    let f = blank(), hits = null, hitKey = "", att = null, attFor = null, rows = [], picked = new Set(), cur = "", step = 0, look = 0, asking = false, working = false, lastUndo = null, locked = false, direct = false, wide = false, extra = new Set(), order = null, texts = new Map(), onlyHits = true, hit = new Set(), box = null, loading = "", bad = "";
    const by = () => C.SORTS[cfg.browseBy] ? cfg.browseBy : "date", rev = () => !!cfg.browseRev;
    const domain = a => a.split("@")[1] || "";

    // ---------- working out the list ----------
    const listable = id => { const a = S.owner.get(id); return !(a !== undefined && P.off(a)) && (!!f.risky || !P.hidden(id)); };   // the "to look at" list shows every dangerous one, hidden flags or not
    const filtering = () => Object.keys(f.cols).length > 0 || !!hits || !!f.risky, shows = id => onlyHits || !filtering() ? fits(id) : listable(id);
    const sole = () => { const c = f.cols.sender; return c && !c.not && c.set.size === 1 ? [...c.set][0] : ""; };
    const fits = (id, but) => {   // but: leave this column's own filter out, to see what its list should offer
      if (!listable(id)) return false; const a = S.owner.get(id), c = f.cols, on = n => n !== but && c[n];
      if (hits && !hits.has(id)) return false;
      if (f.risky && !P.riskOf(id)) return false;
      if (on("read") && !C.colHas(c.read, S.unread.has(id) ? "unread" : "read")) return false;
      if (on("file") && !fileKeys(id).some(k => C.colHas(c.file, k))) return false;
      if (on("date") && !C.dateHas(c.date, dateKey(id))) return false;
      if (on("subject")) { const m = S.meta.get(id); if (m ? !C.colHas(c.subject, subjectKey(m)) : !c.subject.not) return false; }
      if (on("sender") && (a === undefined || !C.colHas(c.sender, a))) return false; if (on("domain") && (a === undefined || !C.colHas(c.domain, domain(a)))) return false;
      return true;
    };
    const subjectKey = m => m.subject === "(no subject)" ? "" : m.subject;
    // Kinds of attachment: Gmail says which emails have each.
    let kinds = null, kindsKey = ""; const fileKeys = id => { if (!kinds || !kinds.any.has(id)) return [""]; const L = Object.keys(C.FILES).filter(k => kinds[k].has(id)); return L.length ? L : ["other"]; };
    async function getKinds() { const k = P.base() + "|" + P.folderId(), m = S.mail; if (kinds && kindsKey === k && kinds.of === m && Date.now() - kinds.at < 3e5) return; const names = Object.keys(C.FILES), L = await Promise.all(["has:attachment"].concat(names.map(C.fileQuery)).map(q => m.list(P.base() + " " + q, true))); if (m !== S.mail) return; const o = { any: new Set(L[0]), of: m, at: Date.now() }; names.forEach((n, i) => { o[n] = new Set(L[i + 1]); }); kinds = o; kindsKey = k; }
    // Dates: the list is newest first, so finding where each year (or month) starts gives every email's date without fetching them.
    let when = null; const monthNow = () => new Date().toLocaleDateString("en-CA").slice(0, 7), ofDate = t => new Date(t).toLocaleDateString("en-CA").slice(0, 7);
    const dateKey = id => { const k = when && when.get(id); if (k) return k; const m = S.meta.get(id); return m && m.date ? ofDate(m.date) : monthNow(); };
    async function edges(ids, from, to, keys) {   // ids[from..to) split among keys, newest key first
      const pos = new Map(ids.map((x, i) => [x, i])), cut = await Promise.all(keys.slice(0, -1).map(async k => { const L = await S.mail.first(P.base() + " before:" + C.dateSpan(k)[0]), x = L.find(y => pos.has(y)); return x === undefined ? to : pos.get(x); }));
      let at = from; keys.forEach((k, i) => { const z = i < cut.length ? Math.min(to, Math.max(at, cut[i])) : to; for (; at < z; at++) when.set(ids[at], k); });
    }
    async function getYears() {
      const key = P.base() + "|" + P.folderId(), ids = S.ids.slice(); if (when && when.of === S.mail && when.key === key && ids.every(id => when.has(id))) return; if (!ids.length) return;
      const last = ids[ids.length - 1]; if (!S.meta.has(last)) await P.need([last]); const m = S.meta.get(last), y1 = new Date().getFullYear(), y0 = Math.min(y1, m && m.date ? new Date(m.date).getFullYear() : y1), keys = []; for (let y = y1; y >= Math.max(y0, y1 - 40); y--) keys.push(String(y));
      const was = when && when.of === S.mail && when.key === key ? when.open : new Set(); when = new Map(); when.of = S.mail; when.key = key; when.open = new Set(); await edges(ids, 0, ids.length, keys); for (const y of was) await getMonths(y);
    }
    async function getMonths(y) { if (when.open.has(y)) return; const ids = S.ids.filter(id => when.get(id) === y), keys = []; for (let i = 12; i >= 1; i--) keys.push(y + "-" + String(i).padStart(2, "0")); if (ids.length) await edges(ids, 0, ids.length, keys); when.open.add(y); }
    function rebuild(stay) {
      if (!stay) did = "";
      const top = view.scrollTop, mine = new Set(S.ids); let L = S.ids.filter(shows);
      if (wide && order) { const seen = new Set(order); L = L.filter(id => !seen.has(id)).concat(order.filter(id => mine.has(id) ? shows(id) : extra.has(id) && other(id))); }
      rows = C.sortEmails(L, by(), rev(), { owner: S.owner, names: S.names, size: P.sizeOf, subject: id => (S.meta.get(id) || {}).subject });
      if (wide && cfg.hereFirst !== false) rows = rows.filter(id => !extra.has(id)).concat(rows.filter(id => extra.has(id)));   // the folder being worked on first
      hit = filtering() ? new Set(rows.filter(id => extra.has(id) || fits(id))) : new Set(rows);
      const now = hit; picked = new Set([...picked].filter(x => now.has(x)));
      inner.style.height = rows.length * ROW + "px"; view.scrollTop = stay ? top : 0; paint();
    }
    const other = id => { const a = S.owner.get(id), m = S.meta.get(id), c = f.cols; return !P.hidden(id) && !(a !== undefined && (!C.colHas(c.sender, a) || !C.colHas(c.domain, domain(a)))) && !(m && (!C.colHas(c.subject, subjectKey(m)) || !C.dateHas(c.date, ofDate(m.date)))); };   // emails in other folders: Gmail did most of the filtering
    async function apply(stay) {   // words, dates and kinds of attachment are looked up by Gmail; the rest is worked out here
      const me = ++step, q = C.browseQuery(f), k = q + "|" + P.base(); bad = ""; did = ""; asking = false; head();
      try {
        if (f.cols.file || f.cols.date) { loading = "Asking Gmail…"; head(); if (f.cols.file) await getKinds(); if (f.cols.date) { await getYears(); for (const k of f.cols.date.set) if (k.length > 4) await getMonths(k.slice(0, 4)); } if (me !== step) return; }
        if (!q) { hits = null; hitKey = ""; }
        else if (k !== hitKey || Date.now() - look > 3e5) { loading = "Asking Gmail…"; head(); const r = new Set(await S.mail.list(P.base() + " " + q, true, () => me === step)); if (me !== step) return; hits = r; hitKey = k; look = Date.now(); }
        if (wide && P.hasFolders() && P.folderId() !== "ALL") {   // the same filters, asked of every folder
          loading = "Looking in all folders…"; head(); const L = await S.mail.list(P.base() + " " + C.everywhereQuery(f), true, () => me === step, true); if (me !== step) return; await P.folders().catch(() => {}); if (me !== step) return;
          const mine = new Set(S.ids), one = sole(); order = L; extra = new Set(L.filter(id => !mine.has(id)));
          extra.forEach(id => { const m = S.meta.get(id); if (m && (!m.boxes || m.boxes.includes(P.folderId()))) S.meta.delete(id); if (one && !S.owner.has(id)) S.owner.set(id, one); });
        } else { order = null; extra = new Set(); }
        if (by() === "subject") {   // Gmail can't rank by subject, so each one has to be fetched first
          const need = S.ids.filter(id => shows(id)).concat([...extra]).filter(id => !S.meta.has(id));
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
      Object.keys(C.COLS).filter(n => f.cols[n]).forEach(n => add(C.COLS[n] + ": " + C.colSay(n, f.cols[n], S.names), () => { delete f.cols[n]; }));
      if (f.risky) add("Dangerous links", () => { f.risky = ""; });
      if (f.words.trim()) add((f.where ? "Words in subject: " : "Words: ") + f.words.trim() + (f.match === "any" ? " (any)" : ""), () => { f.words = ""; });
      if (f.from) add("From " + C.shortDay(f.from), () => { f.from = ""; }); if (f.to) add("To " + C.shortDay(f.to), () => { f.to = ""; });
      return L;
    }
    // What was just done stays up for 6 seconds, or until the next thing you do: a redraw in the background doesn't wipe it.
    let did = "", didT = 0;
    function tell(t) { did = t; clearTimeout(didT); didT = setTimeout(() => { did = ""; if (el.open) head(); }, 6000); head(); }
    function head() {
      const only = sole(); $("bName").textContent = only ? "" : "Browse emails"; if (only) $("bName").append(mk("span", "pre", "Emails from "), S.names.get(only) || only);
      const can = P.hasFolders() && P.folderId() !== "ALL"; const fl = P.flagTotal(); const flt = filtering(); $("bOnly").hidden = !flt; $("bOnly").setAttribute("aria-pressed", String(onlyHits)); $("bWide").hidden = !can && !fl && !flt && P.flagView() === "all"; $("bEvery").hidden = !can; P.drawFlagBtn($("bFlags")); $("bEvery").setAttribute("aria-pressed", String(wide)); $("bFirst").hidden = !wide; $("bFirst").textContent = P.folderName() + " first"; $("bFirst").setAttribute("aria-pressed", String(cfg.hereFirst !== false));
      const L = chips(), n = hit.size, open = !$("bPanel").hidden;
      $("bFilter").textContent = "Filters" + (L.length ? " (" + L.length + ")" : "") + (open ? " ▴" : " ▾"); $("bFilter").setAttribute("aria-expanded", String(open));
      $("bSort").value = by(); $("bDir").textContent = "⇅ " + C.SORTS[by()][rev() ? 2 : 1]; $("bDir").setAttribute("aria-label", "Reverse the order. Now: " + C.SORTS[by()][rev() ? 2 : 1]);
      const known = S.ids.reduce((k, id) => k + (S.owner.has(id) ? 1 : 0), 0), part = known < S.ids.length && (f.cols.sender || f.cols.domain || by() === "sender" || by() === "domain" || by() === "count");
      $("bCount").textContent = bad || loading || (did ? did + " " : "") + (L.length ? num(n - [...extra].filter(id => hit.has(id)).length) + " of " : "") + C.plural(S.ids.length, "email") + (P.folderName() ? " in " + P.folderName() : "") + (wide && order ? ", plus " + num(extra.size) + " in other folders" : "") + (part ? " · only " + Math.floor(known / S.ids.length * 100) + "% sorted by sender so far" : "");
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
    const parked = id => { const a = S.owner.get(id); return a !== undefined && P.held(a); }, heldId = id => extra.has(id) || parked(id) || P.isProt(id), free = id => hit.has(id) && !heldId(id) && !P.isFlag(id) && !P.isFiled(id);
    const tagged = list => P.tags(list).map(x => { const e = mk("span", "tag", x.name); e.style.background = x.colour; return e; });
    let want = 0;
    function paint() {
      head(); if (!el.open) return;
      const h = view.clientHeight, from = Math.max(0, Math.floor(view.scrollTop / ROW) - 4), to = Math.min(rows.length, Math.ceil((view.scrollTop + h) / ROW) + 4), focus = document.activeElement && inner.contains(document.activeElement) ? [document.activeElement.dataset.id, document.activeElement.className] : null;
      inner.textContent = ""; $("bEmpty").hidden = !!rows.length || !!loading; $("bEmpty").textContent = S.ids.length ? "Nothing matches these filters." : "No emails yet. Let the first scan count them.";
      rows.slice(from, to).forEach((id, i) => {
        const m = S.meta.get(id), r = mk("div", "bRow" + (filtering() && !onlyHits ? hit.has(id) ? " hit" : " dim" : "") + (id === cur ? " now" : "") + (S.unread.has(id) || (extra.has(id) && m && m.boxes && m.boxes.includes("UNREAD")) ? " new" : "")), l = mk("label", "bTick"), c = mk("input"), b = mk("button", "bOpen"), a = S.owner.get(id);
        r.style.top = (from + i) * ROW + "px"; c.type = "checkbox"; c.checked = picked.has(id); c.disabled = heldId(id) || working || !hit.has(id); c.dataset.id = id; c.setAttribute("aria-label", "Select " + (m ? m.subject : "email")); c.onchange = () => { c.checked ? picked.add(id) : picked.delete(id); asking = false; if (id === cur) $("bpTick").checked = c.checked; bar(); }; l.append(c);
        const t = mk("span", "bL1"); t.append(mk("b", "", (m && m.name) || (a !== undefined && S.names.get(a)) || a || "…"), mk("span", "s", m ? C.when(m.date) : ""));
        const s = mk("span", "bL2"); if (P.isFlag(id)) s.append(mk("span", "badge flag", "⚑")); if (P.isProt(id)) s.append(mk("span", "badge prot", "🛡 Protected")); if (P.riskOf(id)) s.append(mk("span", "badge flag", "⚠ Dangerous link")); if (parked(id)) s.append(mk("span", "badge", C.MARKS[P.markOf(a)].name)); s.append(m ? (P.isFlag(id) ? P.marked(m.subject) : m.subject) : "…");
        const p = mk("span", "bL3"); if (m && P.hasFolders() && (wide || (P.isFiled(id) && !P.isProt(id)))) p.append(...tagged(m.boxes || [P.folderId()])); p.append((att && att.has(id) ? "📎 " : "") + (P.sizeOf(id) && by() === "size" ? C.mb(P.sizeOf(id)) + " · " : "") + (m ? m.preview : ""));
        b.append(t, s, p); b.dataset.id = id; b.onclick = () => read(id); r.append(l, b); inner.append(r);
      });
      if (focus && focus[0]) { const x = [...inner.querySelectorAll("[data-id]")].find(e => e.dataset.id === focus[0] && e.className === focus[1]); if (x) x.focus({ preventScroll: true }); }
      clearTimeout(want); want = setTimeout(() => fetchRows(from, to), 160);   // once the scrolling settles, not for every row flown past
    }
    const asked = new Set();
    async function fetchRows(from, to) {
      const list = rows.slice(from, to + 6).filter(id => !S.meta.has(id) && !asked.has(id)); if (!list.length || !el.open) return; list.forEach(x => asked.add(x));
      try { await P.need(list); const s = new Set(S.ids); if (list.some(id => extra.has(id) ? !other(id) : !s.has(id) || !shows(id) || (filtering() && !onlyHits && hit.has(id) !== fits(id)))) rebuild(true); else if (el.open) paint(); } catch (e) { fail(e); } finally { list.forEach(x => asked.delete(x)); }
    }

    // ---------- filters ----------
    function fill() {   // show the filters as they stand
      const b = $("bCols"); b.textContent = ""; Object.keys(C.COLS).forEach(n => { const c = f.cols[n], x = mk("button", "colBtn" + (c ? " on" : "")); x.dataset.col = n; x.append(mk("b", "", C.COLS[n]), mk("span", "", c ? C.colSay(n, c, S.names) : "All"), mk("i", "", "▾")); x.onclick = () => openCol(n); b.append(x); });
      [["bWords", "words"], ["bWhere", "where"], ["bMatch", "match"], ["bFrom", "from"], ["bTo", "to"]].forEach(([i, k]) => { if ($(i).value !== f[k]) $(i).value = f[k]; });
    }
    // One column's drop-down: every value the other filters leave, with a tick box and a count.
    let au = null;
    async function openCol(n) {
      const me = au = { n, items: [], sel: new Set(), before: null, open: new Set() }; $("auTitle").textContent = "Filter by " + C.COLS[n].toLowerCase(); $("auFind").value = ""; $("auFind").placeholder = "Type part of a " + ({ sender: "name or address", domain: "domain", subject: "subject" }[n] || "name"); $("auFind").hidden = /^(file|read|date)$/.test(n); $("auList").hidden = $("auAll").hidden = $("auNone").hidden = false; $("auList").classList.toggle("short", n === "file" || n === "read"); $("auSort").hidden = !/^(sender|domain|subject)$/.test(n); $("auList").textContent = ""; $("auMsg").textContent = "Getting the list…"; $("auOk").disabled = true; $("auto").showModal();
      try {
        if (n === "file") await getKinds(); if (n === "date") { await getYears(); if (when) when.open.forEach(y => me.open.add(y)); }
        if (n === "subject") {
          const L = S.ids.filter(id => fits(id, "subject")), need = L.filter(id => !S.meta.has(id));
          if (need.length > 500) { me.words = true; $("auList").hidden = $("auAll").hidden = $("auNone").hidden = $("auSort").hidden = true; $("auMsg").textContent = num(need.length) + " subjects would have to be fetched to list them. Pick a sender first to get the list, or type whole words from the subject and tap OK."; $("auFind").placeholder = "Words in the subject"; $("auFind").value = f.where === "subject" ? f.words : ""; $("auOk").disabled = false; return; }
          for (let i = 0; i < need.length; i += 20) { $("auMsg").textContent = "Getting subjects, " + num(need.length - i) + " to go…"; await P.need(need.slice(i, i + 20)); if (au !== me || !$("auto").open) return; }
        }
        if (au !== me || !$("auto").open) return; listCol(me, true); drawCol();
      } catch (e) { if (au !== me) return; if (e && e.signIn) { $("auto").close(); fail(e); return; } $("auMsg").textContent = (e && e.message) || "Something went wrong."; }
    }
    function listCol(me, fresh) {
      const n = me.n, m = new Map(), c = f.cols[n]; S.ids.forEach(id => { if (!fits(id, n)) return; const a = S.owner.get(id); (n === "sender" ? [a] : n === "domain" ? [a === undefined ? a : domain(a)] : n === "subject" ? [S.meta.has(id) ? subjectKey(S.meta.get(id)) : undefined] : n === "date" ? [dateKey(id)] : n === "file" ? fileKeys(id) : [S.unread.has(id) ? "unread" : "read"]).forEach(k => { if (k !== undefined) m.set(k, (m.get(k) || 0) + 1); }); });
      me.items = [...m].map(([k, num]) => ({ k, num, name: C.colName(n, k, S.names), sub: n === "sender" && k && S.names.get(k) && S.names.get(k) !== k ? k : "" })); if (fresh) me.sel = new Set(me.items.map(x => x.k).filter(k => n === "date" ? C.dateHas(c, k) : C.colHas(c, k)));
    }
    const colMatch = me => { const t = $("auFind").value.trim().toLowerCase(); return t ? me.items.filter(x => (x.name + " " + x.sub).toLowerCase().includes(t)) : me.items; };
    function drawCol() {
      const me = au, L = colMatch(me).slice(), col = new Intl.Collator("en-NZ", { numeric: true }), box = $("auList"), top = box.scrollTop, byNum = cfg.colSort !== "name"; box.textContent = ""; $("auSort").textContent = byNum ? "Sorted by most" : "Sorted A to Z";
      const row = (x, o) => { const r = mk("div", "auRow" + (o.deep ? " deep" : "")), l = mk("label"), c = mk("input"), g = mk("span", "g", o.name || x.name); c.type = "checkbox"; c.checked = o.on; c.indeterminate = !!o.part; c.onchange = () => { o.keys.forEach(k => c.checked ? me.sel.add(k) : me.sel.delete(k)); drawCol(); }; if (x.sub) g.append(mk("span", "s", x.sub)); l.append(c, g, mk("span", "n", num(x.num))); r.append(l); box.append(r); return r; };
      if (me.n === "date") {
        const Y = new Map(); L.forEach(x => { const y = x.k.slice(0, 4); if (!Y.has(y)) Y.set(y, []); Y.get(y).push(x); });
        [...Y].sort((a, b) => b[0] - a[0]).forEach(([y, X]) => { const n = X.filter(x => me.sel.has(x.k)).length, r = row({ name: y, num: X.reduce((t, x) => t + x.num, 0) }, { keys: X.map(x => x.k), on: n === X.length, part: n > 0 && n < X.length }), open = me.open.has(y) && when.open.has(y), b = mk("button", "", open ? "▴" : "▾"); b.setAttribute("aria-label", (open ? "Hide" : "Show") + " the months of " + y); b.onclick = () => months(me, y, open); r.append(b); if (open) X.sort((a, b) => a.k < b.k ? 1 : -1).forEach(x => row(x, { deep: true, keys: [x.k], on: me.sel.has(x.k), name: x.k.length > 4 ? x.name.replace(/ \d+$/, "") : x.name })); });
      } else {
        const F = Object.keys(C.FILES).concat("other"); L.sort((a, b) => (a.k === "") - (b.k === "") || (me.n === "file" ? F.indexOf(a.k) - F.indexOf(b.k) : (byNum ? b.num - a.num : 0) || col.compare(a.name, b.name)));   // blanks last, as in a spreadsheet
        L.slice(0, 1500).forEach(x => row(x, { keys: [x.k], on: me.sel.has(x.k) })); if (L.length > 1500) box.append(mk("p", "muted", "Showing the first 1,500. Type part of a name to find the rest."));
      }
      box.scrollTop = top; const n = me.items.filter(x => me.sel.has(x.k)).length, miss = S.ids.some(id => !S.owner.has(id)) && /^(sender|domain)$/.test(me.n);
      $("auMsg").textContent = (!L.length ? "Nothing matches. " : "") + (me.n === "date" ? "" : num(n) + " of " + num(me.items.length) + " ticked.") + (miss ? " The scan is still finding senders." : ""); $("auOk").disabled = !n;
    }
    async function months(me, y, shut) {
      if (shut) { me.open.delete(y); drawCol(); return; } $("auMsg").textContent = "Getting the months…";
      try { const had = me.sel.has(y), was = new Set(me.items.map(x => x.k)); await getMonths(y); if (au !== me) return; me.open.add(y); listCol(me); if (had) { me.sel.delete(y); me.items.forEach(x => { if (x.k.startsWith(y + "-") && !was.has(x.k)) me.sel.add(x.k); }); } if (me.before) me.before = null; drawCol(); } catch (e) { if (fail(e)) { $("auto").close(); return; } $("auMsg").textContent = e.message; }
    }
    $("auFind").oninput = () => {   // typing ticks everything that matches and nothing else; clearing the box puts the ticks back
      const me = au; if (me.words) return; if (!$("auFind").value.trim()) { if (me.before) me.sel = me.before; me.before = null; } else { if (!me.before) me.before = new Set(me.sel); me.sel = new Set(colMatch(me).map(x => x.k)); } $("auList").scrollTop = 0; drawCol();
    };
    $("auFind").onkeydown = e => { if (e.key === "Enter" && !$("auOk").disabled) $("auOk").click(); };
    $("auAll").onclick = () => { if (au.words) return; colMatch(au).forEach(x => au.sel.add(x.k)); drawCol(); }; $("auNone").onclick = () => { if (au.words) return; colMatch(au).forEach(x => au.sel.delete(x.k)); drawCol(); };
    $("auSort").onclick = () => { cfg.colSort = cfg.colSort === "name" ? "" : "name"; P.saveCfg(); if (!au.words) { $("auList").scrollTop = 0; drawCol(); } };
    $("auOk").onclick = () => {
      const me = au; $("auto").close(); if (me.words) { f.words = $("auFind").value; f.where = "subject"; delete f.cols.subject; fill(); apply(); return; }
      const keys = me.items.map(x => x.k), on = keys.filter(k => me.sel.has(k)), out = keys.filter(k => !me.sel.has(k));
      if (!out.length) delete f.cols[me.n]; else f.cols[me.n] = me.n !== "file" && on.length > out.length && on.length > 2 ? { not: true, set: new Set(out) } : { set: new Set(on) };
      fill(); apply();
    };
    function clear() { f = blank(); fill(); apply(); }
    function panel(on) { $("bPanel").hidden = !on; if (on) fill(); head(); }

    // ---------- reading one email ----------
    async function read(id, keep) {
      shown = null; tellLink = null; tellPlain = false; if (!keep) tellDone = "";
      cur = id; el.classList.add("reading"); const i = rows.indexOf(id), m = S.meta.get(id), body = $("bpBody"); paint();
      $("bpPrev").disabled = i <= 0; $("bpNext").disabled = i < 0 || i >= rows.length - 1; $("bpTick").checked = picked.has(id); $("bpTick").disabled = heldId(id) || !hit.has(id); $("bpPos").textContent = i < 0 ? "" : num(i + 1) + " of " + num(rows.length);
      header(id, m); sure = ""; all1 = false; sheet(false); leave(id, m, null); lower(id, m);
      body.textContent = m ? m.preview : ""; $("bpNote").textContent = "Getting the email…"; $("bpMail").scrollTop = 0; $("bpWeb").href = "https://mail.google.com/mail/#all/" + id;
      try {
        if (!m) { await P.need([id]); if (cur !== id) return; if (!S.meta.has(id) || !(extra.has(id) || shows(id))) { shut(); return rebuild(true); } return read(id, keep); }
        let t = texts.get(id); if (!t) { const r = await S.mail.full(id, m.addr); if (!r) { if (cur === id) $("bpNote").textContent = "This email is no longer in Gmail."; return; } const w = bodyLink(r.html, r.text), u = r.unsub || {}; const RANK = { good: 0, unsure: 1, bad: 2 }; const chk = r.check || { sender: "unknown", signed: [] }; t = { where: await P.whereIs(r.boxes), boxes: r.boxes || [], check: chk, links: allLinks(r.html, r.text), unsub: [w, u.web !== w && u.web, u.mail].filter(Boolean).map(x => { const k = C.checkLink(x, m.addr, chk); if (x === u.web && r.signedLink && k.level === "unsure" && chk.sender === "real") Object.assign(k, { level: "good", why: "Google confirms the email is from " + C.owner(domain(m.addr)) + ", and the link was signed as part of it." }); return Object.assign({ u: x, one: x === r.one && chk.sender === "real" }, k); }).sort((a, b) => RANK[a.level] - RANK[b.level] || b.one - a.one), files: r.files, to: r.to, cc: r.cc, reply: r.reply, text: C.tidyBody(r.text || htmlText(r.html)) }; texts.set(id, t); if (texts.size > 30) texts.delete(texts.keys().next().value); }
        if (cur !== id) return; body.textContent = t.text || m.preview || "(No text in this email.)"; $("bpNote").textContent = t.text ? "" : "This email has no text, only pictures. This is Gmail's own preview.";
        header(id, m, t); shown = [id, m, t]; leave(id, m, t); lower(id, m); checks(id, m, t);
      } catch (e) { if (cur === id && !fail(e)) $("bpNote").textContent = "Couldn't get the whole email. " + e.message; }
    }
    function why(id, m) {   // why it's flagged, in words. The matching words are highlighted in the subject
      const w = $("bpWhy"), risk = m && P.riskOf(id); w.textContent = ""; w.hidden = !m || !(P.isFlag(id) || risk); if (w.hidden) return;
      const words = P.isFlag(id) ? C.phraseSpots(m.subject, cfg.grey).found : [], sites = risk ? risk.all || [risk] : [], L = [];   // one line for each reason, when there are several
      words.forEach(x => L.push([mk("mark", "", x), " is in the subject, and on your grey list."])); if (P.isFlag(id) && !words.length) L.push(["The subject matches a phrase on your grey list."]);
      sites.forEach(x => L.push([mk("b", "", "Dangerous link: "), mk("mark", "", x.site), " is on Google's list, suspected of " + x.what + "."]));
      if (L.length > 1) { const o = mk("ol"); L.forEach(x => { const li = mk("li"); li.append(...x); o.append(li); }); w.append(mk("b", "", "⚑ " + L.length + " flags on this email"), o); return; }
      if (P.isFlag(id)) { const f = C.phraseSpots(m.subject, cfg.grey).found, p = mk("p"); p.append(mk("b", "", "⚑ Flagged. ")); if (f.length) { p.append("The subject has "); f.forEach((x, i) => p.append(i ? (i === f.length - 1 ? " and " : ", ") : "", mk("mark", "", x))); p.append(", from your grey list."); } else p.append("Gmail matched the subject to a phrase on your grey list."); w.append(p); }
      if (risk) { const p = mk("p"); p.append(mk("b", "", "⚠ Dangerous link. "), "Google lists " + risk.site + " as suspected of " + risk.what + "."); w.append(p); }
    }
    function header(id, m, t) {   // who, when and what, one labelled line each. To, Cc and attachments arrive with the whole email
      const h = $("bpInfo"), who = $("bpFrom"); h.textContent = who.textContent = ""; why(id, m); if (!m) return;   // who it's from stays put while the rest scrolls
      who.append(mk("b", "", m.name || m.addr || "Unknown sender"), mk("span", "", m.addr || "No address given"), (() => { const e = mk("span", "", "Folder: "); if (t && P.hasFolders()) e.append(...tagged(t.boxes)); else e.append(t ? t.where : "…"); return e; })());
      const line = (k, v) => { if (!v) return; const d = mk("dd"); d.append(v); h.append(mk("dt", "", k), d); };
      if (t) { line("To", t.to); line("Cc", t.cc); if (t.reply && C.parseFrom(t.reply).addr !== m.addr) line("Reply to", t.reply); }
      line("Date", m.date ? new Date(m.date).toLocaleString("en-NZ", { weekday: "short", day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }) : ""); { const b = mk("b"); b.append(P.isFlag(id) ? P.marked(m.subject) : m.subject); line("Subject", b); } line("Status", S.unread.has(id) || (extra.has(id) && t && t.boxes.includes("UNREAD")) ? "Unread" : "Read"); if (P.isProt(id)) line("Protection", mk("span", "badge prot", "🛡 Protected")); if (P.sizeOf(id)) line("Size", C.fileSize(P.sizeOf(id)));
      if (t && t.files.length) { const g = mk("span"); t.files.forEach(x => g.append(mk("span", "bFile", "📎 " + x.name + (x.size ? " · " + C.fileSize(x.size) : "")))); line("Attached", g); }
    }
    // Unsubscribe, bin, report or block: the checks, a suggestion, then you choose. Nothing happens until it's tapped.
    // The choices stay out of the way behind one button, which keeps its place while the email scrolls.
    function sheet(on) { $("bpSheet").hidden = !on; $("bpGo").textContent = on ? "✕ Close" : "Unsubscribe or block"; $("bpGo").setAttribute("aria-expanded", String(on)); if (on) $("bpSheet").scrollTop = 0; }
    $("bpGo").onclick = () => { sure = ""; if (shown) leave(...shown); sheet($("bpSheet").hidden); };
    let shown = null, tellDone = "", tellLink = null, tellPlain = false;   // the email whose choices are ready, and what was just binned
    function lower(id, m) {   // the buttons along the bottom
      const n = m ? P.theirs(m.addr).length : 0, no = !m || working || heldId(id); $("bpBin1").disabled = no; $("bpMove").hidden = !P.hasFolders(); $("bpMove").disabled = !m || working || !shown || extra.has(id); $("bpBinAll").disabled = !m || working || !shown || !m.addr || !n || extra.has(id) || parked(id); { const on = !!m && P.isProt(id), b = $("bpProt"); b.textContent = on ? "Protected" : "Protect"; b.setAttribute("aria-pressed", String(on)); b.disabled = !m || working; } $("bpBinAll").textContent = "Bin all" + (n ? " " + num(n) : "");
      const d = $("bpDone"); d.hidden = !tellDone; d.textContent = tellDone; if (tellDone && tellLink) { const b = mk("button", "link", tellLink[0]); b.id = "bpLink"; b.onclick = tellLink[1]; d.append(b); } else if (tellDone && lastUndo && !tellPlain) { const b = mk("button", "link", "Undo"); b.id = "bpUndo"; b.onclick = undoOne; d.append(b); }
    }
    // Flagged emails get their own pop-up, which is also the "are you sure". Returns true if that dealt with it.
    async function flagCheck(one) {
      const [id, m, t] = shown; working = true; lower(id, m); let r, e = null; try { r = await P.binAsk(one ? [id] : null, m.addr); } catch (x) { e = x; } working = false; if (cur !== id) return true;
      if (e) { if (!fail(e)) { tellDone = e.message; lastUndo = null; lower(id, m); } return true; }
      lower(id, m); if (r === undefined) return false; if (r) { sheet(false); await act("bin", id, m, t, one, r); } return true;
    }
    $("bpBinAll").onclick = async () => { if (!shown || working || await flagCheck(false)) return; sure = "bin"; all1 = true; leave(...shown); sheet(true); };
    async function guardOne(on) {
      const id = cur, m = S.meta.get(id); if (!id || !m || working) return; working = true; tellLink = null; tellPlain = true; tellDone = on ? "Protecting…" : "Unprotecting…"; lower(id, m); let e = null;
      try { await P.protect(id, on); } catch (x) { e = x; } working = false; if (e && fail(e)) return;
      if (!e && on) picked.delete(id); if (cur !== id) { paint(); return; } tellDone = e ? e.message : on ? "Protected. It won't be binned." : "Not protected any more."; const t = texts.get(id); header(id, m, t); if (shown && t) leave(id, m, t); $("bpTick").checked = picked.has(id); $("bpTick").disabled = heldId(id) || !hit.has(id); lower(id, m); paint();
    }
    $("bpProt").onclick = () => {   // protecting is one tap; taking it off is two
      const id = cur, m = S.meta.get(id); if (!m || working) return; if (!P.isProt(id)) { guardOne(true); return; }
      tellPlain = true; tellDone = "This email is protected."; tellLink = ["Unprotect", () => guardOne(false)]; lower(id, m);
    };
    $("bpBin1").onclick = async () => {   // straight away, then on to the next one. Undo is right there
      const id = cur, i = rows.indexOf(id), m = S.meta.get(id); if (!id || !m || working) return; working = true; lower(id, m); let r = null, e = null;
      try { if (await P.binAsk([id]) === null) { working = false; lower(id, m); return; } r = await P.act("bin", m.addr, id, true); } catch (x) { e = x; } working = false;
      if (e) { if (!fail(e)) { tellDone = e.message; lastUndo = null; lower(id, m); } return; }
      lastUndo = r.undo; back1 = id; picked.delete(id); rebuild(true); tellDone = "Binned: " + m.subject.slice(0, 40) + "."; const next = rows[Math.min(Math.max(i, 0), rows.length - 1)];
      if (cur !== id) { bar(); return; } if (next) read(next, true); else { direct = false; shut(); tell("Binned 1."); }
    };
    $("bpMove").onclick = () => {
      if (!shown || working) return; const [id, m, t] = shown; sheet(false);
      P.pickFolder(async to => {   // moved, then on to the next one, with the same Undo
        if (working) return; working = true; const i = rows.indexOf(id); lower(id, m); let u = null, e = null; try { u = await P.moveOne(id, to, t.boxes); } catch (x) { e = x; } working = false;
        if (e) { if (!fail(e)) { tellDone = e.message; lastUndo = null; lower(id, m); } return; }
        texts.delete(id); lastUndo = u; back1 = id; picked.delete(id); extra.delete(id); if (order) order = order.filter(x => x !== id); rebuild(true); tellDone = "Moved to " + to.name + "."; const next = rows.includes(id) ? id : rows[Math.min(Math.max(i, 0), rows.length - 1)];
        if (cur !== id) { bar(); return; } if (next) read(next, true); else { direct = false; shut(); tell(tellDone); }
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
        const r = mk("div", "row"), b = (k, w) => { const e = mk("button", main(k), w); e.dataset.act = k; e.onclick = async () => { if (k === "bin" && !working && await flagCheck(adv.only)) return; sure = k; all1 = false; t.said = ""; leave(id, m, t); }; r.append(e); };
        if (P.isProt(id)) note("This email is protected, so it stays."); if (!(P.isProt(id) && adv.only)) { b("bin", adv.only ? "Bin this one" : all.length < 2 ? "Bin" : "Bin all " + num(all.length)); b("spam", "Report spam"); if (!adv.only && P.markOf(a) !== "blocked") b("block", "Block"); h.append(r); }
      }
      h.append(ul); if (top) { if (top.one && !risky) h.append(link(top.u, "alt", "Or open their page, " + site(top.u))); L.slice(1).forEach(y => h.append(link(y.u, "alt", (mail(y.u) ? "Or unsubscribe by email" : "Or try the other link, " + site(y.u)) + { good: "", unsure: " (not sure about it)", bad: " (be careful)" }[y.level]))); }
    }
    async function tap(id, m, t, x, mark) {
      const show = () => { if (cur === id) leave(id, m, t); }; t.sending = true; t.said = "Sending…"; show();
      const ok = await P.oneTap(x.u); t.sending = false; t.sent = ok; if (ok) mark();
      t.said = ok ? "Sent. Senders don't confirm it to the app, so watch whether their emails stop over the next few days. You can bin the ones you have now." : "Couldn't reach them. Try the link to their page below."; show();
    }
    async function act(k, id, m, t, only, pick) {
      if (working) return; working = true; t.said = "Working…"; leave(id, m, t); let r = null, e = null;
      try { r = await P.act(k, m.addr, id, only, pick); } catch (x) { e = x; }
      working = false; sure = ""; t.said = ""; if (e) { if (fail(e)) return; leave(id, m, t); $("bpNote").textContent = e.message; return; }
      lastUndo = r.undo; picked = new Set(); bad = ""; loading = ""; direct = false; shut(); rebuild(true);
      tell((k === "spam" ? "Reported " + num(r.n) + " as spam. " : k === "block" ? "Blocked" + (r.rule ? " in Gmail too" : "") + ", and binned " + num(r.n) + ". " + (r.note ? r.note + " " : "") : "Binned " + num(r.n) + ". ").trim());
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
    async function ask() {
      if (working || !picked.size) return; let r, e = null; working = true; bar(); try { r = await P.binAsk([...picked]); } catch (x) { e = x; } working = false; if (e) { fail(e); bar(); return; }
      if (r === null) { bar(); return; } if (r) { picked = new Set(r.list); bin(); return; }   // the pop-up was the "are you sure"
      const L = [...picked], who = new Set(L.map(id => S.owner.get(id))); asking = true;
      $("bAskText").textContent = "Bin " + C.plural(L.length, "email") + (who.size > 1 ? " from " + C.plural(who.size, "sender") : "") + "?"; bar();
    }
    async function bin() {
      if (working) return; const L = [...picked], at = rows.indexOf(cur), gone = new Set(L); working = true; asking = false; loading = "Binning…"; paint();
      try { const r = await P.bin(L, C.browseLabel(f, S.names)); lastUndo = r.undo; picked = new Set(); bad = ""; loading = "";
        const next = gone.has(cur) ? rows.slice(at).find(x => !gone.has(x)) || "" : cur; working = false; rebuild(true); if (next !== cur) next ? read(next) : shut();
        tell("Binned " + num(r.n) + (r.n < L.length ? ". " + num(L.length - r.n) + " protected, so left alone" : "") + ".");
      } catch (e) { working = false; if (!fail(e)) { rebuild(true); } } finally { working = false; loading = ""; bar(); }
    }
    async function undo() {
      if (working || !lastUndo) return; working = true; did = ""; loading = "Bringing them back…"; head();
      try { const n = await P.undo(lastUndo); lastUndo = null; loading = ""; working = false; rebuild(true); tell("Brought back " + C.plural(n, "email") + "."); } catch (e) { working = false; fail(e); } finally { working = false; loading = ""; bar(); }
    }

    // ---------- buttons ----------
    Object.entries(C.SORTS).forEach(([k, v]) => $("bSort").add(new Option(v[0], k))); 
    $("bSort").onchange = e => { cfg.browseBy = e.target.value; cfg.browseRev = false; P.saveCfg(); apply(); }; $("bDir").onclick = () => { cfg.browseRev = !rev(); P.saveCfg(); rebuild(); };
    $("bFilter").onclick = () => panel($("bPanel").hidden); $("bShow").onclick = () => panel(false); $("bClear").onclick = clear;
    $("bFlags").onclick = P.openFlags;
    $("bEvery").onclick = () => { wide = !wide; apply(); }; $("bFirst").onclick = () => { cfg.hereFirst = cfg.hereFirst === false; P.saveCfg(); rebuild(); };
    let typeT = 0; $("bWords").oninput = e => { f.words = e.target.value; clearTimeout(typeT); typeT = setTimeout(apply, 700); }; $("bWords").onkeydown = e => { if (e.key === "Enter") { clearTimeout(typeT); panel(false); apply(); } };
    $("bOnly").onclick = () => { onlyHits = !onlyHits; rebuild(); };
    [["bWhere", "where"], ["bMatch", "match"], ["bFrom", "from"], ["bTo", "to"]].forEach(([i, k]) => { $(i).onchange = e => { f[k] = e.target.value; apply(); }; });
    let raf = 0; view.onscroll = () => { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }; addEventListener("resize", () => { if (el.open) paint(); });
    $("bAll").onchange = e => { asking = false; if (e.target.checked) { rows.filter(free).forEach(x => picked.add(x)); const left = hit.size - rows.filter(free).length; if (left) { bad = "Left out " + C.plural(left, "protected, flagged, parked or held email") + "."; } } else { picked = new Set(); bad = ""; } $("bpTick").checked = picked.has(cur); paint(); };
    $("bNone").onclick = () => { picked = new Set(); bad = ""; $("bpTick").checked = false; paint(); }; $("bBin").onclick = ask; $("bYes").onclick = bin; $("bNo").onclick = () => { asking = false; bar(); }; $("bUndo").onclick = undo;
    $("bpBack").onclick = shut; $("bpPrev").onclick = () => move(-1); $("bpNext").onclick = () => move(1); $("bpTick").onchange = e => { e.target.checked ? picked.add(cur) : picked.delete(cur); asking = false; paint(); };
    el.addEventListener("cancel", e => { if (el.classList.contains("reading")) { e.preventDefault(); if ($("bpSheet").hidden) shut(); else sheet(false); } else if (!$("bPanel").hidden) { e.preventDefault(); panel(false); } });   // the phone's back button closes one layer at a time
    el.addEventListener("close", () => { clearTimeout(want); step++; loading = ""; P.closed(); });
    el.addEventListener("keydown", e => { if (/^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== "checkbox") return; if (cur && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); move(e.key === "ArrowDown" ? 1 : -1); } });

    let tickT = 0;
    return {
      show(o) {   // o: { sender, id } when it's opened from one sender's emails, or from one of the emails itself
        if (box !== S.mail) { box = S.mail; f = blank(); hits = null; hitKey = ""; att = null; attFor = null; picked = new Set(); lastUndo = null; texts = new Map(); }
        if (o && o.sender) { f = blank(); f.cols.sender = { set: new Set([o.sender]) }; locked = true; } else if (o && o.risky) { f = blank(); f.risky = "yes"; locked = true; } else if (locked || (o && o.id)) { f = blank(); locked = false; }
        onlyHits = true; wide = !!(o && o.all); extra = new Set(); order = null; if (P.hasFolders()) P.folders().then(() => { if (el.open) paint(); }, () => {}); direct = !!(o && o.id); cur = ""; bad = ""; el.classList.remove("reading"); $("bPanel").hidden = true; if (!el.open) el.showModal(); fill(); const go = apply(); if (direct) go.then(() => { if (el.open && direct) read(o.id); });
        if (attFor !== S.mail) attached().then(() => { if (el.open) paint(); }).catch(fail);
      },
      flags() { if (el.open) rebuild(); },   // the flag choices have changed
      tick() { if (el.open && !tickT && !working) tickT = setTimeout(() => { tickT = 0; if (el.open && !working && !loading) rebuild(true); }, 1200); }   // the scan is still filling in senders
    };
  };
  window.GmailBrowse.htmlText = htmlText;   // audio mode reads emails out with it
})();
