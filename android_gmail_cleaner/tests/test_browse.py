"""The Browse screen, against a pretend Gmail (nothing real is contacted).
   python3 android_gmail_cleaner/tests/test_browse.py [screenshot folder]"""
import base64, functools, http.server, json, pathlib, re, sys, threading, time, urllib.parse as U
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]; shots = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
B = f"http://127.0.0.1:{srv.server_port}/android_gmail_cleaner/"
box = []; T0 = 1766000000
def add(name, addr, n, subj, pdf=False):
    for i in range(n): box.append(dict(id=f"m{len(box):04x}", name=name, addr=addr, subject=f"{subj} {i}", unread=i % 2 == 0, trash=False, pdf=pdf, date=T0 - len(box) * 3600))
add("Trade Me", "noreply@trademe.nz", 640, "Watchlist"); add("Power Co", "bills@power.nz", 30, "Your power bill", True); add("Power Offers", "offers@mail.power.nz", 12, "Offer"); add("My Bank", "alerts@bnz.co.nz", 9, "Statement"); add("Held Co", "x@held.nz", 5, "Held")
HTML = "<html><head><style>.a{}</style><title>T</title></head><body><div style='display:none'>hidden preheader</div><script>window.HACKED=1</script><img src='https://evil.example/pixel.png' onerror='window.HACKED=1'><p>Kia ora &amp; hello</p><table><tr><td>Total</td><td>$42</td></tr></table><p>Sick of these? <a href='javascript:window.HACKED=1'>Unsubscribe</a> <a href='https://www.power.nz/leave?id=7'>Unsubscribe</a></p></body></html>"
queries = []; full = []
def gmail(route):
    r = route.request; u = U.urlparse(r.url); q = U.parse_qs(u.query); path = u.path.split("/users/me/")[1]; cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "*"}
    if r.method == "OPTIONS": return route.fulfill(status=200, headers=cors)
    out = lambda j: route.fulfill(status=200, headers={**cors, "content-type": "application/json"}, body=json.dumps(j))
    if path == "profile": return out({"emailAddress": "me@gmail.com"})
    if path == "messages":
        s = q["q"][0]; queries.append(s)
        def ok(m):
            if m["trash"] or any(m["addr"].endswith(x) for x in re.findall(r"-from:(\S+)", s) if x != "me"): return False
            f = re.search(r"(?:^| )from:(\S+)", s)
            if f and m["addr"] != f[1]: return False
            if "is:unread" in s and not m["unread"]: return False
            if ("has:attachment" in s or "filename:pdf" in s) and not m["pdf"]: return False
            if "larger:" in s: return False
            a, b = re.search(r"after:(\d+)", s), re.search(r"before:(\d+)", s)
            if a and m["date"] <= int(a[1]) or b and m["date"] >= int(b[1]): return False
            return all(w.lower() in m["subject"].lower() for w in re.findall(r'(?:^| )(?:subject:)?"([^"]+)"', s))
        L = [m["id"] for m in box if ok(m)]; k = int(q.get("pageToken", ["0"])[0]); o = {"messages": [{"id": i} for i in L[k:k + 500]]}
        if len(L) > k + 500: o["nextPageToken"] = str(k + 500)
        return out(o)
    if path == "messages/batchModify":
        b = json.loads(r.post_data)
        for m in box:
            if m["id"] in b["ids"]: m["trash"] = "addLabelIds" in b
        return route.fulfill(status=204, headers=cors)
    m = next(x for x in box if x["id"] == path[9:]); assert "bnz" not in m["addr"]
    if q["format"] == ["full"]: full.append(m["id"]); return out({"id": m["id"], "payload": {"mimeType": "multipart/mixed", "headers": [{"name": "To", "value": "Me <me@gmail.com>"}, {"name": "Cc", "value": "Flatmate <flat@mate.nz>"}, {"name": "Authentication-Results", "value": "mx.google.com; dkim=pass header.i=@power.nz; dmarc=" + ("fail" if m["subject"].endswith("27") else "pass") + " header.from=power.nz"}, {"name": "List-Unsubscribe", "value": "<https://click.mailer.example/u/7>, <mailto:leave@power.nz?subject=off>"}], "parts": [{"mimeType": "text/html", "body": {"data": base64.urlsafe_b64encode(HTML.encode()).decode().rstrip("=")}}, {"filename": "bill.pdf", "mimeType": "application/pdf", "body": {"size": 84000}}]}})
    return out({"id": m["id"], "sizeEstimate": 20000, "snippet": "Preview of " + m["subject"], "internalDate": str(m["date"] * 1000), "payload": {"headers": [{"name": "From", "value": f'"{m["name"]}" <{m["addr"]}>'}, {"name": "Subject", "value": m["subject"]}]}})
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); c = b.new_context(viewport={"width": 390, "height": 720}, service_workers="block", timezone_id="Pacific/Auckland")
    outside = []; c.on("request", lambda r: None if r.url.startswith((B.rsplit("/", 2)[0], "https://gmail.googleapis.com/")) else outside.append(r.url)); c.route("https://gmail.googleapis.com/**", gmail)
    pg = c.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" else None)
    txt = pg.inner_text
    def shot(n): shots and pg.screenshot(path=str(shots / (n + ".png")))
    def until(js, ms=20000):
        t = time.time() + ms / 1000
        while not pg.evaluate(js):
            if time.time() > t: shot("fail"); raise AssertionError("never true: " + js + " " + str(errs) + pg.evaluate("document.querySelector('#bCount').textContent"))
            pg.wait_for_timeout(40)
    count = lambda s: until(f"document.querySelector('#bCount').textContent.startsWith({json.dumps(s)})")
    rows = lambda: pg.evaluate("[...document.querySelectorAll('.bRow')].sort((a,b)=>parseInt(a.style.top)-parseInt(b.style.top)).map(r=>[r.querySelector('.bL1 b').textContent,r.querySelector('.bL2').textContent])")
    first = lambda a, b="": until(f"(()=>{{const r=[...document.querySelectorAll('.bRow')].sort((a,b)=>parseInt(a.style.top)-parseInt(b.style.top))[0];return r&&r.querySelector('.bL1 b').textContent==={json.dumps(a)}&&r.querySelector('.bL2').textContent.includes({json.dumps(b)})}})()")
    pg.goto(B); pg.evaluate("""()=>{localStorage['androidGmailCleaner.v1']=JSON.stringify({skip:['bnz.co.nz'],sync:false,marks:[{addr:'x@held.nz',mark:'hold',name:'Held Co'}]});sessionStorage['androidGmailCleaner.token']=JSON.stringify({t:'TOK',until:Date.now()+3e6})}"""); pg.reload()
    until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)")
    # the whole list scrolls, and only rows that settle in view are fetched
    pg.click("#browseBtn"); count("687 emails"); first("Trade Me", "Watchlist 0"); shot("b1_list"); assert pg.locator(".bRow").count() < 25
    pg.evaluate("document.querySelector('#bView').scrollTop=1e9"); until("document.querySelector('#bRows').innerText.includes('Held 4')"); assert pg.locator(".bRow:has-text('Held 4') input").is_disabled(); assert "Statement" not in txt("#bRows")
    # reverse, and each ranking
    pg.click("#bDir"); first("Held Co", "Held 4"); assert "Oldest first" in txt("#bDir")
    pg.select_option("#bSort", "sender"); first("Held Co", "Held 0"); pg.click("#bDir"); first("Trade Me"); pg.select_option("#bSort", "count"); first("Trade Me"); pg.click("#bDir"); first("Held Co")
    pg.select_option("#bSort", "subject"); until("document.querySelector('#bCount').textContent.includes('about 500')"); assert pg.input_value("#bSort") == "date"
    # sender and domain filters, any of them
    pg.click("#bFilter"); shot("b2_filters"); assert pg.locator(".bSug").count() == 0 and pg.is_visible("#bAtt"); pg.fill("#bSender", "power"); shot("b3_suggest"); pg.click("#bSenderList .bSug:has-text('bills@power.nz')"); until("document.querySelector('#bShow').textContent==='Show 30 emails'")
    assert "Sender: Power Co" in txt("#bChips"), txt("#bChips"); pg.fill("#bDomain", "power.nz"); pg.press("#bDomain", "Enter"); until("document.querySelector('#bShow').textContent==='Show 42 emails'"); n = len(queries)
    # words, dates and attachments go to Gmail with the never-touch list still in place
    pg.fill("#bWords", "power bill"); until("document.querySelector('#bShow').textContent==='Show 30 emails'"); assert '"power" "bill"' in queries[-1] and "-from:bnz.co.nz" in queries[-1] and len(queries) == n + 1, queries[n:]
    pg.select_option("#bAtt", "pdf"); until("document.querySelector('#bShow').textContent==='Show 30 emails'"); assert "filename:pdf" in queries[-1]
    pg.select_option("#bAtt", "no"); until("document.querySelector('#bShow').textContent==='Show 0 emails'"); pg.select_option("#bAtt", "yes"); until("document.querySelector('#bShow').textContent==='Show 30 emails'")
    day = lambda s: time.strftime("%Y-%m-%d", time.gmtime(s + 13 * 3600)); pg.fill("#bFrom", day(T0 - 645 * 3600)); pg.fill("#bTo", day(T0 - 645 * 3600)); want = sum(m["pdf"] and day(m["date"]) == day(T0 - 645 * 3600) for m in box); assert 0 < want < 30
    until(f"document.querySelector('#bShow').textContent==='Show {want} emails'"); pg.fill("#bFrom", ""); pg.fill("#bTo", ""); until("document.querySelector('#bShow').textContent==='Show 30 emails'"); pg.click("#bShow"); shot("b4_filtered"); count("30 of 687")
    t = txt("#bChips"); assert all(x in t for x in ["Filters:", "Sender: Power Co", "Domain: power.nz", "Words: power bill", "Has attachment"]), t
    pg.select_option("#bSort", "subject"); first("Power Co", "bill 0"); pg.click("#bDir"); first("Power Co", "bill 29"); assert "📎" in txt("#bRows")
    # read one: plain text only, nothing in it runs or loads
    pg.click(".bRow:has-text('bill 28') .bOpen"); until("document.querySelector('#bpBody').textContent.includes('Kia ora & hello')"); shot("b5_read"); t = txt("#bpBody"); assert "Total $42" in t and "preheader" not in t and "HACKED" not in t, t; h = txt("#bpInfo"); assert all(x in h for x in ["Power Co", "bills@power.nz", "Me <me@gmail.com>", "Flatmate <flat@mate.nz>", "20 Nov 2025", "Your power bill 28", "Unread", "bill.pdf · 84 KB"]) and "Reply to" not in h, h; assert txt("#bpPos") == "2 of 30"
    links = pg.evaluate("[...document.querySelectorAll('#bpUnsub a')].map(a=>[a.getAttribute('href'),a.target,a.rel])"); assert links == [["https://www.power.nz/leave?id=7", "_blank", "noopener noreferrer"], ["mailto:leave@power.nz?subject=off", "", ""], ["https://click.mailer.example/u/7", "_blank", "noopener noreferrer"]], links
    assert "Opens power.nz in a new tab" in txt("#bpUnsub") and "Link looks genuine" in txt("#bpUnsub") and "not sure about it" in txt("#bpUnsub") and not outside, outside   # shown, never opened by itself
    pg.click("#bpNext"); until("document.querySelector('#bpInfo').textContent.includes('Your power bill 27')"); until("document.querySelector('#bpUnsub').textContent.includes('Unsubscribe anyway')"); assert "Be careful" in txt("#bpUnsub"); shot("b5_bad"); pg.check("#bpTick"); pg.keyboard.press("Escape"); assert pg.is_visible("#bView") and pg.evaluate("document.querySelector('#browse').open")   # back closes the email, not the screen
    # tick several, change your mind, then bin and undo
    pg.check(".bRow:has-text('bill 29') input"); assert txt("#bPicked").startswith("2 selected"); pg.click("#bBin"); shot("b6_ask"); assert "Bin 2 emails?" in txt("#bAskText"); pg.click("#bNo"); assert not any(m["trash"] for m in box)
    pg.click("#bBin"); pg.click("#bYes"); count("Binned 2. 28 of 685"); assert [m["subject"][-2:] for m in box if m["trash"]] == ["27", "29"]
    lot = pg.evaluate("JSON.parse(localStorage['androidGmailCleaner.days']).lots.at(-1)"); assert lot["n"] == 2 and lot["filter"] == "from Power Co or @power.nz, containing power bill, has attachment", lot
    pg.click("#bUndo"); count("Brought back 2 emails. 30 of 687"); assert not any(m["trash"] for m in box)
    # select all leaves held senders alone
    pg.click("#bChips .link"); until("document.querySelector('#bCount').textContent.includes('about 500')"); pg.select_option("#bSort", "date"); pg.select_option("#bSort", "size"); count("687 emails"); pg.select_option("#bSort", "date"); pg.check("#bAll"); assert txt("#bPicked").startswith("682 selected") and "Left out 5" in txt("#bCount"), txt("#bPicked"); shot("b7_all"); pg.click("#bNone")
    assert pg.evaluate("document.querySelector('#browse').scrollWidth<=innerWidth"); pg.click("#bTop [data-close]"); assert "Trade Me" in txt("#list")
    # the main screen names the sender opened and each filter that's on
    pg.click("#filterBtn"); pg.check("#fUnread"); pg.click("#fApply"); until("document.querySelector('#fNow').innerText.includes('Unread')"); pg.click("#list .item:has-text('Power Co')"); until("document.querySelector('#fNow').innerText.includes('Sender: Power Co')"); assert "Unread" in txt("#fNow"); until("document.querySelector('#pText').innerText.includes('From: Power Co · bills@power.nz')"); pg.wait_for_timeout(300); shot("b11_main")
    pg.click("#fNow .chip:has-text('Sender')"); until("!document.querySelector('#fNow').innerText.includes('Sender')"); pg.click("#fNow .chip:has-text('Unread')"); until("document.querySelector('#fNow').hidden")
    # laptop: list and email side by side; the ranking is remembered
    pg.set_viewport_size({"width": 1280, "height": 800}); pg.click("#browseBtn"); count("687 emails"); assert pg.input_value("#bSort") == "subject" or pg.input_value("#bSort") == "date"; pg.select_option("#bSort", "size"); pg.select_option("#bSort", "date"); first("Trade Me"); shot("b8_empty"); pg.click(".bRow:has-text('Watchlist 2') .bOpen"); until("document.querySelector('#bpBody').textContent.includes('Kia ora')"); assert pg.is_visible("#bView") and pg.is_visible("#bpBody"); pg.keyboard.press("ArrowDown"); until("document.querySelector('#bpInfo').textContent.includes('Watchlist 3')"); shot("b9_laptop"); pg.click("#bTop [data-close]")
    # practice mode works the same without connecting
    pg.set_viewport_size({"width": 390, "height": 720}); pg.evaluate("sessionStorage.clear()"); pg.reload(); n = len(queries); pg.click("#tryDemo"); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); pg.click("#browseBtn"); count("131 emails"); pg.click("#bFilter"); pg.fill("#bWords", "bill"); pg.select_option("#bAtt", "pdf"); until("document.querySelector('#bShow').textContent==='Show 14 emails'"); pg.click("#bShow"); pg.locator(".bOpen").first.click(); until("document.querySelector('#bpBody').textContent.includes('Hi there')"); shot("b10_practice"); assert len(queries) == n
    assert not errs, errs; assert not outside, outside; assert not pg.evaluate("window.HACKED||0"); b.close()
print("browse tests pass")
