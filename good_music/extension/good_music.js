// Good Music add-on for Firefox (Android or desktop).
// 1. Shorts: hidden by good_music.css; here we also send any Shorts link straight to the normal player
//    (so a Short opens as an ordinary video with no swipe-to-next-Short), and drop Shorts tiles the CSS misses.
// 2. Ads: while YouTube is playing an ad, the video is turned down to AD_VOLUME, then put back afterwards.
// This script only runs on YouTube pages. It makes no network requests and stores nothing.
(function () {
  "use strict";
  const VERSION = "0.1.0";
  const AD_VOLUME = 0.1;          // 10% during ads. Set to 0 to mute ads completely.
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
      if (v.volume !== AD_VOLUME && (ourVolume === null || v.volume === ourVolume || v.volume > AD_VOLUME)) {
        v.volume = AD_VOLUME;
        ourVolume = v.volume;
      }
    } else if (savedVolume !== null) {
      // Ad finished: put the volume back (unless the user moved it themselves during the ad).
      if (ourVolume === null || Math.abs(v.volume - ourVolume) < 0.01) v.volume = savedVolume;
      savedVolume = null; ourVolume = null;
    }
  }
  setInterval(checkAds, CHECK_EVERY_MS);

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
