"""Browser test for Training Buddy. Run: python3 training_buddy/tests/test_browser.py [folder for screenshots]"""
import functools, http.server, json, pathlib, sys, threading
from playwright.sync_api import sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
SITE = f"http://127.0.0.1:{srv.server_port}/"
VERSION = json.loads((ROOT / "training_buddy/version.json").read_text())["version"]

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--no-sandbox"])
    for scheme in ("light", "dark"):
        for width in (360, 412, 1200):
            pg = b.new_page(viewport={"width": width, "height": 740}, color_scheme=scheme)
            problems = []
            pg.on("console", lambda m: problems.append(m.text) if m.type == "error" else None)
            pg.on("pageerror", lambda e: problems.append(str(e)))
            pg.on("request", lambda r: problems.append("outside: " + r.url) if not r.url.startswith(SITE) else None)
            shot = lambda n: SHOTS and pg.screenshot(path=str(SHOTS / f"{n}_{scheme}_{width}.png"))
            box = lambda s: pg.locator(s).bounding_box()
            fits = lambda: pg.evaluate("document.documentElement.scrollWidth <= innerWidth")

            pg.goto(SITE + "training_buddy/")
            assert pg.locator("#appVersionTop").inner_text().startswith(f"v{VERSION} - ")
            # Help is a question mark, last in the bar, just right of the cog, and still named for screen readers
            assert pg.get_by_role("button", name="Help", exact=True).inner_text() == "?"
            cog, hlp = box("#setBtn"), box("#helpBtn")
            assert cog["x"] + cog["width"] <= hlp["x"] + 1 and min(cog["height"], hlp["height"]) >= 44 and min(cog["width"], hlp["width"]) >= 40
            style = "e => [getComputedStyle(e).color, getComputedStyle(e).fontSize].join()"
            assert pg.locator("#setBtn").evaluate(style) == pg.locator("#helpBtn").evaluate(style)
            t = box(".topbar h1"); assert abs(t["x"] + t["width"] / 2 - width / 2) < 2, "title off centre"
            assert box("main")["width"] <= 560 and fits(); shot("main")

            pg.click("#helpBtn"); assert pg.locator("#help").is_visible(); shot("help")
            pg.click("#help [data-close]"); assert not pg.locator("#help").is_visible()
            pg.click("#setBtn"); assert pg.locator("#settings").is_visible(); shot("settings")
            assert pg.locator("#exportBtn, #importBtn, #deleteBtn").evaluate_all("l => l.length === 3 && l.every(b => b.disabled)")
            # Gemini API key: a made-up one, saved on Enter or on leaving the box, never shown in full
            key, field, state = "TEST-not-a-real-key_1234.wxyz", pg.locator("#geminiKey"), pg.locator("#geminiState")
            saved = lambda: pg.evaluate("localStorage.getItem('trainingBuddy.geminiKey')")
            assert field.get_attribute("type") == "password" and state.inner_text() == "No key saved."
            field.fill("  " + key + " "); assert saved() is None; field.press("Enter")
            assert saved() == key and "ending in wxyz" in state.inner_text(); shot("key_saved")
            field.fill("too short"); field.press("Tab")
            assert saved() == key and "Not saved" in state.inner_text() and "still saved" in state.inner_text()
            pg.click("#settings [data-close]"); pg.reload(); pg.click("#setBtn"); assert field.input_value() == key
            field.fill(key + "2"); pg.click("#settings [data-close]"); assert saved() == key + "2"
            pg.click("#setBtn"); field.fill(""); field.press("Enter"); assert saved() is None
            field.fill(key); field.press("Enter"); pg.click("#deleteBtn"); assert saved() == key; shot("delete_ask")
            pg.click("#deleteNo"); assert saved() == key and not pg.locator("#deleteAsk").is_visible()
            pg.click("#deleteBtn"); pg.click("#deleteYes"); assert saved() is None and pg.locator("#deleteBtn").is_disabled()
            assert fits()
            pg.click('#settings a[href="security.html"]'); pg.wait_for_url("**/security.html"); assert fits(); shot("security")
            assert "self-assessment by the Claude AI" in pg.locator("main p").first.inner_text()
            pg.click(".back"); pg.wait_for_url("**/training_buddy/"); pg.click(".back"); pg.wait_for_url(SITE)
            tile = pg.locator("#grid [data-app=training_buddy]"); assert tile.count() == 1; shot("home")
            tile.click(); pg.wait_for_url("**/training_buddy/")
            assert not problems, problems
            pg.close()
    b.close()
print("All Training Buddy browser tests passed")
