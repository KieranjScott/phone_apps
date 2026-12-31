// Training Buddy: cuts a four-cornered area out of a photo and straightens it into a flat, upright page.
// The same perspective sums as the Sensus HRI reader's Fix angle, all the app's own code. Corners run top left,
// top right, bottom right, bottom left, as fractions (0 to 1) of the photo's width and height.
(function () {
  "use strict";
  // The matrix taking a unit square's corners to the four corners q (Heckbert's method)
  function squareTo(q) {
    const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
    const dx1 = x1 - x2, dx2 = x3 - x2, dx3 = x0 - x1 + x2 - x3, dy1 = y1 - y2, dy2 = y3 - y2, dy3 = y0 - y1 + y2 - y3;
    const den = dx1 * dy2 - dx2 * dy1, g = (dx3 * dy2 - dx2 * dy3) / den, h = (dx1 * dy3 - dx3 * dy1) / den;
    return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h];
  }
  // How big the straightened page comes out: the longer of each pair of opposite sides, in photo pixels
  function size(q, w, h) {
    const len = (a, b) => Math.hypot((a[0] - b[0]) * w, (a[1] - b[1]) * h);
    return { w: Math.max(len(q[0], q[1]), len(q[3], q[2])), h: Math.max(len(q[0], q[3]), len(q[1], q[2])) };
  }
  // Usable: the right way round, doesn't fold over itself, and no corner is almost flat
  function usable(q) {
    return q.every((a, i) => {
      const b = q[(i + 1) % 4], c = q[(i + 2) % 4], ux = b[0] - a[0], uy = b[1] - a[1], vx = c[0] - b[0], vy = c[1] - b[1];
      const l = Math.hypot(ux, uy), m = Math.hypot(vx, vy);
      return l > 0.05 && m > 0.05 && (ux * vy - uy * vx) / (l * m) > 0.15;
    });
  }
  // Each pixel of the new page blends the 4 nearest pixels of the spot it comes from
  function cut(canvas, q, maxEdge) {
    const W = canvas.width, H = canvas.height, s = size(q, W, H), k = Math.min(1, maxEdge / Math.max(s.w, s.h));
    const w = Math.max(1, Math.round(s.w * k)), h = Math.max(1, Math.round(s.h * k)), M = squareTo(q);
    const src = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, W, H).data;
    const out = document.createElement("canvas"); out.width = w; out.height = h;
    const g = out.getContext("2d"), img = g.createImageData(w, h), d = img.data;
    for (let y = 0; y < h; y++) {
      const v = (y + 0.5) / h;
      for (let x = 0; x < w; x++) {
        const u = (x + 0.5) / w, z = M[6] * u + M[7] * v + 1;
        const X = Math.min(W - 1.001, Math.max(0, (M[0] * u + M[1] * v + M[2]) / z * W - 0.5)), Y = Math.min(H - 1.001, Math.max(0, (M[3] * u + M[4] * v + M[5]) / z * H - 0.5));
        const x0 = X | 0, y0 = Y | 0, fx = X - x0, fy = Y - y0, a = (y0 * W + x0) * 4, b = a + 4, c = a + W * 4, e = c + 4, o = (y * w + x) * 4;
        for (let i = 0; i < 3; i++) d[o + i] = (src[a + i] * (1 - fx) + src[b + i] * fx) * (1 - fy) + (src[c + i] * (1 - fx) + src[e + i] * fx) * fy;
        d[o + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    return out;
  }
  window.Straighten = { cut, usable };
})();
