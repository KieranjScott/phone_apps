// App version and update check, shared by every page.
// Shows "Version N · date time" at the bottom of the page, and checks the site for a newer copy
// (when the page opens and whenever you come back to it). If there is one, a bar offers to reload.
// tools/bump_version.py updates the number below and version.json before each commit.
(function () {
  "use strict";
  const LOADED = {"version": "1.1.0", "built": "2026-12-08 17:05"};
  const base = new URL(".", document.currentScript.src).href;
  function when(b) {
    const m = /^(\d{4})-(\d\d)-(\d\d) (\d\d):(\d\d)$/.exec(b || ""); if (!m) return b || "";
    const mon = ["Jan","Feb","Mar","Apr","May","Jun","Jul","Aug","Sep","Oct","Nov","Dec"][+m[2] - 1];
    let h = +m[4]; const ap = h >= 12 ? "pm" : "am"; h = h % 12 || 12;
    return `${+m[3]} ${mon} ${m[1]}, ${h}:${m[5]} ${ap}`;
  }
  function footer() {
    const f = document.createElement("p");
    f.id = "appVersion";
    f.style.cssText = "margin:24px 0 8px;text-align:center;font-size:0.8rem;color:var(--muted,#6b7280);";
    f.textContent = `Version ${LOADED.version} · ${when(LOADED.built)}`;
    document.body.append(f);
  }
  // Versions look like 1.4.2 (big change . new feature . small fix); compare number by number.
  function newer(a, b) {
    const x = String(a).split(".").map(Number), y = String(b).split(".").map(Number);
    for (let i = 0; i < Math.max(x.length, y.length); i++) { const d = (x[i] || 0) - (y[i] || 0); if (d) return d > 0; }
    return false;
  }
  let shown = false;
  function offer(v) {
    if (shown) return; shown = true;
    const bar = document.createElement("button");
    bar.type = "button";
    bar.style.cssText = "position:fixed;left:12px;right:12px;bottom:12px;z-index:9999;min-height:52px;border:0;border-radius:12px;" +
      "background:#1d4ed8;color:#fff;font:600 1rem system-ui,sans-serif;box-shadow:0 4px 16px rgba(0,0,0,.3);padding:8px 14px;";
    bar.textContent = `Newer version ${v.version} available (${when(v.built)}). Tap to update.`;
    bar.onclick = () => location.reload();
    document.body.append(bar);
  }
  async function check() {
    try {
      const r = await fetch(base + "version.json", { cache: "no-store" });
      if (!r.ok) return;
      const v = await r.json();
      if (newer(v.version, LOADED.version)) offer(v);
    } catch (e) {}
  }
  if (document.body) footer(); else addEventListener("DOMContentLoaded", footer);
  check();
  document.addEventListener("visibilitychange", () => { if (!document.hidden) check(); });
})();
