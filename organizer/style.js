// Page style, chosen in Settings and kept on this device: Original (organizer.css alone) or Compact, which puts
// Bootstrap's stylesheet under organizer.css and compact.css over it,
// or Family calendar, which puts family.css over organizer.css (its screens are in family.js),
// or GitHub Styles: the shared ../github_styles.css, then github.css for the Organizer's own parts. Original loads nothing extra.
(function () {
  "use strict";
  const KEY = "organizer.pageStyle", root = document.documentElement, dark = matchMedia("(prefers-color-scheme: dark)");
  // Bootstrap 5.3.9's own published fingerprint. Chrome refuses the file if it has been altered.
  const PRINT = "sha384-yEPZ7jP9S0QKiUQ0m3jjsO4ProIW7wvR9gXkI7JOGa2XVsw53Yke2bsdkBbjmmiX";
  const PLAIN = ".words, .grip, .chev, .due, .monthday";   // buttons that don't look like buttons
  let on = false, watcher = null;

  const get = () => { try { const v = localStorage.getItem(KEY); return v === "compact" || v === "family" || v === "github" ? v : "original"; } catch (e) { return "original"; } };
  // Bootstrap styles by class name, so give each control its name, including those app.js makes later.
  function name(n) {
    if (n.nodeType !== 1) return;
    for (const e of [n, ...n.querySelectorAll("button, select, input, textarea")]) {
      if (e.tagName === "BUTTON" && !e.matches(PLAIN)) e.classList.add("btn", "btn-outline-secondary");
      else if (e.tagName === "SELECT") e.classList.add("form-select");
      else if (e.tagName === "INPUT" && /^(checkbox|radio)$/.test(e.type)) e.classList.add("form-check-input");
      else if (e.tagName === "INPUT" || e.tagName === "TEXTAREA") e.classList.add("form-control");
    }
  }
  function sheet(href, place, print) {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.dataset.compact = "1";
    if (!document.body) l.setAttribute("blocking", "render");   // while opening: no flash of the other style
    if (print) l.integrity = print;
    l.onerror = off; l.href = href; place(l);
  }
  function theme() { if (on) root.dataset.bsTheme = dark.matches ? "dark" : "light"; }
  function off() {   // also when a file can't be loaded or fails its check
    on = false; document.querySelectorAll("link[data-compact]").forEach(l => l.remove()); delete root.dataset.bsTheme; delete root.dataset.look;
    if (watcher) watcher.disconnect(); watcher = null;
  }
  function start(v) {
    if (v === "family") { root.dataset.look = "family"; sheet("family.css", l => document.querySelector('link[href="organizer.css"]').after(l)); return; }
    if (v === "github") {
      const last = document.querySelector('link[href="organizer.css"]');
      sheet("github.css", l => last.after(l)); sheet("../github_styles.css", l => last.after(l)); return;
    }
    on = true; theme(); const own = document.querySelector('link[href="organizer.css"]');
    sheet("../vendor/bootstrap/bootstrap.min.css", l => own.before(l), PRINT); sheet("compact.css", l => own.after(l));
    name(root); watcher = new MutationObserver(list => { for (const m of list) m.addedNodes.forEach(name); }); watcher.observe(root, { childList: true, subtree: true });
  }
  dark.addEventListener("change", theme);
  if (get() !== "original") start(get());
  window.OrganizerStyle = { get, set(v) { try { localStorage.setItem(KEY, v); } catch (e) {} off(); if (v !== "original") start(v); } };
})();
