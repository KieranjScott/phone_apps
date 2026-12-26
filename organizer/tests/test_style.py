"""Checks the Original, Compact and GitHub Styles page styles in Chrome at phone size, with made-up jobs.
   python3 organizer/tests/test_style.py [screenshot folder]"""
import functools, http.server, pathlib, sys, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]; shots = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
url = f"http://127.0.0.1:{srv.server_port}/organizer/"; ends = {}
FITS = """() => { const top = document.querySelector('dialog[open]') || document; return {
  wide: document.documentElement.scrollWidth > innerWidth || (top !== document && top.scrollWidth > top.clientWidth),
  low: [...top.querySelectorAll('button, select, input:not([type=checkbox]):not([type=radio])')].filter(e => e.offsetParent && !e.closest('#calGrid') && e.getBoundingClientRect().height < 43.9).map(e => e.id || e.textContent),
  cut: [...top.querySelectorAll('button.btn, nav button, .when button, input[type=datetime-local]')].filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map(e => e.id || e.textContent) }; }"""
with sync_playwright() as p:
    b = p.chromium.launch()
    for scheme in ("light", "dark"):
        for width in (320, 360, 412):
            cx = b.new_context(viewport={"width": width, "height": 698}, device_scale_factor=2, has_touch=True, is_mobile=True, timezone_id="Pacific/Auckland", locale="en-NZ", color_scheme=scheme, service_workers="block")
            pg = cx.new_page(); pg.set_default_timeout(4000); errors = []; urls = []
            pg.on("pageerror", lambda e: errors.append(str(e))); pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None); pg.on("request", lambda r: urls.append(r.url))
            pg.clock.install(time="2026-12-26T15:30:00+13:00"); pg.goto(url)
            assert not any("bootstrap" in u or "compact.css" in u or "github" in u for u in urls), urls   # Original loads nothing extra
            for style in ("original", "compact", "github") if width > 320 else ("original", "github"):   # Compact was made for 360 and up
                def shot(n):
                    if shots and width == 360: pg.screenshot(path=str(shots / f"org_{n}_{style}_{scheme}.png"))
                def ok(where):
                    r = pg.evaluate(FITS); assert style == "original" or not (r["wide"] or r["low"] or r["cut"]), (where, width, r)
                if style != "original":   # chosen in Settings; applies at once and is remembered
                    pg.click("#setBtn"); assert pg.input_value("#setStyle") == ("compact" if style == "github" and width > 320 else "original"); pg.select_option("#setStyle", style)
                    pg.wait_for_timeout(300); ok("settings"); shot("settings"); pg.click("#sClose"); pg.reload(); pg.wait_for_timeout(200); assert pg.evaluate("document.styleSheets.length") == 3 and pg.input_value("#setStyle") == style and pg.evaluate("document.documentElement.dataset.bsTheme || ''") == (scheme if style == "compact" else "")
                    pg.evaluate("localStorage.removeItem('organizer.jobs.v1'); localStorage.removeItem('organizer.more')"); pg.reload()
                pg.click("nav #addBtn"); pg.fill("#box", "Usb charger for car"); pg.click("#aMoreBtn"); pg.wait_for_timeout(200); shot("add"); ok("add")
                assert pg.evaluate("getComputedStyle(document.querySelector('#aKind')).fontSize + getComputedStyle(document.querySelector('label[for=aKind]')).fontSize") == "16px16px"
                ends[style, scheme, width] = round(pg.locator("#aBy").bounding_box()["y"] + pg.locator("#aBy").bounding_box()["height"])
                pg.fill("#aStart", "2026-12-27T11:30"); pg.fill("#aBy", "2026-12-28T22:30"); pg.select_option("#aKind", "nice"); ok("add, filled in"); shot("add_filled")
                if style == "compact":   # the date and time aren't cut short
                    FULL = "(id => { const i = document.getElementById(id), c = document.createElement('canvas').getContext('2d'); c.font = getComputedStyle(i).font; return i.clientWidth - 6 - (innerWidth > 400 ? 17 : 0) - c.measureText('27/12/2026, 11:30 am').width; })"; assert pg.evaluate(FULL, "aBy") >= 0, "date cut short"
                pg.click("#addBtn"); pg.fill("#box", "Water the plants\nReturn library books by 7 tonight\nA much longer job, to see how a couple of lines of words sit in the list"); pg.click("#addBtn"); shot("jobs")
                pg.click("nav [data-sched=list]"); ok("list"); shot("list")
                pg.locator("#planList .words", has_text="Usb charger").click(); ok("job"); shot("job")
                if style == "compact":   # Duration, Start and Due by each take one line, label on the left; Auto schedule is right of Duration
                    for ids in (["label[for=jMins]", "#jMins", "#jAuto"], ["label[for=jStart]", "#jStart", "#jStartClear"], ["label[for=jBy]", "#jBy", "#jByClear"]):
                        bs = [pg.locator("#job " + i).bounding_box() for i in ids]; mid = [q["y"] + q["height"] / 2 for q in bs]
                        assert max(mid) - min(mid) < 2 and all(a["x"] + a["width"] <= c["x"] for a, c in zip(bs, bs[1:])), (ids, bs)
                assert style != "compact" or pg.evaluate(FULL, "jBy") >= 0; pg.click("#jPush"); ok("push"); shot("pencil"); assert pg.locator("#jMins").bounding_box()["y"] < pg.locator("#jPush").bounding_box()["y"] < pg.locator("#jStart").bounding_box()["y"]; pg.click("#jPush"); pg.click("#jCloseTop")
                pg.click("nav [data-sched=calendar]"); pg.click("#trayBtn"); ok("calendar"); shot("calendar")
                pg.locator("#tray button", has_text="Water").click(); ok("placing"); pg.click("#placeCancel")
                pg.click("#helpBtn"); ok("help"); pg.click("#hClose")
            # Back to Original at once; an altered Bootstrap file is refused, and the page stays in Original
            pg.click("#setBtn"); pg.select_option("#setStyle", "original"); assert pg.evaluate("document.styleSheets.length") == 1; pg.select_option("#setStyle", "compact"); pg.wait_for_timeout(200)
            assert not errors, errors
            pg.route("**/bootstrap.min.css", lambda r: r.fulfill(body="body{color:red}", content_type="text/css")); pg.reload(); pg.wait_for_timeout(400)
            assert pg.evaluate("document.styleSheets.length") == 1 and pg.locator("#setBtn").is_visible()
            cx.close()
    b.close()
print("styles: all passed. Bottom of Due by, in pixels (screen is 698 high):", ends)
