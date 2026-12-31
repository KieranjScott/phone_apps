// Training Buddy: the square photo box. Take or choose a photo, drag the corners onto the page, then crop.
// Cropping straightens the page, and Two pages cuts an open book down the middle into a left and a right page.
// Each page is drawn as a fresh JPEG, which drops hidden details such as where the photo was taken.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const PHOTO_EDGE = 4000, PAGE_EDGE = 2400, QUALITY = 0.85, PAD = 22, ZOOM = 2.5, LOUPE = 110;
  const NAMES = ["Top left", "Top right", "Bottom right", "Bottom left", "Top middle", "Bottom middle"];
  const WHOLE = () => [[0, 0], [1, 0], [1, 1], [0, 1]];
  let stream = null, photo = null, pts = WHOLE(), two = false, pages = [], urls = [], source = "camera", turn = 0, locked = false;
  let changed = () => {}, failed = () => {};
  const track = () => (stream ? stream.getVideoTracks()[0] : null);

  function show() {
    const live = !!stream, crop = !!photo && !pages.length;
    $("video").hidden = !live; $("still").hidden = $("cropLines").hidden = $("corners").hidden = $("cropBtns").hidden = !crop;
    $("startBtns").hidden = live || !!photo; $("shutter").hidden = !live; $("retake").hidden = !pages.length;   // while cropping, Retake sits below, clear of the corners
   
    $("results").hidden = $("adjust").hidden = !pages.length;
    if (!live) $("torch").hidden = true;
    if (crop) draw();
    changed(pages.slice(), live || !!photo);
  }
  function dropPages() { urls.forEach((u) => URL.revokeObjectURL(u)); urls = []; pages = []; $("results").replaceChildren(); }
  function stop() { turn++; if (stream) stream.getTracks().forEach((t) => t.stop()); stream = null; $("video").srcObject = null; }
  function clear() { stop(); dropPages(); photo = null; $("still").width = $("still").height = 0; pts = WHOLE(); two = false; show(); }

  function keep(pic, w, h) {
    const k = Math.min(1, PHOTO_EDGE / Math.max(w, h)), c = document.createElement("canvas");
    c.width = Math.round(w * k); c.height = Math.round(h * k);
    c.getContext("2d", { willReadFrequently: true }).drawImage(pic, 0, 0, c.width, c.height);
    clear(); photo = c; show();
  }

  // ---- Corners ----
  // Where the photo sits inside the square, leaving room round the edge to get hold of a corner
  function place() {
    const s = $("photoBox").clientWidth, k = (s - PAD * 2) / Math.max(photo.width, photo.height), w = photo.width * k, h = photo.height * k;
    return { s, w, h, x: (s - w) / 2, y: (s - h) / 2 };
  }
  const quads = (p) => (two ? [[p[0], p[4], p[5], p[3]], [p[4], p[1], p[2], p[5]]] : [p.slice(0, 4)]);
  const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
  function draw() {
    const f = place(), c = $("still"), dpr = Math.min(3, devicePixelRatio || 1), at = ([x, y]) => [f.x + x * f.w, f.y + y * f.h];
    c.width = c.height = Math.round(f.s * dpr);
    c.getContext("2d").drawImage(photo, f.x * dpr, f.y * dpr, f.w * dpr, f.h * dpr);
    $("cropLines").setAttribute("viewBox", `0 0 ${f.s} ${f.s}`);
    const d = quads(pts).map((q) => "M" + q.map((p) => at(p).map((n) => n.toFixed(1)).join(" ")).join("L") + "Z").join("");
    $("cropLines").querySelectorAll("path").forEach((p) => p.setAttribute("d", d));
    $("corners").querySelectorAll("button").forEach((b, i) => {
      b.hidden = i > 3 && !two; if (!pts[i]) return;
      const [x, y] = at(pts[i]); b.style.left = x + "px"; b.style.top = y + "px";
    });
    $("oneBtn").setAttribute("aria-pressed", String(!two)); $("twoBtn").setAttribute("aria-pressed", String(two));
  }
  // A move that would fold the page over itself is ignored
  function move(i, x, y) {
    const next = pts.slice(); next[i] = [Math.min(1, Math.max(0, x)), Math.min(1, Math.max(0, y))];
    if (quads(next).every(Straighten.usable)) { pts = next; draw(); }
  }
  // The finger covers the corner, so a magnified view of it shows in the opposite top corner of the square
  function magnify(i) {
    const c = $("loupe"), n = c.width, f = place(), part = LOUPE / ZOOM / f.w * photo.width, g = c.getContext("2d");
    const [x, y] = pts[i];
    g.fillStyle = "#000"; g.fillRect(0, 0, n, n);
    g.drawImage(photo, x * photo.width - part / 2, y * photo.height - part / 2, part, part, 0, 0, n, n);
    g.strokeStyle = "#00ff00"; g.lineWidth = 2; g.beginPath(); g.moveTo(n / 2, 0); g.lineTo(n / 2, n); g.moveTo(0, n / 2); g.lineTo(n, n / 2); g.stroke();
    c.style.left = f.x + x * f.w > f.s / 2 ? "8px" : "auto"; c.style.right = c.style.left === "auto" ? "8px" : "auto"; c.hidden = false;
  }
  function corner(name, i) {
    const b = document.createElement("button"); let last = null;
    b.type = "button"; b.setAttribute("aria-label", `${name} corner. Drag it, or use the arrow keys`);
    b.onpointerdown = (e) => { if (last || locked) return; b.setPointerCapture(e.pointerId); last = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp }; magnify(i); };
    // The corner moves with the finger, not to it. Slow is fine control, fast is full speed, as on the other photo pages.
    b.onpointermove = (e) => {
      if (!last || e.pointerId !== last.id || !photo) return;
      const dx = e.clientX - last.x, dy = e.clientY - last.y, speed = Math.hypot(dx, dy) / Math.max(1, e.timeStamp - last.t);
      const gain = Math.min(1, 0.4 + speed * 1.5), f = place();
      last = { id: e.pointerId, x: e.clientX, y: e.clientY, t: e.timeStamp };
      move(i, pts[i][0] + dx * gain / f.w, pts[i][1] + dy * gain / f.h); magnify(i);
    };
    b.onpointerup = b.onpointercancel = b.onlostpointercapture = () => { last = null; $("loupe").hidden = true; };
    b.onkeydown = (e) => {
      const s = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key]; if (!s || locked) return;
      e.preventDefault(); move(i, pts[i][0] + s[0] * 0.005, pts[i][1] + s[1] * 0.005);
    };
    return b;
  }
  function setTwo(on) {
    two = on; pts = pts.slice(0, 4);
    if (on) pts.push(mid(pts[0], pts[1]), mid(pts[3], pts[2]));
    draw();
  }
  function rotate() {   // a quarter turn clockwise, taking the corners along
    const c = document.createElement("canvas"), g = c.getContext("2d", { willReadFrequently: true });
    c.width = photo.height; c.height = photo.width; g.translate(c.width, 0); g.rotate(Math.PI / 2); g.drawImage(photo, 0, 0);
    const r = ([x, y]) => [1 - y, x]; pts = [pts[3], pts[0], pts[1], pts[2]].map(r); photo = c; setTwo(two);
  }
  async function crop() {
    const mine = turn, made = [];
    failed(""); $("cropBtn").disabled = true;
    try {
      for (const q of quads(pts)) {
        const c = Straighten.cut(photo, q, PAGE_EDGE), b = await new Promise((r) => c.toBlob(r, "image/jpeg", QUALITY));
        if (!b) throw new Error("no picture"); made.push(b);
      }
      if (mine === turn) setPages(made);
    } catch (e) { if (mine === turn) failed("The page couldn't be cropped. Take the photo again."); }
    finally { $("cropBtn").disabled = false; }
  }
  function setPages(list) {
    dropPages(); pages = list;
    $("results").append(...list.map((b, i) => {
      const m = document.createElement("img"), u = URL.createObjectURL(b); urls.push(u); m.src = u;
      m.alt = list.length > 1 ? (i ? "Right page" : "Left page") : "The cropped page"; return m;
    }));
    show();
  }

  // ---- Camera and gallery ----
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
    $("corners").append(...NAMES.map(corner));
    $("camBtn").onclick = camera; $("pickBtn").onclick = gallery;
    $("retake").onclick = $("cropRetake").onclick = () => (source === "camera" ? camera() : gallery());
    $("oneBtn").onclick = () => setTwo(false); $("twoBtn").onclick = () => { if (!two) setTwo(true); };
    $("rotateBtn").onclick = rotate; $("cropBtn").onclick = crop;
    $("adjust").onclick = () => { failed(""); dropPages(); show(); };
    addEventListener("resize", () => { if (photo && !pages.length) draw(); });
    $("pick").onchange = async () => {
      const f = $("pick").files[0]; if (!f) return;
      const mine = turn;
      failed("");
      try { const b = await createImageBitmap(f); if (mine === turn) keep(b, b.width, b.height); b.close(); }
      catch (e) { failed("Chrome can't open that picture. Choose a JPEG or PNG photo."); }
    };
    $("shutter").onclick = () => { const v = $("video"); if (v.videoWidth) keep(v, v.videoWidth, v.videoHeight); };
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
  window.PagePhoto = { init, clear, setPages, lock(on) { locked = on; $("retake").disabled = $("adjust").disabled = on; } };
})();
