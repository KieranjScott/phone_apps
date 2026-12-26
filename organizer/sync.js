// Organizer: keeping devices in step through one file in this app's own hidden Google Drive folder.
// No Google code is loaded: the page sends you to Google's own sign-in page, and Google sends you back with a pass that
// lasts about an hour. The only permission asked for is that hidden folder; the app can't see any other Drive file.
(function () {
  "use strict";
  const C = window.OrganizerCore, SCOPE = "https://www.googleapis.com/auth/drive.appdata", FILE = "organizer_sync.json";
  const CFG = "organizer.sync.v1", PENDING = "organizer.signin", TOKEN = "organizer.token", TRIED = "organizer.autoTried";
  const CLEANER = "androidGmailCleaner.v1";   // the Gmail cleaner's settings, read only for its client ID
  const store = { get(s, k) { try { return JSON.parse(s.getItem(k)); } catch (e) { return null; } }, set(s, k, v) { try { s.setItem(k, JSON.stringify(v)); } catch (e) {} }, del(s, k) { try { s.removeItem(k); } catch (e) {} } };
  const cfg = Object.assign({ on: false, id: "", email: "" }, store.get(localStorage, CFG));
  const saveCfg = () => store.set(localStorage, CFG, cfg);
  const validId = id => typeof id === "string" && /^\d+-[a-z0-9]+\.apps\.googleusercontent\.com$/.test(id);
  const redirect = () => location.origin + location.pathname.replace(/index\.html$/, "");
  const token = () => { const k = store.get(sessionStorage, TOKEN); return k && typeof k.t === "string" && k.until > Date.now() ? k.t : ""; };
  class NeedSignIn extends Error { constructor() { super("Sign in to Google to carry on syncing."); this.signIn = true; } }

  const Sync = {
    cfg, validId, redirect, other: "",
    get() {}, apply() {}, onstate() {},   // the app's list; take a merged list; ("off" | "busy" | "ok" | "signin" | "other" | "error", message)
    suggestedId() { const c = store.get(localStorage, CLEANER), id = cfg.id || (c && c.clientId) || ""; return validId(id) ? id : ""; },
    signIn(id, quiet) {
      cfg.id = id; saveCfg();
      const state = [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, "0")).join("");
      store.set(localStorage, PENDING, { state, at: Date.now() });
      const p = new URLSearchParams({ client_id: id, redirect_uri: redirect(), response_type: "token", scope: SCOPE, state });
      if (cfg.email) p.set("login_hint", cfg.email); else p.set("prompt", "select_account");
      if (quiet) p.set("prompt", "none");   // Google answers straight away and shows nothing, or says it needs you
      location[quiet ? "replace" : "assign"]("https://accounts.google.com/o/oauth2/v2/auth?" + p);
    },
    // Sign in again without a tap. Only once until a sign-in works, so it can never go round in circles.
    auto() {
      if (!cfg.on || token() || !cfg.email || !validId(cfg.id) || !navigator.onLine || store.get(sessionStorage, TRIED)) return false;
      store.set(sessionStorage, TRIED, 1); if (!store.get(sessionStorage, TRIED)) return false;
      Sync.signIn(cfg.id, true); return true;
    },
    // Back from Google: take the pass out of the address bar, and only accept it if it answers a sign-in started on this
    // device in the last 15 minutes. Returns "", "ok" or an error in plain words.
    finish() {
      const h = new URLSearchParams(location.hash.slice(1));
      if (!h.has("access_token") && !h.has("error")) return "";
      history.replaceState(null, "", location.pathname + location.search);
      const p = store.get(localStorage, PENDING); store.del(localStorage, PENDING);
      if (!p || p.state !== h.get("state") || Date.now() - p.at > 15 * 60e3) return "That sign-in didn't match one started here. Please try again.";
      if (/^(login|consent|interaction|account_selection)_required$/.test(h.get("error"))) return "Google needs you to sign in yourself this time.";
      if (h.has("error")) return h.get("error") === "access_denied" ? "Google sign-in was cancelled." : "Google said no: " + h.get("error").slice(0, 60);
      if (!(h.get("scope") || "").split(" ").includes(SCOPE)) return "The box allowing the app's own Drive data wasn't ticked. Sign in again and tick it.";
      store.set(sessionStorage, TOKEN, { t: h.get("access_token"), until: Date.now() + (Math.min(+h.get("expires_in") || 3600, 86400) - 60) * 1000 });
      if (token()) store.del(sessionStorage, TRIED);
      cfg.on = true; saveCfg(); return "ok";
    },
    signedIn: () => !!token(),
    useOther() { cfg.email = Sync.other; Sync.other = ""; saveCfg(); return Sync.run(); },
    off() { cfg.on = false; cfg.email = ""; saveCfg(); store.del(sessionStorage, TOKEN); checked = false; clearTimeout(timer); timer = 0; Sync.onstate("off", ""); },
    // A change was made here: send it shortly, once the changes stop.
    soon() { if (!cfg.on) return; clearTimeout(timer); timer = setTimeout(() => Sync.run(), 2500); },
    flush() { if (timer) Sync.run(); },
    async run() {
      clearTimeout(timer); timer = 0;
      if (!cfg.on) { Sync.onstate("off", ""); return; }
      if (busy) { again = true; return; }
      if (!token()) { Sync.onstate("signin", new NeedSignIn().message); return; }
      busy = true; Sync.onstate("busy", "");
      try {
        if (!checked) {   // never mix two Google accounts' lists without asking
          const a = await call("GET", "drive/v3/about?fields=user(emailAddress)"), email = String(a && a.user && a.user.emailAddress || "").toLowerCase();
          if (cfg.email && email && email !== cfg.email) { Sync.other = email; Sync.onstate("other", `You're signed in to Google as ${email}, but this list syncs with ${cfg.email}.`); return; }
          if (email) cfg.email = email; saveCfg(); checked = true;
        }
        const id = await find(), there = C.cleanDoc(id ? await call("GET", "drive/v3/files/" + id + "?alt=media") : null);
        const both = C.merge(Sync.get(), there, Date.now());   // the list as it is now, after the wait for Google
        Sync.apply(both);
        if (!C.sameDoc(both, there)) {
          const to = id || (await call("POST", "drive/v3/files?fields=id", { name: FILE, parents: ["appDataFolder"] })).id;
          await call("PATCH", "upload/drive/v3/files/" + to + "?uploadType=media&fields=id", Object.assign({ app: "organizer", v: 1 }, both));
        }
        Sync.onstate("ok", "");
      } catch (e) { if (e.signIn) checked = false; Sync.onstate(e.signIn ? "signin" : "error", e.message); }
      finally { busy = false; if (again) { again = false; Sync.soon(); } }
    }
  };
  let busy = false, again = false, timer = 0, checked = false;

  async function call(method, path, body) {
    const t = token(); if (!t) throw new NeedSignIn();
    let r, text;
    try {
      r = await fetch("https://www.googleapis.com/" + path, { method, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer", headers: Object.assign({ Authorization: "Bearer " + t }, body ? { "Content-Type": "application/json" } : {}), body: body ? JSON.stringify(body) : undefined });
      text = await r.text();
    } catch (e) { throw new Error("Can't reach Google Drive. Your list is safe on this device."); }
    if (r.ok) { if (!text) return null; try { return JSON.parse(text); } catch (e) { throw new Error("The copy in Google Drive couldn't be read, so nothing was changed."); } }
    if (r.status === 401) { store.del(sessionStorage, TOKEN); throw new NeedSignIn(); }
    if (/accessNotConfigured|SERVICE_DISABLED/.test(text)) throw new Error("The Google Drive API isn't turned on in your Google project.");
    throw new Error("Google Drive said no (error " + r.status + "). Your list is safe on this device.");
  }
  async function find() {
    const r = await call("GET", "drive/v3/files?" + new URLSearchParams({ spaces: "appDataFolder", q: "name='" + FILE + "'", orderBy: "createdTime", fields: "files(id)" }));
    const id = r && r.files && r.files[0] && String(r.files[0].id); return id && /^[\w-]+$/.test(id) ? id : "";
  }
  window.OrganizerSync = Sync;
})();
