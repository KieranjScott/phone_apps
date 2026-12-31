// Training Buddy: keeps the owner's Gemini API key in Chrome's storage on this phone.
// The key is never written into the code, never exported, and sent only to Google's Gemini service (see gemini.js).
(function () {
  "use strict";
  const KEY = "trainingBuddy.geminiKey";
  // Only the shape is checked (letters, digits, dot, dash, underscore). Whether Google accepts it isn't tested here.
  const looksRight = (k) => /^[A-Za-z0-9._-]{20,200}$/.test(k);
  function get() { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } }
  // Returns "" if it worked, or a message saying what is wrong and how to fix it. A bad key never replaces a good one.
  function set(text) {
    const k = String(text).trim();
    if (k && !looksRight(k)) return "Not saved: that doesn't look like a whole key. Copy it again from Google AI Studio and paste it here.";
    try { if (k) localStorage.setItem(KEY, k); else localStorage.removeItem(KEY); }
    catch (e) { return "Not saved: Chrome's storage is full or blocked. Check Chrome's site settings for this page."; }
    return "";
  }
  window.GeminiKey = { get, set };
})();
