// gps_core.js: the GPS part of gps kgs, kept apart from the screen code so it can be moved into the E99 app later.
// Nothing here touches the page. The only network use is fetchWindSamples(), which asks the Open-Meteo weather
// service for the wind (approved by Kieran Scott, 20 Dec 2026; see the security notes). Replies are read as data only.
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
  function summarise(pts, maxAcc = 30) {
    const p = (pts || []).filter(x => x[3] <= maxAcc);
    const out = { km: 0, movingS: 0, avgKmh: null, climbM: null, descentM: null, from: null, to: null, points: p.length };
    if (!p.length) return out;
    out.from = suburbOf(p[0][1], p[0][2]); out.to = suburbOf(p[p.length - 1][1], p[p.length - 1][2]);

    const moving = [false];
    for (let i = 1; i < p.length; i++) {
      const d = metres(p[i - 1], p[i]), dt = (p[i][0] - p[i - 1][0]) / 1000;
      out.km += d / 1000;
      const sp = p[i][5] != null ? p[i][5] : dt > 0 ? d / dt : 0;
      moving[i] = sp >= MOVING_MS;
      if (moving[i] && dt > 0 && dt < 30) out.movingS += dt;
    }
    if (out.movingS > 0) out.avgKmh = out.km / (out.movingS / 3600);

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

  // ---------- Wind along the actual track ----------
  // samples: [{ t: time ms, spd: km/h, dir: degrees the wind comes FROM }], in time order.
  // Each moving stretch of track is split into a headwind part (+ in your face, − behind) and a crosswind part
  // (either side), using the wind at that moment and your real heading, then averaged by distance.
  function bearing(a, b) {
    const y = Math.sin(rad(b[2] - a[2])) * Math.cos(rad(b[1]));
    const x = Math.cos(rad(a[1])) * Math.sin(rad(b[1])) - Math.sin(rad(a[1])) * Math.cos(rad(b[1])) * Math.cos(rad(b[2] - a[2]));
    return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
  }
  function windAt(samples, t) {
    if (t <= samples[0].t) return samples[0];
    for (let i = 1; i < samples.length; i++) {
      if (t <= samples[i].t) {
        const a = samples[i - 1], b = samples[i], f = (t - a.t) / (b.t - a.t);
        // Blend as vectors so 350° and 10° average to 0°, not 180°.
        const ax = a.spd * Math.sin(rad(a.dir)), ay = a.spd * Math.cos(rad(a.dir));
        const bx = b.spd * Math.sin(rad(b.dir)), by = b.spd * Math.cos(rad(b.dir));
        const x = ax + (bx - ax) * f, y = ay + (by - ay) * f;
        return { t, spd: Math.hypot(x, y), dir: (Math.atan2(x, y) * 180 / Math.PI + 360) % 360 };
      }
    }
    return samples[samples.length - 1];
  }
  function windOverRide(pts, samples, maxAcc = 30) {
    if (!samples || !samples.length) return null;
    const p = (pts || []).filter(x => x[3] <= maxAcc);
    let d = 0, head = 0, cross = 0, spd = 0, last = null;
    for (const pt of p) {
      if (!last) { last = pt; continue; }
      const seg = metres(last, pt);
      if (seg < 8) continue;               // wait until we've moved enough for a reliable heading
      const w = windAt(samples, (last[0] + pt[0]) / 2), rel = rad(w.dir - bearing(last, pt));
      head += w.spd * Math.cos(rel) * seg; cross += Math.abs(w.spd * Math.sin(rel)) * seg; spd += w.spd * seg; d += seg;
      last = pt;
    }
    if (!d) return null;
    return { head: head / d, cross: cross / d, speed: spd / d };
  }

  // Hourly wind from Open-Meteo for the middle of the ride, kept only for the ride's time (plus an hour either side).
  // Sends one latitude and longitude and nothing else. Precise (4 decimal places, about 10 m) until 20 Feb 2027 as the
  // owner chose; from then on it switches by itself to approximate (2 decimal places, about 1 km).
  const APPROX_FROM = Date.parse("2027-02-20T00:00:00+13:00");
  // Only plain numbers in sensible ranges are kept; nothing from the reply is run or put into the page as HTML.
  const num = (v, lo, hi) => typeof v === "number" && isFinite(v) && v >= lo && v <= hi ? v : null;
  async function fetchWindSamples(pts, maxAcc = 30) {
    const p = (pts || []).filter(x => x[3] <= maxAcc);
    if (!p.length) return null;
    const mid = p[Math.floor(p.length / 2)];
    const lat = num(mid[1], -90, 90), lon = num(mid[2], -180, 180);
    if (lat == null || lon == null) return null;
    const dp = Date.now() >= APPROX_FROM ? 2 : 4;
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${lat.toFixed(dp)}&longitude=${lon.toFixed(dp)}&hourly=wind_speed_10m,wind_direction_10m&past_days=2&forecast_days=1&timezone=GMT`;
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 15000);
    let d;
    try {
      const r = await fetch(url, { signal: ctl.signal, cache: "no-store", credentials: "omit", referrerPolicy: "no-referrer" });
      if (!r.ok) return null;
      d = JSON.parse(await r.text());
    } finally { clearTimeout(timer); }
    const h = d && d.hourly, times = h && Array.isArray(h.time) ? h.time : [];
    const from = p[0][0] - 3600000, to = p[p.length - 1][0] + 3600000, out = [];
    for (let i = 0; i < times.length; i++) {
      if (typeof times[i] !== "string" || !/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(times[i])) continue;
      const t = Date.parse(times[i] + "Z"), spd = num(h.wind_speed_10m && h.wind_speed_10m[i], 0, 200), dir = num(h.wind_direction_10m && h.wind_direction_10m[i], 0, 360);
      if (isFinite(t) && t >= from && t <= to && spd != null && dir != null) out.push({ t, spd, dir });
    }
    return out.length ? out : null;
  }

  window.GpsCore = { createRecorder, summarise, suburbOf, metres, bearing, windOverRide, fetchWindSamples };
})();
