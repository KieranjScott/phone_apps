// App version and update check, shared by every page.
// Shows the version tiny in the top bar ("V1.4.2" over "4:42 pm", between the page name and Help) on pages that
// have one, otherwise "Version N · date time" at the bottom of the page, and checks the site for a newer copy
// (when the page opens and whenever you come back to it). If there is one, a bar offers to reload.
// tools/bump_version.py updates the number below and version.json before each commit.
(function () {
  "use strict";
  const LOADED = {"version": "1.28.0", "built": "2026-12-10 16:43", "summary": "Magenta outline and read boxes, green marks; tiny version in top bar"};
  const base = new URL(".", document.currentScript.src).href;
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
  function footer() {
    const help = document.querySelector(".topbar .help");
    if (help) {   // tiny, in the top bar: two short lines so it takes almost no room
      const v = document.createElement("span");
      v.id = "appVersion"; v.title = "Tap to see what changed";
      v.style.cssText = "flex:none;display:flex;flex-direction:column;align-items:flex-end;justify-content:center;font-size:0.6rem;line-height:1.15;color:var(--muted,#6b7280);cursor:pointer;white-space:nowrap;padding:0 2px;";
      v.innerHTML = `<span>V${LOADED.version}</span><span>${clock(LOADED.built)}</span>`;
      v.addEventListener("click", (e) => { if (e.target.tagName !== "A") showSummary(); });
      help.before(v);
      return;
    }
    const f = document.createElement("p");
    f.id = "appVersion";
    f.style.cssText = "margin:24px 0 8px;text-align:center;font-size:0.8rem;color:var(--muted,#6b7280);cursor:pointer;";
    f.textContent = `Version ${LOADED.version} · ${when(LOADED.built)}`;
    f.title = "Tap to see what changed";
    // Tap the version line to see a short note of what the latest change was, for about 3 seconds.
    f.addEventListener("click", (e) => { if (e.target.tagName !== "A") showSummary(); });
    document.body.append(f);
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
    toast.textContent = `${LOADED.version}: ${LOADED.summary || "No summary for this version."}`;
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
    const f = document.getElementById("appVersion");
    if (f && !f.dataset.update && f.tagName === "SPAN") {   // top-bar version: add a tiny Update link under it
      f.dataset.update = "1";
      const a = document.createElement("a"); a.href = "#"; a.textContent = `Update`; a.style.cssText = "color:#1d4ed8;font-weight:700;";
      a.onclick = (e) => { e.preventDefault(); location.reload(); };
      f.append(a);
    } else if (f && !f.dataset.update) {
      f.dataset.update = "1";
      f.innerHTML = "";
      f.append(`Version ${LOADED.version} · ${when(LOADED.built)} · `);
      const a = document.createElement("a"); a.href = "#"; a.textContent = `Update to ${v.version}`;
      a.style.cssText = "color:#1d4ed8;font-weight:600;";
      a.onclick = (e) => { e.preventDefault(); location.reload(); };
      f.append(a);
    }
    if (bar) return;
    bar = document.createElement("button");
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
