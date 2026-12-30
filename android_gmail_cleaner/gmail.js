// Android Gmail cleaner: signing in to Google and talking to Gmail. No Google code is loaded: the page sends you to
// Google's own sign-in page, and Google sends you back with a pass that lasts about an hour.
// Three more connections, all only from an opened email: Google's list of dangerous sites (if you've added a key for it), the public
// register of web addresses (if you've switched that on; also in a sealed frame), and
// one-tap unsubscribing, which happens in a sealed frame that can't see this page, its storage or your sign-in.
// Drive is used only for one file in this app's own hidden folder, to keep devices in step; it can't see any other Drive file.
// With your say-so it also adds or removes the Gmail filter that bins a sender you've blocked. Otherwise, only four things are ever asked of Gmail: list emails, read one email's sender/subject/date/preview, read one whole
// email when you open it on the Browse screen (shown as plain text, not kept), and add or remove the Bin, Spam or folder labels (it can also make a folder). Unsubscribe links are only used when you tap. There is no code here to send, write, or permanently delete an email.
(function () {
  "use strict";
  const Core = window.GmailCore;
  const API = "https://gmail.googleapis.com/gmail/v1/users/me/";
  const SCOPE = "https://www.googleapis.com/auth/gmail.modify";
  const DRIVE = "https://www.googleapis.com/auth/drive.appdata";
  const RULES = "https://www.googleapis.com/auth/gmail.settings.basic";   // Gmail filters, for blocked senders
  const PENDING = "androidGmailCleaner.signin", TOKEN = "androidGmailCleaner.token", TRIED = "androidGmailCleaner.autoTried";
  const redirect = () => location.origin + location.pathname.replace(/index\.html$/, "");
  const store = { get(s, k) { try { return JSON.parse(s.getItem(k)); } catch (e) { return null; } }, set(s, k, v) { try { s.setItem(k, JSON.stringify(v)); } catch (e) {} }, del(s, k) { try { s.removeItem(k); } catch (e) {} } };

  const Auth = {
    redirect,
    validId: id => /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(id),
    signIn(clientId, email, sync, rules, quiet) {
      const state = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
      store.set(localStorage, PENDING, { state, at: Date.now() });
      const p = new URLSearchParams({ client_id: clientId, redirect_uri: redirect(), response_type: "token", scope: [SCOPE].concat(sync ? DRIVE : [], rules ? RULES : []).join(" "), state });
      if (email) p.set("login_hint", email); else p.set("prompt", "select_account");
      if (quiet) p.set("prompt", "none");   // Google answers straight away and shows nothing, or says it needs you
      location[quiet ? "replace" : "assign"]("https://accounts.google.com/o/oauth2/v2/auth?" + p);
    },
    // Opening the app: sign in without a tap, as the account last used here. Only once until a sign-in works, so it
    // can never go round in circles; if this browser can't remember that it tried, it doesn't try.
    auto(clientId, email, sync, rules) {
      if (!email || !Auth.validId(clientId) || !navigator.onLine || store.get(sessionStorage, TRIED)) return false;
      store.set(sessionStorage, TRIED, 1); if (!store.get(sessionStorage, TRIED)) return false;
      Auth.signIn(clientId, email, sync, rules, true); return true;
    },
    // Coming back from Google: take the pass out of the address bar straight away, and only accept it if it answers
    // a sign-in started on this phone in the last 15 minutes. Returns "", "ok" or an error in plain words.
    finish() {
      const h = new URLSearchParams(location.hash.slice(1));
      if (!h.has("access_token") && !h.has("error")) return "";
      history.replaceState(null, "", location.pathname + location.search);
      const p = store.get(localStorage, PENDING); store.del(localStorage, PENDING);
      if (!p || p.state !== h.get("state") || Date.now() - p.at > 15 * 60e3) return "That sign-in didn't match one started here. Please try again.";
      if (/^(login|consent|interaction|account_selection)_required$/.test(h.get("error"))) return "Google needs you to sign in yourself this time. Tap Sign in with Google.";
      if (h.has("error")) return h.get("error") === "access_denied" ? "Google sign-in was cancelled." : "Google said no: " + h.get("error").slice(0, 60);
      if (!(h.get("scope") || "").split(" ").includes(SCOPE)) return "The box allowing access to Gmail wasn't ticked. Sign in again and tick it.";
      store.set(sessionStorage, TOKEN, { t: h.get("access_token"), drive: h.get("scope").split(" ").includes(DRIVE), rules: h.get("scope").split(" ").includes(RULES), until: Date.now() + (Math.min(+h.get("expires_in") || 3600, 86400) - 60) * 1000 });
      if (Auth.token()) store.del(sessionStorage, TRIED);
      return "ok";
    },
    token() { const k = store.get(sessionStorage, TOKEN); return k && typeof k.t === "string" && k.until > Date.now() ? k.t : ""; },
    canSync() { const k = store.get(sessionStorage, TOKEN); return !!(k && k.drive && Auth.token()); },
    canFilter() { const k = store.get(sessionStorage, TOKEN); return !!(k && k.rules && Auth.token()); },
    forget() { store.del(sessionStorage, TOKEN); store.del(localStorage, PENDING); }
  };

  class NeedSignIn extends Error { constructor() { super("Your Google sign-in has run out. Sign in again to carry on."); this.signIn = true; } }

  function live() {
    const take = Core.pacer(90, 500);
    async function call(path, units, urgent, body, method) {
      for (let tries = 0; ; tries++) {
        await take(units, urgent);
        const t = Auth.token(); if (!t) throw new NeedSignIn();
        let r;
        try {
          r = await fetch(API + path, { method: method || (body ? "POST" : "GET"), cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
            headers: Object.assign({ Authorization: "Bearer " + t }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
        } catch (e) { if (tries < 3) { await new Promise(s => setTimeout(s, 1000 * 2 ** tries)); continue; } throw new Error("Can't reach Gmail. Check your connection."); }
        if (r.ok) return r.status === 204 ? null : r.json().catch(() => null);
        if (r.status === 401) { Auth.forget(); throw new NeedSignIn(); }
        if (r.status === 404) return null;
        if (r.status === 403 && path.startsWith("settings/")) throw new Error("Gmail didn't allow the filter. Sign in again and tick the box for Gmail settings.");
        const why = JSON.stringify(await r.json().catch(() => ""));
        const slow = r.status === 429 || r.status >= 500 || (r.status === 403 && /rateLimit|quota/i.test(why));
        if (slow && tries < 6) { await new Promise(s => setTimeout(s, Math.min(32000, 1000 * 2 ** tries) + Math.random() * 500)); continue; }
        if (r.status === 403 && /accessNotConfigured|SERVICE_DISABLED/.test(why)) throw new Error("The Gmail API isn't turned on for your Google project yet.");
        throw new Error("Gmail said no (error " + r.status + ").");
      }
    }
    async function drive(method, path, body) {
      const t = Auth.token(); if (!t) throw new NeedSignIn();
      let r; try { r = await fetch("https://www.googleapis.com/" + path, { method, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", headers: Object.assign({ Authorization: "Bearer " + t }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined }); }
      catch (e) { throw new Error("Can't reach Google Drive. It will try again."); }
      if (r.ok) return r.status === 204 ? null : r.json().catch(() => null);
      if (r.status === 401) { Auth.forget(); throw new NeedSignIn(); }
      if (r.status === 404) return null;
      if (/accessNotConfigured|SERVICE_DISABLED/.test(await r.text().catch(() => ""))) throw new Error("Sync needs the Google Drive API turned on in your Google project.");
      throw new Error("Google Drive said no (error " + r.status + "). It will try again.");
    }
    const NAME = "android_gmail_cleaner_sync.json"; let fileId = "";
    const find = async () => { const r = await drive("GET", "drive/v3/files?" + new URLSearchParams({ spaces: "appDataFolder", q: "name='" + NAME + "'", orderBy: "createdTime", fields: "files(id)" })); return ((r && r.files) || []).map(f => String(f.id)).filter(x => /^[\w-]+$/.test(x)); };
    return {
      demo: false, folder: "INBOX",
      // Your folders, which Gmail calls labels: just their names, to choose from and to show where an email is.
      async labels() { const r = await call("labels?fields=labels(id,name,type)", 1, true); return ((r && r.labels) || []).filter(l => l && l.type === "user" && /^[\w-]{1,100}$/.test(l.id)).map(l => ({ id: l.id, name: String(l.name).slice(0, 200) })).sort((a, b) => a.name.localeCompare(b.name)); },
      drive: {
        async read() { fileId = (await find())[0] || ""; return fileId ? drive("GET", "drive/v3/files/" + fileId + "?alt=media") : null; },
        async write(doc) { if (!fileId) { const f = await drive("POST", "drive/v3/files?fields=id", { name: NAME, parents: ["appDataFolder"] }); fileId = f.id; } await drive("PATCH", "upload/drive/v3/files/" + fileId + "?uploadType=media&fields=id", doc); },
        async remove() { for (const id of await find()) await drive("DELETE", "drive/v3/files/" + id); fileId = ""; }
      },
      async profile() { const p = await call("profile", 1, true); return String(p && p.emailAddress || "").toLowerCase(); },
      // Every matching email's ID, latest first. onPage(soFar) after each 500; it returns false to stop early.
      async list(q, urgent, onPage, everywhere, label) {   // label: just the emails in that folder
        const ids = []; let page = "";
        do {
          const p = new URLSearchParams({ q, maxResults: "500", fields: "messages/id,nextPageToken" }); if (page) p.set("pageToken", page); if (label) p.set("labelIds", label); else if (!everywhere && this.folder && this.folder !== "ALL" && !/(^|\s)in:trash\b/.test(q)) p.set("labelIds", this.folder);   // only the folder being worked on
          const r = await call("messages?" + p, 5, urgent);
          for (const m of (r && r.messages) || []) if (typeof m.id === "string" && /^[0-9a-zA-Z]+$/.test(m.id)) ids.push(m.id);
          page = (r && typeof r.nextPageToken === "string" && r.nextPageToken) || "";
          if (onPage && onPage(ids.length) === false) return ids;
        } while (page);
        return ids;
      },
      // The newest few emails that fit, enough to see where a date falls in the list.
      async first(q) { const p = new URLSearchParams({ q, maxResults: "20", fields: "messages/id" }); if (this.folder && this.folder !== "ALL") p.set("labelIds", this.folder); const r = await call("messages?" + p, 5, true); return ((r && r.messages) || []).map(m => m.id); },
      // One email's sender, subject, date and preview. null if it no longer exists.
      async meta(id, urgent) {
        const r = await call("messages/" + id + "?format=metadata&metadataHeaders=From&metadataHeaders=Subject&fields=id,labelIds,sizeEstimate,snippet,internalDate,payload/headers", 20, urgent);
        if (!r) return null;
        const h = n => { const x = ((r.payload && r.payload.headers) || []).find(y => String(y.name).toLowerCase() === n); return x ? String(x.value) : ""; };
        const f = Core.parseFrom(h("from"));
        return { boxes: Array.isArray(r.labelIds) ? r.labelIds.map(String) : [], addr: f.addr, name: f.name, subject: Core.decodeWords(h("subject")).slice(0, 200) || "(no subject)", date: +r.internalDate || 0, size: +r.sizeEstimate || 0, preview: Core.cleanPreview(r.snippet).slice(0, 300) };
      },
      // A new, empty folder. "Money/2027" is the folder 2027 inside Money.
      async addLabel(name) { const l = await call("labels", 5, true, { name, labelListVisibility: "labelShow", messageListVisibility: "show" }); if (!l || !/^[\w-]{1,100}$/.test(l.id)) throw new Error("Gmail didn't make the folder. Try again."); return { id: l.id, name: String(l.name).slice(0, 200) }; },
      // Move emails between folders: put one label on and take another off.
      async move(ids, add, off) { for (let i = 0; i < ids.length; i += 1000) await call("messages/batchModify", 50, true, Object.assign({ ids: ids.slice(i, i + 1000) }, add.length && { addLabelIds: add }, off.length && { removeLabelIds: off })); },
      // One whole email, only when you open it or ask to hear more of it. It isn't saved, attached files are named but not fetched, and it stays unread.
      async full(id, addr) { const r = await call("messages/" + id + "?format=full&fields=id,labelIds,payload", 20, true); return r && Object.assign(Core.readBody(r.payload), { boxes: Array.isArray(r.labelIds) ? r.labelIds : [], unsub: Core.unsubHeader(r.payload), check: Core.senderCheck(r.payload, addr), one: Core.oneTap(r.payload), signedLink: Core.signedLink(r.payload, Core.senderCheck(r.payload, addr)) }); },
      // For the background safety check: the email's text is read for its links and then let go. It waits its turn behind everything else.
      async links(id) { const r = await call("messages/" + id + "?format=full&fields=id,payload", 20, false); return r ? Core.readBody(r.payload) : null; },
      // Gmail's own filters: look, add one that bins a blocked sender, or take that one away again. No other setting is used.
      rules: {
        async list() { const r = await call("settings/filters", 1, true); return ((r && r.filter) || []).filter(f => f && typeof f.id === "string" && /^[\w-]+$/.test(f.id)); },
        async add(f) { const r = await call("settings/filters", 5, true, f); return String((r && r.id) || ""); },
        async remove(id) { await call("settings/filters/" + id, 5, true, null, "DELETE"); }
      },
      async size(id) { const r = await call("messages/" + id + "?format=minimal&fields=sizeEstimate", 20, false); return (r && +r.sizeEstimate) || 0; },
      // The one change this app can make: put emails in the Bin, or take them out again. onDone(ids) after each 1,000.
      // spam: put them in Spam instead, which is what Gmail's own "Report spam" does; undoing that puts them back in the Inbox.
      async bin(ids, undo, onDone, spam, home) {
        const box = [spam ? "SPAM" : "TRASH"], main = undo ? (home ? ["INBOX"] : null) : spam ? ["INBOX"] : null;   // home: they came from the Inbox, so make sure they go back there
        for (let i = 0; i < ids.length; i += 1000) {
          const part = ids.slice(i, i + 1000);
          await call("messages/batchModify", 50, true, Object.assign({ ids: part, [undo ? "removeLabelIds" : "addLabelIds"]: box }, main && { [undo ? "addLabelIds" : "removeLabelIds"]: main }));
          onDone(part);
        }
      }
    };
  }

  // Practice mode: a made-up mailbox in memory. Nothing connects to anything.
  function demo() {
    const S = [["Trade Me", "noreply@trademe.example", 46, ["Price drop on an item in your watchlist", "Your weekly saved search results", "Closing soon: 3 watched listings"], "promotions"],
      ["Pizza Shed", "deals@pizzashed.example", 31, ["Two for one this Tuesday", "We miss you! Free garlic bread inside"], "promotions"],
      ["Trail Riders Club", "news@trailriders.example", 22, ["Sunday ride: Port Hills loop", "Club newsletter"], "forums"],
      ["PowerCo Bills", "accounts@powerco.example", 14, ["Your power bill is ready", "Payment received, thank you"], "updates"],
      ["Gadget Barn", "offers@gadgetbarn.example", 11, ["Summer clearance: 40% off chargers", "Your cart is waiting"], "promotions"],
      ["Library", "notices@library.example", 5, ["Your books are due on Friday"], "updates"],
      ["Sam Example", "sam@friend.example", 2, ["Bike this weekend?"], ""]];
    const box = []; let n = 0;
    S.forEach(([name, addr, c, subj, type], s) => { for (let i = 0; i < c; i++) box.push({ id: "demo" + (n++), size: (s === 1 ? 9e5 : 3e4) + i * 7e3, name, addr, type, subject: subj[i % subj.length], date: Date.now() - (i * (9 + s * 4) + s) * 864e5, unread: (i * 7 + s) % 3 !== 0, bin: false, file: s === 3 ? "bill_" + (i + 1) + ".pdf" : s === 2 && i % 4 === 0 ? "route.jpg" : "", preview: "This is a pretend email from " + name + ", so you can try the voice and the buttons safely." }); });
    box.sort((a, b) => b.date - a.date);
    const age = { "1m": 30, "6m": 182, "1y": 365, "2y": 730, "5y": 1825 }, wait = () => new Promise(r => setTimeout(r, 15));
    return {
      demo: true, async profile() { return "practice@example.com"; },
      async first(q) { return (await this.list(q)).slice(0, 20); },
      async list(q) {
        await wait(); const bin = /(^|\s)in:trash\b/.test(q);
        return box.filter(m => m.bin === bin && Core.matches(q, (k, v) => {
          v = v.toLowerCase();
          if (k === "from") return v !== "me" && Core.isSkipped(m.addr, [v]);
          if (k === "in") return v === "trash" && m.bin;
          if (k === "is") return v === "unread" && m.unread;
          if (k === "subject") return Core.hasPhrase(m.subject, [v]);
          if (k === "larger") return m.size > +v;
          if (k === "older_than") return m.date < Date.now() - age[v] * 864e5;
          if (k === "after") return m.date / 1000 > +v; if (k === "before") return m.date / 1000 < +v;
          if (k === "category") return m.type === v;
          if (k === "has") return !!m.file; if (k === "filename") return !!m.file && m.file.endsWith("." + v);
          return (m.name + " " + m.subject + " " + m.preview).toLowerCase().includes(v);
        })).map(m => m.id);
      },
      async meta(id) { await wait(); const m = box.find(x => x.id === id); return m && { addr: m.addr, name: m.name, subject: m.subject, date: m.date, size: m.size, preview: m.preview }; },
      async full(id) { await wait(); const m = box.find(x => x.id === id); return m && { text: "Hi there,\n\n" + m.preview + "\n\n" + m.subject + ". A real email would show all of its text here.\n\nThanks,\n" + m.name, html: "", to: "practice@example.com", cc: "", reply: "", files: m.file ? [{ name: m.file, size: 84000 }] : [] }; },
      async size(id) { const m = box.find(x => x.id === id); return m ? m.size : 0; },
      async bin(ids, undo, onDone) { await wait(); const s = new Set(ids); box.forEach(m => { if (s.has(m.id)) m.bin = !undo; }); onDone(ids); }
    };
  }
  // Google Safe Browsing. The link isn't sent: its site and folder names are scrambled into codes, and only the first 4 bytes
  // of each go to Google, which answers with any full codes that start that way. This page's own address goes too, so a key locked to this website is accepted. Returns the kind of danger, or "".
  const BADSITE = { 1: "harmful software", 2: "scams or fake pages", 3: "unwanted software", 4: "harmful apps" };   // Google's ThreatType numbers
  // links: every link in the email. Returns { what, site, all: [{ what, site }] }, or "" if none is listed.
  async function badSite(key, links) {
    const root = [], rest = [];
    new Set(links.slice(0, 1000)).forEach(l => Core.siteNames(l).forEach(n => (n.indexOf("/") === n.length - 1 ? root : rest).push(n)));   // whole sites first, then the pages on them
    return Core.riskOf([...await listed(key, [...new Set(root.concat(rest))].slice(0, 500))]);
  }
  // Which of these names are on the list? Map of name -> kind of danger.
  async function listed(key, names) {
    const b64 = b => btoa(String.fromCharCode(...b)), site = new Map(), out = new Map(); if (!names.length) return out;
    const full = await Promise.all(names.map(async n => { const b = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(n))); site.set(b64(b), n); return b; })), pre = [...new Set(full.map(b => b64(b.slice(0, 4))))];
    for (let i = 0; i < pre.length; i += 100) {
      const q = new URLSearchParams(); pre.slice(i, i + 100).forEach(x => q.append("hashPrefixes", x)); q.set("key", key);
      let r; try { r = await fetch("https://safebrowsing.googleapis.com/v5/hashes:search?" + q, { cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer-when-downgrade" }); } catch (e) { throw new Error("couldn't be reached"); }
      if (!r.ok) throw new Error(r.status === 400 || r.status === 401 || r.status === 403 ? "didn't accept the key in Settings" : "didn't answer (error " + r.status + ")");
      let d; try { d = Core.readHashes(new Uint8Array(await r.arrayBuffer())); } catch (e) { throw new Error("sent an answer the app couldn't read"); }
      for (const f of d) { const hit = site.get(b64(f.hash)); if (hit) for (const x of f.details) if (BADSITE[x.type] && !x.attrs) out.set(hit, BADSITE[x.type]); }
    }
    return out;
  }
  // The two jobs that need other sites each run in a sealed frame. It says it's ready, is handed one thing, and hands one back.
  function sealed(page, word, job, ms) {
    return new Promise(done => {
      const f = document.createElement("iframe"); f.setAttribute("sandbox", "allow-scripts"); f.hidden = true; f.src = page;
      const end = x => { clearTimeout(t); removeEventListener("message", hear); f.remove(); done(x); }, t = setTimeout(() => end(null), ms);
      const hear = e => { if (e.source !== f.contentWindow || !e.data || !(word in e.data)) return; if (e.data[word] === "ready") f.contentWindow.postMessage(job, "*"); else end(e.data[word]); };
      addEventListener("message", hear); document.body.append(f);
    });
  }
  // The sender's one-tap request. true: it was delivered. The sender's answer can't be read.
  const oneTap = async url => await sealed("unsubscribe.html", "unsubscribe", { url }, 30000) === true;
  // When a web address was first registered, or 0 if the register doesn't say.
  const siteAge = async name => { const x = await sealed("webage.html", "age", { name }, 20000); return Number.isFinite(x) && x > 0 && x <= Date.now() + 864e5 ? x : 0; };
  window.GmailLink = { Auth, live, demo, badSite, listed, oneTap, siteAge };
})();
