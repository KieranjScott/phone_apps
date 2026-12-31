// Training Buddy: the Practice page. Train shows points to learn; Review asks about them and marks the answers.
// What to ask next, and what an answer does to a question's level, are decided in learn.js.
// A session stays in memory while the app is open, so leaving the page and coming back keeps your place.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const MARKS = { right: "Right", partly: "Partly right", wrong: "Not quite" };
  let S = null, pool = [], refs = [], waiting = 0, loop = 0, paused = false, wake = null, queue = Promise.resolve(), marking = null, say = () => {}, problem = () => {};
  // S is the session: { side, how, mix, from, group, seen, taught, now: { train, review }, results, last }
  // S.now.review is the question showing: { x, phase, base, at, id, mark, by, said, note, options, moved, told, asked }
  //   phase: ask, checking (Gemini is marking), self (you mark it), done

  // ---- Choosing ----
  async function load() {
    const [docs, r] = [await TrainingDocs.list(), await TrainingDocs.refs()];
    refs = r; waiting = 0;
    pool = docs.flatMap((doc) => doc.items.map((it) => ({ doc, it }))).filter((x) => Learn.ready(x.it) || (waiting++, false));
  }
  const refOf = (x) => refs.find((r) => r.id === x.doc.ref);
  const fits = (c) => (x) => (!c.from || (c.from === "none" ? !refOf(x) : x.doc.ref === c.from))
    && (!c.group || (c.group[0] === "c" ? x.doc.chapter : x.it.topic) === c.group.slice(2));
  const scope = () => pool.filter(fits(S));
  const fresh = (list) => list.filter((x) => Learn.fresh(x.it)), started = (list) => list.filter((x) => !Learn.fresh(x.it));
  const isTaught = (x) => S.taught.has(x.it.id);

  function options(select, list, value) {
    select.replaceChildren(...list.map(([v, t]) => new Option(t, v)));
    select.value = list.some(([v]) => v === value) ? value : list[0][0];
  }
  function setup(from) {
    const p = Learn.prefs(), some = (id) => pool.some((x) => x.doc.ref === id);
    options($("pFrom"), [["", "Everything"], ...refs.filter((r) => some(r.id)).map((r) => [r.id, r.title]), ...(refs.length && pool.some((x) => !refOf(x)) ? [["none", "Pages with no reference"]] : [])], from || p.from);
    options($("pMix"), [["existing", "Existing questions"], ["new", "New questions only"]], p.mix);
    options($("pHow"), [["flip", "Flip cards"], ["choice", "Multiple choice"], ["typed", "Typed answers"], ...(Voice.canSpeak ? [["audio", "Audio"]] : [])], p.how);
    groups(p.group);
  }
  function groups(value) {
    const list = pool.filter(fits({ from: $("pFrom").value })), names = (f) => [...new Set(list.map(f).filter(Boolean))].sort((a, b) => a.localeCompare(b, "en", { numeric: true }));
    options($("pGroup"), [["", "All topics"], ...names((x) => x.doc.chapter).map((c) => ["c:" + c, "Chapter: " + c]), ...names((x) => x.it.topic).map((t) => ["t:" + t, "Topic: " + t])], value);
    counts();
  }
  function counts() {
    const list = pool.filter(fits({ from: $("pFrom").value, group: $("pGroup").value })), n = fresh(list).length;
    $("pCounts").textContent = pool.length ? `${list.length - n} started, ${n} new${waiting ? `. ${waiting} more to check first` : ""}.`
      : waiting ? "Your questions need checking first. Open a page and accept them." : "No questions yet. Add a page, then make training points from it.";
    $("pTrain").disabled = $("pReview").disabled = !list.length;
    $("pWarn").hidden = !["typed", "audio"].includes($("pHow").value);
    $("pWarn").textContent = ($("pHow").value === "audio" ? "Chrome normally sends your voice to Google to turn it into words. " : "") + "Answers the app can't match itself are sent to Google's Gemini to be marked.";
  }
  function begin(side) {
    const c = { from: $("pFrom").value, group: $("pGroup").value, mix: $("pMix").value, how: $("pHow").value };
    for (const k in c) Learn.setPref(k, c[k]);
    S = { ...c, side, seen: new Set(), taught: new Set(), now: { train: null, review: null }, results: new Map(), last: "" };
    paused = false; if (S.how === "audio") { Voice.ready(); awake(true); }
    go(side);
  }

  // ---- What comes next ----
  function go(side) { S.side = side; stopMarking(); if (!S.now[side]) next(); else update(); }
  function next() {
    stopMarking();
    const list = scope(), t = Learn.now(), taught = fresh(list).filter(isTaught);
    if (S.side === "train") { const from = (S.mix === "new" ? fresh(list) : started(list)).filter((x) => !S.seen.has(x.it.id)); set(Learn.pick(from, S.last)); }
    else set(Learn.pick(S.mix === "new" ? (taught.length ? taught : fresh(list)) : [...list.filter((x) => Learn.due(x.it, t)), ...taught], S.last));
  }
  // New questions come in only when asked for. One already shown in training comes first.
  function addNew() {
    const list = fresh(scope()), taught = list.filter(isTaught), rest = S.side === "train" ? list.filter((x) => !S.seen.has(x.it.id)) : taught.length ? taught : list;
    set(Learn.pick(rest, S.last));
  }
  function set(x) {
    if (!x) { S.now[S.side] = null; update(); return; }
    S.last = x.it.id;
    if (S.side === "train") { S.now.train = { x, shown: S.how !== "flip" }; S.seen.add(x.it.id); S.taught.add(x.it.id); save(x, record(x, { id: crypto.randomUUID(), mode: "train", said: "" }), false); }
    else S.now.review = { x, phase: "ask", id: crypto.randomUUID(), options: S.how === "choice" ? choices(x.it) : null };
    update();
  }
  function choices(it) {
    if (it.wrong.length < 2) return null;   // then it's asked as a flip card
    const l = [it.answer, ...it.wrong];
    for (let i = l.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [l[i], l[j]] = [l[j], l[i]]; }
    return l;
  }

  // ---- Marking ----
  const record = (x, more) => ({ item: x.it.id, doc: x.doc.id, at: Date.now(), how: S.how, ...more });
  // One at a time and in order, so a quick change of mind can't be saved before the mark it replaces
  function save(x, rec, moved = true) { const it = moved ? x.it : null; queue = queue.then(() => TrainingDocs.progress(x.doc.id, it, rec)).catch((e) => problem(e, "Not saved")); }
  function settle(c, mark, by, note) {
    if (!c.base) { c.base = c.x.it; c.at = Learn.now(); }
    c.x.it = Learn.after(c.base, mark, c.at);
    Object.assign(c, { mark, by, phase: "done", moved: false }); if (note !== undefined) c.note = note;
    keep(c); update();
  }
  function keep(c) {
    S.results.set(c.id, c);
    save(c.x, record(c.x, { id: c.id, mode: "review", said: c.said || "", mark: c.mark, by: c.by, before: c.base.level, after: c.x.it.level, moved: !!c.moved }));
  }
  function move(by) {
    const c = S.now.review; if (!c) return;
    c.x.it = Learn.shift(c.x.it, by);
    if (c.phase === "done") { c.moved = true; keep(c); } else save(c.x, null);
    render();
  }
  function stopMarking() { if (marking) marking.abort(); marking = null; const c = S && S.now.review; if (c && c.phase === "checking") { c.phase = "self"; c.note = "Not checked."; } }
  // guesses is everything the speech recognition thought it might have heard, best first
  async function check(said, guesses = [said]) {
    const c = S.now.review, it = c.x.it, strict = Learn.prefs().strict;
    c.said = guesses.find((g) => Learn.matches(it, g)) || said;
    if (Learn.matches(it, c.said)) { settle(c, "right", "app", ""); return; }
    if (strict === "exact") { settle(c, "wrong", "app", ""); return; }
    const mine = marking = new AbortController();
    c.phase = "checking"; update();
    try {
      const r = await Gemini.mark(it, c.said, strict, mine.signal);
      if (marking === mine) { marking = null; settle(c, r.mark, "gemini", r.feedback); }
    } catch (e) { if (marking === mine) { marking = null; c.phase = "self"; c.note = e.message; update(); } }
  }

  // ---- Showing it ----
  function text(id, t) { $(id).textContent = t || ""; $(id).hidden = !t; }
  function render() {
    const audio = S.how === "audio", train = S.side === "train", c = S.now[S.side], it = c && c.x.it, phase = train ? "" : c && c.phase, done = phase === "done", self = phase === "self";
    $("pSetup").hidden = $("pSummary").hidden = true; $("pSession").hidden = false;
    $("sTrain").setAttribute("aria-pressed", String(train)); $("sReview").setAttribute("aria-pressed", String(!train));
    $("pCard").hidden = !c; $("pNothing").hidden = !!c;
    $("pPause").hidden = !audio; $("pPause").textContent = paused ? "Resume" : "Pause";
    if (!c) nothing(); else {
      const r = refOf(c.x), flip = !train && (S.how === "flip" || (S.how === "choice" && !c.options)), show = train ? c.shown : done || self || c.shown;
      text("pWhere", [r && r.title, c.x.doc.page && "Page " + c.x.doc.page, it.topic].filter(Boolean).join(" · "));
      $("pLevel").hidden = train; $("pLevelName").textContent = (it.asked ? "" : "New · ") + Learn.LEVELS[it.level]; $("pEasier").disabled = it.level === 4; $("pHarder").disabled = it.level === 1;
      text("pQ", train && S.how !== "flip" ? it.point || it.answer : it.question);
      $("pOptions").hidden = !c.options; $("pOptions").replaceChildren(...(c.options || []).map((o) => {
        const b = document.createElement("button"); b.type = "button"; b.textContent = o; b.disabled = phase !== "ask";
        if (done && o === it.answer) b.className = "is-right"; else if (done && o === c.said) b.className = "is-wrong";
        b.onclick = () => { c.said = o; settle(c, o === it.answer ? "right" : "wrong", "app", ""); }; return b;
      }));
      $("pTyped").hidden = train || S.how !== "typed" || phase !== "ask"; $("pDunno").hidden = train || flip || phase !== "ask";
      $("pFlip").hidden = show || !(flip || (train && S.how === "flip")); $("pFlip").textContent = train ? "Flip" : "Show answer";
      text("pSaid", !train && c.said && !c.options ? "Your answer: " + c.said : "");
      text("pMark", done ? MARKS[c.mark] + (c.by === "gemini" ? ", marked by Gemini" : "") : "");
      text("pAnswer", show && !(train && S.how !== "flip") ? "Answer: " + it.answer : train && S.how !== "flip" && it.point ? `Question: ${it.question}\nAnswer: ${it.answer}` : "");
      text("pPoint", show && it.point && (done || self || (train && S.how === "flip")) && it.point !== it.answer ? "Key point: " + it.point : "");
      text("pNote", !train && (done || self) ? c.note : S.how === "choice" && flip && phase === "ask" ? "There aren't any other options for this one, so it's a flip card." : "");
      text("pState", phase === "checking" ? "Checking your answer…" : "");
      const marks = !train && (done || self || (flip && c.shown)); $("pMarks").hidden = !marks; text("pAsk", marks ? (done ? "Not right? Change the mark:" : "How did you do?") : "");
      ["wrong", "partly", "right"].forEach((m) => $("m_" + m).setAttribute("aria-pressed", String(done && c.mark === m)));
      $("pMissed").hidden = !(done && c.mark !== "right" && it.misses >= Learn.MANY);
      $("pNext").hidden = !(train || done);
      $("pOpen").href = "#doc=" + encodeURIComponent(c.x.doc.id);
    }
    const any = fresh(scope()).some((x) => !c || x.it.id !== it.id);
    $("pNew").hidden = !c || S.mix === "new" || !any; $("pNew").textContent = train ? "New point" : "New question";
  }
  function nothing() {
    const list = scope(), train = S.side === "train", isNew = fresh(list).filter((x) => !train || !S.seen.has(x.it.id)).length > 0, old = started(list).length > 0, seen = train && list.some((x) => S.seen.has(x.it.id));
    $("pNoText").textContent = seen ? "That's every point shown." : S.mix === "new" ? "There are no new questions left here." : !old ? "You haven't started any questions here yet." : "Nothing is due.";
    $("nForward").hidden = train || S.mix === "new" || !old; $("nNew").hidden = !isNew || S.mix === "new"; $("nNew").textContent = train ? "New point" : "New question";
    $("nAgain").hidden = !seen; $("nOld").hidden = S.mix !== "new" || !old; $("nReview").hidden = !train || !(old || S.taught.size);
  }
  function update() { render(); if (S.how === "audio") speak(); else if (!$("pTyped").hidden) { $("pInput").value = ""; } }
  function forward() { if (Learn.fastForward(scope())) next(); else say("Not moved: Chrome's storage is full or blocked."); }
  function useOld() { S.mix = "existing"; next(); }
  function again() { S.seen.clear(); next(); }

  function finish() {
    quiet(); stopMarking(); awake(false);
    const r = [...S.results.values()], n = (m) => r.filter((c) => c.mark === m).length, work = new Map();
    r.forEach((c) => { if (c.mark !== "right" || c.x.it.level === 1) work.set(c.x.it.id, c.x); else work.delete(c.x.it.id); });
    $("pSession").hidden = true; $("pSummary").hidden = false;
    $("pScore").textContent = r.length ? `${r.length} answered: ${n("right")} right, ${n("partly")} partly, ${n("wrong")} wrong.` : `${S.taught.size} ${S.taught.size === 1 ? "point" : "points"} shown. No questions answered.`;
    $("pWorkHead").hidden = $("pWork").hidden = !work.size;
    $("pWork").replaceChildren(...[...work.values()].map((x) => {
      const li = document.createElement("li"), a = document.createElement("a"), s = document.createElement("span");
      a.href = "#doc=" + encodeURIComponent(x.doc.id); a.textContent = x.it.question; s.className = "muted"; s.textContent = x.it.answer; li.append(a, s); return li;
    }));
    S = null; $("pDone").focus();
  }

  // ---- Audio ----
  // loop goes up whenever something else takes over, so an older conversation stops at its next step
  function quiet() { loop++; Voice.hush(); $("pVoice").textContent = ""; }
  async function awake(on) {
    if (!on) { if (wake) wake.release().catch(() => {}); wake = null; return; }
    try { if (navigator.wakeLock) wake = await navigator.wakeLock.request("screen"); } catch (e) { /* the screen may turn off; it pauses then */ }
  }
  function pause(why) { paused = true; quiet(); render(); $("pVoice").textContent = why || "Paused."; }
  function resume() { paused = false; Voice.ready(); awake(true); update(); }
  const hear = (tries) => new Promise((done) => Voice.listen((g) => done({ g }), (why) => done({ why }), tries));
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const COMMANDS = {
    repeat: ["repeat", "repeat that", "repeat question", "say again", "say that again", "again"], skip: ["skip", "next", "next question", "next one"], pause: ["pause", "wait"], stop: ["stop", "finish", "end"],
    easier: ["easier"], harder: ["harder"], dunno: ["i don t know", "don t know", "i do not know", "no idea", "pass"], right: ["right", "yes", "correct", "i was right"], partly: ["partly", "partly right"],
    wrong: ["wrong", "no", "incorrect", "i was wrong"], forward: ["fast forward", "forward"], fresh: ["new question", "new point", "new one"], train: ["train", "training"], review: ["review"], over: ["start again", "start over"]
  };
  function command(guesses, can) {
    for (const g of guesses) { const p = Learn.plain(g), k = can.find((x) => COMMANDS[x].includes(p)); if (k) return k; }
    return "";
  }
  const ALWAYS = ["repeat", "skip", "pause", "stop", "train", "review", "fresh"];
  // Carries out a spoken command. brief means carry on listening without reading everything out again.
  async function obey(k, me) {
    const c = S.now.review;
    if (k === "easier" || k === "harder") { move(k === "easier" ? 1 : -1); if (await Voice.say(Learn.LEVELS[c.x.it.level] + ".") && me === loop) speak(true); }
    else if (k === "repeat") { if (c) c.told = false; speak(); } else if (k === "skip") next(); else if (k === "pause") pause(); else if (k === "stop") { Voice.hush(); finish(); }
    else if (k === "train" || k === "review") go(k); else if (k === "fresh") addNew(); else if (k === "forward") forward(); else if (k === "over") again();
    else if (k === "dunno") settle(c, "wrong", "me", ""); else settle(c, k, "me");
  }
  async function speak(brief) {
    if (paused) return;
    const me = ++loop, live = () => me === loop && S, c = S.now[S.side], it = c && c.x.it, voice = async (t) => await Voice.say(t) && live();
    const listen = async (tries) => { const h = await hear(tries); return live() ? h : null; };
    const noMic = (h) => h.why && h.why !== "quiet";
    if (!c) {
      const can = [["nForward", "forward", "fast forward"], ["nNew", "fresh", S.side === "train" ? "new point" : "new question"], ["nAgain", "over", "start again"], ["nReview", "review", "review"]].filter(([id]) => !$(id).hidden);
      if (!brief && !await voice(`${$("pNoText").textContent} Say ${[...can.map((x) => x[2]), "stop"].join(", or ")}.`)) return;
      const h = await listen(3); if (!h) return;
      const k = h.g && command(h.g, [...can.map((x) => x[1]), "stop", "pause", "repeat"]);
      if (k) obey(k, me); else if (h.g) speak(); else pause("Paused. Tap a button to carry on.");
      return;
    }
    if (S.side === "train") {
      if (!brief && !await voice((it.point || it.answer) + (Learn.prefs().reads === "both" && it.point ? ` Question: ${it.question} Answer: ${it.answer}` : ""))) return;
      const h = await listen(1); if (!h) return;
      const k = h.g && command(h.g, ALWAYS); if (k) { obey(k, me); return; }
      if (noMic(h)) { await wait(900); if (!live()) return; }
      next(); return;
    }
    if (c.phase === "ask") {
      if (!brief && !await voice(`${it.asked ? "" : "New. "}${Learn.LEVELS[it.level]}. ${it.question}`)) return;
      const h = await listen(3); if (!h) return;
      if (noMic(h)) {
        S.how = "typed"; awake(false); update();
        say(h.why === "network" ? "Chrome couldn't reach its speech service, so type your answers instead." : "Chrome can't use the microphone, so type your answers instead. You can allow it in Chrome's site settings."); return;
      }
      if (!h.g) { if (c.asked) { pause("Paused, because nothing was heard."); return; } c.asked = true; if (await voice("I didn't catch that.")) speak(); return; }
      const k = h.g.some((g) => Learn.matches(it, g)) ? "" : command(h.g, [...ALWAYS, "easier", "harder", "dunno"]);
      if (k) obey(k, me); else check(h.g[0], h.g);
    } else if (c.phase === "self") {
      if (!brief && !await voice(`I couldn't check that. The answer is: ${it.answer}. Were you right, partly right, or wrong?`)) return;
      const h = await listen(3); if (!h) return;
      const k = h.g && command(h.g, ["right", "partly", "wrong", "repeat", "pause", "stop", "skip"]);
      if (k) obey(k, me); else if (h.g) speak(); else pause("Paused. Mark your answer to carry on.");
    } else if (c.phase === "done") {
      const what = c.told ? `Marked ${c.mark}.` : c.mark === "right" ? "Right." : `${MARKS[c.mark]}. The answer is: ${it.answer}. ${c.mark === "partly" ? c.note || "" : it.point !== it.answer ? it.point : ""}`;
      c.told = true; if (!brief && !await voice(what)) return;
      const h = await listen(1); if (!h) return;
      const k = h.g && command(h.g, [...ALWAYS, "easier", "harder", "right", "partly", "wrong"]);
      if (k) obey(k, me); else next();
    }
  }

  // ---- Reword or split ----
  async function reword() {
    const c = S.now.review, b = $("pReword");
    b.disabled = true; $("pState").hidden = false; $("pState").textContent = "Asking Gemini…";
    try {
      const made = await Gemini.reword(c.x.it), d = await TrainingDocs.get(c.x.doc.id), at = d ? d.items.findIndex((i) => i.id === c.x.it.id) : -1;
      if (at < 0) throw new Error("That question isn't there any more.");
      const old = d.items[at]; d.items.splice(at, 1, ...made.map((m) => TrainingDocs.newItem(m))); await TrainingDocs.put(d);
      if (S && S.now.review === c) S.now.review = null;
      location.hash = "#doc=" + encodeURIComponent(d.id);
      say("Reworded. Check it, then accept it.", async () => {
        const n = await TrainingDocs.get(d.id); if (!n) return;
        const i = n.items.findIndex((x) => x.id === d.items[at].id), ids = new Set(d.items.slice(at, at + made.length).map((x) => x.id));
        n.items = n.items.filter((x) => !ids.has(x.id)); n.items.splice(i < 0 ? n.items.length : i, 0, old); await TrainingDocs.put(n); dispatchEvent(new HashChangeEvent("hashchange"));
      });
    } catch (e) { if (S && S.now.review === c) { $("pState").textContent = e.message; } }
    finally { b.disabled = false; }
  }

  async function show(from) {
    try { await queue; await load(); } catch (e) { problem(e, "Couldn't read your questions"); return; }
    if (S && !from) {   // carry on, with anything that was edited or deleted in the meantime
      for (const k of ["train", "review"]) { const c = S.now[k]; if (c) { const x = pool.find((p) => p.it.id === c.x.it.id); if (x) { c.x = x; if (c.phase === "ask") c.base = null; } else S.now[k] = null; } }
      if (!S.now[S.side]) next(); else render();
      return;
    }
    S = null; $("pSetup").hidden = false; $("pSession").hidden = $("pSummary").hidden = true; setup(from);
  }
  function leave() { if (!S) { quiet(); return; } stopMarking(); if (S.how === "audio") { paused = true; quiet(); awake(false); } }

  function init(o) {
    say = o.say; problem = o.problem;
    $("pFrom").onchange = () => groups(""); $("pGroup").onchange = $("pHow").onchange = counts;
    $("pTrain").onclick = () => begin("train"); $("pReview").onclick = () => begin("review");
    // A tap interrupts whatever is being said or listened for
    const tap = (id, fn) => { $(id).onclick = () => { if (S.how === "audio") { quiet(); if (paused) { paused = false; Voice.ready(); awake(true); } } fn(); }; };
    tap("sTrain", () => go("train")); tap("sReview", () => go("review")); tap("pNext", next); tap("pNew", addNew); tap("nNew", addNew);
    tap("nForward", forward); tap("nAgain", again); tap("nOld", useOld); tap("nReview", () => go("review"));
    tap("pEasier", () => { move(1); if (S.how === "audio") speak(true); }); tap("pHarder", () => { move(-1); if (S.how === "audio") speak(true); });
    tap("pDunno", () => settle(S.now.review, "wrong", "me", ""));
    ["wrong", "partly", "right"].forEach((m) => tap("m_" + m, () => settle(S.now.review, m, "me")));
    $("pFlip").onclick = () => { S.now[S.side].shown = true; render(); };
    $("pTyped").onsubmit = (e) => { e.preventDefault(); const v = $("pInput").value.trim(); if (v) { $("pInput").blur(); check(v); } };
    $("pPause").onclick = () => (paused ? resume() : pause());
    $("pFinish").onclick = finish; $("pDone").onclick = () => show(); $("pReword").onclick = reword;
    Voice.onstate = (s) => { if (S && S.how === "audio" && !paused) $("pVoice").textContent = { speaking: "Speaking…", listening: "Listening…", idle: "" }[s]; };
    document.addEventListener("visibilitychange", () => { if (document.hidden && S && S.how === "audio" && !paused && !$("practicePage").hidden) pause(); });
  }
  window.Practice = { init, show, leave, reset() { S = null; } };
})();
