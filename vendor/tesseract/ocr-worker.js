// Text reader worker. Runs the Tesseract engine (tesseract.js-core 5.1.1) entirely on the phone.
// Every file it loads comes from this folder on our own site; nothing is fetched from anywhere else,
// and the image never leaves the phone.
// It calls the engine the same way Tesseract.js 5.1.1 does (same engine mode, defaults and settings),
// so results match the jsDelivr version this replaces.
"use strict";

const BASE = self.location.href.replace(/[^/]*$/, "");
let Module = null;
let api = null;

// Same test wasm-feature-detect uses: can this phone run the faster SIMD build?
function hasSimd() {
  try {
    return WebAssembly.validate(new Uint8Array([0, 97, 115, 109, 1, 0, 0, 0, 1, 5, 1, 96, 0, 1, 123, 3, 2, 1, 0, 10, 10, 1, 8, 0, 65, 0, 253, 15, 253, 98, 11]));
  } catch (e) { return false; }
}

function progress(status, value) { self.postMessage({ type: "progress", status, progress: value }); }

async function init() {
  progress("loading text reader", 0);
  // Engine mode 1 (LSTM only), as createWorker("eng", 1) chooses, so the LSTM-only builds are used.
  self.importScripts(BASE + (hasSimd() ? "tesseract-core-simd-lstm.wasm.js" : "tesseract-core-lstm.wasm.js"));
  Module = await self.TesseractCore({
    TesseractProgress(percent) { progress("recognizing text", Math.max(0, (percent - 30) / 70)); }
  });
  progress("loading text reader", 1);

  progress("loading language data", 0);
  const resp = await fetch(BASE + "eng.traineddata.gz");
  if (!resp.ok) throw new Error("Language data not found");
  const unzipped = resp.body.pipeThrough(new DecompressionStream("gzip"));
  const data = new Uint8Array(await new Response(unzipped).arrayBuffer());
  Module.FS.writeFile("./eng.traineddata", data);
  progress("loading language data", 1);

  progress("initializing api", 0);
  api = new Module.TessBaseAPI();
  if (api.Init(null, "eng", 1, undefined) === -1) throw new Error("Text reader failed to start");
  // Tesseract.js defaults: single block of text, no character limit.
  api.SetVariable("tessedit_pageseg_mode", "6");
  api.SetVariable("tessedit_char_whitelist", "");
  progress("initializing api", 1);
}

function setParameters(params) {
  for (const key of Object.keys(params)) api.SetVariable(key, String(params[key]));
}

// image: PNG/JPEG bytes. Returns the text, overall confidence and each character with its confidence and its box
// in the picture (bbox: x0, y0, x1, y1 in pixels).
function recognize(image) {
  // Photo rotation flag (EXIF), read the same way Tesseract.js does.
  const exif = parseInt(Array.prototype.slice.call(image, 0, 500).join(" ").match(/1 18 0 3 0 0 0 1 0 (\d)/)?.[1], 10) || 1;
  Module.FS.writeFile("/input", image);
  if (api.SetImageFile(exif, 0) === 1) throw new Error("Couldn't read the image");
  api.Recognize(null);

  const symbols = [];
  const ri = api.GetIterator();
  // Room for one character's box (left, top, right, bottom), so the page can find each character in the picture.
  let box = 0; try { box = Module._malloc(16); } catch (e) { box = 0; }
  ri.Begin();
  do {
    if (ri.IsAtBeginningOf(Module.RIL_SYMBOL)) {
      const sym = { text: ri.GetUTF8Text(Module.RIL_SYMBOL), confidence: ri.Confidence(Module.RIL_SYMBOL) };
      try {
        if (box && ri.BoundingBox(Module.RIL_SYMBOL, box, box + 4, box + 8, box + 12)) {
          const h = Module.HEAP32, i = box >> 2; sym.bbox = { x0: h[i], y0: h[i + 1], x1: h[i + 2], y1: h[i + 3] };
        }
      } catch (e) { /* no box: the page just won't zoom to this character */ }
      symbols.push(sym);
    }
  } while (ri.Next(Module.RIL_SYMBOL));
  Module.destroy(ri);
  try { if (box) Module._free(box); } catch (e) {}

  return { text: api.GetUTF8Text(), confidence: api.MeanTextConf(), symbols };
}

let ready = null;
self.onmessage = async (e) => {
  const { id, cmd, args } = e.data;
  try {
    if (!ready) ready = init();
    await ready;
    let result = null;
    if (cmd === "setParameters") setParameters(args);
    else if (cmd === "recognize") result = recognize(args);
    self.postMessage({ type: "done", id, result });
  } catch (err) {
    self.postMessage({ type: "error", id, message: String(err && err.message || err) });
  }
};
