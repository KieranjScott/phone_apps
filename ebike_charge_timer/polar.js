// polar.js: signing in to Polar and reading the owner's own rides from Polar's AccessLink service.
// Approved by Kieran Scott, 22 Dec 2026 (two-step); see the security notes. Nothing here touches the page.
// It only reads. Replies are parsed as JSON and only checked plain values are passed on, never run as code or used as HTML.
// The Client ID, secret and sign-in token live only in this phone's Chrome storage: never in this code, never exported.
(function () {
  const KEY = 'chargeTimer.polar';
  const SIGN_IN = 'https://flow.polar.com/oauth2/authorization';
  const TOKEN = 'https://polarremote.com/v2/oauth2/token';
  const API = 'https://www.polaraccesslink.com/v3';
  const STATE_MAX = 15 * 60000;          // a sign-in must come back within 15 minutes

  function load() { try { return JSON.parse(localStorage.getItem(KEY) || '{}') || {}; } catch { return {}; } }
  function store(p) { try { localStorage.setItem(KEY, JSON.stringify(p)); } catch {} }
  function forget() { try { localStorage.removeItem(KEY); } catch {} }
  function random() { return [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join(''); }
  function fail(kind, message) { const e = new Error(message); e.kind = kind; return e; }

  async function call(url, opts) {
    const base = { credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store' };
    const timed = async o => {
      const c = new AbortController(), t = setTimeout(() => c.abort(), 20000);
      try { const r = await fetch(url, { ...base, ...o, signal: c.signal }); return { r, text: r.type === 'opaque' ? '' : await r.text() }; }
      finally { clearTimeout(t); }
    };
    try { return await timed(opts); }
    catch (err) {
      if (err.name === 'AbortError') throw fail('offline', 'Polar took too long to answer. Try again.');
      // Chrome gives the same error for "no internet" and "this site doesn't allow web pages". A bare request
      // (no keys, answer unreadable) gets through only in the second case, which tells the two apart.
      let reachable = false;
      try { await timed({ mode: 'no-cors' }); reachable = true; } catch {}
      if (reachable) throw fail('blocked', "Polar answered, but it doesn't let a web page read the answer (" + new URL(url).hostname + ').');
      throw fail('offline', "Couldn't reach Polar. Check the internet connection and try again.");
    }
  }
  function json(text) {
    if (text.length > 2000000) throw fail('bad', "Polar's answer was too big.");
    try { return JSON.parse(text); } catch { throw fail('bad', "Polar's answer couldn't be read."); }
  }

  // Step 1: the address of Polar's own sign-in page. The return address isn't sent, so Polar uses the registered one.
  function signInUrl() {
    const p = load(); p.state = random(); p.stateAt = Date.now(); store(p);
    return SIGN_IN + '?' + new URLSearchParams({ response_type: 'code', client_id: p.id, state: p.state });
  }

  // Step 2: back from Polar with a one-off code. Take it out of the address bar straight away.
  function takeReturn() {
    const q = new URLSearchParams(location.search);
    if (!q.has('state') && !q.has('code') && !q.has('error')) return null;
    history.replaceState(null, '', location.pathname + location.hash);
    const p = load(), ok = p.state && q.get('state') === p.state && Date.now() - p.stateAt < STATE_MAX;
    delete p.state; delete p.stateAt; store(p);
    if (!ok) return { error: "That sign-in wasn't started here, or took too long. Tap Connect to try again." };
    if (q.has('error') || !q.get('code')) return { error: 'Polar did not finish the sign-in. Tap Connect to try again.' };
    return { code: q.get('code') };
  }

  // Step 3: swap the code for a sign-in token, then link the owner to the "Kieran e-bike" client (needed once).
  async function finish(code) {
    const p = load();
    const { r, text } = await call(TOKEN, {
      method: 'POST',
      headers: { Authorization: 'Basic ' + btoa(p.id + ':' + p.secret), 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
      body: new URLSearchParams({ grant_type: 'authorization_code', code }).toString()
    });
    if (r.status === 400 || r.status === 401) throw fail('keys', 'Polar turned the sign-in down. Check the Client ID and secret, then tap Connect again.');
    if (!r.ok) throw fail('bad', 'Polar sign-in failed (error ' + r.status + ').');
    const t = json(text);
    if (!t || typeof t.access_token !== 'string' || !/^[\w.~+/=-]{8,4000}$/.test(t.access_token)) throw fail('bad', "Polar's answer had no sign-in token.");
    p.token = t.access_token; store(p);
    await link();
  }
  async function link() {
    const p = load();
    if (!p.member) { p.member = 'ebike-' + random(); store(p); }
    const { r } = await call(API + '/users', {
      method: 'POST', headers: { Authorization: 'Bearer ' + p.token, 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({ 'member-id': p.member })
    });
    if (r.status === 403) throw fail('consent', "Polar needs a consent accepted first. Sign in at flow.polar.com, accept what it asks, then tap Check for rides.");
    if (!r.ok && r.status !== 409) throw fail('bad', "Polar didn't link the account (error " + r.status + ').');   // 409 = already linked
    p.linked = true; store(p);
  }

  const num = (v, lo, hi) => typeof v === 'number' && isFinite(v) && v >= lo && v <= hi ? v : null;
  function minutes(d) {                  // "PT1H2M3.5S" -> minutes
    const m = /^PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?$/.exec(typeof d === 'string' ? d : '');
    return m ? Math.round((+m[1] || 0) * 60 + (+m[2] || 0) + (+m[3] || 0) / 60) : null;
  }
  // Rides Polar will share: synced in the last 30 days AND after the account was linked. Newest first.
  async function rides() {
    if (!load().linked) await link();
    const { r, text } = await call(API + '/exercises', { headers: { Authorization: 'Bearer ' + load().token, Accept: 'application/json' } });
    if (r.status === 204) return [];
    if (r.status === 401) { const p = load(); delete p.token; store(p); throw fail('keys', 'The Polar sign-in has ended. Tap Connect to sign in again.'); }
    if (!r.ok) throw fail('bad', "Polar didn't send the rides (error " + r.status + ').');
    const list = json(text);
    if (!Array.isArray(list)) throw fail('bad', "Polar's answer wasn't a list of rides.");
    return list.slice(0, 200).filter(x => x && typeof x.start_time === 'string' && /^\d{4}-\d\d-\d\dT\d\d:\d\d/.test(x.start_time)).map(x => ({
      start: x.start_time.slice(0, 16),   // the watch's local time
      min: minutes(x.duration), km: num(x.distance, 0, 1e6) === null ? null : x.distance / 1000,
      hr: num(x.heart_rate && x.heart_rate.average, 25, 250), route: x.has_route === true
    })).sort((a, b) => a.start < b.start ? 1 : -1);
  }

  window.PolarLink = { load, store, forget, signInUrl, takeReturn, finish, rides };
})();
