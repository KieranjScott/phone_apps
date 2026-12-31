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
PAGE = {"title": "Water " + EVIL, "page_number": "Page 42", "chapter": "Chapter 3", "text": "Water boils at 100 C at sea level. " + EVIL, "junk": 1}
ITEMS = [{"point": "Water boils at 100 C at sea level.", "question": "At what temperature does water boil at sea level?", "answer": "100 C", "accepted": ["212 F"], "wrong": ["90 C", "110 C", "100 C", "120 C"], "topic": "Boiling"},
         {"point": "x", "question": "No answer here", "answer": ""},
         {"point": "Ice floats because it is less dense than liquid water. " * 4, "question": "Why does ice float?", "answer": EVIL, "accepted": [], "wrong": [], "topic": "Ice"}]
MARKS = {"sort of": ("partly", "You left out the sea level part."), "it gets hot": ("wrong", "That isn't a temperature."), "one hundred celsius": ("right", "")}
GOOD = object()   # "answer each kind of request properly"

def good(body):
    """What a well-behaved Gemini would send back, worked out from the kind of data asked for."""
    want, parts = body["generationConfig"]["response_schema"]["properties"], body["contents"][0]["parts"]
    if "pages" in want: out = {"pages": [{**PAGE, "title": f"PDF page {n}", "page_number": str(n)} for n in (12, 13)]}
    elif "mark" in want: m = MARKS[parts[-1]["text"].split(": ", 1)[1]]; out = {"mark": m[0], "feedback": m[1]}
    elif "items" in want: out = {"items": ITEMS[:1] if "keeps getting this question wrong" in parts[0]["text"] else ITEMS}
    else: out = PAGE
    return {"candidates": [{"finishReason": "STOP", "content": {"parts": [{"text": "thinking", "thought": True}, {"text": json.dumps(out)}]}}]}

def upgrade(b):
    """Storage made by version 1.4.0 (one store, database version 1) must open with its pages intact."""
    ctx = b.new_context(); pg = ctx.new_page(); pg.goto(SITE + "training_buddy/security.html")
    pg.evaluate("""() => new Promise((res, rej) => { const o = indexedDB.open('trainingBuddy', 1); o.onerror = rej; o.onupgradeneeded = () => o.result.createObjectStore('documents', { keyPath: 'id' });
      o.onsuccess = () => { const t = o.result.transaction('documents', 'readwrite'); t.objectStore('documents').put({ id: 'old', title: 'Old page', page: '7', created: '2026-12-31T06:00:00.000Z', checked: true, items: [{ point: 'p', question: 'q', answer: 'a' }], photo: new Blob(['x'], { type: 'image/jpeg' }) });
        t.oncomplete = () => { o.result.close(); res(); }; }; })""")
    pg.goto(SITE + "training_buddy/"); expect(pg.locator("#docList li")).to_contain_text("Page 7 · 1 question")
    pg.click("#docList a"); expect(pg.locator("#docTitle")).to_have_value("Old page"); expect(pg.locator("#saveDoc")).to_have_text("Done"); assert pg.evaluate("TrainingDocs.get('old').then(d => d.items[0].checked && d.items[0].id === 'old-0' && d.items[0].level === 2)")
    assert pg.evaluate("TrainingDocs.refs()") == []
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
    # Points for every page of a reference that has none
    pg.click("#back"); expect(pg.locator("#makeAll")).to_have_text("Make training points for 1 page"); pg.click("#makeAll"); expect(pg.locator("#refState")).to_contain_text("2 new questions to check"); assert "2 to check" in pg.locator("#pageList li").inner_text() and not pg.locator("#makeAll").is_visible(); pg.click("#pageList a"); pg.wait_for_selector("#docPage:not([hidden])")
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
    saved = json.loads(pg.evaluate("TrainingDocs.backup()")); assert saved["version"] == 3 and len(saved["references"]) == 1 and KEY not in json.dumps(saved)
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
    pg.click("#goNew")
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
    pg.click("#goNew")
    with pg.expect_file_chooser() as fc: pg.click("#pickBtn")
    fc.value.set_files(str(pic)); pg.wait_for_selector("#still:not([hidden])"); start = pg.locator("#cropLines path").last.get_attribute("d")
    pg.click("#rotateBtn"); assert pg.locator("#cropLines path").last.get_attribute("d") != start
    for _ in range(3): pg.click("#rotateBtn")
    assert pg.locator("#cropLines path").last.get_attribute("d") == start
    pg.click("#twoBtn"); pg.click("#cropBtn"); pg.wait_for_selector("#readBtn:visible"); pg.click("#readBtn"); pg.wait_for_selector("#listPage:not([hidden])")
    expect(pg.locator("#toastText")).to_contain_text("2 pages saved."); assert len(docs()) == n0 + 4

def other_sources(pg, tmp, sent, docs, shot, fits):
    """Pasted text and PDFs."""
    pg.evaluate("TrainingDocs.clear()"); pg.goto(SITE + "training_buddy/"); pg.reload(); pg.evaluate("k => localStorage.setItem('trainingBuddy.geminiKey', k)", KEY)
    n = len(sent); pg.click("#goNew"); pg.click("#pasteBtn"); pg.click("#readBtn"); expect(pg.locator("#photoMsg")).to_have_text("Paste some text first.")
    pg.fill("#pasteTitle", "River crossing"); pg.fill("#pasteFrom", "javascript:alert(1)"); pg.fill("#pasteText", "Unclip your pack before you cross."); assert not pg.locator("#photoBox").is_visible() and fits(); shot("paste"); pg.click("#readBtn")
    pg.wait_for_selector("#docPage:not([hidden])"); assert docs()[0]["kind"] == "text" and docs()[0]["photo"] is None and len(sent) == n and pg.locator("#docFrom a").count() == 0 and not pg.locator("#original").is_visible()
    pg.click("#back"); pg.click("#goNew"); bad = tmp / "bad.pdf"; bad.write_bytes(b"hello"); pdf = tmp / "book.pdf"; pdf.write_bytes(b"%PDF-1.4 test")
    for f in (bad, pdf):
        with pg.expect_file_chooser() as fc: pg.click("#pdfBtn")
        fc.value.set_files(str(f))
        if f is bad: expect(pg.locator("#photoMsg")).to_have_text("That isn't a PDF.")
    pg.wait_for_selector("#pdfBox:not([hidden])"); pg.fill("#pdfFrom", "1"); pg.fill("#pdfTo", "11"); pg.click("#readBtn"); expect(pg.locator("#photoMsg")).to_contain_text("up to 10 pages"); assert len(sent) == n
    pg.fill("#pdfFrom", "3"); pg.fill("#pdfTo", "5"); shot("pdf"); pg.click("#readBtn"); expect(pg.locator("#toastText")).to_contain_text("2 pages saved. Only 2 pages had readable text.")
    part = sent[-1].post_data_json["contents"][0]["parts"]; assert "pages 3 to 5" in part[0]["text"] and part[1]["inline_data"]["mime_type"] == "application/pdf"
    assert sorted(d["page"] for d in docs()) == ["", "12", "13"] and pg.evaluate("TrainingDocs.list().then(l => new Set(l.map(d => d.file)).size)") == 2
    pg.click("text=PDF page 12")
    with pg.expect_download() as dl: pg.click("#original")
    assert dl.value.suggested_filename == "book.pdf"
    # The PDF comes back from a backup, and is tidied away once nothing uses it
    b = pg.evaluate("TrainingDocs.backup()"); pg.evaluate("TrainingDocs.clear()"); pg.evaluate("b => TrainingDocs.restore(b)", b); fid = [f["id"] for f in json.loads(b)["files"]][0]
    has = lambda: pg.evaluate("id => TrainingDocs.getFile(id).then(f => !!f && f.blob.size)", fid); assert has() == 13
    pg.evaluate("TrainingDocs.tidyFiles()"); assert has() == 13; pg.evaluate("TrainingDocs.list().then(l => Promise.all(l.map(d => TrainingDocs.remove(d.id)))).then(() => TrainingDocs.tidyFiles())"); assert not has()
    # If Google won't copy out a page, it's saved without words and points come from the picture
    pg.evaluate("""() => { const real = Gemini.readPage; Gemini.readPage = () => { Gemini.readPage = real; return Promise.reject(Object.assign(new Error('x'), { code: 'copy' })); }; }""")
    pg.goto(SITE + "training_buddy/#"); pg.wait_for_timeout(100); pg.click("#goNew")
    with pg.expect_file_chooser() as fc: pg.click("#pickBtn")
    fc.value.set_files(str(tmp / "page.png")); pg.wait_for_selector("#still:not([hidden])"); pg.click("#cropBtn"); pg.wait_for_selector("#readBtn:visible"); pg.click("#readBtn"); pg.wait_for_selector("#docPage:not([hidden])")
    assert "make points from the picture" in pg.locator("#toastText").inner_text() and docs()[0]["text"] == ""; pg.click("#makeBtn"); expect(pg.locator("#items .item")).to_have_count(2); assert "inline_data" in sent[-1].post_data_json["contents"][0]["parts"][1]

SEED = """(n) => TrainingDocs.clear().then(() => { localStorage.removeItem('trainingBuddy.clock'); localStorage.removeItem('trainingBuddy.practice'); Practice.reset();
  const it = (i) => TrainingDocs.newItem({ id: 'i' + i, point: 'Point ' + i, question: 'Question ' + i + '?', answer: 'Answer ' + i, accepted: ['The other ' + i], wrong: ['Bad a', 'Bad b', 'Bad c'], topic: i % 2 ? 'Odd' : 'Even', checked: true });
  const d = { id: 'd', title: 'Seed', page: '5', chapter: 'One', ref: 'r', created: new Date().toISOString(), kind: 'text', photo: null, file: '', address: '', text: 't', items: [...Array(n).keys()].map(it) };
  d.items.push(TrainingDocs.newItem({ id: 'unchecked', question: 'Secret?', answer: 'x' }));
  return TrainingDocs.putRef({ id: 'r', title: 'How to Brew', type: 'Book', author: '', edition: '', kept: '', notes: '', created: d.created }).then(() => TrainingDocs.put(d)); })"""

def practice(pg, reply, shot, fits):
    ev = pg.evaluate; item = lambda i: ev("i => TrainingDocs.get('d').then(d => d.items.find(x => x.id === 'i' + i))", i)
    # The rules on their own
    rules = ev("""() => { const b = TrainingDocs.newItem({ answer: 'The Colour, 1,000 L!', accepted: ['1000 litres'] }), m = 60000, d = 1440 * m, out = {}; const go = (marks, from = b) => marks.reduce((x, k) => Learn.after(x, k, 0), from);
      const s = (x) => [x.level, x.streak, x.misses, x.due / m]; out.wrong = s(go(['wrong'])); out.r1 = s(go(['right'])); out.r2 = s(go(['right', 'right'])); out.broken = s(go(['right', 'partly', 'right'])); out.top = s(go(Array(9).fill('right')));
      out.hard = s(go(['wrong', 'right', 'right'])); out.shift = s(Learn.shift(go(['wrong']), 2)); out.low = Learn.shift(go(['wrong']), -1).level; out.match = ['colour 1000 l', '1000 LITRES', 'the color', ''].map(x => Learn.matches(b, x)); out.dec = Learn.plain('1.5 kg.') ;
      const l = [1, 4].map((level, i) => ({ it: { ...b, id: String(i), level } })); let n = 0; for (let i = 0; i < 4000; i++) if (Learn.pick(l, '').it.level === 1) n++; out.share = n / 4000; out.other = [...Array(50)].every(() => Learn.pick(l, '0').it.id === '1'); return out; }""")
    assert rules["wrong"] == [1, 0, 1, 10] and rules["r1"] == [2, 1, 0, 1440] and rules["r2"] == [3, 0, 0, 10080] and rules["broken"] == [2, 1, 0, 1440] and rules["top"][0] == 4 and rules["top"][3] == 43200, rules
    assert rules["hard"] == [2, 0, 0, 1440] and rules["shift"][0] == 3 and rules["shift"][3] == 10080 and rules["low"] == 1 and rules["match"] == [True, True, False, False] and rules["dec"] == "1.5 kg" and .84 < rules["share"] < .94 and rules["other"], rules

    ev(SEED, 3); pg.goto(SITE + "training_buddy/#"); pg.reload(); pg.click("#goPractice"); pg.wait_for_selector("#pSetup:not([hidden])"); assert pg.locator("#pCounts").inner_text() == "0 started, 3 new. 1 more to check first."; shot("practice_setup")
    pg.select_option("#pGroup", label="Topic: Odd"); assert "1 new" in pg.locator("#pCounts").inner_text(); pg.select_option("#pGroup", "")
    # Existing questions, none started: nothing is added until it's asked for
    pg.click("#pReview"); assert "haven't started" in pg.locator("#pNoText").inner_text() and not pg.locator("#nForward").is_visible(); shot("nothing"); pg.click("#nNew")
    q = pg.locator("#pQ").inner_text(); n = int(q[9]); assert pg.locator("#pLevelName").inner_text() == "New · Medium" and "How to Brew · Page 5" in pg.locator("#pWhere").inner_text() and not pg.locator("#pAnswer").is_visible(); shot("flip_front")
    # Shift before answering; a wrong answer still makes it Hard; overrule the mark; then shift after
    pg.click("#pEasier"); assert pg.locator("#pLevelName").inner_text() == "New · Easy"; pg.click("#pFlip"); assert f"Answer {n}" in pg.locator("#pAnswer").inner_text(); pg.click("#m_wrong")
    assert pg.locator("#pLevelName").inner_text() == "Hard" and f"Point {n}" in pg.locator("#pPoint").inner_text() and fits(); shot("flip_back")
    pg.click("#m_right"); assert pg.locator("#pLevelName").inner_text() == "Easy"; pg.click("#m_wrong"); pg.click("#pEasier"); assert pg.locator("#pLevelName").inner_text() == "Medium"; pg.wait_for_timeout(200)
    it = item(n); assert it["level"] == 2 and it["asked"] == 1 and it["misses"] == 1 and it["due"] - it["last"] == 86400000
    rec = ev("TrainingDocs.answers()"); assert len(rec) == 1 and (rec[0]["mark"], rec[0]["by"], rec[0]["before"], rec[0]["after"], rec[0]["moved"]) == ("wrong", "me", 3, 2, True), rec
    # Nothing due: Fast forward goes exactly to the next one, and the clock is kept
    pg.click("#pNext"); assert pg.locator("#pNoText").inner_text() == "Nothing is due."; t = ev("Learn.now()"); pg.click("#nForward"); assert pg.locator("#pQ").inner_text() == q and 86300000 < ev("Learn.now()") - t < 86500000
    # Switching keeps your place. Training shows the point, and a new one only on request
    pg.click("#sTrain"); assert pg.locator("#pQ").inner_text() == q and pg.locator("#pLevel").is_hidden(); pg.click("#pFlip"); shot("train_flip"); pg.click("#pNew"); q2 = pg.locator("#pQ").inner_text(); assert q2 != q
    pg.click("#sReview"); assert pg.locator("#pQ").inner_text() == q; pg.click("#pFlip"); pg.click("#m_right"); pg.click("#pNext"); assert pg.locator("#pQ").inner_text() == q2   # just taught, so it's asked next
    # Leaving and coming back carries on
    pg.click("#pOpen"); pg.wait_for_selector("#docPage:not([hidden])"); pg.go_back(); pg.wait_for_selector("#pSession:not([hidden])"); assert pg.locator("#pQ").inner_text() == q2
    pg.click("#pDunno") if pg.locator("#pDunno").is_visible() else (pg.click("#pFlip"), pg.click("#m_wrong")); pg.click("#pFinish"); assert pg.locator("#pScore").inner_text() == "3 answered: 1 right, 0 partly, 2 wrong."
    assert pg.locator("#pWork li").count() >= 1 and fits(); shot("summary"); pg.click("#pDone")

    # Multiple choice, new questions only, until they run out
    ev(SEED, 2); pg.reload(); pg.wait_for_selector("#pSetup:not([hidden])"); pg.select_option("#pMix", "new"); pg.select_option("#pHow", "choice"); pg.click("#pReview")
    n = pg.locator("#pQ").inner_text()[9]; assert pg.locator("#pOptions button").count() == 4; shot("choice"); pg.click(f"#pOptions >> text=Answer {n}"); assert pg.locator("#pMark").inner_text() == "Right"
    pg.click("#pNext"); pg.click("#pOptions >> text=Bad b"); assert pg.locator("#pMark").inner_text() == "Not quite" and pg.locator("#pOptions .is-wrong").inner_text() == "Bad b"; shot("choice_wrong"); pg.click("#pNext"); assert "no new questions left" in pg.locator("#pNoText").inner_text(); pg.click("#nOld"); assert "Nothing is due" in pg.locator("#pNoText").inner_text()
    pg.click("#pFinish"); pg.click("#pDone")

    # Typed: the app marks a match, Gemini marks the rest, and you mark it if Gemini can't
    ev(SEED, 1); pg.reload(); pg.wait_for_selector("#pSetup:not([hidden])"); pg.select_option("#pHow", "typed"); assert "Gemini" in pg.locator("#pWarn").inner_text(); calls = []; pg.on("request", lambda r: calls.append(r) if r.url.startswith(GOOGLE) and r.method == "POST" else None)
    def typed(t): pg.fill("#pInput", t); pg.click("#pTyped button")
    def again(): pg.click("#pNext"); pg.click("#nForward") if pg.locator("#nForward").is_visible() else None
    pg.click("#pReview"); pg.click("#nNew"); shot("typed"); typed("the other 0."); assert pg.locator("#pMark").inner_text() == "Right" and not calls
    again(); typed("sort of"); expect(pg.locator("#pMark")).to_have_text("Partly right, marked by Gemini"); assert "sea level part" in pg.locator("#pNote").inner_text() and fits(); shot("typed_marked")
    sentence = json.dumps(calls[-1].post_data_json); assert "Question 0?" in sentence and "sort of" in sentence and "Mark the meaning" in sentence and "How to Brew" not in sentence
    again(); keep = dict(reply); reply.clear(); reply.update(offline=1); typed("whatever"); expect(pg.locator("#pAsk")).to_have_text("How did you do?"); assert "Couldn't reach Google" in pg.locator("#pNote").inner_text() and "Answer 0" in pg.locator("#pAnswer").inner_text(); shot("typed_self"); pg.click("#m_partly"); reply.clear(); reply.update(keep)
    # Wrong again and again offers to reword it. The new wording needs checking, and Undo puts the old one back
    for _ in range(4): again(); pg.click("#pDunno")
    assert pg.locator("#pMissed").is_visible(); shot("missed"); pg.click("#pReword"); pg.wait_for_selector("#docPage:not([hidden])"); expect(pg.locator("#toastText")).to_contain_text("Reworded")
    ids = "TrainingDocs.get('d').then(d => d.items.map(i => i.id))"; assert "i0" not in ev(ids); pg.click("#undo"); pg.wait_for_timeout(200); assert ev(ids) == ["i0", "unchecked"]
    # Exact wording never asks Gemini
    k = len(calls); ev("Learn.setPref('strict', 'exact')"); pg.goto(SITE + "training_buddy/#learn"); pg.wait_for_selector("#pSession:not([hidden]), #pSetup:not([hidden])")
    if pg.locator("#pSetup").is_visible(): pg.click("#pReview")
    if pg.locator("#nForward").is_visible(): pg.click("#nForward")
    typed("sort of"); assert pg.locator("#pMark").inner_text() == "Not quite" and len(calls) == k; pg.click("#pFinish"); pg.click("#pDone")
    # Settings: refused if out of range
    pg.click("#setBtn"); pg.locator("#settings summary").nth(1).click(); pg.fill("#set_hard", "0"); pg.press("#set_hard", "Tab"); assert "Not saved" in pg.locator("#practiceState").inner_text() and pg.locator("#set_hard").input_value() == "10"
    pg.fill("#set_hard", "20"); pg.press("#set_hard", "Tab"); assert ev("Learn.gap(1)") == 1200000 and fits(); shot("settings_practice"); pg.click("#settings [data-close]")
    # A month without a backup
    ev("TrainingDocs.get('d').then(d => { d.created = new Date(Date.now() - 40 * 864e5).toISOString(); return TrainingDocs.put(d); })"); pg.goto(SITE + "training_buddy/#"); pg.wait_for_selector("#remind:not([hidden])"); shot("remind")
    with pg.expect_download(): pg.click("#remindBtn")
    expect(pg.locator("#remind")).to_be_hidden()

def audio(pg, reply, shot):
    """A whole spoken session with the voice faked: what it says is written down, and what it hears comes from a list."""
    ev = pg.evaluate; ev(SEED, 1); pg.reload(); pg.goto(SITE + "training_buddy/#learn"); pg.wait_for_selector("#pSetup:not([hidden])")
    ev("""() => { window.told = []; window.ears = []; let turn = 0; Voice.hush = () => { turn++; }; Voice.ready = () => {};
      Voice.say = async (t) => { const me = ++turn; told.push(t); await new Promise(r => setTimeout(r, 5)); return me === turn; };
      Voice.listen = (heard, gave) => { const me = turn, h = ears.shift(); setTimeout(() => { if (me !== turn || h === undefined) return; h[0] === '!' ? gave(h.slice(1)) : heard(h.split('|')); }, 5); }; }""")
    def session(side, ears, last):
        ev("([e]) => { told.length = 0; ears.push(...e); }", [ears]); pg.click(side)
        pg.wait_for_timeout(100)
        for _ in range(60):
            if ev("ears.length") == 0 and any(last in t for t in ev("told")): return ev("told.splice(0)")
            pg.wait_for_timeout(50)
        raise AssertionError((last, ev("told"), ev("ears")))
    pg.select_option("#pHow", "audio"); assert "sends your voice to Google" in pg.locator("#pWarn").inner_text()
    out = session("#pReview", ["new question", "!quiet", "harder", "easier", "repeat", "one hundred celsius|answer zero|the other 0", "wrong", "stop"], "Marked wrong.")
    assert out[0].startswith("You haven't started any questions here yet. Say new question, or stop") and out[1] == "New. Medium. Question 0?" and out[2] == "I didn't catch that." and "Hard." in out and "Medium." in out and "Right." in out, out
    pg.wait_for_selector("#pSummary:not([hidden])"); assert "1 wrong" in pg.locator("#pScore").inner_text(); pg.click("#pDone")
    # Gemini marks it, and says what was missing. Then it can't be reached, so you say how you did
    out = session("#pReview", ["fast forward", "sort of", "pause"], "You left out the sea level part.")
    assert any(t.startswith("Partly right. The answer is: Answer 0.") for t in out), out; expect(pg.locator("#pPause")).to_have_text("Resume"); shot("audio_paused")
    keep = dict(reply); reply.clear(); reply.update(offline=1)
    out = session("#pNext", ["fast forward", "who knows", "yes", "stop"], "Right."); assert any("Were you right, partly right, or wrong?" in t for t in out), out; reply.clear(); reply.update(keep); pg.wait_for_selector("#pSummary:not([hidden])"); pg.click("#pDone")
    # Training reads the point, and the question too unless that's switched off
    out = session("#pTrain", ["repeat", "!quiet", "stop"], "That's every point shown."); assert out[0] == out[1] == "Point 0 Question: Question 0? Answer: Answer 0", out; pg.wait_for_selector("#pSummary:not([hidden])"); pg.click("#pDone")
    ev("Learn.setPref('reads', 'points')"); out = session("#pTrain", ["stop"], "Point 0"); assert out == ["Point 0"], out; pg.wait_for_selector("#pSummary:not([hidden])"); pg.click("#pDone")
    # No microphone: it changes to typing
    session("#pReview", ["fast forward", "!mic"], "Question 0?"); expect(pg.locator("#pTyped")).to_be_visible(); assert "type your answers" in pg.locator("#toastText").inner_text(); pg.click("#pFinish")

def features(b, tmp, scheme, width):
    """The photo step, with Google faked: nothing here leaves this computer."""
    ctx = b.new_context(viewport={"width": width, "height": 740}, color_scheme=scheme, permissions=["camera"], accept_downloads=True)
    pg = ctx.new_page(); errors, sent, reply = [], [], {"status": 200, "json": GOOD}
    pg.on("pageerror", lambda e: errors.append(str(e)))
    def google(route):
        if route.request.method == "POST": sent.append(route.request)
        if reply.get("hang"): return
        if reply.get("offline"): return route.abort()
        route.fulfill(status=reply["status"], json=good(route.request.post_data_json) if reply["json"] is GOOD and route.request.method == "POST" else {} if reply["json"] is GOOD else reply["json"], headers={"access-control-allow-origin": "*", "access-control-allow-headers": "*"})
    ctx.route(GOOGLE + "**", google)
    shot = lambda n: SHOTS and pg.screenshot(path=str(SHOTS / f"{n}_{scheme}_{width}.png"))
    fits = lambda: pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
    docs = lambda: pg.evaluate("TrainingDocs.list().then(l => l.map(d => ({title: d.title, page: d.page, ref: d.ref, kind: d.kind, text: d.text, chapter: d.chapter, checked: !!d.items.length && d.items.every(i => i.checked), items: d.items, photo: d.photo && d.photo.size, type: d.photo && d.photo.type})))")
    msg = pg.locator("#photoMsg")
    pg.goto(SITE + "training_buddy/"); pg.wait_for_selector("#empty"); shot("list_empty")
    pg.add_init_script("delete window.showDirectoryPicker; delete window.showSaveFilePicker; delete window.showOpenFilePicker"); pg.reload()

    # Photo from the gallery, shrunk, and nothing sent until the button is tapped
    pg.click("#goNew"); pg.wait_for_selector("#newPage:not([hidden])"); assert pg.locator("#title").inner_text() == "Add a page"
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
                    ({"offline": 1}, "Couldn't reach Google"), (said([{"text": "not json"}]), "couldn't be used"), (said([{"text": "{"}], "MAX_TOKENS"), "too much here for one go"),
                    (said([{"text": '{"title":"x","page_number":"","chapter":"","text":""}'}]), "No readable text"), ({"status": 200, "json": {"promptFeedback": {"blockReason": "OTHER"}}}, "declined")):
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
    # Reading saves the words only. Making points sends those words, not the picture
    d = docs()[0]; assert d["items"] == [] and d["text"].startswith("Water boils") and d["chapter"] == "Chapter 3" and pg.locator("#saveDoc").inner_text() == "Done"
    pg.click("#makeBtn"); expect(pg.locator("#items .item")).to_have_count(2); assert "1 incomplete or extra left out" in pg.locator("#toastText").inner_text()
    parts = sent[-1].post_data_json["contents"][0]["parts"]; assert "inline_data" not in json.dumps(parts) and "Water boils at 100 C" in parts[1]["text"]
    d = docs()[0]; assert d["items"][0]["wrong"] == ["90 C", "110 C", "120 C"]
    assert len(d["items"]) == 2 and not d["checked"] and d["type"] == "image/jpeg" and d["photo"] > 1000
    assert pg.locator("#items img").count() == 0 and pg.locator("#items .item").nth(1).locator("textarea").nth(1).input_value() == EVIL and fits(); shot("doc")
    pg.click("#original"); assert pg.locator("#bigPhoto").evaluate("i => i.decode().then(() => i.naturalHeight)") == 2400; shot("original"); pg.click("#photoView [data-close]")
    n = pg.locator("#docPageNo"); assert n.input_value() == "42"; n.fill("43"); n.press("Tab"); pg.wait_for_timeout(100); assert docs()[0]["page"] == "43"; n.fill("42"); n.press("Tab")
    # Accept one, then make the rest again: the accepted one stays, isn't repeated, and Undo brings back what was replaced
    pg.get_by_role("button", name="Accept question 1").click(); pg.wait_for_timeout(100); first = docs()[0]["items"]; assert first[0]["checked"] and not first[1]["checked"]
    pg.click("#makeBtn"); expect(pg.locator("#toastText")).to_contain_text("1 new question to check"); now = docs()[0]["items"]; assert len(now) == 2 and now[0]["id"] == first[0]["id"] and now[1]["id"] != first[1]["id"]
    assert "At what temperature" in sent[-1].post_data_json["contents"][0]["parts"][0]["text"]; pg.click("#undo"); pg.wait_for_timeout(100); assert docs()[0]["items"][1]["id"] == first[1]["id"]
    # Correct, delete, undo, add, save
    a = pg.locator("#items textarea").nth(1); a.fill("100 degrees C"); a.press("Tab"); pg.wait_for_timeout(100); assert docs()[0]["items"][0]["answer"] == "100 degrees C"
    pg.get_by_role("button", name="Delete question 1").click(); pg.wait_for_timeout(100); assert len(docs()[0]["items"]) == 1
    pg.click("#undo"); pg.wait_for_timeout(100); assert docs()[0]["items"][0]["answer"] == "100 degrees C"
    pg.click("#addItem"); pg.click("#saveDoc"); assert "Question 3 needs" in pg.locator("#toastText").inner_text() and not docs()[0]["checked"]
    pg.get_by_role("button", name="Delete question 3").click(); pg.click("#saveDoc")
    pg.wait_for_selector("#listPage:not([hidden])"); assert docs()[0]["checked"]; pg.reload(); pg.wait_for_selector("#docList li"); assert fits(); shot("list")
    row = pg.locator("#docList li").inner_text(); assert "Page 42 · 2 questions" in row and "to check" not in row
    # Backup holds the photo and not the key; deleting undoes; restore never replaces
    def settings(n): pg.click("#setBtn"); assert pg.locator("#settings .sect[open]").count() == 0; pg.locator("#settings summary").nth(n).click()
    settings(2)
    with pg.expect_download() as dl: pg.click("#backupBtn")
    f = tmp / dl.value.suggested_filename; dl.value.save_as(f); assert f.name.startswith("training_buddy_documents_20") and KEY not in f.read_text()
    def restore(path, want):
        with pg.expect_file_chooser() as fc: pg.click("#restoreBtn")
        fc.value.set_files(str(path)); expect(pg.locator("#setMsg")).to_contain_text(want)
    restore(f, "0 references and 0 pages added. 1 page already here"); broken = tmp / "broken.json"; broken.write_text(f.read_text().replace("data:image/jpeg", "data:text/html")); restore(broken, "is damaged")
    shot("settings_open"); pg.click("#settings [data-close]")
    pg.click("#docList a"); pg.click("#deleteDoc"); pg.wait_for_selector("#empty:not([hidden])"); assert docs() == []; pg.click("#undo"); pg.wait_for_selector("#docList li")
    settings(4); pg.click("#deleteBtn"); shot("delete_ask"); pg.click("#deleteYes"); expect(pg.locator("#setMsg")).to_contain_text("is deleted")
    assert docs() == [] and pg.evaluate("localStorage.getItem('trainingBuddy.geminiKey')") is None
    pg.click("#settings [data-close]"); settings(2); restore(f, "0 references and 1 page added"); assert docs()[0]["items"][0]["answer"] == "100 degrees C" and docs()[0]["photo"] == d["photo"]
    pg.click("#settings [data-close]")
    # Camera (Chrome's pretend one): take, retake goes back to the camera, leaving the page turns it off
    pg.click("#goNew"); pg.click("#camBtn"); pg.wait_for_selector("#shutter:not([hidden])"); expect(pg.locator("#video")).not_to_have_js_property("videoWidth", 0); shot("camera")
    pg.click("#shutter"); pg.wait_for_selector("#still:not([hidden])"); assert pg.locator("#cropBtn").is_visible(); assert pg.evaluate("video.srcObject === null")
    pg.click("#cropRetake"); pg.wait_for_selector("#shutter:not([hidden])"); pg.evaluate("window.t = video.srcObject.getTracks()[0]")
    pg.click("#back"); pg.wait_for_selector("#listPage:not([hidden])"); assert pg.evaluate("t.readyState") == "ended"
    other_sources(pg, tmp, sent, docs, shot, fits)
    practice(pg, reply, shot, fits)
    audio(pg, reply, shot)
    pg.evaluate("TrainingDocs.clear().then(() => TrainingDocs.restore(arguments[0]))".replace("arguments[0]", json.dumps(f.read_text()))); pg.goto(SITE + "training_buddy/"); pg.reload(); pg.wait_for_selector("#docList li")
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
            assert pg.locator("#settings .sect").count() == 5 and pg.locator("#settings .sect[open]").count() == 0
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
            pg.locator("#settings summary").nth(4).click()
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
