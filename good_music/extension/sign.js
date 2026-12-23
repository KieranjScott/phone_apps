// Good Music: the box for signing with a finger after the PIN, and drawing a saved signature again. Used by Good Music's own
// screens and on YouTube's pages. A signature is a list of strokes, each a flat list of points: [x, y, x, y, ...].
"use strict";
function gmSvg(strokes, label) {
  const NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg");
  s.setAttribute("viewBox", "0 0 " + GM.SIGN_W + " " + GM.SIGN_H); s.setAttribute("role", "img"); s.setAttribute("aria-label", label);
  s.gmPath = function (pts) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("fill", "none"); p.setAttribute("stroke", "currentColor"); p.setAttribute("stroke-width", "4"); p.setAttribute("stroke-linecap", "round"); p.setAttribute("stroke-linejoin", "round");
    p.gmDraw = function () { let d = "M" + pts[0] + " " + pts[1]; for (let i = 2; i < pts.length; i += 2) d += "L" + pts[i] + " " + pts[i + 1]; p.setAttribute("d", d); };
    p.gmDraw(); s.append(p); return p;
  };
  strokes.forEach(s.gmPath);
  return s;
}
function gmPad() {   // {el, strokes(), clear()}
  let all = [], now = null, path = null;
  const el = gmSvg([], "Write your name or initials here");
  el.setAttribute("class", "gm-pad");
  const at = function (e) {
    const r = el.getBoundingClientRect(), put = function (v, max) { return Math.max(0, Math.min(max, Math.round(v * max))); };
    return [put((e.clientX - r.left) / r.width, GM.SIGN_W), put((e.clientY - r.top) / r.height, GM.SIGN_H)];
  };
  el.addEventListener("pointerdown", function (e) {
    e.preventDefault(); e.stopPropagation();
    if (now) return;   // one finger at a time
    el.setPointerCapture(e.pointerId); now = at(e); now.id = e.pointerId; all.push(now); path = el.gmPath(now);
  });
  el.addEventListener("pointermove", function (e) {
    if (!now || e.pointerId !== now.id) return;
    const p = at(e), n = now.length;
    if (Math.abs(p[0] - now[n - 2]) + Math.abs(p[1] - now[n - 1]) < 2) return;
    now.push(p[0], p[1]); path.gmDraw();
  });
  ["pointerup", "pointercancel"].forEach(function (t) { el.addEventListener(t, function (e) { if (now && e.pointerId === now.id) now = null; }); });
  ["touchstart", "touchmove"].forEach(function (t) { el.addEventListener(t, function (e) { e.stopPropagation(); e.preventDefault(); }, { passive: false }); });
  return { el: el, strokes: function () { return all.map(function (s) { return Array.from(s); }); }, clear: function () { all = []; now = null; el.replaceChildren(); } };
}
