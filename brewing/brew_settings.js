// brew_settings.js - Brew Planner's settings table, and the check applied to every config file. See README.md.
(function () {
  "use strict";
  const CAL = "Brew Planner - Calendar", INT = "Brew Planner - Interpretation", DAY = "Brew Planner - Brew Day",
    MIN = "Brew Planner - Task Minutes", WIN = "Brew Planner - Window";
  const pick = (def, label, options) => ({ type: "choice", def, label, options });
  const flag = (def, label) => ({ type: "boolean", def, label });
  const num = (def, min, max, unit, label) => ({ type: "number", def, min, max, unit, label });
  const time = (def, label) => ({ type: "time", def, label });
  const hidden = (spec) => Object.assign(spec, { hidden: true });   // remembered, but not shown on the Settings screen

  const TABLE = {
    [CAL]: {
      week_start: pick("mon", "Week starts on", { sat: "Saturday", sun: "Sunday", mon: "Monday" }),
      view: hidden(pick("month", "Calendar view", { month: "Month", week: "Week", list: "List" })),
      show_default: hidden(flag(true, "Show where the recipe had it")),
      show_adjusted: hidden(flag(true, "Show batches")),
      show_personal: hidden(flag(true, "Show personal and work")),
      move_mode: pick("one", "Moving an activity moves", { one: "Only that activity", later: "That activity and everything after it" })
    },
    [INT]: {
      day_source: pick("durations", "Work out day numbers from", { durations: "Step lengths in the profile", written: "\"Day N\" written in the step names" }),
      split_steps: flag(true, "Split a step that describes several jobs into separate activities"),
      dry_hop_source: pick("profile", "Take the dry hop day from", { profile: "Fermentation profile", hops: "Hop list" }),
      setpoint_changes: flag(true, "Add temperature and pressure changes the step names don't mention"),
      brew_day_layout: pick("single", "Show brew day as", { single: "One entry with a timetable inside", stages: "A separate entry for each stage" })
    },
    [DAY]: {
      brew_start: time("09:00", "Brew day starts at"),
      task_start: time("18:00", "Other activities start at"),
      prep_days: num(1, 0, 14, "days", "Prepare before brew day (0 = no prep entry)"),
      starter_days: num(2, 1, 14, "days", "Make a yeast starter before brew day, if the recipe has one"),
      condition_days: num(14, 0, 365, "days", "Condition after packaging (0 = no ready-to-drink entry)"),
      heat_minutes: num(40, 0, 300, "minutes", "Set up and heat strike water"),
      sparge_minutes: num(20, 0, 300, "minutes", "Sparge"),
      boil_up_minutes: num(30, 0, 300, "minutes", "Heat to the boil"),
      chill_minutes: num(30, 0, 300, "minutes", "Chill"),
      pitch_minutes: num(15, 0, 300, "minutes", "Transfer and pitch yeast"),
      clean_minutes: num(45, 0, 300, "minutes", "Clean up")
    },
    [MIN]: {
      prep: num(45, 1, 600, "minutes", "Preparation"),
      starter: num(30, 1, 600, "minutes", "Yeast starter"),
      dryhop: num(20, 1, 600, "minutes", "Dry hop"),
      dump: num(15, 1, 600, "minutes", "Dump trub or yeast"),
      reading: num(15, 1, 600, "minutes", "Take a reading"),
      temp: num(5, 1, 600, "minutes", "Change temperature"),
      pressure: num(5, 1, 600, "minutes", "Change pressure"),
      crash: num(5, 1, 600, "minutes", "Cold crash"),
      finings: num(15, 1, 600, "minutes", "Add finings"),
      addition: num(10, 1, 600, "minutes", "Other addition"),
      package: num(120, 1, 600, "minutes", "Package (keg or bottle)"),
      other: num(15, 1, 600, "minutes", "Anything else")
    },
    [WIN]: {
      tab: hidden(pick("review", "Open screen", { review: "Recipes", batches: "Batches", calendar: "Calendar", settings: "Settings" })),
      recipe_view: hidden(pick("list", "Recipe view", { list: "List", calendar: "Calendar" })),
      split_wide: hidden(num(50, 20, 80, "%", "Divider position, side by side")),
      split_wide_default: hidden(num(50, 20, 80, "%", "Default divider position, side by side")),
      split_tall: hidden(num(45, 20, 80, "%", "Divider position, stacked")),
      split_tall_default: hidden(num(45, 20, 80, "%", "Default divider position, stacked"))
    }
  };

  function allowed(spec) {
    if (spec.type === "choice") return "one of: " + Object.keys(spec.options).join(", ");
    if (spec.type === "boolean") return "true or false";
    if (spec.type === "time") return "a 24-hour time such as 09:00";
    return `a whole number from ${spec.min} to ${spec.max}`;
  }
  function valid(spec, v) {
    if (spec.type === "choice") return typeof v === "string" && Object.prototype.hasOwnProperty.call(spec.options, v);
    if (spec.type === "boolean") return typeof v === "boolean";
    if (spec.type === "time") return typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
    return Number.isInteger(v) && v >= spec.min && v <= spec.max;
  }
  // Missing settings get their default. Bad ones are reported, never quietly replaced.
  function check(raw, fileName) {
    const values = {}, added = [], errors = [];
    const isObj = (x) => !!x && typeof x === "object" && !Array.isArray(x);
    if (!isObj(raw)) return { values: defaults(), added, errors: [`${fileName}: "settings" is missing or isn't a set of sections. Choose another file, or reset the settings.`] };
    for (const [section, keys] of Object.entries(TABLE)) {
      values[section] = {};
      if (section in raw && !isObj(raw[section])) { errors.push(`${fileName}, section "${section}": this should be a group of settings.`); continue; }
      const src = raw[section] || {};
      for (const [key, spec] of Object.entries(keys)) {
        if (!(key in src)) { values[section][key] = spec.def; added.push(`${section} / ${key}`); }
        else if (valid(spec, src[key])) values[section][key] = src[key];
        else errors.push(`${fileName}, section "${section}", setting "${key}" is ${JSON.stringify(src[key])}. It must be ${allowed(spec)}.`);
      }
    }
    return { values, added, errors };
  }
  function defaults() {
    const out = {};
    for (const [s, keys] of Object.entries(TABLE)) { out[s] = {}; for (const [k, spec] of Object.entries(keys)) out[s][k] = spec.def; }
    return out;
  }
  window.BrewSettings = { TABLE, CAL, INT, DAY, MIN, WIN, check, defaults, valid, allowed };
})();
