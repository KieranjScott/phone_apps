// Android Gmail cleaner: signing in to Google and talking to Gmail. No Google code is loaded: the page sends you to
// Google's own sign-in page, and Google sends you back with a pass that lasts about an hour.
// Drive is used only for one file in this app's own hidden folder, to keep devices in step; it can't see any other Drive file.
// Only four things are ever asked of Gmail: list emails, read one email's sender/subject/date/preview, read one whole
// email when you open it on the Browse screen (shown as plain text, not kept), and add or remove the Bin label. Unsubscribe links are only shown for you to tap; nothing here opens them. There is no code here to send, write, or permanently delete an email.
(function () {
  "use strict";
  const Core = window.GmailCore;
  const API = "https://gmail.googleapis.com/gmail/v1/users/me/";
  const SCOPE = "https://www.googleapis.com/auth/gmail.modify";
  const DRIVE = "https://www.googleapis.com/auth/drive.appdata";
  const PENDING = "androidGmailCleaner.signin", TOKEN = "androidGmailCleaner.token", TRIED = "androidGmailCleaner.autoTried";
  const redirect = () => location.origin + location.pathname.replace(/index\.html$/, "");
  const store = { get(s, k) { try { return JSON.parse(s.getItem(k)); } catch (e) { return null; } }, set(s, k, v) { try { s.setItem(k, JSON.stringify(v)); } catch (e) {} }, del(s, k) { try { s.removeItem(k); } catch (e) {} } };

  const Auth = {
    redirect,
    validId: id => /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(id),
    signIn(clientId, email, sync, quiet) {
      const state = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
      store.set(localStorage, PENDING, { state, at: Date.now() });
      const p = new URLSearchParams({ client_id: clientId, redirect_uri: redirect(), response_type: "token", scope: sync ? SCOPE + " " + DRIVE : SCOPE, state });
      if (email) p.set("login_hint", email); else p.set("prompt", "select_account");
      if (quiet) p.set("prompt", "none");   // Google answers straight away and shows nothing, or says it needs you
      location[quiet ? "replace" : "assign"]("https://accounts.google.com/o/oauth2/v2/auth?" + p);
    },
    // Opening the app: sign in without a tap, as the account last used here. Only once until a sign-in works, so it
    // can never go round in circles; if this browser can't remember that it tried, it doesn't try.
    auto(clientId, email, sync) {
      if (!email || !Auth.validId(clientId) || !navigator.onLine || store.get(sessionStorage, TRIED)) return false;
      store.set(sessionStorage, TRIED, 1); if (!store.get(sessionStorage, TRIED)) return false;
      Auth.signIn(clientId, email, sync, true); return true;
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
      store.set(sessionStorage, TOKEN, { t: h.get("access_token"), drive: h.get("scope").split(" ").includes(DRIVE), until: Date.now() + (Math.min(+h.get("expires_in") || 3600, 86400) - 60) * 1000 });
      if (Auth.token()) store.del(sessionStorage, TRIED);
      return "ok";
    },
    token() { const k = store.get(sessionStorage, TOKEN); return k && typeof k.t === "string" && k.until > Date.now() ? k.t : ""; },
    canSync() { const k = store.get(sessionStorage, TOKEN); return !!(k && k.drive && Auth.token()); },
    forget() { store.del(sessionStorage, TOKEN); store.del(localStorage, PENDING); }
  };

  class NeedSignIn extends Error { constructor() { super("Your Google sign-in has run out. Sign in again to carry on."); this.signIn = true; } }

  function live() {
    const take = Core.pacer(90, 500);
    async function call(path, units, urgent, body) {
      for (let tries = 0; ; tries++) {
        await take(units, urgent);
        const t = Auth.token(); if (!t) throw new NeedSignIn();
        let r;
        try {
          r = await fetch(API + path, { method: body ? "POST" : "GET", cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer",
            headers: Object.assign({ Authorization: "Bearer " + t }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
        } catch (e) { if (tries < 3) { await new Promise(s => setTimeout(s, 1000 * 2 ** tries)); continue; } throw new Error("Can't reach Gmail. Check your connection."); }
        if (r.ok) return r.status === 204 ? null : r.json().catch(() => null);
        if (r.status === 401) { Auth.forget(); throw new NeedSignIn(); }
        if (r.status === 404) return null;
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
      demo: false,
      drive: {
        async read() { fileId = (await find())[0] || ""; return fileId ? drive("GET", "drive/v3/files/" + fileId + "?alt=media") : null; },
        async write(doc) { if (!fileId) { const f = await drive("POST", "drive/v3/files?fields=id", { name: NAME, parents: ["appDataFolder"] }); fileId = f.id; } await drive("PATCH", "upload/drive/v3/files/" + fileId + "?uploadType=media&fields=id", doc); },
        async remove() { for (const id of await find()) await drive("DELETE", "drive/v3/files/" + id); fileId = ""; }
      },
      async profile() { const p = await call("profile", 1, true); return String(p && p.emailAddress || "").toLowerCase(); },
      // Every matching email's ID, latest first. onPage(soFar) after each 500; it returns false to stop early.
      async list(q, urgent, onPage) {
        const ids = []; let page = "";
        do {
          const p = new URLSearchParams({ q, maxResults: "500", fields: "messages/id,nextPageToken" }); if (page) p.set("pageToken", page);
          const r = await call("messages?" + p, 5, urgent);
          for (const m of (r && r.messages) || []) if (typeof m.id === "string" && /^[0-9a-zA-Z]+$/.test(m.id)) ids.push(m.id);
          page = (r && typeof r.nextPageToken === "string" && r.nextPageToken) || "";
          if (onPage && onPage(ids.length) === false) return ids;
        } while (page);
        return ids;
      },
      // One email's sender, subject, date and preview. null if it no longer exists.
      async meta(id, urgent) {
        const r = await call("messages/" + id + "?format=metadata&metadataHeaders=From&metadataHeaders=Subject&fields=id,sizeEstimate,snippet,internalDate,payload/headers", 20, urgent);
        if (!r) return null;
        const h = n => { const x = ((r.payload && r.payload.headers) || []).find(y => String(y.name).toLowerCase() === n); return x ? String(x.value) : ""; };
        const f = Core.parseFrom(h("from"));
        return { addr: f.addr, name: f.name, subject: Core.decodeWords(h("subject")).slice(0, 200) || "(no subject)", date: +r.internalDate || 0, size: +r.sizeEstimate || 0, preview: Core.cleanPreview(r.snippet).slice(0, 300) };
      },
      // One whole email, only when you open it. It isn't saved, attached files are named but not fetched, and it stays unread.
      async full(id, addr) { const r = await call("messages/" + id + "?format=full&fields=id,payload", 20, true); return r && Object.assign(Core.readBody(r.payload), { unsub: Core.unsubHeader(r.payload), check: Core.senderCheck(r.payload, addr) }); },
      async size(id) { const r = await call("messages/" + id + "?format=minimal&fields=sizeEstimate", 20, false); return (r && +r.sizeEstimate) || 0; },
      // The one change this app can make: put emails in the Bin, or take them out again. onDone(ids) after each 1,000.
      async bin(ids, undo, onDone) {
        for (let i = 0; i < ids.length; i += 1000) {
          const part = ids.slice(i, i + 1000);
          await call("messages/batchModify", 50, true, undo ? { ids: part, removeLabelIds: ["TRASH"] } : { ids: part, addLabelIds: ["TRASH"] });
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
  window.GmailLink = { Auth, live, demo };
})();
