// Good Music add-on for Firefox (Android or desktop).
// 1. Shorts: hidden by good_music.css; here we also send any Shorts link straight to the normal player
//    (so a Short opens as an ordinary video with no swipe-to-next-Short), and drop Shorts tiles the CSS misses.
// 2. Ads: while YouTube is playing an ad, the video is turned down to AD_SCALE of its normal volume and sped up to
//    AD_SPEED, and the Skip button is tapped as soon as it appears; volume and speed are put back afterwards.
//    A soft singing-bowl chime sounds when an ad is caught, so you can hear it working (CHIME = false turns it off).
// 3. Black screen: the small ◐ button turns the page black while the music keeps playing; drag the knob to wake.
// This script only runs on YouTube pages. It makes no network requests and stores nothing.
(function () {
  "use strict";
  const VERSION = "0.5.1";
  const AD_SCALE = 0.05;          // ads play at 5% of whatever the volume was before the ad. Set to 0 to mute ads.
  const AD_SPEED = 16;            // ads play 16 times faster (the most browsers allow). Set to 1 for normal speed.
  const CHECK_EVERY_MS = 300;     // how often to check whether an ad is playing
  const CHIME = true;             // play a singing-bowl "dong" when an ad is caught
  const CHIME_VOLUME = 0.25;      // 0 to 1, separate from the video's volume
  const CHIME_GAP_MS = 20000;     // at most one chime per 20 seconds, so back-to-back ads only chime once

  // ---------- Singing-bowl chime ----------
  // Made on the spot with the browser's own sound generator (no sound file, nothing downloaded): a low note with
  // the bowl's uneven overtones, each fading slowly, with a slight wobble from two close tones beating together.
  let audioCtx = null, lastChime = 0;
  function chime() {
    if (!CHIME || Date.now() - lastChime < CHIME_GAP_MS) return;
    lastChime = Date.now();
    try {
      audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const t = audioCtx.currentTime, out = audioCtx.createGain();
      out.gain.value = CHIME_VOLUME; out.connect(audioCtx.destination);
      // [frequency ratio, loudness, seconds to fade]: the fundamental rings longest, high overtones die quickly.
      [[1, 1, 6], [1.006, 0.6, 6], [2.71, 0.45, 4], [2.72, 0.3, 4], [5.15, 0.2, 2.5], [8.4, 0.1, 1.5]].forEach(function (p) {
        const o = audioCtx.createOscillator(), g = audioCtx.createGain();
        o.type = "sine"; o.frequency.value = 196 * p[0];          // 196 Hz = G3, a warm bowl pitch
        g.gain.setValueAtTime(0.0001, t);
        g.gain.exponentialRampToValueAtTime(p[1] * 0.3, t + 0.02);   // quick strike
        g.gain.exponentialRampToValueAtTime(0.0001, t + p[2]);       // long ring-out
        o.connect(g); g.connect(out); o.start(t); o.stop(t + p[2] + 0.1);
      });
    } catch (e) { /* no sound available: carry on silently */ }
  }


  // ---------- Shorts ----------
  // Turn /shorts/VIDEOID into /watch?v=VIDEOID (normal player, no endless swipe).
  function shortsToWatch(url) {
    const m = /^\/shorts\/([A-Za-z0-9_-]{6,})/.exec(url.pathname);
    return m ? url.origin + "/watch?v=" + m[1] : null;
  }
  function redirectIfShorts() {
    const to = shortsToWatch(location);
    if (to) location.replace(to);
  }
  redirectIfShorts();
  // YouTube is a single-page app, so watch for page changes without a reload.
  window.addEventListener("yt-navigate-start", redirectIfShorts, true);
  window.addEventListener("yt-navigate-finish", redirectIfShorts, true);
  window.addEventListener("popstate", redirectIfShorts, true);
  // Catch taps on any Shorts link that slipped past the CSS.
  document.addEventListener("click", function (e) {
    const a = e.target && e.target.closest && e.target.closest('a[href*="/shorts/"]');
    if (!a) return;
    const to = shortsToWatch(new URL(a.href, location.href));
    if (to) { e.preventDefault(); e.stopPropagation(); location.assign(to); }
  }, true);

  // ---------- Ad volume ----------
  let savedVolume = null;   // the volume before the ad started (null = no ad in progress)
  let ourVolume = null;     // the volume we set, so we can tell if the user changed it during the ad
  let savedRate = null;     // the playback speed before the ad started
  // Skip buttons on desktop and mobile YouTube (YouTube renames these now and then, so several are listed).
  const SKIP_SELECTORS = ".ytp-ad-skip-button, .ytp-ad-skip-button-modern, .ytp-skip-ad-button, " +
    ".ytp-ad-skip-button-slot button, ytm-skip-ad-button button, .ytm-skip-ad-button, " +
    ".ytp-ad-skip-button-container button, button[id^='skip-button']";
  function pressSkip() {
    const b = document.querySelector(SKIP_SELECTORS);
    if (b && b.offsetParent !== null) b.click();   // only when it's actually showing
  }
  function adPlaying() {
    return !!document.querySelector(
      ".html5-video-player.ad-showing, .html5-video-player.ad-interrupting, " +
      "ytm-companion-ad-renderer .ad-showing, .ytp-ad-player-overlay, .ytp-ad-player-overlay-layout"
    );
  }
  function mainVideo() {
    return document.querySelector(".html5-video-player video, video.html5-main-video, video");
  }
  function checkAds() {
    const v = mainVideo();
    if (!v) return;
    if (adPlaying()) {
      if (savedVolume === null) { savedVolume = v.volume; chime(); }   // a new ad has just been caught
      const target = savedVolume * AD_SCALE;
      if (Math.abs(v.volume - target) > 0.001 && (ourVolume === null || v.volume === ourVolume || v.volume > target)) {
        v.volume = target;
        ourVolume = v.volume;
      }
      if (savedRate === null) savedRate = v.playbackRate || 1;
      if (v.playbackRate !== AD_SPEED) { try { v.playbackRate = AD_SPEED; } catch (e) { /* speed refused: ignore */ } }
      pressSkip();
    } else if (savedVolume !== null) {
      // Ad finished: put the volume back (unless the user moved it themselves during the ad).
      if (ourVolume === null || Math.abs(v.volume - ourVolume) < 0.01) v.volume = savedVolume;
      if (savedRate !== null && v.playbackRate === AD_SPEED) { try { v.playbackRate = savedRate; } catch (e) { } }
      savedVolume = null; ourVolume = null; savedRate = null;
    }
  }
  setInterval(checkAds, CHECK_EVERY_MS);


  // ---------- Black screen with slide to wake ----------
  // Same as the phone apps' blackout.js: the page keeps playing underneath, only the picture goes black.
  // Saves battery on an OLED screen. Touches can't reach YouTube while it's black.
  let ov = null, hideT = 0;
  function buildBlack() {
    ov = document.createElement("div");
    ov.id = "good-music-black";
    ov.style.cssText = "position:fixed;inset:0;background:#000;z-index:2147483647;display:none;touch-action:none;user-select:none;-webkit-user-select:none";
    const track = document.createElement("div");
    track.style.cssText = "position:absolute;left:50%;bottom:28px;transform:translateX(-50%);width:min(80vw,320px);height:52px;border-radius:26px;background:#161616;border:1px solid #2e2e2e;opacity:.6;transition:opacity .4s";
    const label = document.createElement("div");
    label.textContent = "slide to wake  \u203A";
    label.style.cssText = "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#5c5c5c;font:600 15px system-ui,sans-serif;letter-spacing:.05em;pointer-events:none";
    const knob = document.createElement("div");
    knob.style.cssText = "position:absolute;left:4px;top:4px;width:44px;height:44px;border-radius:50%;background:#3d3d3d;box-shadow:0 0 0 1px #555 inset";
    track.append(label, knob); ov.append(track); document.body.append(ov);
    const show = function () { track.style.opacity = "1"; clearTimeout(hideT); hideT = setTimeout(function () { track.style.opacity = ".6"; }, 4000); };
    ov.addEventListener("pointerdown", function (e) { e.preventDefault(); show(); });
    let startX = null, x = 0;
    const max = function () { return track.clientWidth - knob.offsetWidth - 8; };
    const place = function (v) { x = Math.max(0, Math.min(max(), v)); knob.style.left = (4 + x) + "px"; label.style.opacity = String(1 - x / max()); };
    knob.addEventListener("pointerdown", function (e) { e.preventDefault(); e.stopPropagation(); show(); startX = e.clientX - x; knob.style.transition = "none"; knob.setPointerCapture(e.pointerId); });
    knob.addEventListener("pointermove", function (e) { if (startX !== null) { place(e.clientX - startX); show(); } });
    const end = function () { if (startX === null) return; startX = null; if (x >= max() * 0.85) ov.style.display = "none"; knob.style.transition = "left .25s"; place(0); };
    knob.addEventListener("pointerup", end);
    knob.addEventListener("pointercancel", end);
    ["click", "touchstart", "touchmove", "wheel", "contextmenu"].forEach(function (t) {
      ov.addEventListener(t, function (e) { e.stopPropagation(); if (t !== "touchstart") e.preventDefault(); }, { passive: false });
    });
    ov._show = show;
    // Power button: when the phone screen comes back on, the page becomes visible again, so light up the slider.
    const wake = function () { if (document.visibilityState === "visible" && ov.style.display !== "none") show(); };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("pageshow", wake);
    window.addEventListener("focus", wake);
  }
  function blackButton() {
    if (!document.body) return setTimeout(blackButton, 200);
    if (document.getElementById("good-music-black-btn")) return;
    const b = document.createElement("button");
    b.id = "good-music-black-btn";
    b.type = "button";
    b.setAttribute("aria-label", "Black screen");
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("width", "22"); svg.setAttribute("height", "22"); svg.setAttribute("viewBox", "0 0 20 20");
    const c = document.createElementNS(NS, "circle");
    c.setAttribute("cx", "10"); c.setAttribute("cy", "10"); c.setAttribute("r", "8");
    c.setAttribute("fill", "none"); c.setAttribute("stroke", "#fff"); c.setAttribute("stroke-width", "2");
    const h = document.createElementNS(NS, "path");
    h.setAttribute("d", "M10 2a8 8 0 0 0 0 16z"); h.setAttribute("fill", "#fff");
    svg.append(c, h); b.append(svg);
    b.addEventListener("click", function (e) {
      e.preventDefault(); e.stopPropagation();
      if (!ov) buildBlack();
      ov.style.display = "block"; ov._show();
    }, true);
    document.body.appendChild(b);
  }
  blackButton();

  // ---------- Badge: shows the add-on is running ----------
  function badge() {
    if (!document.body) return setTimeout(badge, 200);
    const b = document.createElement("div");
    b.id = "good-music-badge";
    b.textContent = "Good Music v" + VERSION;
    document.body.appendChild(b);
    setTimeout(function () { b.style.opacity = "0"; }, 3000);
    setTimeout(function () { b.remove(); }, 4000);
  }
  badge();
})();
