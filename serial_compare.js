// Shared serial-number comparison, the same on every page that reads serial numbers (as on the Captis page):
//   - the "In use (editable)" box on top, then one row per reading (Barcode, OCR, QR code…), each with a small grey
//     label on the left (black for the one in use) and the number lined up in columns under the box;
//   - characters a reading disagrees with are red and underlined (in the In use box too);
//   - tap a reading's number: the nearest red character goes into the In use box at the same place, accepted
//     (black, bold, underlined); tap a reading with no red, or its label, to take the whole reading;
//   - characters you type that differ from the reading the box started from are black, bold, underlined too;
//   - all rows share one font size, as big as fits the longest number on one line;
//   - tap any digit in the In use box (or a red one in a reading) to show it on the photo;
//   - onZoom(key, index) is called with the reading and character tapped, so the page can show it on the photo.
// Usage: const sc = SerialCompare.create({ input, list, onPick, onZoom, onChange });
//        sc.set([{ key, label, value, pic, note }], useKey)   // readings, and which one fills the box
//        sc.render()                                          // after the page changes the box itself
(function () {
  "use strict";
  const css = `
  .sc-edit { position:relative; --sclab:3.9rem; }
  .sc-edit > .sc-lab { position:absolute; left:11px; top:50%; transform:translateY(-50%); font-size:0.75rem; line-height:1.15; color:var(--muted,#6b7280); pointer-events:none; z-index:1; }
  .sc-edit > input { display:block; width:100%; box-sizing:border-box; font:700 var(--scfs,1.2rem) ui-monospace, monospace !important; padding-left:calc(10px + var(--sclab)) !important; }
  .sc-edit > input.sc-mirrored { color:transparent !important; caret-color:var(--text,#111); }
  .sc-mirror { position:absolute; inset:0; pointer-events:none; overflow:hidden; white-space:pre; display:flex; align-items:center; box-sizing:border-box; border:1px solid transparent; z-index:1; }
  .sc-mirror > div { font:700 var(--scfs,1.2rem) ui-monospace, monospace; color:var(--text,#111); }
  .sc-list { --sclab:3.9rem; margin:2px 0 0; }
  .sc-row { display:block; width:100%; box-sizing:border-box; margin:2px 0; padding:2px 10px; border:1px solid var(--line,#d1d5db); border-radius:10px; background:var(--card,#fff); text-align:left; cursor:pointer; }
  .sc-row.on { border-color:var(--accent,#1d4ed8); box-shadow:inset 0 0 0 1px var(--accent,#1d4ed8); }
  .sc-line { display:flex; align-items:center; min-height:38px; }
  .sc-line > span { flex:0 0 var(--sclab); font-size:0.75rem; color:var(--muted,#6b7280); line-height:1.2; }
  .sc-row.on .sc-line > span { color:var(--text,#111); font-weight:600; }
  .sc-line > b { flex:1; min-width:0; font:700 var(--scfs,1.2rem) ui-monospace, monospace; overflow-wrap:anywhere; color:var(--text,#111); }
  .sc-line > b.sc-empty { font-weight:400; font-family:inherit; font-size:0.9rem; color:var(--muted,#6b7280); }
  .sc-row i, .sc-mirror i { font-style:normal; color:var(--bad,#b91c1c); font-weight:800; text-decoration:underline; }
  .sc-mirror u { color:var(--text,#111); font-weight:900; text-decoration:underline; }
  .sc-note { display:block; font-size:0.8rem; color:var(--muted,#6b7280); margin:0 0 2px; }
  .sc-pic { display:block; overflow:hidden; border-radius:6px; margin:2px 0 4px; background:#000; }
  .sc-pic img { display:block; width:100%; transform-origin:0 0; transition:transform .25s; }`;
  function addCss() { if (document.getElementById("sc-css")) return; const st = document.createElement("style"); st.id = "sc-css"; st.textContent = css; document.head.append(st); }

  // Which characters of a agree with b (longest common run of characters, ignoring case).
  function charMatch(a, b) {
    const A = a.toUpperCase(), B = b.toUpperCase(), n = A.length, m = B.length;
    const L = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = A[i] === B[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    const ok = new Array(n).fill(false), map = new Array(n).fill(-1); let i = 0, j = 0;
    while (i < n && j < m) { if (A[i] === B[j]) { ok[i] = true; map[i] = j; i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++; }
    return { ok, map, common: L[0][0] };
  }
  // Where character i of reading R falls in serial V (same place where they agree, else between agreeing neighbours).
  function placeIn(R, i, V) {
    const { map } = charMatch(R, V), n = R.length, m = V.length;
    if (map[i] >= 0) return { at: map[i], swap: true };
    let lo = i - 1; while (lo >= 0 && map[lo] < 0) lo--;
    let hi = i + 1; while (hi < n && map[hi] < 0) hi++;
    const jl = lo >= 0 ? map[lo] : -1, jh = hi < n ? map[hi] : m;
    if (jh - jl - 1 === hi - lo - 1) return { at: jl + (i - lo), swap: true };
    return { at: Math.max(0, Math.min(m, Math.round(jl + 1 + (i - lo - 1) * (jh - jl - 1) / Math.max(1, hi - lo - 1)))), swap: jh - jl - 1 > 0 };
  }

  function create(o) {
    addCss();
    const input = o.input, list = o.list;
    let reads = [], base = "", accepted = new Set();
    // The In use box: its label and the coloured copy laid over it.
    const wrap = document.createElement("div"); wrap.className = "sc-edit";
    input.parentNode.insertBefore(wrap, input);
    const lab = document.createElement("span"); lab.className = "sc-lab"; lab.innerHTML = "In use<br>editable";
    const mir = document.createElement("div"); mir.className = "sc-mirror"; mir.setAttribute("aria-hidden", "true"); mir.append(document.createElement("div"));
    wrap.append(lab, mir, input);
    list.classList.add("sc-list");
    const host = o.host || wrap.parentNode;

    const vals = () => reads.filter(r => r.value).map(r => r.value);
    function disagree(V) {
      const out = new Array(V.length).fill(false);
      vals().forEach(v => { if (v.toUpperCase() !== V.toUpperCase()) charMatch(V, v).ok.forEach((ok, i) => { if (!ok) out[i] = true; }); });
      accepted.forEach(i => { if (i < out.length) out[i] = false; });
      return out;
    }
    function fitFont() {
      try {
        const n = Math.max(input.value.length, ...vals().map(v => v.length), 1);
        const room = input.getBoundingClientRect().width - 3.9 * 16 - 10 - (parseFloat(getComputedStyle(input).paddingRight) || 0) - 6;
        const px = Math.max(11, Math.min(19.2, room / (n * 0.61)));
        host.style.setProperty("--scfs", room > 0 ? px.toFixed(1) + "px" : "1.2rem");
      } catch (e) {}
    }
    function drawMirror() {
      const V = input.value, bad = V && vals().length ? disagree(V) : [], d = mir.firstChild;
      const on = bad.some(Boolean) || accepted.size > 0;
      input.classList.toggle("sc-mirrored", on); mir.style.visibility = on ? "visible" : "hidden";
      if (!on) return;
      const cs = getComputedStyle(input); mir.style.paddingLeft = cs.paddingLeft; mir.style.paddingRight = cs.paddingRight;
      d.innerHTML = "";
      [...V].forEach((ch, i) => { const tag = bad[i] ? "i" : accepted.has(i) ? "u" : ""; if (tag) { const r = document.createElement(tag); r.textContent = ch; d.append(r); } else d.append(document.createTextNode(ch)); });
      d.style.transform = `translateX(${-input.scrollLeft}px)`;
    }
    function render() {
      fitFont();
      list.innerHTML = "";
      const cur = input.value.trim();
      reads.forEach(r => {
        const row = document.createElement("div"); row.className = "sc-row" + (r.value && r.value === cur ? " on" : "");
        row.setAttribute("role", "button");
        const line = document.createElement("div"); line.className = "sc-line";
        const l = document.createElement("span"); l.textContent = r.label;
        const b = document.createElement("b");
        if (!r.value) { b.className = "sc-empty"; b.textContent = r.empty || "–"; }
        else {
          const ok = r.value === cur ? disagree(r.value).map(x => !x) : cur ? charMatch(r.value, cur).ok : r.value.split("").map(() => true);
          [...r.value].forEach((ch, i) => { const s = document.createElement(ok[i] ? "span" : "i"); s.textContent = ch; s.dataset.i = i; b.append(s); });
          // Tap on the number: the nearest red character is taken into the In use box (black ones can't be picked
          // one by one, so a fat-finger tap can't change a good digit). No red: the whole reading is taken.
          b.addEventListener("click", e => {
            let best = null, bd = Infinity;
            b.querySelectorAll("i").forEach(el => { const q = el.getBoundingClientRect(), dd = Math.hypot(q.left + q.width / 2 - e.clientX, q.top + q.height / 2 - e.clientY); if (dd < bd) { bd = dd; best = el; } });
            if (!best) return;
            e.stopPropagation(); takeChar(r, +best.dataset.i);
          });
        }
        line.append(l, b); row.append(line);
        if (r.pic) { const p = document.createElement("div"); p.className = "sc-pic"; const im = document.createElement("img"); im.alt = r.label + " in the photo"; im.src = r.pic; p.append(im); row.append(p); r.picEl = im; }
        if (r.note) { const nt = document.createElement("span"); nt.className = "sc-note"; nt.textContent = r.note; row.append(nt); }
        if (r.value) row.addEventListener("click", () => useWhole(r));
        list.append(row);
      });
      drawMirror();
      if (o.onRender) o.onRender();
    }
    function useWhole(r) { input.value = r.value; base = r.value; accepted = new Set(); render(); if (o.onPick) o.onPick(r.key, r.value); if (o.onChange) o.onChange(input.value); }
    function takeChar(r, i) {
      try {
        const V = input.value, ch = r.value[i];
        if (!V) { useWhole(r); return; }
        const { at, swap } = placeIn(r.value, i, V);
        input.value = swap ? V.slice(0, at) + ch + V.slice(at + 1) : V.slice(0, at) + ch + V.slice(at);
        if (!swap) accepted = new Set([...accepted].map(j => j >= at ? j + 1 : j));
        accepted.add(at);
        render(); if (o.onChange) o.onChange(input.value);
        zoom(r.key, i);
      } catch (e) {}
    }
    // Show a character on the photo: the page's own zoom if it has one, else the reading's picture strip is zoomed
    // onto it, about 5 characters wide (characters taken as evenly spread across the strip).
    function zoom(key, i) {
      try {
        if (o.onZoom && o.onZoom(key, i) === true) return;
        const r = reads.find(x => x.key === key && x.picEl) || reads.find(x => x.picEl && x.text);
        if (!r) return;
        const n = Math.max(1, r.value.length), k = Math.max(1, n / 5), f = (i + 0.5) / n, im = r.picEl;
        im.style.transform = ""; const w = im.clientWidth, h = im.clientHeight, x = Math.max(0, Math.min(w * k - w, f * w * k - w / 2));
        im.parentNode.style.height = h + "px";
        im.style.transform = `translate(${-x}px, ${-(k - 1) * h / 2}px) scale(${k})`;
        clearTimeout(im._t); im._t = setTimeout(() => { im.style.transform = ""; }, 6000);
      } catch (e) {}
    }
    input.addEventListener("input", () => {
      accepted = new Set();
      if (base) charMatch(input.value, base).ok.forEach((ok, i) => { if (!ok) accepted.add(i); });
      render(); if (o.onChange) o.onChange(input.value);
    });
    input.addEventListener("scroll", drawMirror);
    // Tap near a red character in the In use box: select it (typing replaces it) and show it on the photo.
    input.addEventListener("click", () => {
      try {
        const V = input.value, bad = disagree(V), at = input.selectionStart == null ? 0 : input.selectionStart;
        let best = -1, bd = Infinity;
        bad.forEach((x, i) => { if (x) { const dd = Math.min(Math.abs(i - at), Math.abs(i + 1 - at)); if (dd < bd) { bd = dd; best = i; } } });
        const r = reads.find(x => x.text && x.value) || reads.find(x => x.value && x.value !== V);
        // Not near a red character: just show the tapped digit on the photo.
        const i = best < 0 || bd > 2 ? Math.max(0, Math.min(V.length - 1, at >= V.length ? V.length - 1 : at)) : best;
        if (i === best) input.setSelectionRange(best, best + 1);
        if (r && V) zoom(r.key, placeIn(V, i, r.value).at);
      } catch (e) {}
    });
    window.addEventListener("resize", () => { fitFont(); drawMirror(); });
    return {
      set(rs, useKey) {
        reads = rs.map(r => ({ ...r }));
        const u = reads.find(r => r.key === useKey && r.value);
        if (u) { input.value = u.value; base = u.value; }
        else if (useKey === null) base = "";
        accepted = new Set(); render();
      },
      render, charMatch
    };
  }
  window.SerialCompare = { create, charMatch, placeIn };
})();
