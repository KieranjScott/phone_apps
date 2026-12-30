// Training Buddy: opens and closes the Help and Settings windows.
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  $("helpBtn").onclick = () => $("help").showModal();
  $("setBtn").onclick = () => $("settings").showModal();
  document.querySelectorAll("[data-close]").forEach((b) => { b.onclick = () => b.closest("dialog").close(); });
  if ("serviceWorker" in navigator && location.protocol === "https:") navigator.serviceWorker.register("../sw.js", { scope: "../" }).catch(() => {});
})();
