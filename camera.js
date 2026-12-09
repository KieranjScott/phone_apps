// Shared camera helpers for the phone apps: tap to focus with a focus ring.
// Works where Chrome lets web pages steer the camera's focus (many Android phones); elsewhere it quietly does nothing.
(function () {
  "use strict";
  // Can this camera focus on a chosen point?
  function canFocus(track) {
    try {
      const c = track.getCapabilities ? track.getCapabilities() : {};
      const s = track.getSettings ? track.getSettings() : {};
      return !!((c.focusMode && c.focusMode.length) || "pointsOfInterest" in s || "pointsOfInterest" in c);
    } catch (e) { return false; }
  }
  let backTimer = 0;
  // x, y: 0..1 across the camera picture.
  async function focusAt(track, x, y) {
    const c = track.getCapabilities ? track.getCapabilities() : {};
    const modes = c.focusMode || [];
    const one = modes.includes("single-shot") ? "single-shot" : (modes.includes("continuous") ? "continuous" : undefined);
    const want = { pointsOfInterest: [{ x: Math.min(1, Math.max(0, x)), y: Math.min(1, Math.max(0, y)) }] };
    if (one) want.focusMode = one;
    try { await track.applyConstraints({ advanced: [want] }); }
    catch (e) { try { if (one) await track.applyConstraints({ advanced: [{ focusMode: one }] }); } catch (e2) { return false; } }
    // After a one-off focus, go back to following focus so moving the phone still stays sharp.
    clearTimeout(backTimer);
    if (one === "single-shot" && modes.includes("continuous")) {
      backTimer = setTimeout(() => { track.applyConstraints({ advanced: [{ focusMode: "continuous" }] }).catch(() => {}); }, 4000);
    }
    return true;
  }
  // Show a focus ring where you tapped (clientX/clientY), inside a positioned container.
  function ring(container, clientX, clientY) {
    const r = container.getBoundingClientRect();
    const d = document.createElement("div");
    d.setAttribute("aria-hidden", "true");
    d.style.cssText = `position:absolute;left:${clientX - r.left - 32}px;top:${clientY - r.top - 32}px;width:64px;height:64px;` +
      "border:2px solid #ffd400;border-radius:50%;pointer-events:none;transform:scale(1.4);opacity:1;transition:transform .2s ease-out,opacity .4s ease 0.9s;";
    container.append(d);
    requestAnimationFrame(() => { d.style.transform = "scale(1)"; d.style.opacity = "0"; });
    setTimeout(() => d.remove(), 1500);
  }
  // Point on a <video> shown with object-fit: cover (no other transform), as 0..1 across the camera picture.
  function coverPoint(video, clientX, clientY) {
    const r = video.getBoundingClientRect(), vw = video.videoWidth, vh = video.videoHeight;
    if (!vw || !vh) return null;
    const k = Math.max(r.width / vw, r.height / vh);
    return { x: ((clientX - r.left - r.width / 2) / k + vw / 2) / vw, y: ((clientY - r.top - r.height / 2) / k + vh / 2) / vh };
  }
  // Tap (a quick touch that doesn't move, with one finger) to focus. getTrack() returns the live track or null;
  // toPoint(clientX, clientY) gives 0..1 across the camera picture.
  function tapToFocus(el, getTrack, toPoint, container) {
    let down = null, fingers = 0;
    el.addEventListener("pointerdown", (e) => { fingers++; down = fingers === 1 ? { x: e.clientX, y: e.clientY, t: performance.now() } : null; });
    const end = async (e) => {
      fingers = Math.max(0, fingers - 1);
      const d = down; down = null;
      if (!d || e.type !== "pointerup" || performance.now() - d.t > 350 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) return;
      const track = getTrack(); if (!track || !canFocus(track)) return;
      const p = toPoint(e.clientX, e.clientY); if (!p) return;
      ring(container || el, e.clientX, e.clientY);
      focusAt(track, p.x, p.y);
    };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  }
  // Torch (the phone's flash used as a steady light): available on many Android phones' back camera.
  function hasTorch(track) {
    try { const c = track.getCapabilities ? track.getCapabilities() : {}; return !!c.torch; } catch (e) { return false; }
  }
  // Chrome quietly skips a torch request it can't do, so check the camera's settings afterwards to know it really changed.
  async function setTorch(track, on) {
    try { await track.applyConstraints({ advanced: [{ torch: !!on }] }); } catch (e) { return false; }
    try { const s = track.getSettings ? track.getSettings() : {}; if ("torch" in s) return !!s.torch === !!on; } catch (e) {}
    return hasTorch(track);
  }
  // Chrome often reports the torch only a moment after the picture starts, so check a few times.
  async function waitForTorch(track, tries = 6, gap = 250) {
    for (let i = 0; i < tries; i++) {
      if (track.readyState !== "live") return false;
      if (hasTorch(track)) return true;
      await new Promise(r => setTimeout(r, gap));
    }
    return hasTorch(track);
  }
  // Phones with several back cameras: Chrome may open one that has no flash beside it.
  // Try each back camera in turn and return a stream from the first one that offers the torch (or null).
  // Stop the current camera before calling this: many phones can't open two cameras at once.
  async function findTorchStream(curId, videoExtra) {
    let cams = [];
    try { cams = (await navigator.mediaDevices.enumerateDevices()).filter(d => d.kind === "videoinput"); } catch (e) { return null; }
    const front = /front|user|selfie|facing front/i;
    cams = cams.filter(d => d.deviceId && d.deviceId !== curId && !front.test(d.label || ""));
    for (const d of cams) {
      let s = null;
      try { s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { ...videoExtra, deviceId: { exact: d.deviceId } } }); } catch (e) { continue; }
      const t = s.getVideoTracks()[0];
      const fm = (t.getSettings().facingMode || "");
      if (fm !== "user" && await waitForTorch(t, 4, 200)) return s;
      s.getTracks().forEach(x => x.stop());
    }
    return null;
  }
  // The flash setting you last chose (on or off), shared by every page: Chrome turns the flash off when a picture is
  // taken or the camera closes, so each page turns it back on by itself the next time its camera starts.
  const TORCH_KEY = "phoneApps.torchWanted";
  function torchWanted() { try { return localStorage.getItem(TORCH_KEY) === "on"; } catch (e) { return false; } }
  function rememberTorch(on) { try { localStorage.setItem(TORCH_KEY, on ? "on" : "off"); } catch (e) {} }
  // Turn the flash back on for a camera that's just started, if it was on last time. True if it's now on.
  async function restoreTorch(track) {
    if (!track || !torchWanted() || !(await waitForTorch(track))) return false;
    return setTorch(track, true);
  }
  window.PhoneCamera = { canFocus, focusAt, ring, coverPoint, tapToFocus, hasTorch, setTorch, waitForTorch, findTorchStream, torchWanted, rememberTorch, restoreTorch };
})();
