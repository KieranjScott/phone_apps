"""Runs Check Against List in Chrome at phone size in both page styles, with made-up serial numbers.
   python3 serial_checker/tests/test_style.py [screenshot folder]"""
import functools, http.server, pathlib, sys, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]; shots = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
base = f"http://127.0.0.1:{srv.server_port}"; heights = {}
with sync_playwright() as p:
    try: b = p.chromium.launch()
    except Exception: b = p.chromium.launch(executable_path="/usr/bin/google-chrome")
    for scheme in ("light", "dark"):
        cx = b.new_context(viewport={"width": 390, "height": 760}, device_scale_factor=2, has_touch=True, color_scheme=scheme, service_workers="block")
        pg = cx.new_page(); pg.set_default_timeout(5000); errors = []; urls = []
        pg.on("pageerror", lambda e: errors.append(str(e))); pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None); pg.on("request", lambda r: urls.append(r.url))
        for style in ("original", "compact"):
            # Chosen on the home page's Settings screen
            pg.goto(base + "/"); pg.click("#setBtn")
            sel = pg.locator(".sitem", has_text="Page style").locator("select")
            assert sel.input_value() == ("original")   # Original until changed
            sel.select_option(style); urls.clear()
            pg.goto(base + "/serial_checker/"); pg.wait_for_timeout(300)
            assert any("bootstrap" in u for u in urls) == (style == "compact"), urls
            def shot(n):
                if shots: pg.screenshot(path=str(shots / f"{n}_{style}_{scheme}.png"), full_page=(n != "3_not_on_list"))
            shot("1_start")
            with pg.expect_file_chooser() as fc: pg.evaluate("window.showOpenFilePicker = undefined"); pg.click("#openBtn")
            fc.value.set_files({"name": "loggers.csv", "mimeType": "text/csv", "buffer": b"Serial Number,Site,Status\nTEST1001,A,\nTEST1002,B,\nTEST1003,C,\n"})
            pg.fill("#manual", "TEST1002"); pg.click("#checkBtn"); assert "On the list" in pg.inner_text("#result"); shot("2_checked")
            heights[style, scheme] = pg.evaluate("document.body.scrollHeight")
            # Nothing off the side, and every visible control at least 44 px high (the switch is tapped by its whole row)
            assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
            low = pg.evaluate("[...document.querySelectorAll('button,select,label.btn,label.switch,#manual')].filter(e => e.offsetParent && e.getBoundingClientRect().height < 43.9).map(e => e.id + ' ' + e.getBoundingClientRect().height)")
            assert not low, low
            assert pg.evaluate("getComputedStyle(document.querySelector('#openBtn')).fontSize") == "16px"
            pg.fill("#manual", "TEST9999"); pg.click("#checkBtn"); assert pg.locator("#nfOverlay").is_visible(); shot("3_not_on_list")
            pg.click("#nfAdd"); assert pg.inner_text("#statAdded") == "1" and pg.locator("#nfOverlay").is_hidden()
            pg.evaluate("localStorage.removeItem('serialChecker.v1')")
        # If Bootstrap's file is altered, Chrome refuses it and the page falls back to Original
        n = len(errors); pg.route("**/bootstrap.min.css", lambda r: r.fulfill(body="body{color:red}", content_type="text/css")); pg.goto(base + "/serial_checker/"); pg.wait_for_timeout(300)
        assert pg.evaluate("document.getElementById('originalStyle').media") == "" and pg.locator("link[data-compact]").count() == 0
        assert not errors[:n], errors[:n]
        cx.close()
    b.close()
print("All passed. Page height after a check:", heights)
