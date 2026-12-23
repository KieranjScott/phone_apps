// Android Gmail cleaner: talking and listening, with Chrome's built-in speech. It never listens while it is talking,
// so it can't hear itself. Speaking uses a voice on the phone where there is one. Listening is Chrome's own speech
// recognition, which normally sends the sound to Google to turn into words; the microphone is only used while voice is on.
(function () {
  "use strict";
  const synth = window.speechSynthesis, Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  let turn = 0, rec = null, quiet = 0;
  function pickVoice() {
    const v = synth.getVoices().filter(x => /^en/i.test(x.lang)), on = v.filter(x => x.localService);
    const from = on.length ? on : v;
    return ["en-NZ", "en-AU", "en-GB"].map(l => from.find(x => x.lang.replace("_", "-") === l)).find(Boolean) || from[0] || null;
  }
  if (synth) synth.getVoices();   // Chrome loads the list the first time it's asked
  const Voice = {
    canSpeak: !!synth, canListen: !!Rec,
    onstate() {},   // "speaking", "listening", "idle"
    hush() { turn++; if (synth) synth.cancel(); if (rec) { const r = rec; rec = null; r.onend = r.onresult = r.onerror = null; try { r.abort(); } catch (e) {} } Voice.onstate("idle"); },
    // Says the text; true if it finished, false if something else took over.
    say(text, rate) {
      Voice.hush(); const me = turn;
      if (!synth || !text) return Promise.resolve(true);
      Voice.onstate("speaking");
      return new Promise(done => {
        let over = false; const end = () => { if (over) return; over = true; clearInterval(watch); done(me === turn); };
        const u = new SpeechSynthesisUtterance(text); u.lang = "en-NZ"; u.rate = rate || 1; const v = pickVoice(); if (v) { u.voice = v; u.lang = v.lang; }
        u.onend = u.onerror = end;
        // Android Chrome sometimes forgets to say it has finished.
        const t0 = Date.now(), watch = setInterval(() => { if (me !== turn || (Date.now() - t0 > 1500 && !synth.speaking && !synth.pending) || Date.now() - t0 > 5000 + text.length * 160) end(); }, 250);
        synth.speak(u);
      });
    },
    // Listens until something is heard. heard([guesses]) ; gaveUp(reason) after a long silence or if the mic isn't allowed.
    listen(heard, gaveUp, again) {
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
        else if (++quiet >= 6) { Voice.onstate("idle"); gaveUp("quiet"); }
        else setTimeout(() => { if (me === turn) Voice.listen(heard, gaveUp, true); }, 250);
      };
      Voice.onstate("listening");
      try { r.start(); } catch (e) { Voice.onstate("idle"); gaveUp("mic"); }
    }
  };
  window.GmailVoice = Voice;
})();
