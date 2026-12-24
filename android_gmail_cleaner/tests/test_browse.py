"""The Browse screen, against a pretend Gmail (nothing real is contacted).
   python3 android_gmail_cleaner/tests/test_browse.py [screenshot folder]"""
import base64, functools, hashlib, http.server, json, pathlib, re, sys, threading, time, urllib.parse as U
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
queries = []; full = []; LABS = [{"id": "Label_7", "name": "Work/Invoices", "type": "user"}]; moves = []; HAND = [{"id": "H1", "criteria": {"from": "offers@mail.power.nz", "subject": "x"}, "action": {"addLabelIds": ["TRASH"]}}, {"id": "H2", "criteria": {"from": "someone@else.nz"}, "action": {"addLabelIds": ["TRASH"]}}]; rules = list(HAND)   # two made by hand, never to be touched
def gmail(route):
    r = route.request; u = U.urlparse(r.url); q = U.parse_qs(u.query); path = u.path.split("/users/me/")[1]; cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}
    if r.method == "OPTIONS": return route.fulfill(status=200, headers=cors)
    out = lambda j: route.fulfill(status=200, headers={**cors, "content-type": "application/json"}, body=json.dumps(j))
    if path == "profile": return out({"emailAddress": "me@gmail.com"})
    if path == "labels" and r.method == "POST": n = json.loads(r.post_data)["name"]; LABS.append({"id": f"Label_{len(LABS) + 20}", "name": n, "type": "user"}); return out(LABS[-1])
    if path == "labels": return out({"labels": [{"id": "INBOX", "name": "INBOX", "type": "system"}] + LABS})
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
        L = [m["id"] for m in box if ok(m) and ("has:userlabels" not in q["q"][0] or any(x.startswith("Label") for x in m.get("labels", []))) and ("in:trash" in q["q"][0] or not q.get("labelIds") or q["labelIds"][0] in m.get("labels", ["INBOX"]))]; k = int(q.get("pageToken", ["0"])[0]); o = {"messages": [{"id": i} for i in L[k:k + 500]]}
        if len(L) > k + 500: o["nextPageToken"] = str(k + 500)
        return out(o)
    if path.startswith("settings/filters"):
        if r.method == "GET": return out({"filter": rules} if rules else {})
        if r.method == "DELETE": rules[:] = [f for f in rules if f["id"] != path.split("/")[2]]; return route.fulfill(status=204, headers=cors)
        f = json.loads(r.post_data); assert set(f) == {"criteria", "action"}; f["id"] = f"R{len(rules)}{time.time_ns()}"; rules.append(f); return out(f)
    if path == "messages/batchModify":
        b = json.loads(r.post_data); moves.append((b.get("addLabelIds", []) if b.get("addLabelIds") not in ([],) else [], b.get("removeLabelIds", [])))
        for m in box:
            if m["id"] in b["ids"]: 
                add, off = set(b.get("addLabelIds", [])), set(b.get("removeLabelIds", []))
                if {"TRASH", "SPAM"} & add: m["trash"] = True
                elif {"TRASH", "SPAM"} & off: m["trash"] = False
                else: m["labels"] = sorted((set(m.get("labels", ["INBOX"])) - off) | add)
        return route.fulfill(status=204, headers=cors)
    m = next(x for x in box if x["id"] == path[9:]); assert "bnz" not in m["addr"]
    if q["format"] == ["full"]: full.append(m["id"]); return out({"id": m["id"], "labelIds": m.get("labels", ["INBOX"]), "payload": {"mimeType": "multipart/mixed", "headers": [{"name": "To", "value": "Me <me@gmail.com>"}, {"name": "Cc", "value": "Flatmate <flat@mate.nz>"}, {"name": "Authentication-Results", "value": "mx.google.com; dkim=pass header.i=@power.nz; dmarc=" + ("fail" if m["subject"].endswith("27") else "pass") + " header.from=power.nz"}, {"name": "List-Unsubscribe", "value": "<https://click.mailer.example/u/7>, <mailto:leave@power.nz?subject=off>"}] + ([{"name": "List-Unsubscribe-Post", "value": "List-Unsubscribe=One-Click"}, {"name": "DKIM-Signature", "value": "v=1; d=power.nz; h=From:List-Unsubscribe; b=x"}] if m["name"] == "Power Offers" else []), "parts": [{"mimeType": "text/html", "body": {"data": base64.urlsafe_b64encode(HTML.encode()).decode().rstrip("=")}}, {"filename": "bill.pdf", "mimeType": "application/pdf", "body": {"size": 84000}}]}})
    return out({"id": m["id"], "labelIds": m.get("labels", ["INBOX"]), "sizeEstimate": 20000, "snippet": "Preview of " + m["subject"], "internalDate": str(m["date"] * 1000), "payload": {"headers": [{"name": "From", "value": f'"{m["name"]}" <{m["addr"]}>'}, {"name": "Subject", "value": m["subject"]}]}})
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); c = b.new_context(viewport={"width": 390, "height": 720}, service_workers="block", timezone_id="Pacific/Auckland")
    outside = []; c.on("request", lambda r: None if r.url.startswith((B.rsplit("/", 2)[0], "https://gmail.googleapis.com/")) else outside.append(r.url)); c.route("https://gmail.googleapis.com/**", gmail)
    pg = c.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e)) if "'serviceWorker' property" not in str(e) else None)   # the test browser's own script trips in the sealed frame
    pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "serviceWorker" not in m.text else None)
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
    pg.goto(B); pg.evaluate("""()=>{localStorage['androidGmailCleaner.v1']=JSON.stringify({skip:['bnz.co.nz'],sync:false,marks:[{addr:'x@held.nz',mark:'hold',name:'Held Co'}]});sessionStorage['androidGmailCleaner.token']=JSON.stringify({t:'TOK',rules:true,until:Date.now()+3e6})}"""); pg.reload()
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
    pg.click(".bRow:has-text('bill 28') .bOpen"); until("document.querySelector('#bpBody').textContent.includes('Kia ora & hello')"); shot("b5_read"); t = txt("#bpBody"); assert "Total $42" in t and "preheader" not in t and "HACKED" not in t, t; h = txt("#bpFrom") + txt("#bpInfo"); assert all(x in h for x in ["Power Co", "bills@power.nz", "Me <me@gmail.com>", "Flatmate <flat@mate.nz>", "20 Nov 2025", "Your power bill 28", "Unread", "bill.pdf · 84 KB"]) and "Reply to" not in h, h; assert txt("#bpPos") == "2 of 30"
    links = pg.evaluate("[...document.querySelectorAll('#bpUnsub a')].map(a=>[a.getAttribute('href'),a.target,a.rel])"); assert links == [["https://www.power.nz/leave?id=7", "_blank", "noopener noreferrer"], ["mailto:leave@power.nz?subject=off", "", ""], ["https://click.mailer.example/u/7", "_blank", "noopener noreferrer"]], links
    assert "Opens power.nz in a new tab" in pg.text_content("#bpUnsub") and "the link is theirs" in pg.text_content("#bpUnsub") and "not sure about it" in pg.text_content("#bpUnsub") and not outside, outside   # shown, never opened by itself
    pg.click("#bpNext"); until("document.querySelector('#bpInfo').textContent.includes('Your power bill 27')"); until("document.querySelector('#bpUnsub').textContent.includes('Unsubscribe anyway')"); until("document.querySelector('#bpUnsub').textContent.includes('Suggestion: Bin this email')"); shot("b5_bad"); pg.check("#bpTick"); pg.keyboard.press("Escape"); assert pg.is_visible("#bView") and pg.evaluate("document.querySelector('#browse').open")   # back closes the email, not the screen
    # tick several, change your mind, then bin and undo
    pg.check(".bRow:has-text('bill 29') input"); assert txt("#bPicked").startswith("2 selected"); pg.click("#bBin"); shot("b6_ask"); assert "Bin 2 emails?" in txt("#bAskText"); pg.click("#bNo"); assert not any(m["trash"] for m in box)
    pg.click("#bBin"); pg.click("#bYes"); count("Binned 2. 28 of 685"); assert [m["subject"][-2:] for m in box if m["trash"]] == ["27", "29"]
    lot = pg.evaluate("JSON.parse(localStorage['androidGmailCleaner.days']).lots.at(-1)"); assert lot["n"] == 2 and lot["filter"] == "from Power Co or @power.nz, containing power bill, has attachment", lot
    pg.click("#bUndo"); count("Brought back 2 emails. 30 of 687"); assert not any(m["trash"] for m in box)
    # select all leaves held senders alone
    pg.click("#bChips .link"); until("document.querySelector('#bCount').textContent.includes('about 500')"); pg.select_option("#bSort", "date"); pg.select_option("#bSort", "size"); count("687 emails"); pg.select_option("#bSort", "date"); pg.check("#bAll"); assert txt("#bPicked").startswith("682 selected") and "Left out 5" in txt("#bCount"), txt("#bPicked"); shot("b7_all"); pg.click("#bNone")
    assert pg.evaluate("document.querySelector('#browse').scrollWidth<=innerWidth"); pg.click("#bTop [data-close]"); assert "Trade Me" in txt("#list")
    # the main screen names the sender opened and each filter that's on
    pg.click("#filterBtn"); pg.check("#fUnread"); pg.click("#fApply"); until("document.querySelector('#fNow').innerText.includes('Unread')"); pg.click("#list .item:has-text('Power Co')"); until("document.querySelector('#fNow').innerText.includes('Sender: Power Co')"); assert pg.evaluate("[getComputedStyle(document.querySelector('#pageName .pre')).fontWeight,getComputedStyle(document.querySelector('#pageName')).fontWeight]") == ["400", "700"]; assert txt("#pageName") == "Emails from Power Co" and txt("#upLink") == "‹ Back"; pg.click("#upLink"); until("document.querySelector('#pageName').textContent==='List by sender'"); assert txt("#upLink") == "‹ Home" and pg.url.startswith(B); pg.click("#list .item:has-text('Power Co')"); until("document.querySelector('#fNow').innerText.includes('Sender: Power Co')"); assert "Unread" in txt("#fNow"); until("document.querySelector('#pText').innerText.includes('From: Power Co · bills@power.nz')"); pg.wait_for_timeout(300); shot("b11_main")
    pg.click("#fNow .chip:has-text('Sender')"); until("!document.querySelector('#fNow').innerText.includes('Sender')"); pg.click("#fNow .chip:has-text('Unread')"); until("document.querySelector('#fNow').hidden")
    # from a sender's emails: tapping one opens its preview, Back returns to that sender, and Browse stays on them
    pg.click("#list .item:has-text('Power Co')"); until("document.querySelector('#pageName').textContent==='Emails from Power Co'"); pg.click("#list .item:has-text('bill 1')"); until("document.querySelector('#bpBody').textContent.includes('Kia ora')"); assert "Your power bill 1" in txt("#bpInfo") and txt("#bpPos") == "2 of 30"; shot("b16_tap")
    assert pg.is_hidden("#bpSheet"); at = pg.locator("#bpGo").bounding_box(); assert at["x"] < 30 and at["y"] > 600; pg.evaluate("document.querySelector('#bpMail').scrollTop=1e4"); assert pg.locator("#bpGo").bounding_box() == at
    pg.click("#bpGo"); until("document.querySelector('#bpUnsub').innerText.includes('Suggestion')"); assert pg.locator("#bpGo").bounding_box()["y"] == at["y"]; shot("b19_sheet"); pg.keyboard.press("Escape"); assert pg.is_hidden("#bpSheet") and pg.is_visible("#bpInfo")
    assert txt("#bpFrom") == "Power Co\nbills@power.nz\nFolder: Inbox"; f0 = pg.locator("#bpFrom").bounding_box(); pg.evaluate("document.querySelector('#bpMail').scrollTop=1e4"); assert pg.locator("#bpFrom").bounding_box() == f0
    pg.click("#bpBin1"); until("document.querySelector('#bpInfo').textContent.includes('Your power bill 2')&&document.querySelector('#bpDone').textContent.includes('Binned: Your power bill 1')"); assert [m["subject"] for m in box if m["trash"]] == ["Your power bill 1"] and txt("#bpPos") == "2 of 29"; until("!document.querySelector('#bpBinAll').disabled"); shot("b20_bin1")
    pg.click("#bpUndo"); until("document.querySelector('#bpInfo').textContent.includes('Your power bill 1Status')"); assert not any(m["trash"] for m in box); until("!document.querySelector('#bpBinAll').disabled"); assert txt("#bpBinAll") == "Bin all 30"
    pg.click("#bpBinAll"); assert "Bin all 30 emails from Power Co?" in txt("#bpUnsub"); pg.click("#bpNo"); assert pg.is_hidden("#bpSheet") and not any(m["trash"] for m in box)
    pg.click("#bpBack"); assert not pg.evaluate("document.querySelector('#browse').open") and txt("#pageName") == "Emails from Power Co" and "bill 1" in txt("#list"); pg.click("#browseBtn"); count("30 of 687"); assert txt("#bName") == "Emails from Power Co"; shot("b17_locked")
    pg.click("#bTop [data-close]"); pg.click("#upLink"); until("document.querySelector('#pageName').textContent==='List by sender'"); pg.click("#browseBtn"); count("687 emails"); assert txt("#bName") == "Browse emails"; pg.click("#bTop [data-close]")
    # one tap unsubscribes from a sealed frame, with only the one fixed line; then the dangerous-site list, spam, and block with undo
    taps = []; look = []; bad = [""]; c.route("https://click.mailer.example/**", lambda r: (taps.append((r.request.method, r.request.post_data, r.request.headers)), r.fulfill(status=200, body="ok"))[1])
    def sb(route):
        q = U.parse_qs(U.urlparse(route.request.url).query); look.append(route.request.url); assert route.request.headers.get("referer", "").split("?")[0] == B, route.request.headers; full_ = hashlib.sha256(bad[0].encode()).digest(); hit = bad[0] and base64.b64encode(full_[:4]).decode() in q["hashPrefixes"]
        route.fulfill(status=200, headers={"access-control-allow-origin": "*", "content-type": "application/json"}, body=json.dumps({"fullHashes": [{"fullHash": base64.b64encode(full_).decode(), "fullHashDetails": [{"threatType": "SOCIAL_ENGINEERING"}]}]} if hit else {"cacheDuration": "300s"}))
    c.route("https://safebrowsing.googleapis.com/**", sb); has = lambda s: until(f"document.querySelector('#bpUnsub').textContent.includes({json.dumps(s)})")
    pg.click("#setBtn"); pg.fill("#sSite", "AIza" + "x" * 35); pg.click("#settings [data-close]")
    pg.click("#browseBtn"); pg.click("#bFilter"); pg.fill("#bSender", "offers@"); pg.click("#bSenderList .bSug:has-text('offers@mail.power.nz')"); pg.click("#bShow"); count("12 of 687"); pg.click(".bRow:has-text('Offer 3') .bOpen"); has("Suggestion: Unsubscribe"); has("Not on Google's list"); has("12 emails from this address"); pg.click("#bpGo"); shot("b12_suggest")
    assert look and "mailer" not in look[0] and "power" not in look[0] and not taps; (pg.is_visible("#bpSheet") or pg.click("#bpGo"), pg.click("#bpOne")) if pg.locator("#bpOne").count() else (_ for _ in ()).throw(AssertionError(pg.text_content("#bpUnsub")))
    has("Request sent"); assert len(taps) == 1 and taps[0][:2] == ("POST", "List-Unsubscribe=One-Click") and "cookie" not in taps[0][2] and "referer" not in taps[0][2], taps; has("You asked them to stop"); shot("b13_sent")
    bad[0] = "power.nz/"; pg.click("#bpNext"); has("Suggestion: Report as spam"); assert "scams or fake pages" in pg.text_content("#bpUnsub") and "Unsubscribe anyway" in pg.text_content("#bpUnsub") and not pg.locator("#bpOne").count(); pg.click("#bpGo"); shot("b14_danger"); bad[0] = ""
    (pg.is_visible("#bpSheet") or pg.click("#bpGo"), pg.click("#bpUnsub [data-act=spam]")); has("Move all 12 emails"); pg.click("#bpNo"); assert not any(m["trash"] for m in box); (pg.is_visible("#bpSheet") or pg.click("#bpGo"), pg.click("#bpUnsub [data-act=spam]")); pg.click("#bpYes"); count("Reported 12 as spam"); assert moves[-1] == (["SPAM"], ["INBOX"]), moves[-1]; assert sum(m["trash"] for m in box) == 12
    pg.click("#bUndo"); count("Brought back 12"); assert moves[-1] == (["INBOX"], ["SPAM"]) and not any(m["trash"] for m in box)
    pg.click(".bRow:has-text('Offer 3') .bOpen"); has("Suggestion"); (pg.is_visible("#bpSheet") or pg.click("#bpGo"), pg.click("#bpUnsub [data-act=block]")); has("even with this app closed"); shot("b15_block"); pg.click("#bpYes"); count("Blocked in Gmail too, and binned 12"); assert rules[:2] == HAND and [(f["criteria"], f["action"]) for f in rules[2:]] == [({"from": "offers@mail.power.nz"}, {"addLabelIds": ["TRASH"]})], rules; pg.evaluate("document.querySelector('#browse').close()"); pg.click("#setBtn"); shot("b18_rules"); pg.fill("#settings .greyIn", "invoice"); pg.click("#settings .greyAdd"); pg.wait_for_timeout(600); assert len(rules) == 3 and rules[2]["criteria"]["negatedQuery"] == '{subject:"invoice"}', rules; pg.click("#settings .greyList summary"); pg.click("#settings .greyList .line button"); pg.click("#settings .greyList .line button"); pg.wait_for_timeout(600); assert len(rules) == 3 and "negatedQuery" not in rules[2]["criteria"], rules; pg.click("#settings [data-close]"); pg.click("#browseBtn"); assert moves[-1] == (["TRASH"], [])
    box.append(dict(id="mffff", name="Power Offers", addr="offers@mail.power.nz", subject="Offer again", unread=True, trash=False, pdf=False, date=T0 + 60)); pg.click("#bTop [data-close]"); pg.click("#scanBtn"); until("document.querySelector('#msg').textContent.includes('Binned 1 email from blocked')"); assert box[-1]["trash"]
    pg.reload(); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); pg.click("#undoBtn"); until("document.querySelector('#msg').textContent.includes('blocked any more')||JSON.parse(localStorage['androidGmailCleaner.v1']).marks.every(m=>m.mark!='blocked')"); pg.wait_for_timeout(600); assert rules == HAND, rules
    until("!document.querySelector('#undoBtn').disabled"); pg.click("#undoBtn"); until("document.querySelector('#undoBtn').disabled"); assert not any(m["trash"] for m in box); pg.click("#scanBtn"); ready = lambda n: (until(f"document.querySelector('#total').innerText=='{n} email{'' if n == 1 else 's'}'"), until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)")); ready(688); pg.wait_for_timeout(500); box.pop(); pg.click("#scanBtn"); ready(687)
    outside[:] = [u for u in outside if not u.startswith(("https://click.mailer.example/", "https://safebrowsing.googleapis.com/"))]
    # the folder being worked on: Inbox to begin with, changed in Settings behind a PIN, and only that folder is listed
    box.append(dict(id="mfff1", name="Old Client", addr="old@client.nz", subject="Invoice 9", unread=False, trash=False, pdf=False, date=T0 - 9e6, labels=["Label_7"])); box.append(dict(id="mfff2", name="Archive Co", addr="a@archive.nz", subject="Filed", unread=False, trash=False, pdf=False, date=T0 - 9e6, labels=[]))
    assert "Inbox" in txt("#scanText"); pg.click("#setBtn"); assert txt("#fdNow") == "Inbox"; shot("b21_set"); pg.click("#fdChange"); pg.fill("#fdIn", "12"); pg.click("#fdOk"); assert "4 to 8" in txt("#fdBad"); shot("b22_pin"); pg.fill("#fdIn", "2468"); pg.click("#fdOk"); pg.wait_for_selector("#fdList .item"); shot("b23_pick"); pg.click("#folder [data-close]")
    pg.click("#fdChange"); pg.fill("#fdIn", "1111"); pg.click("#fdOk"); until("document.querySelector('#fdBad').textContent.includes('not the PIN')"); assert not pg.locator("#fdList .item").count(); pg.fill("#fdIn", "2468"); pg.click("#fdOk"); pg.click("#fdList .item:has-text('Work/Invoices')"); ready(1); assert "Old Client" in txt("#list") and "Trade Me" not in txt("#list") and "Work/Invoices" in txt("#scanText"); assert "2468" not in pg.evaluate("localStorage['androidGmailCleaner.v1']")
    pg.click("#list .item"); pg.wait_for_timeout(200); pg.click("#list .item"); until("document.querySelector('#bpFrom').innerText.includes('Folder: Work/Invoices')"); pg.click("#bpBack"); pg.click("#upLink"); pg.reload(); ready(1); pg.click("#progBtn"); assert txt("#progName") == "Progress: Work/Invoices"; pg.click("#progress [data-close]")
    def to(name): pg.click("#setBtn"); pg.click("#fdChange"); pg.fill("#fdIn", "2468"); pg.click("#fdOk"); pg.click(f"#fdList .item:has-text('{name}')")
    to("All mail"); ready(689); to("Inbox"); ready(687); d = pg.evaluate("JSON.parse(localStorage['androidGmailCleaner.days'])"); assert d["starts"]["Label_7"]["total"] == 1 and d["starts"]["INBOX"]["total"] == 687 and d["start"]["total"] == 689, (d["start"], d["starts"])
    del box[-2:]
    # emails kept in another folder: shown only when asked, tagged, and never binned from here; one that's in both stays when all are binned
    keep = [m for m in box if m["addr"] == "offers@mail.power.nz"]; keep[2]["labels"] = ["Label_7"]; keep[5]["labels"] = ["INBOX", "Label_7"]; pg.click("#scanBtn"); ready(686)
    pg.click("#list .item:has-text('Power Offers')"); until("document.querySelector('#pageName').textContent==='Emails from Power Offers'"); assert txt("#allBtn") == "Bin all 11"; pg.click("#everyBtn"); count("11 of 686 emails in Inbox, plus 1 in other folders"); until("document.querySelector('#bRows').innerText.includes('Work/Invoices')"); until("document.querySelectorAll('.bRow').length>=6")
    pg.evaluate("document.querySelector('#bView').scrollTop=1e5"); until("[...document.querySelectorAll('.bRow')].sort((a,b)=>parseInt(a.style.top)-parseInt(b.style.top)).at(-1).innerText.includes('Offer 2')"); shot("b24_all"); assert pg.locator(".bRow:has-text('Offer 2') input").is_disabled(); pg.click("#bFirst"); assert rows()[2][1] == "Offer 2", rows()
    pg.click(".bRow:has-text('Offer 2') .bOpen"); until("document.querySelector('#bpFrom').innerText.includes('Work/Invoices')"); assert pg.is_disabled("#bpBin1") and pg.is_disabled("#bpMove"); pg.click("#bpBack"); pg.check("#bAll"); assert txt("#bPicked").startswith("10 selected"), txt("#bPicked"); pg.click("#bNone"); pg.click("#bTop [data-close]")
    pg.click("#allBtn"); pg.wait_for_selector("#ask:not([hidden])"); assert "Bin all 10 emails from Power Offers? 1 email also saved in a folder will stay." in txt("#pText"), txt("#pText"); pg.click("#ask [data-cmd=yes]"); until("document.querySelector('#undoBtn').offsetHeight>0"); assert [m["subject"] for m in keep if not m["trash"]] == ["Offer 2", "Offer 5"]
    until("!document.querySelector('#undoBtn').disabled"); pg.click("#undoBtn"); until("document.querySelector('#total').innerText=='686 emails'"); assert not any(m["trash"] for m in box); keep[2]["labels"] = keep[5]["labels"] = ["INBOX"]; pg.click("#scanBtn"); ready(687)
    # moving: a new folder is only made, not used, so one can go inside it first; then Move, Undo, and it leads the recent list
    if pg.inner_text("#upLink") == "‹ Back": pg.click("#upLink")
    until("document.querySelector('#pageName').textContent==='List by sender'"); pg.click("#list .item:has-text('Power Co')"); pg.click("#list .item:has-text('bill 1')"); until("!document.querySelector('#bpMove').disabled"); shot("b25_bar"); pg.click("#bpMove"); until("document.querySelector('#mvList .mvRow')"); assert pg.is_disabled("#mvGo")
    mv = next(m for m in box if m["subject"] == "Your power bill 1"); pg.click("#mvAdd"); pg.fill("#mvName", "Money"); pg.click("#mvMake"); until("document.querySelector('#mvMsg').textContent.includes('Made Money')"); assert mv.get("labels", ["INBOX"]) == ["INBOX"] and txt("#mvAdd") == "New folder in Money"
    pg.click("#mvAdd"); assert txt("#mvWhere") == "Inside Money"; pg.fill("#mvName", "2027"); pg.click("#mvMake"); until("document.querySelector('#mvMsg').textContent.includes('Made Money/2027')"); assert [l["name"] for l in LABS] == ["Work/Invoices", "Money", "Money/2027"] and mv.get("labels", ["INBOX"]) == ["INBOX"]; shot("b26_move")
    pg.click("#mvGo"); until("document.querySelector('#bpDone').textContent.includes('Moved to Money/2027')"); assert mv["labels"] == [LABS[2]["id"]] and "Your power bill 2" in txt("#bpInfo") and txt("#bpPos") == "2 of 29"; shot("b27_moved")
    pg.click("#bpUndo"); until("document.querySelector('#bpInfo').textContent.includes('Your power bill 1Status')"); assert mv["labels"] == ["INBOX"]; until("!document.querySelector('#bpMove').disabled"); pg.click("#bpMove"); until("document.querySelector('#mvList h3')"); assert txt("#mvList .mvRow >> nth=0") == "Money/2027"; shot("b28_recent"); pg.click("#move [data-close]"); pg.click("#bpBack"); pg.click("#upLink"); until("document.querySelector('#pageName').textContent==='List by sender'"); LABS[1:] = []
    # laptop: list and email side by side; the ranking is remembered
    pg.set_viewport_size({"width": 1280, "height": 800}); pg.click("#browseBtn"); count("687 emails"); assert pg.input_value("#bSort") == "subject" or pg.input_value("#bSort") == "date"; pg.select_option("#bSort", "size"); pg.select_option("#bSort", "date"); first("Trade Me"); shot("b8_empty"); pg.click(".bRow:has-text('Watchlist 2') .bOpen"); until("document.querySelector('#bpBody').textContent.includes('Kia ora')"); assert pg.is_visible("#bView") and pg.is_visible("#bpBody"); pg.keyboard.press("ArrowDown"); until("document.querySelector('#bpInfo').textContent.includes('Watchlist 3')"); shot("b9_laptop"); pg.click("#bTop [data-close]")
    # practice mode works the same without connecting
    pg.set_viewport_size({"width": 390, "height": 720}); pg.evaluate("sessionStorage.clear()"); pg.reload(); n = len(queries); pg.click("#tryDemo"); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); pg.click("#browseBtn"); count("131 emails"); pg.click("#bFilter"); pg.fill("#bWords", "bill"); pg.select_option("#bAtt", "pdf"); until("document.querySelector('#bShow').textContent==='Show 14 emails'"); pg.click("#bShow"); pg.locator(".bOpen").first.click(); until("document.querySelector('#bpBody').textContent.includes('Hi there')"); shot("b10_practice"); assert len(queries) == n
    outside[:] = [u for u in outside if not u.startswith("https://safebrowsing.googleapis.com/")]; assert not errs, errs; assert not outside, outside; assert not pg.evaluate("window.HACKED||0"); b.close()
print("browse tests pass")
