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
        return o;
      });
    // A small copy of the photo the template was made on (a JPEG), so it can be opened and improved later.
    const photo = typeof t.photo === "string" && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/.test(t.photo) && t.photo.length < 1500000 ? t.photo : "";
    return { name: t.name.trim().replace(/\s+/g, " ").slice(0, 40), w: Math.round(+t.w), h: Math.round(+t.h), outline: poly(t.outline),
      lines: polys(t.lines), shapes: polys(t.shapes), boxes, fills: {}, features, photo, created: String(t.created || "").slice(0, 40) };
  }
  function all() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { raw = {}; }
    const out = {};
    for (const [id, t] of Object.entries(raw)) { const c = clean(t); if (c && /^[\w-]{1,40}$/.test(id)) out[id] = c; }
    return out;
  }
  function saveAll(a) { try { localStorage.setItem(KEY, JSON.stringify(a)); return true; } catch (e) { return false; } }
  const PhoneTemplates = {
    all, saveAll, clean, FILE,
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
