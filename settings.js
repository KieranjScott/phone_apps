// Shared settings for all the phone apps.
// Kept in Chrome's storage on the phone, and can be exported to / imported from a small JSON file.
(function () {
  "use strict";
  const KEY = "phoneApps.settings.v1";
  const FILE = "phone_apps_settings.json";

  // The only settings that exist, with their types and defaults. Anything else in an imported file is ignored.
  const SCHEMA = {
    home: {
      favourites: { type: "favs", def: ["sensus_hri_register", "ebike_charge_timer"], label: "Home: favourites" },
      layout: { type: "layout", def: null, label: "Home: app and folder layout" },
      favScroll: { type: "number", def: 0, label: "Home: favourites scroll position" }
    },
    serialChecker: {
      serialColumn: { type: "string", def: "Serial Number", label: "Check Against List: serial number column" },
      statusColumn: { type: "string", def: "Status", label: "Check Against List: results column" },
      addSuffix: { type: "boolean", def: true, label: "Check Against List: add \" checked\" to the saved file's name" },
      pageStyle: { type: "string", def: "original", label: "Check Against List: page style" }
    },
    sensusHri: {
      numbersOnly: { type: "boolean", def: true, label: "Sensus HRI: digits only (letters switch off)" },
      specialChars: { type: "boolean", def: false, label: "Sensus HRI: include special characters" },
      removeSpaces: { type: "boolean", def: true, label: "Sensus HRI: remove spaces inside the number" },
      letterCase: { type: "string", def: "upper", label: "Sensus HRI: letters (upper = force capitals, asRead = keep as read)" },
      dupWarning: { type: "boolean", def: true, label: "Sensus HRI: warn about duplicate serial numbers" },
      unsavedWarning: { type: "boolean", def: true, label: "Sensus HRI: warn when taking a new photo before the read serial number is added to the file" },
      removals: { type: "removals", def: [], label: "Sensus HRI: text to remove from readings (start, anywhere or end; capitals ignored)" },
      autoAlign: { type: "boolean", def: true, label: "Sensus HRI SNo. Reader: auto-align photo when it loads" },
      angleMode: { type: "string", def: "auto", label: "Sensus HRI SNo. Reader: camera angle distortion correction method (auto, corner or match; starts on the last one used)" },
      photoItems: { type: "string", def: "t1,t2,bc,qr", label: "Sensus HRI: readings ticked on a new photo (t1 = Text 1, t2 = Text 2, bc = Barcode, qr = QR code)" },
      // Drop-down lists on the file screen, and the value currently picked in each.
      contracts: { type: "list", def: [], label: "Sensus HRI: contract list" },
      contract: { type: "string", def: "", label: "Sensus HRI: current contract" },
      equipmentTypes: { type: "list", def: [], label: "Sensus HRI: device type list" },
      equipmentType: { type: "string", def: "", label: "Sensus HRI: current device type" },
      locations: { type: "list", def: ["CCW Warehouse - Christchurch", "CCW Warehouse - Auckland", "QLDC Office / Warehouse", "Veolia Office", "Foleys Office", "Disposed", "Other"], label: "Sensus HRI: current location list" },
      location: { type: "string", def: "", label: "Sensus HRI: current location" },
      statuses: { type: "list", def: ["To Be Assessed - Retrieved from Field", "To Be Assessed - New", "To Be Assessed - Refurbished", "Under Assessment by CCW", "In Transit - RMA", "In Transit - Subcontractors", "Under Assessment by Kallipr", "Assessed by CCW - Waiting for RMA", "Assessed by CCW - Ready for Deployment", "Assessed by CCW - To Be Disposed"], label: "Sensus HRI: current status list" },
      status: { type: "string", def: "", label: "Sensus HRI: current status" },
      assessors: { type: "list", def: [], label: "Sensus HRI: updated by list" },
      assessedBy: { type: "string", def: "", label: "Sensus HRI: current updated by" },
      comments: { type: "list", def: [], label: "Sensus HRI: notes list" },
      comment: { type: "string", def: "", label: "Sensus HRI: current notes" }
    }
  };

  function readAll() {
    let raw = {};
    try { raw = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) { raw = {}; }
    return clean(raw);
  }
  function writeAll(all) {
    try { localStorage.setItem(KEY, JSON.stringify(all)); return true; } catch (e) { return false; }
  }
  // Keep only known settings of the right type; fill the rest with defaults.
  function clean(raw) {
    const out = {};
    for (const app of Object.keys(SCHEMA)) {
      out[app] = {};
      const src = (raw && typeof raw[app] === "object" && raw[app]) || {};
      for (const [k, spec] of Object.entries(SCHEMA[app])) {
        let v = src[k];
        if (spec.type === "string") v = typeof v === "string" ? v.slice(0, 100) : spec.def;
        else if (spec.type === "boolean") v = typeof v === "boolean" ? v : spec.def;
        else if (spec.type === "list") {
          // Up to 200 different text items, each up to 100 characters.
          const seen = new Set(), list = [];
          for (const item of Array.isArray(v) ? v : []) {
            if (typeof item !== "string") continue;
            const t = item.trim().slice(0, 100);
            if (t && !seen.has(t) && list.length < 200) { seen.add(t); list.push(t); }
          }
          v = list;
        } else if (spec.type === "number") {
          v = typeof v === "number" && isFinite(v) && v >= 0 && v < 1e6 ? v : spec.def;
        } else if (spec.type === "layout") {
          // Home screen order: tool folder names and folders ({ id, name, apps }), at most 40 items and 20 apps a folder.
          const id = x => typeof x === "string" && /^[a-z0-9_]{1,40}$/.test(x);
          if (!Array.isArray(v)) v = spec.def;
          else v = v.slice(0, 40).map(item => {
            if (id(item)) return item;
            if (item && typeof item === "object" && id(item.id) && typeof item.name === "string" && Array.isArray(item.apps))
              return { id: item.id, name: item.name.trim().slice(0, 40) || "Folder", apps: item.apps.filter(id).slice(0, 20) };
            return null;
          }).filter(Boolean);
        } else if (spec.type === "favs") {
          // Tool folder names only (letters, digits, underscores), no repeats, at most 20.
          const list = [];
          for (const item of Array.isArray(v) ? v : spec.def) {
            if (typeof item === "string" && /^[a-z0-9_]{1,40}$/.test(item) && !list.includes(item) && list.length < 20) list.push(item);
          }
          v = list;
        } else if (spec.type === "removals") {
          // Up to 50 items of text to remove, each up to 50 characters, with where to remove it.
          const seen = new Set(), list = [];
          for (const item of Array.isArray(v) ? v : []) {
            if (!item || typeof item.text !== "string") continue;
            const text = item.text.trim().slice(0, 50);
            const where = ["start", "anywhere", "end"].includes(item.where) ? item.where : "start";
            const key = text.toLowerCase() + "|" + where;
            if (text && !seen.has(key) && list.length < 50) { seen.add(key); list.push({ text, where }); }
          }
          v = list;
        }
        out[app][k] = v;
      }
    }
    return out;
  }

  const PhoneSettings = {
    schema: SCHEMA,
    all: readAll,
    get(app) { return readAll()[app]; },
    set(app, values) {
      const all = readAll();
      all[app] = Object.assign({}, all[app], values);
      writeAll(clean(all));
    },
    toFileText() {
      return JSON.stringify({ app: "phone_apps", version: 1, exported: new Date().toISOString(), settings: readAll() }, null, 2);
    },
    download() {
      const a = document.createElement("a");
      a.href = URL.createObjectURL(new Blob([PhoneSettings.toFileText()], { type: "application/json" }));
      a.download = FILE; document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    },
    async share() {
      const f = new File([PhoneSettings.toFileText()], FILE, { type: "application/json" });
      await navigator.share({ files: [f], title: FILE });
    },
    canShare() {
      try { return !!(navigator.canShare && navigator.canShare({ files: [new File(["{}"], FILE, { type: "application/json" })] })); } catch (e) { return false; }
    },
    // Returns the cleaned settings, or throws with a plain-English message.
    async importFile(file) {
      if (file.size > 300000) throw new Error("That file is too big to be a settings file.");
      let data;
      try { data = JSON.parse(await file.text()); } catch (e) { throw new Error("That file isn't a settings file."); }
      if (!data || data.app !== "phone_apps" || typeof data.settings !== "object") throw new Error("That file isn't a Phone Apps settings file.");
      const all = clean(data.settings);
      if (!writeAll(all)) throw new Error("Couldn't save the settings in this browser.");
      return all;
    },
    FILE
  };
  window.PhoneSettings = PhoneSettings;
})();
