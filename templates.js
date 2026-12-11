// Templates made with Create Template from Photo: kept on this phone, exported and imported as one JSON file.
//
//   PhoneTemplates.all()             { id: template } (cleaned)
//   PhoneTemplates.saveAll(all)      write them back; false if the phone's storage is full
//   PhoneTemplates.toFileText()      the export file's text
//   PhoneTemplates.importText(text)  merge a file in: same name replaces, new names are added → { added, replaced }
//   PhoneTemplates.FILE              the export file's name
(function () {
  "use strict";
  const KEY = "phoneApps.templates", FILE = "phone_apps_templates.json";
  const num = (q) => [Math.min(1, Math.max(0, +q[0] || 0)), Math.min(1, Math.max(0, +q[1] || 0))];
  const poly = (p) => (Array.isArray(p) ? p : []).filter(Array.isArray).slice(0, 400).map(num);
  const polys = (a) => (Array.isArray(a) ? a : []).filter(Array.isArray).slice(0, 50).map(poly);
  const TYPES = ["serial", "barcode", "qr"];
  // Keep only what a template should have, with numbers where numbers belong. Returns null if it isn't a template.
  function clean(t) {
    if (!t || typeof t !== "object" || typeof t.name !== "string" || !t.name.trim() || !Array.isArray(t.outline) || !(+t.w > 0) || !(+t.h > 0)) return null;
    const boxes = {};
    for (const b of ["Serial", "Barcode", "QR code"]) if (t.boxes && Array.isArray(t.boxes[b])) boxes[b] = poly(t.boxes[b]);
    // Each feature: type and label, with its box as 4 corners (poly) and turn (angle); older saves have box = [left, top, right, bottom].
    const features = (Array.isArray(t.features) ? t.features : []).filter(f => f && TYPES.includes(f.type) && ((Array.isArray(f.poly) && f.poly.length === 4) || (Array.isArray(f.box) && f.box.length === 4)))
      .slice(0, 50).map(f => {
        const o = { type: f.type, label: String(f.label || "").slice(0, 40) };
        if (Array.isArray(f.poly) && f.poly.length === 4) { o.poly = poly(f.poly); o.angle = Math.max(-360, Math.min(360, +f.angle || 0)); }
        else o.box = f.box.map(v => Math.min(1, Math.max(0, +v || 0)));
        if (f.bend != null && Number.isFinite(+f.bend)) o.bend = Math.max(-0.6, Math.min(0.6, +f.bend));   // curved box
        if (Array.isArray(f.lab) && f.lab.length === 2) { const q = poly([f.lab]); if (q.length) o.lab = q[0]; }   // where its name label was moved to
        return o;
      });
    // A small copy of the photo the template was made on (a JPEG), so it can be opened and improved later.
    const photo = typeof t.photo === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(t.photo) && t.photo.length < 1500000 ? t.photo : "";
    return { name: t.name.trim().replace(/\s+/g, " ").slice(0, 40), w: Math.round(+t.w), h: Math.round(+t.h), outline: poly(t.outline),
      lines: polys(t.lines), shapes: polys(t.shapes), boxes, fills: {}, features, photo,
      // Alignment marks: guides for lining photos up by eye (never read). Open lines need 2 points, closed shapes 3.
      marks: (Array.isArray(t.marks) ? t.marks : []).filter(m => m && Array.isArray(m.pts)).slice(0, 50)
        .map(m => ({ pts: poly(m.pts), closed: !!m.closed })).filter(m => m.pts.length >= (m.closed ? 3 : 2)),
      // Match points: numbered spots used by Register's Angle → Match points.
      points: poly(t.points).slice(0, 20), created: String(t.created || "").slice(0, 40) };
  }
  function all() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { raw = {}; }
    const out = {};
    for (const [id, t] of Object.entries(raw)) { const c = clean(t); if (c && /^[\w-]{1,40}$/.test(id)) out[id] = c; }
    return out;
  }
  function saveAll(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); return true; } catch (e) { return false; } }
  // A target box ("band"): its 4 corners [top-left, top-right, bottom-right, bottom-left] in pixels, each placed freely,
  // plus bend = how far the middle is pushed sideways, as a fraction of the box's length (+ = towards the bottom edge).
  // The top edge runs from the top-left to the top-right corner and the bottom edge from bottom-left to bottom-right,
  // each as a smooth arc bent the same amount (straight lines when bend is 0). A point part-way along is matched
  // between the two edges by distance along the middle line, so the text is evenly spaced when it's straightened.
  //   b.at(u, v)      point at u along (0 = left end, 1 = right end) and v across (-0.5 = top edge, 0.5 = bottom edge);
  //                   u and v a little outside those ranges give a margin round the box
  //   b.outline(k)    the band's edge as one closed list of points
  //   b.arc, b.h      length of the middle line, average height; b.mid, b.M, b.n0, b.len for the bend handle
  function band(poly, bend) {
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const L = mid(poly[0], poly[3]), R = mid(poly[1], poly[2]);
    const dx = R[0] - L[0], dy = R[1] - L[1], len = Math.hypot(dx, dy) || 1, n0 = [-dy / len, dx / len];
    const h = (Math.hypot(poly[3][0] - poly[0][0], poly[3][1] - poly[0][1]) + Math.hypot(poly[2][0] - poly[1][0], poly[2][1] - poly[1][1])) / 2;
    const s = (+bend || 0) * len;
    // Quadratic arc from a to b, its middle pushed s along n0.
    const arcFn = (a, b) => { const m = mid(a, b), c = [m[0] + 2 * s * n0[0], m[1] + 2 * s * n0[1]];
      return (t) => { const p = (1 - t) * (1 - t), q = 2 * (1 - t) * t, r = t * t; return [p * a[0] + q * c[0] + r * b[0], p * a[1] + q * c[1] + r * b[1]]; }; };
    const top = arcFn(poly[0], poly[1]), bot = arcFn(poly[3], poly[2]), mline = arcFn(L, R);
    const N = 200, cum = [0]; let pp = mline(0);
    for (let i = 1; i <= N; i++) { const q = mline(i / N); cum.push(cum[i - 1] + Math.hypot(q[0] - pp[0], q[1] - pp[1])); pp = q; }
    const arc = cum[N] || 1;
    const tAt = (u) => {   // distance along the middle line → curve parameter (straight on past the ends)
      if (u <= 0 || u >= 1) return u;
      const want = u * arc; let lo = 0, hi = N; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (cum[m] < want) lo = m; else hi = m; }
      return (lo + (want - cum[lo]) / ((cum[hi] - cum[lo]) || 1)) / N;
    };
    const at = (u, v) => { const t = tAt(u), a = top(t), b = bot(t), k = v + 0.5; return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k]; };
    const edge = (v, k) => Array.from({ length: k + 1 }, (_, i) => at(i / k, v));
    return { arc, h, len, M: mid(L, R), n0, mid: mline(0.5), at, outline: (k = 24) => edge(-0.5, k).concat(edge(0.5, k).reverse()) };
  }
  const PhoneTemplates = {
    all, saveAll, clean, FILE, band,
    toFileText() { return JSON.stringify({ app: "phone_apps", kind: "templates", version: 1, exported: new Date().toISOString(), templates: Object.values(all()) }, null, 2); },
    importText(text) {
      let data;
      try { data = JSON.parse(text); } catch (e) { throw new Error("That file isn't a templates file."); }
      if (!data || data.app !== "phone_apps" || data.kind !== "templates" || !Array.isArray(data.templates)) throw new Error("That file isn't a Phone Apps templates file.");
      const cur = all(); let added = 0, replaced = 0;
      for (const t of data.templates.slice(0, 200)) {
        const c = clean(t); if (!c) continue;
        const id = Object.keys(cur).find(k => cur[k].name.toLowerCase() === c.name.toLowerCase());
        if (id) { cur[id] = c; replaced++; } else { cur["t" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6)] = c; added++; }
      }
      if (!added && !replaced) throw new Error("There were no templates in that file.");
      if (!saveAll(cur)) throw new Error("Couldn't save the templates: this phone's storage for the site is full.");
      return { added, replaced };
    }
  };
  window.PhoneTemplates = PhoneTemplates;
})();
