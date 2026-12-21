// Black screen with slide to wake, shared by the phone apps (gps kgs, E-bike Charge Timer).
// The page keeps running underneath (GPS logging carries on, the screen stays on), only the picture goes black.
// A black screen saves battery on OLED phone screens. Touches can't reach the page while it's black:
// to wake, drag the dim knob along the bottom to the right. Nothing is stored or sent anywhere.
// Use: <button data-blackout>…</button> on the page, then <script src="../blackout.js"></script>.
(function () {
  "use strict";
  let ov = null, hideT = 0;

  function build() {
    ov = document.createElement("div");
    ov.setAttribute("role", "dialog");
    ov.setAttribute("aria-label", "Black screen. Slide to wake.");
    ov.style.cssText = "position:fixed;inset:0;background:#000;z-index:2147483647;display:none;touch-action:none;user-select:none;-webkit-user-select:none";
    const track = document.createElement("div");
    track.style.cssText = "position:absolute;left:50%;bottom:28px;transform:translateX(-50%);width:min(80vw,320px);height:52px;border-radius:26px;background:#161616;border:1px solid #2e2e2e;opacity:.6;transition:opacity .4s";
    const label = document.createElement("div");
    label.textContent = "slide to wake  ›";
    label.style.cssText = "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#5c5c5c;font:600 15px system-ui,sans-serif;letter-spacing:.05em;pointer-events:none";
    const knob = document.createElement("div");
    knob.style.cssText = "position:absolute;left:4px;top:4px;width:44px;height:44px;border-radius:50%;background:#3d3d3d;box-shadow:0 0 0 1px #555 inset";
    track.append(label, knob); ov.append(track);
    document.body.append(ov);

    // Any touch shows the slider clearly for a few seconds, then it fades back to dim.
    const show = () => { track.style.opacity = "1"; clearTimeout(hideT); hideT = setTimeout(() => { track.style.opacity = ".6"; }, 4000); };
    ov.addEventListener("pointerdown", e => { e.preventDefault(); show(); });

    let startX = null, x = 0;
    const max = () => track.clientWidth - knob.offsetWidth - 8;
    const place = v => { x = Math.max(0, Math.min(max(), v)); knob.style.left = (4 + x) + "px"; label.style.opacity = String(1 - x / max()); };
    knob.addEventListener("pointerdown", e => { e.preventDefault(); e.stopPropagation(); show(); startX = e.clientX - x; knob.style.transition = "none"; knob.setPointerCapture(e.pointerId); });
    knob.addEventListener("pointermove", e => { if (startX !== null) { place(e.clientX - startX); show(); } });
    const end = () => {
      if (startX === null) return;
      startX = null;
      if (x >= max() * 0.85) off();
      knob.style.transition = "left .25s"; place(0);
    };
    knob.addEventListener("pointerup", end);
    knob.addEventListener("pointercancel", end);
    ["click", "touchstart", "touchmove", "wheel", "contextmenu"].forEach(t => ov.addEventListener(t, e => { e.stopPropagation(); if (t !== "touchstart") e.preventDefault(); }, { passive: false }));
    document.addEventListener("keydown", e => { if (e.key === "Escape" && ov.style.display !== "none") off(); });
    // Power button: when the phone screen comes back on, the page becomes visible again, so light up the slider.
    const wake = () => { if (document.visibilityState === "visible" && ov.style.display !== "none") show(); };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("focus", wake);
  }

  function on() { if (!ov) build(); ov.style.display = "block"; ov.firstChild.style.opacity = "1"; clearTimeout(hideT); hideT = setTimeout(() => { ov.firstChild.style.opacity = ".6"; }, 4000); }
  function off() { if (ov) ov.style.display = "none"; }

  window.Blackout = { on, off, isOn: () => !!ov && ov.style.display !== "none" };
  document.querySelectorAll("[data-blackout]").forEach(b => b.addEventListener("click", on));
})();
