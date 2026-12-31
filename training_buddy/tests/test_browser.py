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
GOOD = {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "thinking", "thought": True}, {"text": json.dumps({"title": "Water " + EVIL, "page_number": "Page 42", "junk": 1, "items": [
    {"point": "Water boils at 100 C at sea level.", "question": "At what temperature does water boil at sea level?", "answer": "100 C"},
    {"point": "x", "question": "No answer here", "answer": ""},
    {"point": "Ice floats because it is less dense than liquid water. " * 4, "question": "Why does ice float?", "answer": EVIL}]})}]}}]}

def upgrade(b):
    """Storage made by version 1.4.0 (one store, database version 1) must open with its pages intact."""
    ctx = b.new_context(); pg = ctx.new_page(); pg.goto(SITE + "training_buddy/security.html")
    pg.evaluate("""() => new Promise((res, rej) => { const o = indexedDB.open('trainingBuddy', 1); o.onerror = rej; o.onupgradeneeded = () => o.result.createObjectStore('documents', { keyPath: 'id' });
      o.onsuccess = () => { const t = o.result.transaction('documents', 'readwrite'); t.objectStore('documents').put({ id: 'old', title: 'Old page', page: '7', created: '2026-12-31T06:00:00.000Z', checked: true, items: [{ point: 'p', question: 'q', answer: 'a' }], photo: new Blob(['x'], { type: 'image/jpeg' }) });
        t.oncomplete = () => { o.result.close(); res(); }; }; })""")
    pg.goto(SITE + "training_buddy/"); expect(pg.locator("#docList li")).to_contain_text("Page 7 · 1 question")
    pg.click("#docList a"); expect(pg.locator("#docTitle")).to_have_value("Old page"); assert pg.evaluate("TrainingDocs.refs()") == []
    ctx.close()

def references(pg, tmp, docs, shot, fits):
    """Pages kept under a reference. Starts with one page that has none, as saved by version 1.4.0."""
    refs = lambda: pg.evaluate("TrainingDocs.refs()")
    pg.evaluate("TrainingDocs.list().then(l => { delete l[0].ref; return TrainingDocs.put(l[0]); })"); pg.reload(); pg.wait_for_selector("#docList li")
    assert pg.locator("#looseHead").is_visible() and not pg.locator("#refList").is_visible()
    pg.click("#newRef"); pg.click("#refFields [type=submit]"); assert "title first" in pg.locator("#refMsg").inner_text() and refs() == []
    pg.fill("#rTitle", "How to Brew " + EVIL); pg.fill("#rAuthor", "John Palmer"); pg.fill("#rKept", "Garage shelf"); shot("ref_form"); pg.click("#refFields [type=submit]")
    pg.wait_for_selector("#refPage:not([hidden])"); assert pg.locator("#refTitle").inner_text() == "How to Brew " + EVIL and pg.locator("#noPages").is_visible() and pg.locator("#refFacts dt").count() == 3
    rid = refs()[0]["id"]
    # Add a page is already set to this reference
    pg.click("#addPage"); pg.wait_for_selector("#newPage:not([hidden])")
    with pg.expect_file_chooser() as fc: pg.click("#pickBtn")
    fc.value.set_files(str(tmp / "page.png")); pg.wait_for_selector("#still:not([hidden])"); pg.click("#cropBtn"); pg.wait_for_selector("#readBtn:visible"); assert pg.locator("#newRefPick").input_value() == rid and fits(); shot("read_ref")
    pg.evaluate("k => localStorage.setItem('trainingBuddy.geminiKey', k)", KEY)
    pg.click("#readBtn"); pg.wait_for_selector("#docPage:not([hidden])"); assert pg.locator("#docRef").input_value() == rid
    pg.click("#back"); pg.wait_for_selector("#pageList li"); assert pg.locator("#pageList li").count() == 1
    # Move the loose page in, then check the page order
    pg.click("#back"); pg.wait_for_selector("#docList li"); shot("home_refs"); assert "Book · 1 page" in pg.locator("#refList li").inner_text()
    pg.click("#docList a"); pg.wait_for_selector("#docPage:not([hidden])"); pg.select_option("#docRef", rid); pg.fill("#docPageNo", "9"); pg.press("#docPageNo", "Tab"); pg.click("#back")
    expect(pg.locator("#pageList li")).to_have_count(2); assert "Page 9 " in pg.locator("#pageList li").first.inner_text() and fits(); shot("ref_page")
    order = pg.evaluate("['', '10', 'xii', '9', 'A-1', 'iv', 'ix', '100'].map((page, i) => ({ page, created: String(i) })).sort(TrainingDocs.byPage).map(d => d.page)"); assert order == ["iv", "ix", "xii", "9", "10", "100", "A-1", ""], order
    # Editing keeps the pages, deleting keeps them too, and Undo puts it all back
    pg.click("#editRef"); assert pg.locator("#rAuthor").input_value() == "John Palmer"; pg.fill("#rTitle", "How to Brew"); pg.click("#refFields [type=submit]"); expect(pg.locator("#refTitle")).to_have_text("How to Brew"); assert refs()[0]["id"] == rid
    pg.click("#deleteRef"); expect(pg.locator("#docList li")).to_have_count(2); assert refs() == []
    pg.click("#undo"); expect(pg.locator("#refList li")).to_have_count(1); assert "2 pages" in pg.locator("#refList li").inner_text() and not pg.locator("#docList").is_visible()
    # A backup brings references back with their pages; a damaged one changes nothing
    saved = json.loads(pg.evaluate("TrainingDocs.backup()")); assert saved["version"] == 2 and len(saved["references"]) == 1 and KEY not in json.dumps(saved)
    pg.evaluate("TrainingDocs.clear()"); bad = json.loads(json.dumps(saved)); bad["references"][0]["type"] = "Evil"
    assert "damaged" in pg.evaluate("t => TrainingDocs.restore(t).then(() => 'ok', e => e.message)", json.dumps(bad)) and docs() == []
    assert pg.evaluate("t => TrainingDocs.restore(t)", json.dumps(saved)) == {"refs": 1, "added": 2, "skipped": 0} and [d["ref"] for d in docs()] == [rid, rid]
    pg.evaluate("TrainingDocs.clear()"); pg.goto(SITE + "training_buddy/"); pg.reload(); pg.wait_for_selector("#empty:not([hidden])")

def spread(b, pg, tmp, sent, reply, docs, shot, fits):
    """An open book photographed at an angle: straightened, split down the fold, read as two pages."""
    pic = tmp / "book.png"; big = b.new_page(viewport={"width": 1600, "height": 1200})
    # Corners of the book in the photo, and of the fold. The left page is red and the right page blue
    big.set_content("""<body style="margin:0;background:#0a0"><svg width="1600" height="1200"><path fill="#f00" d="M200 200L800 100L800 1100L100 1000Z"/><path fill="#00f" d="M800 100L1400 200L1500 1000L800 1100Z"/></svg>""")
    big.screenshot(path=str(pic)); big.close()
    n0 = len(docs())
    pg.evaluate("k => localStorage.setItem('trainingBuddy.geminiKey', k)", KEY)
    pg.click("text=New from photo")
    with pg.expect_file_chooser() as fc: pg.click("#pickBtn")
    fc.value.set_files(str(pic)); pg.wait_for_selector("#still:not([hidden])")
    box = pg.locator("#photoBox").bounding_box(); k = (box["width"] - 44) / 1600; oy = (box["height"] - 1200 * k) / 2
    at = lambda x, y: (box["x"] + 22 + x * k, box["y"] + oy + y * k)
    pg.click("#twoBtn"); assert pg.locator("#corners button:visible").count() == 6
    def drag(i, x, y, tries=8):
        for _ in range(tries):   # slow movement is geared down, so keep going until it's there, as a person would
            c = pg.locator("#corners button").nth(i).bounding_box(); cx, cy = c["x"] + 22, c["y"] + 22; tx, ty = at(x, y)
            if abs(cx - tx) < 0.6 and abs(cy - ty) < 0.6: return
            pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(tx, ty, steps=2); assert pg.locator("#loupe").is_visible()
            if i == 5 and _ == 0: shot("dragging")
            pg.mouse.up(); assert not pg.locator("#loupe").is_visible()
        raise AssertionError(f"corner {i} never got there")
    for i, (x, y) in enumerate([(200, 200), (1400, 200), (1500, 1000), (100, 1000), (800, 100), (800, 1100)]): drag(i, x, y)
    # A corner can't be dragged across the fold
    before = pg.locator("#cropLines path").last.get_attribute("d"); c = pg.locator("#corners button").nth(0).bounding_box()
    pg.mouse.move(c["x"] + 22, c["y"] + 22); pg.mouse.down(); pg.mouse.move(*at(1300, 900)); pg.mouse.up(); assert pg.locator("#cropLines path").last.get_attribute("d") == before
    pg.click("#cropBtn"); pg.wait_for_selector("#readBtn:visible"); assert pg.locator("#readBtn").inner_text() == "Read both pages" and fits(); shot("two_pages")
    # Each page is flat: its own colour right into every corner, and no green background
    seen = pg.evaluate("""async () => { const out = []; for (const i of document.querySelectorAll('#results img')) { await i.decode(); const c = document.createElement('canvas'); c.width = i.naturalWidth; c.height = i.naturalHeight;
      const g = c.getContext('2d'); g.drawImage(i, 0, 0); const e = 14; out.push([[e, e], [c.width - e, e], [c.width - e, c.height - e], [e, c.height - e]].map(p => [...g.getImageData(...p, 1, 1).data].slice(0, 3))); } return out; }""")
    for px, main, other in ((seen[0], 0, 2), (seen[1], 2, 0)): assert all(p[main] > 200 and p[other] < 60 and p[1] < 60 for p in px), seen
    pg.click("#adjust"); assert pg.locator("#cropLines path").last.get_attribute("d") == before; pg.click("#cropBtn"); pg.wait_for_selector("#readBtn:visible")
    # If the right page fails, the left is kept and only the right is tried again
    m = len(sent)
    pg.evaluate("""() => { const real = Gemini.readPage; let n = 0; Gemini.readPage = (...a) => ++n === 2 ? Promise.reject(new Error('Test problem.')) : real(...a); }""")
    pg.click("#readBtn"); expect(pg.locator("#photoMsg")).to_contain_text("The left page is saved. The right page wasn't read. Test problem.")
    assert len(docs()) == n0 + 1 and pg.locator("#results img").count() == 1 and pg.locator("#readBtn").inner_text() == "Read this page"
    pg.click("#readBtn"); pg.wait_for_selector("#docPage:not([hidden])"); assert len(docs()) == n0 + 2 and len(sent) == m + 2
    pg.click("#back"); pg.wait_for_selector("#listPage:not([hidden])")
    # Both in one go, after a quarter turn four times brings the corners back where they were
    pg.click("text=New from photo")
    with pg.expect_file_chooser() as fc: pg.click("#pickBtn")
    fc.value.set_files(str(pic)); pg.wait_for_selector("#still:not([hidden])"); start = pg.locator("#cropLines path").last.get_attribute("d")
    pg.click("#rotateBtn"); assert pg.locator("#cropLines path").last.get_attribute("d") != start
    for _ in range(3): pg.click("#rotateBtn")
    assert pg.locator("#cropLines path").last.get_attribute("d") == start
    pg.click("#twoBtn"); pg.click("#cropBtn"); pg.wait_for_selector("#readBtn:visible"); pg.click("#readBtn"); pg.wait_for_selector("#listPage:not([hidden])")
    expect(pg.locator("#toastText")).to_contain_text("Both pages saved."); assert len(docs()) == n0 + 4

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
    docs = lambda: pg.evaluate("TrainingDocs.list().then(l => l.map(d => ({title: d.title, page: d.page, ref: d.ref, checked: d.checked, items: d.items, photo: d.photo.size, type: d.photo.type})))")
    msg = pg.locator("#photoMsg")
    pg.goto(SITE + "training_buddy/"); pg.wait_for_selector("#empty"); shot("list_empty")
    pg.add_init_script("delete window.showDirectoryPicker; delete window.showSaveFilePicker; delete window.showOpenFilePicker"); pg.reload()

    # Photo from the gallery, shrunk, and nothing sent until the button is tapped
    pg.click("text=New from photo"); pg.wait_for_selector("#newPage:not([hidden])"); assert pg.locator("#title").inner_text() == "New from photo"
    pb = pg.locator("#photoBox").bounding_box(); assert abs(pb["width"] - pb["height"]) < 1 and fits(); shot("new")
    assert not pg.locator("#readBtn").is_visible()
    pic = tmp / "page.png"
    big = b.new_page(viewport={"width": 1500, "height": 3000}); big.set_content("<h1 style='font-size:90px'>Water boils at 100 C</h1>"); big.screenshot(path=str(pic)); big.close()
    def choose():
        with pg.expect_file_chooser() as fc: pg.click("#pickBtn")
        fc.value.set_files(str(pic)); pg.wait_for_selector("#still:not([hidden])")
    crop = lambda: (pg.click("#cropBtn"), pg.wait_for_selector("#readBtn:visible"))
    choose(); assert not pg.locator("#readBtn").is_visible(); shot("photo"); crop()
    assert pg.locator("#results img").evaluate("i => i.decode().then(() => [i.naturalWidth, i.naturalHeight])") == [1200, 2400]; shot("cropped")
    pg.click("#readBtn"); expect(pg.locator("#photoMsg")).to_contain_text("no Gemini API key"); assert not sent
    pg.evaluate("k => localStorage.setItem('trainingBuddy.geminiKey', k)", KEY)

    # Each failure gives a plain message, saves nothing and never shows the key
    err = lambda code, m: {"status": code, "json": {"error": {"message": m}}}
    said = lambda parts, finish="STOP": {"status": 200, "json": {"candidates": [{"finishReason": finish, "content": {"parts": parts}}]}}
    for r, want in ((err(400, "API key not valid."), "didn't accept your"), (err(404, "x"), "doesn't offer the model"), (err(429, "x"), "free limit"), (err(503, "x"), "busy or down"),
                    ({"offline": 1}, "Couldn't reach Google"), (said([{"text": "not json"}]), "couldn't be used"), (said([{"text": "{"}], "MAX_TOKENS"), "too much on this page"),
                    (said([{"text": '{"title":"x","page_number":"","items":[]}'}]), "No readable text"), ({"status": 200, "json": {"promptFeedback": {"blockReason": "OTHER"}}}, "declined")):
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
    n = pg.locator("#docPageNo"); assert n.input_value() == "42"; n.fill("43"); n.press("Tab"); pg.wait_for_timeout(100); assert docs()[0]["page"] == "43"; n.fill("42"); n.press("Tab")
    # Correct, delete, undo, add, save
    a = pg.locator("#items textarea").nth(1); a.fill("100 degrees C"); a.press("Tab"); pg.wait_for_timeout(100); assert docs()[0]["items"][0]["answer"] == "100 degrees C"
    pg.click("#items .item:first-child button"); pg.wait_for_timeout(100); assert len(docs()[0]["items"]) == 1
    pg.click("#undo"); pg.wait_for_timeout(100); assert docs()[0]["items"][0]["answer"] == "100 degrees C"
    pg.click("#addItem"); pg.click("#saveDoc"); assert "Item 3 needs" in pg.locator("#toastText").inner_text() and not docs()[0]["checked"]
    pg.locator("#items .item").nth(2).get_by_role("button").click(); pg.click("#saveDoc")
    pg.wait_for_selector("#listPage:not([hidden])"); assert docs()[0]["checked"]; pg.reload(); pg.wait_for_selector("#docList li"); assert fits(); shot("list")
    row = pg.locator("#docList li").inner_text(); assert "Page 42 · 2 questions" in row and "Not checked" not in row
    # Backup holds the photo and not the key; deleting undoes; restore never replaces
    def settings(n): pg.click("#setBtn"); assert pg.locator("#settings .sect[open]").count() == 0; pg.locator("#settings summary").nth(n).click()
    settings(1)
    with pg.expect_download() as dl: pg.click("#backupBtn")
    f = tmp / dl.value.suggested_filename; dl.value.save_as(f); assert f.name.startswith("training_buddy_documents_20") and KEY not in f.read_text()
    def restore(path, want):
        with pg.expect_file_chooser() as fc: pg.click("#restoreBtn")
        fc.value.set_files(str(path)); expect(pg.locator("#setMsg")).to_contain_text(want)
    restore(f, "0 references and 0 pages added. 1 page already here"); broken = tmp / "broken.json"; broken.write_text(f.read_text().replace("data:image/jpeg", "data:text/html")); restore(broken, "is damaged")
    shot("settings_open"); pg.click("#settings [data-close]")
    pg.click("#docList a"); pg.click("#deleteDoc"); pg.wait_for_selector("#empty:not([hidden])"); assert docs() == []; pg.click("#undo"); pg.wait_for_selector("#docList li")
    settings(3); pg.click("#deleteBtn"); shot("delete_ask"); pg.click("#deleteYes"); expect(pg.locator("#setMsg")).to_contain_text("is deleted")
    assert docs() == [] and pg.evaluate("localStorage.getItem('trainingBuddy.geminiKey')") is None
    pg.click("#settings [data-close]"); settings(1); restore(f, "0 references and 1 page added"); assert docs()[0]["items"][0]["answer"] == "100 degrees C" and docs()[0]["photo"] == d["photo"]
    pg.click("#settings [data-close]")
    # Camera (Chrome's pretend one): take, retake goes back to the camera, leaving the page turns it off
    pg.click("text=New from photo"); pg.click("#camBtn"); pg.wait_for_selector("#shutter:not([hidden])"); expect(pg.locator("#video")).not_to_have_js_property("videoWidth", 0); shot("camera")
    pg.click("#shutter"); pg.wait_for_selector("#still:not([hidden])"); assert pg.locator("#cropBtn").is_visible(); assert pg.evaluate("video.srcObject === null")
    pg.click("#cropRetake"); pg.wait_for_selector("#shutter:not([hidden])"); pg.evaluate("window.t = video.srcObject.getTracks()[0]")
    pg.click("#back"); pg.wait_for_selector("#listPage:not([hidden])"); assert pg.evaluate("t.readyState") == "ended"
    references(pg, tmp, docs, shot, fits)
    spread(b, pg, tmp, sent, reply, docs, shot, fits)
    # Chrome itself blocks every other outside address
    assert pg.evaluate("fetch('https://example.com/').then(() => 'let through', () => 'blocked')") == "blocked"
    assert not errors, errors
    ctx.close()

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", args=["--no-sandbox", "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"])
    upgrade(b)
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
