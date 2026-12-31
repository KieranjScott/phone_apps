// Training Buddy: talking and listening, copied from the Android Gmail cleaner. It uses only Chrome's built-in speech. It never listens while it is talking,
// so it can't hear itself. Speaking uses a voice on the phone where there is one. Listening is Chrome's own speech
// recognition, which normally sends the sound to Google to turn into words; the microphone is only used during
// audio practice.
(function () {
  "use strict";
  const synth = window.speechSynthesis, Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let turn = 0, rec = null, quiet = 0, ctx = null, ring = null;
  // A short singing-bowl bell, made here rather than from a sound file: a few pure tones that aren't in tune with each other, the
  // lowest a close pair so it shimmers. [pitch, loudness, seconds to fade]
  const BELL = [[523, .3, .6], [526, .3, .6], [1420, .16, .4], [2690, .07, .22]], RING = 600;
  function strike() {
    const t = ctx.currentTime + .01, out = ctx.createGain(); out.connect(ctx.destination);
    BELL.forEach(([hz, loud, fade]) => {
      const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.value = hz;
      g.gain.setValueAtTime(.0001, t); g.gain.exponentialRampToValueAtTime(loud, t + .008); g.gain.exponentialRampToValueAtTime(.0001, t + fade);
      o.connect(g); g.connect(out); o.start(t); o.stop(t + fade + .02);
    });
    return out;
  }
  function pickVoice() {
    const v = synth.getVoices().filter(x => /^en/i.test(x.lang)), on = v.filter(x => x.localService);
    const from = on.length ? on : v;
    return ["en-NZ", "en-AU", "en-GB"].map(l => from.find(x => x.lang.replace("_", "-") === l)).find(Boolean) || from[0] || null;
  }
  if (synth) synth.getVoices();   // Chrome loads the list the first time it's asked
  const Voice = {
    canSpeak: !!synth, canListen: !!Rec,
    onstate() {},   // "speaking", "listening", "idle"
    hush() { turn++; if (ring) { ring.disconnect(); ring = null; } if (synth) synth.cancel(); if (rec) { const r = rec; rec = null; r.onend = r.onresult = r.onerror = null; try { r.abort(); } catch (e) {} } Voice.onstate("idle"); },
    // Chrome only lets a page make sounds after a tap, so this is called from the tap that turns voice on.
    ready() { try { const A = window.AudioContext || window.webkitAudioContext; if (!ctx && A) ctx = new A(); if (ctx && ctx.state !== "running") ctx.resume().catch(() => {}); } catch (e) {} },
    // Rings the bell; true once it has faded, false if something else took over. Without sound it carries on, so it can't get stuck.
    async chime() {
      const me = turn; Voice.ready(); if (!ctx) return true;
      if (ctx.state !== "running") await Promise.race([ctx.resume().catch(() => {}), new Promise(r => setTimeout(r, 300))]);
      if (me !== turn) return false; if (ctx.state !== "running") return true;
      ring = strike(); await new Promise(r => setTimeout(r, RING)); return me === turn;
    },
    // Says the text; true if it finished, false if something else took over.
    say(text, rate) {
      Voice.hush(); const me = turn;
      if (!synth || !text) return Promise.resolve(true);
      Voice.onstate("speaking");
      return new Promise(done => {
        let over = false; const end = () => { if (over) return; over = true; clearInterval(watch); done(me === turn); };
        const u = new SpeechSynthesisUtterance(text); u.lang = "en-NZ"; u.rate = rate || 1; const v = pickVoice(); if (v) { u.voice = v; u.lang = v.lang; }
        u.onend = u.onerror = end;
        // Android Chrome sometimes forgets to say it has finished. It can also be slow to start, which mustn't be taken for finished,
        // or it would be listening while it talks: so allow 5 seconds to start, and only believe a silence that lasts.
        let began = false, still = 0; u.onstart = () => { began = true; };
        const t0 = Date.now(), watch = setInterval(() => {
          if (synth.speaking) began = true; still = synth.speaking || synth.pending ? 0 : still + 1;
          if (me !== turn || (still >= 3 && (began || Date.now() - t0 > 5000)) || Date.now() - t0 > 8000 + text.length * 160) end();
        }, 250);
        synth.speak(u);
      });
    },
    // Listens until something is heard. heard([guesses]) ; gaveUp(reason) after a long silence or if the mic isn't allowed.
    listen(heard, gaveUp, tries = 3, again = false) {
      if (!Rec) { gaveUp("none"); return; }
      if (!again) quiet = 0;
      const me = turn, r = rec = new Rec(); let got = null, bad = "";
      r.lang = "en-NZ"; r.interimResults = false; r.continuous = false; r.maxAlternatives = 4;
      r.onresult = e => { const x = e.results[e.results.length - 1]; got = [...x].map(a => a.transcript); };
      r.onerror = e => { bad = e.error; };
      r.onend = () => {
        if (me !== turn) return; rec = null;
        if (got) { Voice.onstate("idle"); heard(got); }
        else if (bad === "not-allowed" || bad === "service-not-allowed" || bad === "audio-capture") { Voice.onstate("idle"); gaveUp("mic"); }
        else if (bad === "network") { Voice.onstate("idle"); gaveUp("network"); }
        else if (++quiet >= tries) { Voice.onstate("idle"); gaveUp("quiet"); }
        else setTimeout(() => { if (me === turn) Voice.listen(heard, gaveUp, tries, true); }, 250);
      };
      Voice.onstate("listening");
      try { r.start(); } catch (e) { Voice.onstate("idle"); gaveUp("mic"); }
    }
  };
  window.Voice = Voice;
})();
