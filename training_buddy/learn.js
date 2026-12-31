// Training Buddy: the rules for what to ask next and how hard each question is. No screens and no storage of questions here.
// The training clock is the phone's clock plus however far Fast forward has moved it.
// Levels: 1 Hard, 2 Medium, 3 Easy, 4 Known. A question never asked has asked = 0 and starts at Medium.
(function () {
  "use strict";
  const LEVELS = ["", "Hard", "Medium", "Easy", "Known"], MIN = 60000, DAY = 1440 * MIN;
  const WEIGHT = [0, 8, 4, 2, 1], CLOCK = "trainingBuddy.clock", PREFS = "trainingBuddy.practice", MANY = 4;
  // Settings, each with what is allowed. Gaps are Hard in minutes, the others in days.
  const RULES = {
    strict: ["idea", (v) => ["idea", "words", "exact"].includes(v)], reads: ["both", (v) => ["both", "points"].includes(v)],
    hard: [10, (v) => Number.isInteger(v) && v >= 1 && v <= 1440], medium: [1, (v) => Number.isInteger(v) && v >= 1 && v <= 365],
    easy: [7, (v) => Number.isInteger(v) && v >= 1 && v <= 365], known: [30, (v) => Number.isInteger(v) && v >= 1 && v <= 365]
  };
  const CHOICES = { from: "", group: "", mix: "existing", how: "flip" };   // the last choices on the Practise page

  const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
  function prefs() {
    const p = read(PREFS) || {}, out = {};
    for (const k in RULES) out[k] = RULES[k][1](p[k]) ? p[k] : RULES[k][0];
    for (const k in CHOICES) out[k] = typeof p[k] === "string" ? p[k] : CHOICES[k];
    return out;
  }
  const allowed = (k, v) => !!RULES[k] && RULES[k][1](v);
  const setPref = (k, v) => ((k in CHOICES || allowed(k, v)) ? write(PREFS, { ...prefs(), [k]: v }) : false);

  const offset = () => { const n = read(CLOCK); return Number.isFinite(n) && n > 0 ? n : 0; };
  const now = () => Date.now() + offset();
  const setOffset = (n) => write(CLOCK, Math.max(0, Math.round(n) || 0));
  function gap(level) { const p = prefs(); return [0, p.hard * MIN, p.medium * DAY, p.easy * DAY, p.known * DAY][level]; }

  // What an answer does to a question. It returns a changed copy, so a mark can be overruled by starting again from the old one.
  function after(it, mark, at) {
    const n = { ...it, asked: it.asked + 1, last: at };
    if (mark === "wrong") { n.level = 1; n.streak = 0; n.misses = it.misses + 1; }
    else if (mark === "partly") n.streak = 0;
    else { n.streak = it.streak + 1; if (n.streak >= 2) { n.level = Math.min(4, it.level + 1); n.streak = 0; n.misses = 0; } }
    n.due = at + gap(n.level);
    return n;
  }
  function shift(it, by) {
    const level = Math.min(4, Math.max(1, it.level + by));
    return level === it.level ? it : { ...it, level, streak: 0, due: it.asked ? it.last + gap(level) : 0 };
  }
  const ready = (it) => it.checked && !!it.question && !!it.answer;
  const fresh = (it) => !it.asked;
  const due = (it, at) => it.asked > 0 && it.due <= at;
  // At random, with harder ones more likely. The one just asked isn't repeated if there's any other.
  function pick(list, justAsked) {
    const from = list.length > 1 ? list.filter((x) => x.it.id !== justAsked) : list, total = from.reduce((t, x) => t + WEIGHT[x.it.level], 0);
    let r = Math.random() * total;
    return from.find((x) => (r -= WEIGHT[x.it.level]) < 0) || from[from.length - 1] || null;
  }
  // Moves the clock only as far as the next question
  function fastForward(list) {
    const next = Math.min(...list.filter((x) => x.it.asked).map((x) => x.it.due)), t = now();
    return Number.isFinite(next) && (next <= t || setOffset(offset() + next - t + 1));
  }

  const plain = (s) => String(s).normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/(\d),(?=\d{3})/g, "$1").replace(/[^\p{L}\p{N}.%/+-]+/gu, " ").replace(/\.(?!\d)/g, " ").replace(/\b(a|an|the)\b/g, " ").replace(/\s+/g, " ").trim();
  const matches = (it, said) => { const s = plain(said); return !!s && [it.answer, ...it.accepted].some((a) => plain(a) === s); };

  window.Learn = { LEVELS, MANY, prefs, setPref, allowed, RULES, offset, setOffset, now, gap, after, shift, ready, fresh, due, pick, fastForward, plain, matches };
})();
