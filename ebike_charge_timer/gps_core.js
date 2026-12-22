// gps_core.js: the GPS part of the E-bike app (first built in the gps kgs test app, now removed), kept apart from the screen code.
// Nothing here touches the page. The only network use is wuWind(), which asks Weather Underground (api.weather.com)
// for station wind after a ride (approved by Kieran Scott, 20 Dec 2026; see the security notes). Replies are read as data only.
//
// A point is an array: [time ms, lat, lon, accuracy m, altitude m|null, speed m/s|null]
(function () {
  "use strict";

  const rad = d => d * Math.PI / 180;
  function metres(a, b) {
    const R = 6371000, dLat = rad(b[1] - a[1]), dLon = rad(b[2] - a[2]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[1])) * Math.cos(rad(b[1])) * Math.sin(dLon / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }

  // ---------- Recording ----------
  // Two ways in, both asking for high-accuracy GPS: a continuous watch, plus a fresh request every 3 seconds
  // in case the watch goes quiet. Repeats of an old fix are dropped.
  function createRecorder({ onPoint, onChange, onError }) {
    const opts = { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 };
    let watchId = null, poll = null, busy = false, askedAt = 0, lastT = 0;
    const diag = { watch: 0, poll: 0, same: 0, stuck: 0, err: 0, lastErr: "", perm: "", lastAcc: null };

    function onFix(pos, via) {
      const c = pos.coords, t = pos.timestamp || Date.now();
      diag[via]++; diag.lastAcc = c.accuracy;
      if (t <= lastT) { diag.same++; onChange(); return; }
      lastT = t;
      onPoint([t, +c.latitude.toFixed(6), +c.longitude.toFixed(6), Math.round(c.accuracy * 10) / 10,
        c.altitude == null ? null : Math.round(c.altitude * 10) / 10, c.speed == null ? null : Math.round(c.speed * 100) / 100]);
    }
    function onErr(err) {
      diag.err++; diag.lastErr = err.code === 1 ? "not allowed" : err.code === 3 ? "timed out" : (err.message || "unavailable");
      onError(err.code === 1 ? "Location not allowed. Allow it for this site in Chrome." : "");
    }

    return {
      diag,
      running: () => watchId !== null,
      start(lastTime) {
        lastT = lastTime || 0;
        Object.assign(diag, { watch: 0, poll: 0, same: 0, stuck: 0, err: 0, lastErr: "", perm: "", lastAcc: null });
        try { navigator.permissions.query({ name: "geolocation" }).then(r => { diag.perm = r.state; onChange(); }); } catch {}
        watchId = navigator.geolocation.watchPosition(p => onFix(p, "watch"), onErr, opts);
        // If a 3-second request gets no answer at all within 25 s, count it as stuck and send another.
        poll = setInterval(() => {
          if (watchId === null) return;
          if (busy && Date.now() - askedAt < 25000) return;
          if (busy) { diag.stuck++; onChange(); }
          busy = true; askedAt = Date.now();
          navigator.geolocation.getCurrentPosition(p => { busy = false; onFix(p, "poll"); }, e => { busy = false; onErr(e); }, opts);
        }, 3000);
      },
      stop() {
        if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        clearInterval(poll); poll = null; busy = false; watchId = null;
      }
    };
  }

  // ---------- Christchurch suburbs (built in, no outside lookup) ----------
  // Rough centre points. The nearest centre wins, so places near a border can come out as the next suburb.
  const SUBURBS = [
    ["Central City", -43.5320, 172.6366], ["New Brighton", -43.5065, 172.7290], ["North New Brighton", -43.4930, 172.7230],
    ["South New Brighton", -43.5270, 172.7270], ["Southshore", -43.5450, 172.7410], ["Bexley", -43.5140, 172.7080],
    ["Aranui", -43.5150, 172.6990], ["Wainoni", -43.5050, 172.6960], ["Avondale", -43.5120, 172.6880],
    ["Avonside", -43.5250, 172.6730], ["Dallington", -43.5150, 172.6710], ["Burwood", -43.4960, 172.6840],
    ["Parklands", -43.4790, 172.7050], ["Waimairi Beach", -43.4830, 172.7230], ["Shirley", -43.5060, 172.6590],
    ["Richmond", -43.5200, 172.6560], ["Edgeware", -43.5160, 172.6450], ["Linwood", -43.5330, 172.6720],
    ["Phillipstown", -43.5380, 172.6580], ["Bromley", -43.5370, 172.6930], ["Woolston", -43.5480, 172.6810],
    ["Ferrymead", -43.5600, 172.7050], ["Heathcote Valley", -43.5770, 172.7130], ["Mount Pleasant", -43.5700, 172.7250],
    ["Redcliffs", -43.5650, 172.7400], ["Sumner", -43.5700, 172.7600], ["Opawa", -43.5520, 172.6600],
    ["Waltham", -43.5450, 172.6500], ["Sydenham", -43.5490, 172.6330], ["Beckenham", -43.5600, 172.6360],
    ["Cashmere", -43.5710, 172.6290], ["Spreydon", -43.5480, 172.6100], ["Hoon Hay", -43.5600, 172.6000],
    ["Halswell", -43.5850, 172.5700], ["Addington", -43.5420, 172.6170], ["Riccarton", -43.5300, 172.5970],
    ["Upper Riccarton", -43.5320, 172.5700], ["Ilam", -43.5230, 172.5830], ["Fendalton", -43.5150, 172.6000],
    ["Merivale", -43.5140, 172.6190], ["St Albans", -43.5100, 172.6350], ["Mairehau", -43.4960, 172.6500],
    ["Marshland", -43.4800, 172.6600], ["Papanui", -43.4970, 172.6100], ["Redwood", -43.4800, 172.6150],
    ["Northwood", -43.4600, 172.6200], ["Belfast", -43.4450, 172.6350], ["Casebrook", -43.4740, 172.5950],
    ["Bryndwr", -43.5000, 172.5900], ["Burnside", -43.4950, 172.5700], ["Harewood", -43.4800, 172.5600],
    ["Avonhead", -43.5150, 172.5550], ["Sockburn", -43.5400, 172.5480], ["Wigram", -43.5530, 172.5550],
    ["Hornby", -43.5440, 172.5250], ["Lyttelton", -43.6030, 172.7190]
  ];
  function suburbOf(lat, lon) {
    let best = null, bestD = Infinity;
    for (const s of SUBURBS) { const d = metres([0, lat, lon], [0, s[1], s[2]]); if (d < bestD) { bestD = d; best = s[0]; } }
    return bestD <= 6000 ? best : "Outside Christchurch";
  }

  // ---------- End-of-ride summary ----------
  // Only fixes better than maxAcc metres are used. Climbing: GPS height is smoothed over about a minute,
  // ignored while stopped, and only counted once it has moved more than 3 m from the last turning point,
  // so the up-and-down wobble doesn't add fake climb.
  const SMOOTH_S = 60, DEAD_BAND_M = 3, MOVING_MS = 1.0;
  // How much of the trip has no good GPS: the total of every stretch of GAP_S or longer without a good fix,
  // including before the first one and after the last one.
  const GAP_S = 30;
  function missing(pts, start, end, maxAcc = 30) {
    const ts = [start, ...(pts || []).filter(x => x[3] <= maxAcc).map(x => Math.min(end, Math.max(start, x[0]))), end];
    let ms = 0;
    for (let i = 1; i < ts.length; i++) if (ts[i] - ts[i - 1] >= GAP_S * 1000) ms += ts[i] - ts[i - 1];
    return { ms, share: end > start ? ms / (end - start) : 0 };
  }

  function summarise(pts, maxAcc = 30) {
    const p = (pts || []).filter(x => x[3] <= maxAcc);
    const out = { km: 0, movingS: 0, avgKmh: null, climbM: null, descentM: null, from: null, to: null, points: p.length };
    if (!p.length) return out;
    out.from = suburbOf(p[0][1], p[0][2]); out.to = suburbOf(p[p.length - 1][1], p[p.length - 1][2]);

    const moving = [false];
    let loggedKm = 0;      // distance without the straight lines across gaps, so a gap can't push the average speed up
    for (let i = 1; i < p.length; i++) {
      const d = metres(p[i - 1], p[i]), dt = (p[i][0] - p[i - 1][0]) / 1000;
      out.km += d / 1000;
      if (dt < GAP_S) loggedKm += d / 1000;
      const sp = p[i][5] != null ? p[i][5] : dt > 0 ? d / dt : 0;
      moving[i] = sp >= MOVING_MS;
      if (moving[i] && dt > 0 && dt < GAP_S) out.movingS += dt;
    }
    if (out.movingS > 0) out.avgKmh = loggedKm / (out.movingS / 3600);

    // Heights: centred moving average over SMOOTH_S seconds.
    const h = p.map(x => x[4]);
    if (h.filter(v => v != null).length < 2) return out;
    const sm = [];
    let lo = 0, hi = 0, sum = 0, n = 0;
    for (let i = 0; i < p.length; i++) {
      while (hi < p.length && p[hi][0] - p[i][0] <= SMOOTH_S * 500) { if (h[hi] != null) { sum += h[hi]; n++; } hi++; }
      while (p[i][0] - p[lo][0] > SMOOTH_S * 500) { if (h[lo] != null) { sum -= h[lo]; n--; } lo++; }
      sm[i] = n ? sum / n : null;
    }
    let ref = null, up = 0, down = 0;
    for (let i = 0; i < p.length; i++) {
      if (sm[i] == null) continue;
      if (ref === null) { ref = sm[i]; continue; }
      if (!moving[i]) continue;
      if (sm[i] - ref >= DEAD_BAND_M) { up += sm[i] - ref; ref = sm[i]; }
      else if (ref - sm[i] >= DEAD_BAND_M) { down += ref - sm[i]; ref = sm[i]; }
    }
    out.climbM = up; out.descentM = down;
    return out;
  }

  // ---------- Wind from Weather Underground stations ----------
  // Worked out once, after Stop, when the whole track is known. Approved by Kieran Scott, 20 Dec 2026 (see the
  // security notes). Only api.weather.com is asked; the key lives only in this phone's storage.
  //
  // How it works, in plain terms:
  //  1. The ride is split by time into groups: under 5 min one group (start), 5 to 15 min two (start, end),
  //     15 min or more three (start, middle, end). Each group covers its share of the ride's time.
  //  2. Each group looks up stations near where you actually were at that time (start, halfway time, end).
  //     It checks up to "stations to search" of them, skips any further than "max distance", and keeps the first
  //     three that have readings during its share of the ride. A station whose readings are all exactly zero is
  //     treated as broken and skipped (true dead calm for a whole stretch is close to impossible).
  //  3. Odd station out (needs three stations), checked on the wind arrow, speed and direction together: each
  //     station's average arrow is compared with the median arrow (the middle east-west part and the middle
  //     north-south part). A station whose arrow is further from it than "tolerance %" of the median wind speed is
  //     ignored. E.g. 10 from the north vs 10 from the east are about 14 apart, over the 5 allowed at 50%.
  //     If that would ignore more than one, all are kept. With two, both are used.
  //  4. Wind is worked out at clock 5-minute marks (8:00, 8:05, 8:10 ...). Each mark uses readings from 2.5 minutes
  //     either side (8:00 uses 7:57:30 to 8:02:29), from the group the mark falls in. Readings are added as vectors
  //     (east then west cancels out), each station counting equally.
  //  5. Your heading for each mark is the straight line from where you were at the start to the end of that
  //     5 minutes. The wind is split into headwind (+ in your face, − behind) and crosswind (either side, size only).
  //  6. Marks are averaged pro rata by how much of the ride falls in them. Wind speed is a plain average (so a
  //     gusty back-and-forth day still shows as windy). Missing readings are skipped; status says full, partial
  //     or none, and with none the wind is left blank.
  //
  // samples and readings: { t: time ms, spd: km/h, dir: degrees the wind comes FROM }
  const MIN5 = 5 * 60000, HALF = 2.5 * 60000;
  const WIND_DEFAULTS = { search: 5, maxKm: 5, tolPct: 50 };
  // Only plain numbers in sensible ranges are kept; nothing from a reply is run or put into the page as HTML.
  const num = (v, lo, hi) => typeof v === "number" && isFinite(v) && v >= lo && v <= hi ? v : null;

  function bearing(a, b) {
    const y = Math.sin(rad(b[2] - a[2])) * Math.cos(rad(b[1]));
    const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[2] - a[2]));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }
  // The good fix nearest in time to t.
  function posAt(p, t) {
    let best = p[0];
    for (const x of p) if (Math.abs(x[0] - t) < Math.abs(best[0] - t)) best = x;
    return best;
  }

  async function getJson(url, maxLen) {
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
      if (r.status === 204) return {};                       // Weather Underground's "nothing for that"
      if (r.status === 401 || r.status === 403) { const e = new Error("key"); e.key = true; throw e; }
      if (!r.ok) throw new Error("http " + r.status);
      const text = await r.text();
      if (text.length > maxLen) throw new Error("too big");
      return text ? JSON.parse(text) : {};
    } finally { clearTimeout(timer); }
  }

  async function wuWind(pts, settings, maxAcc = 30) {
    const cfg = Object.assign({}, WIND_DEFAULTS, settings || {});
    const key = String(cfg.key || "").trim();
    if (!/^[A-Za-z0-9]{8,64}$/.test(key)) { const e = new Error("no key"); e.noKey = true; throw e; }
    const K = encodeURIComponent(key);
    const p = (pts || []).filter(x => x[3] <= maxAcc);
    if (!p.length) return null;
    const t0 = p[0][0], t1 = p[p.length - 1][0], dur = Math.max(0, t1 - t0);

    // 1. Groups by time.
    const n = dur < MIN5 ? 1 : dur < 3 * MIN5 ? 2 : 3;
    const names = n === 1 ? ["start"] : n === 2 ? ["start", "end"] : ["start", "middle", "end"];
    const groups = names.map((name, i) => {
      const from = t0 + dur * i / n, to = t0 + dur * (i + 1) / n;
      const at = name === "start" ? t0 : name === "end" ? t1 : t0 + dur / 2;
      return { name, from, to, pos: posAt(p, at), stations: [], ignored: [], zeros: [], keep: [] };
    });
    const groupOf = t => Math.min(n - 1, Math.max(0, Math.floor(dur ? (t - t0) / dur * n : 0)));

    // Station readings, fetched once per station. Today's come from the 1-day feed; older rides use the day's history.
    const z = v => String(v).padStart(2, "0");
    const ymd = t => { const d = new Date(t); return `${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}`; };
    const days = [...new Set([ymd(t0 - HALF), ymd(t1 + HALF)])];
    const cache = {};
    function keepObs(d, out) {
      (Array.isArray(d && d.observations) ? d.observations : []).forEach(o => {
        const t = num(o && o.epoch, 1e9, 1e10) != null ? o.epoch * 1000 : NaN;
        const spd = num(o && o.metric && o.metric.windspeedAvg, 0, 200), dir = num(o && o.winddirAvg, 0, 360);
        if (t >= t0 - HALF && t <= t1 + HALF && spd != null && dir != null) out.push({ t, spd, dir });
      });
    }
    async function obs(id) {
      if (id in cache) return cache[id];
      const out = [];
      keepObs(await getJson(`https://api.weather.com/v2/pws/observations/all/1day?stationId=${id}&format=json&units=m&numericPrecision=decimal&apiKey=${K}`, 2000000), out);
      if (!out.length && Date.now() - t0 > 3600000) {
        for (const day of days) keepObs(await getJson(`https://api.weather.com/v2/pws/history/all?stationId=${id}&format=json&units=m&numericPrecision=decimal&date=${day}&apiKey=${K}`, 3000000), out);
      }
      const seen = new Set();
      cache[id] = out.filter(o => !seen.has(o.t) && seen.add(o.t)).sort((a, b) => a.t - b.t);
      return cache[id];
    }

    // 2 and 3. Stations for each group, then the odd one out.
    let answered = 0;
    for (const g of groups) {
      let near;
      try { near = await getJson(`https://api.weather.com/v3/location/near?geocode=${g.pos[1].toFixed(2)},${g.pos[2].toFixed(2)}&product=pws&format=json&apiKey=${K}`, 100000); answered++; }
      catch (e) { if (e.key) throw e; continue; }
      const L = (near && near.location) || {}, ids = Array.isArray(L.stationId) ? L.stationId : [];
      const per = [];
      for (let i = 0; i < ids.length && i < cfg.search && per.length < 3; i++) {
        const id = ids[i];
        if (typeof id !== "string" || !/^[A-Za-z0-9]{3,24}$/.test(id)) continue;
        const la = num(L.latitude && L.latitude[i], -90, 90), lo = num(L.longitude && L.longitude[i], -180, 180);
        const km = la != null && lo != null ? metres(g.pos, [0, la, lo]) / 1000 : num(L.distanceKm && L.distanceKm[i], 0, 20000);
        if (km == null || km > cfg.maxKm) continue;
        let ss;
        try { ss = (await obs(id)).filter(o => o.t >= g.from - HALF && o.t <= g.to + HALF); }
        catch (e) { if (e.key) throw e; continue; }
        if (!ss.length) continue;
        if (ss.every(o => o.spd === 0)) { if (!g.zeros.includes(id)) g.zeros.push(id); continue; }   // broken meter
        const u = ss.reduce((a, x) => a + x.spd * Math.sin(rad(x.dir)), 0) / ss.length;
        const v = ss.reduce((a, x) => a + x.spd * Math.cos(rad(x.dir)), 0) / ss.length;
        per.push({ id, km, ss, u, v, avg: ss.reduce((a, x) => a + x.spd, 0) / ss.length });
      }
      g.stations = per.map(x => x.id);
      let keep = per;
      if (per.length >= 3) {
        const mid = f => { const a = per.map(f).sort((x, y) => x - y), m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
        const mu = mid(x => x.u), mv = mid(x => x.v), tol = mid(x => x.avg) * cfg.tolPct / 100;
        const ok = per.filter(x => Math.hypot(x.u - mu, x.v - mv) <= tol);
        if (ok.length >= per.length - 1) { keep = ok; g.ignored = per.filter(x => !ok.includes(x)).map(x => x.id); }
      }
      g.keep = keep;
    }
    if (!answered) throw new Error("no answer");   // no signal: let the page offer to try again

    // 4 to 6. Clock 5-minute marks across the ride.
    const marks = [];
    for (let M = Math.round(t0 / MIN5) * MIN5; M - HALF < t1 || (!marks.length && M - HALF <= t1); M += MIN5) {
      const a = Math.max(M - HALF, t0), b = Math.min(M + HALF, t1);
      const w = dur ? Math.max(0, b - a) : 1;
      if (dur && w <= 0) continue;
      const g = groups[groupOf(Math.min(t1, Math.max(t0, M)))];
      let u = 0, v = 0, s = 0, k = 0;
      for (const st of g.keep) {
        const r = st.ss.filter(o => o.t >= M - HALF && o.t < M + HALF);
        if (!r.length) continue;
        let su = 0, sv = 0, ss = 0;
        r.forEach(o => { su += o.spd * Math.sin(rad(o.dir)); sv += o.spd * Math.cos(rad(o.dir)); ss += o.spd; });
        u += su / r.length; v += sv / r.length; s += ss / r.length; k++;
      }
      const mk = { t: M, w, wind: k > 0 };
      if (k) {
        u /= k; v /= k; mk.spd = s / k; mk.vec = Math.hypot(u, v); mk.dir = (Math.atan2(u, v) * 180 / Math.PI + 360) % 360; mk.u = u; mk.v = v;
        const seg = p.filter(x => x[0] >= a && x[0] <= b);
        if (seg.length >= 2 && metres(seg[0], seg[seg.length - 1]) >= 20) {
          const rel = rad(mk.dir - bearing(seg[0], seg[seg.length - 1]));
          mk.head = mk.vec * Math.cos(rel); mk.cross = Math.abs(mk.vec * Math.sin(rel));
        }
      }
      marks.push(mk);
    }

    const withWind = marks.filter(m => m.wind), withHead = withWind.filter(m => m.head != null);
    const avg = (list, f) => { const W = list.reduce((a, m) => a + m.w, 0); return W ? list.reduce((a, m) => a + m.w * f(m), 0) / W : null; };
    const allGroups = groups.every(g => g.keep.length);
    const status = !withWind.length ? "none" : withWind.length === marks.length && allGroups ? "full" : "partial";
    const U = avg(withWind, m => m.u), V = avg(withWind, m => m.v);
    return {
      src: "Weather Underground", status, marks: marks.length, marksWithWind: withWind.length,
      speed: avg(withWind, m => m.spd), dir: U == null ? null : Math.round((Math.atan2(U, V) * 180 / Math.PI + 360) % 360),
      head: avg(withHead, m => m.head), cross: avg(withHead, m => m.cross),
      groups: groups.map(g => ({ name: g.name, stations: g.stations, ignored: g.ignored, zeros: g.zeros, used: g.keep.map(x => x.id) }))
    };
  }

  window.GpsCore = { createRecorder, summarise, missing, suburbOf, metres, bearing, wuWind, WIND_DEFAULTS };
})();
