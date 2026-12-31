// Training Buddy: the Help and Settings windows, including the Gemini API key box and Delete my data.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  $("helpBtn").onclick = () => $("help").showModal();
  $("setBtn").onclick = () => { showKey(); $("settings").showModal(); };
  document.querySelectorAll("[data-close]").forEach((b) => { b.onclick = () => b.closest("dialog").close(); });

  // The key saves when Enter is pressed or the box is left, not on every letter. Emptying the box removes it.
  function showKey() {
    const k = GeminiKey.get();
    $("geminiKey").value = k;
    $("geminiState").textContent = k ? `Saved on this phone, ending in ${k.slice(-4)}. Not tested with Google yet.` : "No key saved.";
    $("deleteBtn").disabled = !k;
    $("deleteAsk").hidden = true;
  }
  $("geminiKey").addEventListener("change", () => {
    const problem = GeminiKey.set($("geminiKey").value);
    if (problem) $("geminiState").textContent = problem + (GeminiKey.get() ? " Your earlier key is still saved." : "");
    else showKey();
  });

  $("deleteBtn").onclick = () => { $("deleteAsk").hidden = false; $("deleteYes").focus(); };
  $("deleteNo").onclick = () => { $("deleteAsk").hidden = true; };
  $("deleteYes").onclick = () => {
    const problem = GeminiKey.set("");
    if (problem) $("geminiState").textContent = "Not deleted: Chrome's storage is blocked. Check Chrome's site settings for this page.";
    else showKey();
  };

  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("../sw.js", { scope: "../" }).catch(() => {});
})();
