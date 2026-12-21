// Good Music add-on for Firefox (Android or desktop).
// 1. Shorts: hidden by good_music.css; here we also send any Shorts link straight to the normal player
//    (so a Short opens as an ordinary video with no swipe-to-next-Short), and drop Shorts tiles the CSS misses.
// 2. Ads: while YouTube is playing an ad, the video is turned down to AD_SCALE of its normal volume and sped up to
//    AD_SPEED, and the Skip button is tapped as soon as it appears; volume and speed are put back afterwards.
// 3. Black screen: the small ◐ button turns the page black while the music keeps playing; drag the knob to wake.
// This script only runs on YouTube pages. It makes no network requests and stores nothing.
(function () {
  "use strict";
  const VERSION = "0.4.0";
  const AD_SCALE = 0.05;          // ads play at 5% of whatever the volume was before the ad. Set to 0 to mute ads.
  const AD_SPEED = 16;            // ads play 16 times faster (the most browsers allow). Set to 1 for normal speed.
  const CHECK_EVERY_MS = 300;     // how often to check whether an ad is playing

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
      if (savedVolume === null) savedVolume = v.volume;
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
    track.style.cssText = "position:absolute;left:50%;bottom:28px;transform:translateX(-50%);width:min(80vw,320px);height:52px;border-radius:26px;background:#0d0d0d;border:1px solid #1c1c1c;opacity:.35;transition:opacity .4s";
    const label = document.createElement("div");
    label.textContent = "slide to wake  \u203A";
    label.style.cssText = "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#3a3a3a;font:600 15px system-ui,sans-serif;letter-spacing:.05em;pointer-events:none";
    const knob = document.createElement("div");
    knob.style.cssText = "position:absolute;left:4px;top:4px;width:44px;height:44px;border-radius:50%;background:#262626;box-shadow:0 0 0 1px #333 inset";
    track.append(label, knob); ov.append(track); document.body.append(ov);
    const show = function () { track.style.opacity = "1"; clearTimeout(hideT); hideT = setTimeout(function () { track.style.opacity = ".35"; }, 4000); };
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
