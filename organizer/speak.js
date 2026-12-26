// Organizer: speaking instead of typing, with Chrome's built-in speech recognition. It's free, needs no key, and
// normally sends the sound to Google to turn into words. The microphone is only on between tapping the microphone and the square.
// Chrome stops listening at each pause, so this starts it again until you tap Stop. Each stretch of talk is one line.
(function () {
  "use strict";
  const Rec = window.SpeechRecognition || window.webkitSpeechRecognition;
  const SILENT_ROUNDS = 4, GAP = 150;   // give up after this many rounds with nothing heard; ms before listening again
  let rec = null, words = "", silent = 0, on = false, timer = 0;
  const Speak = {
    can: !!Rec, get on() { return on; },
    online() {}, onhearing() {}, onstate() {},   // a finished line; words so far; (listening?, message)
    start() { if (!Rec || on) return; on = true; silent = 0; Speak.onstate(true, ""); round(); },
    // Stop now, keeping anything half said.
    stop(message) {
      if (!on) return; on = false; clearTimeout(timer);
      if (rec) { const r = rec; rec = null; r.onresult = r.onerror = r.onend = null; try { r.abort(); } catch (e) {} }
      keep(); Speak.onstate(false, message || "");
    }
  };
  function keep() { const t = words.trim(); words = ""; Speak.onhearing(""); if (t) Speak.online(t[0].toUpperCase() + t.slice(1)); return !!t; }
  // Chrome gives the words in pieces. On Android a later piece can repeat the earlier ones, so those are replaced, not added.
  function join(results) {
    let out = "";
    for (const r of results) { const t = r[0].transcript.trim(); if (!t) continue; out = t.toLowerCase().startsWith(out.toLowerCase()) ? t : out + " " + t; }
    return out;
  }
  function round() {
    const r = rec = new Rec(); let bad = "";
    r.lang = "en-NZ"; r.continuous = false; r.interimResults = true; r.maxAlternatives = 1;
    r.onresult = e => { words = join(e.results); Speak.onhearing(words); };
    r.onerror = e => { bad = e.error; };
    r.onend = () => {
      if (rec !== r) return; rec = null;
      silent = keep() ? 0 : silent + 1;
      if (bad === "not-allowed" || bad === "service-not-allowed") Speak.stop("Chrome isn't allowed to use the microphone. Tap the icon beside the web address, then Permissions, to allow it.");
      else if (bad === "audio-capture") Speak.stop("No microphone was found, or another app is using it.");
      else if (bad === "network") Speak.stop("Speaking needs an internet connection. What you've said so far is kept.");
      else if (bad === "language-not-supported") Speak.stop("Chrome can't do New Zealand English speech on this device.");
      else if (silent >= SILENT_ROUNDS) Speak.stop("Stopped listening, as it went quiet. Tap the microphone to carry on.");
      else timer = setTimeout(round, GAP);
    };
    try { r.start(); } catch (e) { rec = null; Speak.stop("The microphone couldn't be started. Try again."); }
  }
  window.OrganizerSpeak = Speak;
})();
