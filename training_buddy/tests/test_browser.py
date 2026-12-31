"""Browser test for Training Buddy. Run: python3 training_buddy/tests/test_browser.py [folder for screenshots]"""
import base64, functools, http.server, json, pathlib, sys, tempfile, threading
from playwright.sync_api import expect, sync_playwright

ROOT = pathlib.Path(__file__).resolve().parents[2]
SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None

class Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass

srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=ROOT))
threading.Thread(target=srv.serve_forever, daemon=True).start()
SITE = f"http://127.0.0.1:{srv.server_port}/"
VERSION = json.loads((ROOT / "training_buddy/version.json").read_text())["version"]

GOOGLE = "https://generativelanguage.googleapis.com/"
KEY = "TEST-not-a-real-key_1234.wxyz"
EVIL = "<img src=x onerror=alert(1)>"
GOOD = {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "thinking", "thought": True}, {"text": json.dumps({"title": "Water " + EVIL, "junk": 1, "items": [
    {"point": "Water boils at 100 C at sea level.", "question": "At what temperature does water boil at sea level?", "answer": "100 C"},
    {"point": "x", "question": "No answer here", "answer": ""},
    {"point": "Ice floats because it is less dense than liquid water. " * 4, "question": "Why does ice float?", "answer": EVIL}]})}]}}]}

def features(b, tmp, scheme, width):
    """The photo step, with Google faked: nothing here leaves this computer."""
    ctx = b.new_context(viewport={"width": width, "height": 740}, color_scheme=scheme, permissions=["camera"], accept_downloads=True)
    pg = ctx.new_page(); errors, sent, reply = [], [], {"status": 200, "json": GOOD}
    pg.on("pageerror", lambda e: errors.append(str(e)))
    def google(route):
        if route.request.method == "POST": sent.append(route.request)
        if reply.get("hang"): return
        if reply.get("offline"): return route.abort()
        route.fulfill(status=reply["status"], json=reply["json"], headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*"})
    ctx.route(GOOGLE + "**", google)
    shot = lambda n: SHOTS and pg.screenshot(path=str(SHOTS / f"{n}_{scheme}_{width}.png"))
    fits = lambda: pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
    docs = lambda: pg.evaluate("TrainingDocs.list().then(l => l.map(d => ({title: d.title, checked: d.checked, items: d.items, photo: d.photo.size, type: d.photo.type})))")
    msg = pg.locator("#photoMsg")
    pg.goto(SITE + "training_buddy/"); pg.wait_for_selector("#empty"); shot("list_empty")
    pg.add_init_script("delete window.showDirectoryPicker; delete window.showSaveFilePicker; delete window.showOpenFilePicker"); pg.reload()

    # Photo from the gallery, shrunk, and nothing sent until the button is tapped
    pg.click("text=New from photo"); pg.wait_for_selector("#newPage:not([hidden])"); assert pg.locator("#title").inner_text() == "New from photo"
    pb = pg.locator("#photoBox").bounding_box(); assert abs(pb["width"] - pb["height"]) < 1 and fits(); shot("new")
    assert pg.locator("#readBtn").is_disabled()
    pic = tmp / "page.png"
    big = b.new_page(viewport={"width": 1500, "height": 3000}); big.set_content("<h1 style='font-size:90px'>Water boils at 100 C</h1>"); big.screenshot(path=str(pic)); big.close()
    def choose():
        with pg.expect_file_chooser() as fc: pg.click("#pickBtn" if pg.locator("#pickBtn").is_visible() else "#retake")
        fc.value.set_files(str(pic)); pg.wait_for_selector("#still:not([hidden])")
    choose(); assert pg.locator("#still").evaluate("i => i.decode().then(() => i.naturalHeight)") == 2400; shot("photo")
    pg.click("#readBtn"); expect(pg.locator("#photoMsg")).to_contain_text("no Gemini API key"); assert not sent
    pg.evaluate("k => localStorage.setItem('trainingBuddy.geminiKey', k)", KEY)

    # Each failure gives a plain message, saves nothing and never shows the key
    err = lambda code, m: {"status": code, "json": {"error": {"message": m}}}
    said = lambda parts, finish="STOP": {"status": 200, "json": {"candidates": [{"finishReason": finish, "content": {"parts": parts}}]}}
    for r, want in ((err(400, "API key not valid."), "didn't accept your"), (err(404, "x"), "doesn't offer the model"), (err(429, "x"), "free limit"), (err(503, "x"), "busy or down"),
                    ({"offline": 1}, "Couldn't reach Google"), (said([{"text": "not json"}]), "couldn't be used"), (said([{"text": "{"}], "MAX_TOKENS"), "too much on this page"),
                    (said([{"text": '{"title":"x","items":[]}'}]), "No readable text"), ({"status": 200, "json": {"promptFeedback": {"blockReason": "OTHER"}}}, "declined")):
        reply.clear(); reply.update(r); pg.click("#readBtn")
        expect(pg.locator("#photoMsg")).to_contain_text(want)
        assert KEY not in msg.inner_text() and docs() == []
    reply.clear(); reply.update(hang=1); pg.click("#readBtn"); pg.wait_for_selector("#cancelBtn:not([hidden])"); assert pg.locator("#retake").is_disabled(); shot("reading")
    pg.click("#cancelBtn"); pg.wait_for_selector("#readBtn:not([hidden])"); assert msg.inner_text() == "" and docs() == []

    # A good reply becomes a document: what was sent, what was kept, and the page's words shown only as text
    reply.clear(); reply.update(status=200, json=GOOD); pg.click("#readBtn"); pg.wait_for_selector("#docPage:not([hidden])")
    r = sent[-1]; body = r.post_data_json
    assert r.url == GOOGLE + "v1beta/models/gemini-3.1-flash-lite:generateContent" and r.headers["x-goog-api-key"] == KEY and "referer" not in r.headers
    assert set(body) == {"contents", "generationConfig"} and base64.b64decode(body["contents"][0]["parts"][1]["inline_data"]["data"])[:2] == b"\xff\xd8"
    d = docs()[0]; assert len(d["items"]) == 2 and not d["checked"] and d["type"] == "image/jpeg" and d["photo"] > 1000
    assert pg.locator("#items img").count() == 0 and pg.locator("#items textarea").nth(4).input_value() == EVIL and fits(); shot("doc")
    pg.click("#original"); assert pg.locator("#bigPhoto").evaluate("i => i.decode().then(() => i.naturalHeight)") == 2400; shot("original"); pg.click("#photoView [data-close]")
    # Correct, delete, undo, add, save
    a = pg.locator("#items textarea").nth(1); a.fill("100 degrees C"); a.press("Tab"); pg.wait_for_timeout(100); assert docs()[0]["items"][0]["answer"] == "100 degrees C"
    pg.click("#items .item:first-child button"); pg.wait_for_timeout(100); assert len(docs()[0]["items"]) == 1
    pg.click("#undo"); pg.wait_for_timeout(100); assert docs()[0]["items"][0]["answer"] == "100 degrees C"
    pg.click("#addItem"); pg.click("#saveDoc"); assert "Item 3 needs" in pg.locator("#toastText").inner_text() and not docs()[0]["checked"]
    pg.locator("#items .item").nth(2).get_by_role("button").click(); pg.click("#saveDoc")
    pg.wait_for_selector("#listPage:not([hidden])"); assert docs()[0]["checked"]; pg.reload(); pg.wait_for_selector("#docList li"); assert fits(); shot("list")
    row = pg.locator("#docList li").inner_text(); assert "2 questions" in row and "Not checked" not in row
    # Backup holds the photo and not the key; deleting undoes; restore never replaces
    def settings(n): pg.click("#setBtn"); assert pg.locator("#settings .sect[open]").count() == 0; pg.locator("#settings summary").nth(n).click()
    settings(1)
    with pg.expect_download() as dl: pg.click("#backupBtn")
    f = tmp / dl.value.suggested_filename; dl.value.save_as(f); assert f.name.startswith("training_buddy_documents_20") and KEY not in f.read_text()
    def restore(path, want):
        with pg.expect_file_chooser() as fc: pg.click("#restoreBtn")
        fc.value.set_files(str(path)); expect(pg.locator("#setMsg")).to_contain_text(want)
    restore(f, "0 added. 1 already here"); broken = tmp / "broken.json"; broken.write_text(f.read_text().replace("data:image/jpeg", "data:text/html")); restore(broken, "is damaged")
    shot("settings_open"); pg.click("#settings [data-close]")
    pg.click("#docList a"); pg.click("#deleteDoc"); pg.wait_for_selector("#empty:not([hidden])"); assert docs() == []; pg.click("#undo"); pg.wait_for_selector("#docList li")
    settings(3); pg.click("#deleteBtn"); shot("delete_ask"); pg.click("#deleteYes"); expect(pg.locator("#setMsg")).to_contain_text("is deleted")
    assert docs() == [] and pg.evaluate("localStorage.getItem('trainingBuddy.geminiKey')") is None
    pg.click("#settings [data-close]"); settings(1); restore(f, "1 added"); assert docs()[0]["items"][0]["answer"] == "100 degrees C" and docs()[0]["photo"] == d["photo"]
    pg.click("#settings [data-close]")
    # Camera (Chrome's pretend one): take, retake goes back to the camera, leaving the page turns it off
    pg.click("text=New from photo"); pg.click("#camBtn"); pg.wait_for_selector("#shutter:not([hidden])"); expect(pg.locator("#video")).not_to_have_js_property("videoWidth", 0); shot("camera")
    pg.click("#shutter"); pg.wait_for_selector("#still:not([hidden])"); assert pg.evaluate("video.srcObject === null")
    pg.click("#retake"); pg.wait_for_selector("#shutter:not([hidden])"); pg.evaluate("window.t = video.srcObject.getTracks()[0]")
    pg.click("#back"); pg.wait_for_selector("#listPage:not([hidden])"); assert pg.evaluate("t.readyState") == "ended"
    # Chrome itself blocks every other outside address
    assert pg.evaluate("fetch('https://example.com/').then(() => 'let through', () => 'blocked')") == "blocked"
    assert not errors, errors
    ctx.close()

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
    for look in (("light", 360), ("dark", 412)):
        with tempfile.TemporaryDirectory() as t: features(b, pathlib.Path(t), *look)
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
            assert pg.locator("#settings .sect").count() == 4 and pg.locator("#settings .sect[open]").count() == 0
            pg.locator("#settings summary").first.click()
            # Gemini API key: a made-up one, saved on Enter or on leaving the box, never shown in full
            key, field, state = KEY, pg.locator("#geminiKey"), pg.locator("#geminiState")
            saved = lambda: pg.evaluate("localStorage.getItem('trainingBuddy.geminiKey')")
            assert field.get_attribute("type") == "password" and state.inner_text() == "No key saved."
            field.fill("  " + key + " "); assert saved() is None; field.press("Enter")
            assert saved() == key and "ending in wxyz" in state.inner_text(); shot("key_saved")
            field.fill("too short"); field.press("Tab")
            assert saved() == key and "Not saved" in state.inner_text() and "still saved" in state.inner_text()
            pg.click("#settings [data-close]"); pg.reload(); pg.click("#setBtn"); pg.locator("#settings summary").first.click(); assert field.input_value() == key
            field.fill(key + "2"); pg.click("#settings [data-close]"); assert saved() == key + "2"
            pg.click("#setBtn"); pg.locator("#settings summary").first.click(); field.fill(""); field.press("Enter"); assert saved() is None
            model = pg.locator("#geminiModel"); model.fill("../evil"); model.press("Tab"); assert "Not saved" in pg.locator("#modelState").inner_text() and pg.evaluate("Gemini.model()") == "gemini-3.1-flash-lite"
            pg.locator("#settings summary").nth(3).click()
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
