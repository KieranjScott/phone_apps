// Training Buddy: the square photo box. Start camera or Use a photo, then Retake goes back to whichever was used last.
// The picture is redrawn as a fresh JPEG, which shrinks it and drops hidden details such as where it was taken.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MAX_EDGE = 2400, QUALITY = 0.85;
  let stream = null, photo = null, url = "", source = "camera", turn = 0, changed = () => {}, failed = () => {};
  const track = () => (stream ? stream.getVideoTracks()[0] : null);

  function show() {
    const live = !!stream;
    $("video").hidden = !live; $("still").hidden = !photo;
    $("startBtns").hidden = live || !!photo; $("shutter").hidden = !live; $("retake").hidden = !photo;
    if (!live) $("torch").hidden = true;
    changed(photo);
  }
  function stop() { turn++; if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; $("video").srcObject = null; }
  function clear() { stop(); photo = null; if (url) URL.revokeObjectURL(url); url = ""; $("still").removeAttribute("src"); show(); }

  async function keep(pic, w, h) {
    const k = Math.min(1, MAX_EDGE / Math.max(w, h)), c = document.createElement("canvas");
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext("2d").drawImage(pic, 0, 0, c.width, c.height);
    const b = await new Promise((r) => c.toBlob(r, "image/jpeg", QUALITY));
    if (!b) throw new Error("The photo couldn't be read. Try another one.");
    clear(); photo = b; url = URL.createObjectURL(b); $("still").src = url; show();
  }
  async function camera() {
    source = "camera"; clear(); failed("");
    const mine = turn;
    try {
      const s = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: "environment" }, width: { ideal: 3840 }, height: { ideal: 2160 } } });
      if (mine !== turn) { s.getTracks().forEach((t) => t.stop()); return; }   // the page was left while Chrome was asking
      stream = s; $("video").srcObject = s; await $("video").play(); show();
      const t = track(), on = await PhoneCamera.restoreTorch(t);
      if (t && t === track() && await PhoneCamera.waitForTorch(t) && t === track()) { $("torch").hidden = false; $("torch").setAttribute("aria-pressed", String(on)); }
    } catch (e) {
      if (mine !== turn) return;
      clear();
      failed(e && e.name === "NotAllowedError" ? "Chrome isn't allowed to use the camera. Allow it in Chrome's site settings, or tap Use a photo." : "The camera couldn't be started. Tap Use a photo instead.");
    }
  }
  function gallery() { source = "gallery"; $("pick").value = ""; $("pick").click(); }

  function init(onChange, onError) {
    changed = onChange; failed = onError;
    $("camBtn").onclick = camera; $("pickBtn").onclick = gallery;
    $("retake").onclick = () => (source === "camera" ? camera() : gallery());
    $("pick").onchange = async () => {
      const f = $("pick").files[0]; if (!f) return;
      const mine = turn;
      failed("");
      try { const b = await createImageBitmap(f); if (mine === turn) await keep(b, b.width, b.height); b.close(); }
      catch (e) { failed("Chrome can't open that picture. Choose a JPEG or PNG photo."); }
    };
    $("shutter").onclick = async () => {
      const v = $("video"); if (!v.videoWidth) return;
      try { await keep(v, v.videoWidth, v.videoHeight); } catch (e) { failed(e.message); }
    };
    $("torch").onclick = async () => {
      const want = $("torch").getAttribute("aria-pressed") !== "true";
      if (await PhoneCamera.setTorch(track(), want)) { $("torch").setAttribute("aria-pressed", String(want)); PhoneCamera.rememberTorch(want); }
    };
    // The whole camera picture shows inside the square, so work out where on it the tap landed
    PhoneCamera.tapToFocus($("video"), track, (x, y) => {
      const v = $("video"), r = v.getBoundingClientRect(), k = Math.min(r.width / v.videoWidth, r.height / v.videoHeight);
      const px = ((x - r.left - r.width / 2) / k + v.videoWidth / 2) / v.videoWidth, py = ((y - r.top - r.height / 2) / k + v.videoHeight / 2) / v.videoHeight;
      return px >= 0 && px <= 1 && py >= 0 && py <= 1 ? { x: px, y: py } : null;
    }, $("photoBox"));
  }
  window.PagePhoto = { init, clear, lock(on) { $("retake").disabled = on; } };
})();
