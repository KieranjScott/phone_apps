// Good Music: colours for each theme. The pictures behind them are in art/.
// bg: page colour behind the picture; card/ink/sub: cards and their writing; head: writing straight on the picture;
// main/onMain: buttons; extra: second colour; r: how rounded things are.
"use strict";
var GMT = {
  blossom:    { name: "Cherry blossom", bg: "#ffc4dc", card: "#fffafcee", ink: "#5c2447", sub: "#80506d", head: "#7a2f5c", main: "#c9336f", onMain: "#ffffff", extra: "#8f62e0", r: 24 },
  blueprint:  { name: "Blueprint", bg: "#0f4c81", card: "#0b3a63f2", ink: "#eaf6ff", sub: "#a9d0ee", head: "#ffffff", main: "#ffffff", onMain: "#0b3a63", extra: "#ffd166", r: 0, line: "#8fc7f0" },
  classic:    { name: "YouTube style", bg: "#0f0f0f", card: "#212121", ink: "#f1f1f1", sub: "#aaaaaa", head: "#ffffff", main: "#e00000", onMain: "#ffffff", extra: "#3ea6ff", r: 12 },
  starry:     { name: "Starry night", bg: "#2a1f6b", card: "#1d1750e6", ink: "#ffffff", sub: "#c9c3f5", head: "#ffffff", main: "#ffe08a", onMain: "#2a1f5c", extra: "#a48cff", r: 24 },
  summer:     { name: "Summer sky", bg: "#8fd6fb", card: "#fffffff0", ink: "#0b3f6b", sub: "#35617f", head: "#0b3f6b", main: "#0b6cb8", onMain: "#ffffff", extra: "#e97a00", r: 24 },
  neon:       { name: "Neon city", bg: "#2b0f55", card: "#170a35ea", ink: "#ffffff", sub: "#cbb6f2", head: "#ffffff", main: "#ff4fb8", onMain: "#22063a", extra: "#3fe5e8", r: 18, line: "#7a3fd0" },
  lofi:       { name: "Lo-fi rainy window", bg: "#2f3850", card: "#fff3e0f0", ink: "#4a3426", sub: "#7a5f4c", head: "#fff0d8", main: "#b4552d", onMain: "#ffffff", extra: "#4e7a63", r: 20 },
  concert:    { name: "Concert lights", bg: "#1a0b2e", card: "#25123fea", ink: "#ffffff", sub: "#d9c2f0", head: "#ffffff", main: "#b48cff", onMain: "#1a0b2e", extra: "#ff7ac6", r: 26 },
  vampire:    { name: "Vampire dusk", bg: "#2a0d1e", card: "#1c0a16ee", ink: "#f8e9ee", sub: "#d3a9b8", head: "#ffeef3", main: "#b3122f", onMain: "#ffffff", extra: "#e8b04a", r: 14, line: "#6b2338" },
  armageddon: { name: "Armageddon", bg: "#5a1408", card: "#1f0e0aee", ink: "#fff1e2", sub: "#e7b99a", head: "#fff3e4", main: "#ff8a1f", onMain: "#2a0d04", extra: "#ffd23f", r: 8, line: "#8a3a1a" },
  room:       { name: "My room", bg: "#cfe3d6", card: "#fffdf6f2", ink: "#33344f", sub: "#666884", head: "#33344f", main: "#5b5bd6", onMain: "#ffffff", extra: "#d9486e", r: 20 }
};
function gmPaint(el, key) {   // put a theme's colours on an element as CSS variables
  const t = GMT[key] || GMT.blossom;
  ["bg", "card", "ink", "sub", "head", "main", "onMain", "extra"].forEach(function (k) { el.style.setProperty("--gm-" + k.toLowerCase(), t[k]); });
  el.style.setProperty("--gm-line", t.line || "transparent");
  el.style.setProperty("--gm-r", t.r + "px");
}
