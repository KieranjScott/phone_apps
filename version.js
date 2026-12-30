// App version and update check, shared by every page.
// Shows "Version N · date time" at the bottom of every page and, the same size, just under the page name
// in the top bar on pages that have one, and checks the site for a newer copy
// (when the page opens and whenever you come back to it). If there is one, a bar offers to reload.
// tools/bump_version.py updates the number below and version.json before each commit.
(function () {
  "use strict";
  const LOADED = {"version": "1.81.2", "built": "2026-12-31 12:46", "summary": "Links in text are blue and underlined in every app"};
  // An app with its own version number (e.g. ebike_charge_timer/app_version.js, loaded just before this file)
  // shows and checks its own version and version.json instead of the site's.
  const APP = window.APP_VERSION || null;
  const CUR = APP ? APP.loaded : LOADED;
  const base = APP ? APP.base : new URL(".", document.currentScript.src).href;
  function when(b) {
    const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(b || ""); if (!m) return b || "";
    const mon = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][+m[2] - 1];
    let h = +m[4]; const ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12;
    return `${+m[3]} ${mon} ${m[1]}, ${h}:${m[5]} ${ap}`;
  }
  function clock(b) {   // just the time, e.g. "4:42 pm"
    const m = /(\d\d):(\d\d)$/.exec(b || ""); if (!m) return "";
    let h = +m[1]; const ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12; return `${h}:${m[2]} ${ap}`;
  }
  // The version line, the same size in both places: in full at the bottom of every page ("Version 1.7.0 · 16 Dec 2026,
  // 7:23 am"), and compact, centred just under the page name at the top ("v1.7.0 - 16/12 7:23 am", cut short if it doesn't fit). Tap either to see what changed.
  function short(b) {   // "16/12 7:23 am": day/month, no year, no comma
    const m = /^\d{4}-(\d\d)-(\d\d) /.exec(b || ""); return m ? `${+m[2]}/${+m[1]} ${clock(b)}` : clock(b);
  }
  const VSIZE = "0.8rem";
  function line(id) {
    const f = document.createElement(id === "appVersionTop" ? "div" : "p");
    f.id = id; f.className = "app-version";
    f.title = "Tap to see what changed";
    f.style.cssText = id === "appVersionTop"
      ? `font-size:${VSIZE};font-weight:400;line-height:1.2;max-width:100%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--muted,#6b7280);cursor:pointer;text-align:center;text-transform:none;letter-spacing:0;`
      : `margin:24px 0 8px;text-align:center;font-size:${VSIZE};color:var(--muted,#6b7280);cursor:pointer;`;
    f.textContent = id === "appVersionTop" ? `v${CUR.version} - ${short(CUR.built)}` : `Version ${CUR.version} · ${when(CUR.built)}`;
    f.addEventListener("click", (e) => { if (e.target.tagName !== "A") showSummary(); });
    return f;
  }
  function footer() {
    // The page name: the heading in the top bar, else the page's first heading (not one inside a pop-up).
    const h1 = document.querySelector(".topbar h1, header h1") || [...document.querySelectorAll("h1")].find(h => !h.closest("dialog"));
    if (h1) {   // under the page name, so the name keeps its full width
      const wrap = document.createElement("div");
      wrap.style.cssText = "flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;";
      h1.before(wrap); wrap.append(h1); h1.style.width = "100%"; h1.style.lineHeight = "1.2";
      wrap.append(line("appVersionTop"));
    }
    document.body.append(line("appVersion"));
  }
  let toast = null, toastTimer = 0;
  function showSummary() {
    if (!toast) {
      toast = document.createElement("div");
      toast.setAttribute("role", "status");
      toast.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:10000;max-width:calc(100% - 32px);" +
        "padding:10px 14px;border-radius:12px;background:rgba(20,22,26,0.92);color:#fff;font:500 0.95rem/1.35 system-ui,sans-serif;" +
        "box-shadow:0 4px 16px rgba(0,0,0,.35);text-align:center;transition:opacity .3s;";
      document.body.append(toast);
    }
    toast.textContent = `${CUR.version}: ${CUR.summary || "No summary for this version."}`;
    toast.style.opacity = "1";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.style.opacity = "0"; }, 3000);
  }
  // Versions look like 1.4.2 (big change . new feature . small fix); compare number by number.
  function newer(a, b) {
    const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
    return false;
  }
  // The blue bar shows when a newer version is found. Any touch or key press elsewhere on the page hides it
  // (it comes back next time you return to the page). The version line at the bottom stays tappable to update.
  let bar = null;
  function hideBar(e) {
    if (!bar || (e && bar.contains(e.target))) return;
    bar.remove(); bar = null;
  }
  document.addEventListener("pointerdown", hideBar, true);
  document.addEventListener("keydown", hideBar, true);
  function offer(v) {
    [document.getElementById("appVersion")].forEach(f => {   // the compact top line gets no Update link
      if (!f) return;
      if (f.dataset.update) return;
      f.dataset.update = "1";
      f.textContent = `Version ${CUR.version} · ${when(CUR.built)} · `;
      const a = document.createElement("a"); a.href = "#"; a.textContent = `Update to ${v.version}`;
      a.style.cssText = "color:var(--link-text,var(--accent,var(--blue,LinkText)));font-weight:600;text-decoration:underline;";
      a.onclick = (e) => { e.preventDefault(); update(v); };
      f.append(a);
    });
    if (bar) return;
    bar = document.createElement("button");
    bar.type = "button";
    bar.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;min-height:52px;border:0;border-radius:12px;" +
      "background:#1d4ed8;color:#fff;font:600 1rem system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3);padding:8px 14px;";
    bar.textContent = `Newer version ${v.version} available (${when(v.built)}). Tap to update.`;
    bar.onclick = () => update(v);
    document.body.append(bar);
  }
  // Update: get the newest helper first (it fetches every file fresh from GitHub's servers), then reload. A page
  // the helper isn't looking after yet is reloaded with "?v=<new version>" on its address, which also gets it fresh.
  async function update(v) {
    if (bar) bar.textContent = `Updating to ${v.version}…`;
    const sw = navigator.serviceWorker;
    try { const reg = sw && await sw.getRegistration(); if (reg) await Promise.race([reg.update(), new Promise(r => setTimeout(r, 1500))]); } catch (e) {}
    if (sw && sw.controller) { location.reload(); return; }
    const u = new URL(location.href); u.searchParams.set("v", v.version); location.replace(u.href);
  }
  async function check() {
    try {
      const r = await fetch(base + "version.json", { cache: "no-store" });
      if (!r.ok) return;
      const v = await r.json();
      if (newer(v.version, CUR.version)) offer(v);
    } catch (e) {}
  }
  if (document.body) footer(); else addEventListener("DOMContentLoaded", footer);
  check();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
})();
