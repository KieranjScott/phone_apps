"""Runs the page in Chrome against a pretend Gmail (nothing real is contacted).
   python3 android_gmail_cleaner/tests/test_browser.py [screenshot folder]"""
import datetime, time, http.server, json, pathlib, re, sys, threading, functools, urllib.parse as U
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]; shots = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
B = f"http://127.0.0.1:{srv.server_port}/android_gmail_cleaner/"
# the pretend history was made for a 24 December, so its days are counted back from today
D = datetime.date.today() - datetime.timedelta(2); D22, D22Y = D.strftime('%-d/%-m'), D.strftime('%-d/%m/%Y')
box = []
def add(name, addr, n, subj, **k):
    for i in range(n): box.append(dict(id=f"m{len(box):04x}", name=name, addr=addr, subject=f"{subj} {i}", unread=i % 2 == 0, trash=False, **k))
add("Shop", "news@shop.nz", 700, "Sale <img src=x onerror=window.HACKED=1>"); add("Club", "club@ride.nz", 30, "Ride"); add("Club other", "x.club@ride.nz", 5, "Other")
add("My Bank", "alerts@mail.bnz.co.nz", 20, "Statement"); add("Mum", "mum@x.nz", 4, "Hello"); add("Solo", "solo@one.nz", 1, "One")
size = lambda m: 5_000_000 if m["addr"] == "club@ride.nz" else 20_000
calls = []; expired = [False]; forbidden = []
def gmail(route):
    r = route.request; u = U.urlparse(r.url); q = U.parse_qs(u.query); path = u.path.split("/users/me/")[1]; cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "*"}
    if r.method == "OPTIONS": return route.fulfill(status=200, headers=cors)
    calls.append((r.method, path, q.get("q", [""])[0]))
    def out(j, s=200): route.fulfill(status=s, headers={**cors, "content-type": "application/json"}, body=json.dumps(j))
    if expired[0] or r.headers.get("authorization") != "Bearer TOK": return out({}, 401)
    if path == "profile": return out({"emailAddress": "Me@gmail.com"})
    if path == "labels": return out({"labels": [{"id": "INBOX", "name": "INBOX", "type": "system"}, {"id": "Label_7", "name": "Work/Invoices", "type": "user"}]})
    if path == "messages" and q.get("q") == ["label:protected"]: return out({})
    if path == "messages":
        def ok(m):
            if m["trash"] != ("in:trash" in q["q"][0].split()): return False
            has = lambda p: f" {p} " in " " + re.sub(r"[^a-z0-9]+", " ", m["subject"].lower()) + " "
            subj = re.findall(r'(-?)subject:"([^"]*)"', q["q"][0])
            if any(has(p) for n, p in subj if n) or ([1 for n, p in subj if not n] and not any(has(p) for n, p in subj if not n)): return False
            w = re.search(r"\(([^)]*)\)", q["q"][0])
            if w and w[1].lower() not in (m["name"] + " " + m["subject"]).lower(): return False
            for t in q["q"][0].split():
                if t.startswith("-from:") and (m["addr"] == t[6:] or m["addr"].split("@")[1].endswith(t[6:])): return False
                if t.startswith("from:") and not re.search(r"(^|[.@])" + re.escape(t[5:]) + "$", m["addr"]): return False   # like Gmail: also catches x.club@ for club@
                if t.startswith("larger:") and size(m) <= int(t[7:]): return False
                if t == "is:unread" and not m["unread"]: return False
            return True
        L = [m["id"] for m in box if ok(m) and ("has:userlabels" not in q["q"][0] or any(x.startswith("Label") for x in m.get("labels", []))) and ("in:trash" in q["q"][0] or not q.get("labelIds") or q["labelIds"][0] in m.get("labels", ["INBOX"]))]; s = int(q.get("pageToken", ["0"])[0]); o = {"messages": [{"id": i} for i in L[s:s + 500]]}
        if len(L) > s + 500: o["nextPageToken"] = str(s + 500)
        return out(o)
    if path == "messages/batchModify":
        b = json.loads(r.post_data); assert set(b) <= {"ids", "addLabelIds", "removeLabelIds"} and (b.get("addLabelIds"), b.get("removeLabelIds")) in ((["TRASH"], None), (["INBOX"], ["TRASH"]), (None, ["TRASH"])) and len(b["ids"]) <= 1000
        for m in box:
            if m["id"] in b["ids"]: m["trash"] = b.get("addLabelIds") == ["TRASH"]
        return route.fulfill(status=204, headers=cors)
    if path.startswith("messages/") and r.method == "GET" and q["format"] == ["minimal"]: return out({"sizeEstimate": size(next(x for x in box if x["id"] == path[9:]))})
    if path.startswith("messages/") and r.method == "GET" and q["format"] == ["metadata"]:
        m = next(x for x in box if x["id"] == path[9:]); 
        if "bnz" in m["addr"] or "mum" in m["addr"]: forbidden.append(m["addr"])
        return out({"id": m["id"], "sizeEstimate": size(m), "snippet": "Preview of " + m["name"], "internalDate": "1766000000000", "payload": {"headers": [{"name": "From", "value": f'"{m["name"]}" <{m["addr"]}>'}, {"name": "Subject", "value": m["subject"]}]}})
    if path.startswith("messages/") and q.get("format") == ["full"]: m = next(x for x in box if x["id"] == path[9:]); return out({"id": m["id"], "labelIds": ["INBOX"], "payload": {"mimeType": "text/plain", "headers": [], "body": {"data": "S2lhIG9yYQ"}}})
    raise AssertionError("unexpected call " + r.method + " " + path)
drive = {"file": None, "on": True, "writes": 0}
def gdrive(route):
    r = route.request; u = U.urlparse(r.url); q = U.parse_qs(u.query); cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}
    def out(j, s=200): route.fulfill(status=s, headers={**cors, "content-type": "application/json"}, body=json.dumps(j))
    if r.method == "OPTIONS": return route.fulfill(status=200, headers=cors)
    if not drive["on"]: return out({"error": {"errors": [{"reason": "accessNotConfigured"}]}}, 403)
    if u.path == "/drive/v3/files" and r.method == "GET": assert q["spaces"] == ["appDataFolder"]; return out({"files": [{"id": "F1"}] if drive["file"] is not None else []})
    if u.path == "/drive/v3/files" and r.method == "POST": assert json.loads(r.post_data)["parents"] == ["appDataFolder"]; drive["file"] = ""; return out({"id": "F1"})
    if u.path == "/drive/v3/files/F1" and r.method == "GET": return out(json.loads(drive["file"]))
    if u.path == "/drive/v3/files/F1" and r.method == "DELETE": drive["file"] = None; return route.fulfill(status=204, headers=cors)
    if u.path == "/upload/drive/v3/files/F1" and r.method == "PATCH": drive["file"] = r.post_data; drive["writes"] += 1; return out({"id": "F1"})
    raise AssertionError("unexpected Drive call " + r.method + " " + r.url)
SPEECH = """window.SAID=[];window.HEAR=[];window.BELLS=0;{const f=AudioContext.prototype.createGain;AudioContext.prototype.createGain=function(){if(window.TALK)window.OVERLAP=1;window.BELLS++;return f.call(this)}}
 Object.defineProperty(window,'speechSynthesis',{value:{speaking:false,pending:false,getVoices:()=>[],cancel(){},speak(u){window.TALK=true;SAID.push(u.text);setTimeout(()=>{window.TALK=false;u.onend&&u.onend()},window.SLOW||40)}}});
 window.SpeechSynthesisUtterance=function(t){this.text=t};
 window.SpeechRecognition=window.webkitSpeechRecognition=function(){this.start=()=>{if(window.TALK)window.OVERLAP=1;const go=()=>{if(this.dead)return;if(HEAR.length){const w=HEAR.shift();const a=(Array.isArray(w)?w:[w]).map(x=>({transcript:x}));this.onresult&&this.onresult({results:[a]});this.onend&&this.onend()}else setTimeout(go,30)};setTimeout(go,30)};this.abort=()=>{this.dead=true}};"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); c = b.new_context(viewport={"width": 390, "height": 760}, service_workers="block"); c.add_init_script(SPEECH)
    outside = []; c.on("request", lambda r: None if r.url.startswith((B.rsplit("/", 2)[0], "https://gmail.googleapis.com/", "https://www.googleapis.com/", "data:")) else outside.append(r.url))
    c.route("https://gmail.googleapis.com/**", gmail)
    c.route("https://www.googleapis.com/**", gdrive)
    auth = []; c.route("https://accounts.google.com/**", lambda r: (auth.append(r.request.url), r.fulfill(status=200, body="google"))[1])
    pg = c.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "401" not in m.text and "403" not in m.text else None)
    txt = lambda s: pg.inner_text(s)
    def shot(n): shots and pg.screenshot(path=str(shots / (n + ".png")))
    def until(js, ms=30000):   # polled from here, as the page's own policy blocks Playwright's in-page waiting
        t = time.time() + ms / 1000
        while not pg.evaluate(js):
            if time.time() > t: print("DRIVE", (drive["file"] or "")[-1500:]); raise AssertionError("never true: " + js + " / " + str(errs) + str(pg.evaluate("[SAID, document.querySelector('#msg').innerText, document.querySelector('#pText').innerText,document.querySelector('#syncLine').textContent,document.querySelector('#scanText').textContent]")))
            pg.wait_for_timeout(40)
    def say(w, want):
        n = pg.evaluate("SAID.length"); pg.evaluate("w=>HEAR.push(w)", w)
        try: until(f"SAID.slice({n}).some(x=>x.includes({json.dumps(want)}))")
        except Exception: raise AssertionError(f"said {w!r}, wanted {want!r}, got {pg.evaluate('SAID.slice(-3)')} state {txt('#pState')} {txt('#pTitle')} heard-left {pg.evaluate('HEAR.length')} errs {errs} msg {txt('#msg')} last {calls[-6:]}")
        pg.evaluate("new Promise(r=>requestAnimationFrame(()=>setTimeout(r)))")   # the screen is redrawn just after it speaks
    # start: no client ID, so no sign-in
    pg.goto(B); assert pg.is_disabled("#signIn"); shot("1_start")
    pg.fill("#start .skipIn", "bnz.co.nz"); pg.click("#start .skipAdd"); pg.fill("#start .skipIn", "mum@x.nz"); pg.click("#start .skipAdd")
    pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); shot("2_settings"); pg.fill("#sId", "123-abc.apps.googleusercontent.com"); pg.click("#settings [data-close]"); pg.click("#signIn"); pg.wait_for_url("https://accounts.google.com/**")
    a = U.parse_qs(U.urlparse(auth[0]).query); assert a["response_type"] == ["token"] and a["redirect_uri"] == [B]
    scope = a["scope"][0]
    # a forged return is refused; a real one works and leaves no pass in the address
    pg.goto(B + "#access_token=EVIL&state=nope&scope=" + scope); assert "didn't match" in txt("#startNote") and not calls
    pg.click("#signIn"); pg.wait_for_url("https://accounts.google.com/**"); st = U.parse_qs(U.urlparse(auth[-1]).query)["state"][0]
    pg.goto(B + f"#access_token=TOK&expires_in=3600&state={st}&scope={U.quote(scope)}"); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); assert "access_token" not in pg.url
    first = txt("#list .item:first-child"); assert "Shop" in first and "700" in first, first; assert not forbidden, forbidden; assert "Bank" not in txt("#list") and "Mum" not in txt("#list"); shot("3_senders")
    print("calls to sort 736 emails:", len(calls)); assert len(calls) < 90
    # voice
    pg.click("#voiceBtn" if pg.is_visible("#voiceBtn") else "#earBtn"); until("SAID.some(x=>x.startsWith('Shop. 700 emails, 350 unread'))"); until("document.querySelector('#pState').innerText=='Listening'"); shot("4_listening")
    say("next", "Club"); say("bin all", "Bin all 30 emails from Club?"); shot("5_confirm")   # the 5 from the near-identical address were found and left out
    say("maybe", "Please say yes or no"); say(["yesterday", "yes"], "I wasn't sure"); say("no", "Left alone."); assert not any(m["trash"] for m in box)
    say("bin all", "Bin all 30 emails"); say("yes", "Binned 30."); assert sum(m["trash"] for m in box) == 30 and all(m["addr"] == "club@ride.nz" for m in box if m["trash"])
    say("undo", "Brought back 30 emails."); assert not any(m["trash"] for m in box)
    say("rank by name", "Ranked by name"); say("rank by number of emails", "Shop"); say("only unread", "Everything unread"); shot("6_filter")
    say("bin all", "matching your filter?"); say("no", "Left alone."); say("clear filter", "Shop. 700"); say("open", "Sale"); assert "<" not in pg.evaluate("SAID.at(-1)"); shot("7_emails")
    say("bin", "Binned."); assert sum(m["trash"] for m in box) == 1; say("undo", "Brought back 1 email."); say("next", "Shop. Sale"); assert "Preview" not in pg.evaluate("SAID.at(-1)"); say("more", "Kia ora"); assert "That's the end" in pg.evaluate("SAID.at(-1)"); say("more", "That's the end of it"); say("repeat", "Shop. Sale")
    # it stays put after reading; a tap while it talks stops it, rings the bell and listens, even on the list, without opening anything
    n, b0, at = pg.evaluate("SAID.length"), pg.evaluate("BELLS"), txt("#pTitle"); assert b0 > 0; time.sleep(2); assert pg.evaluate("SAID.length") == n and txt("#pTitle") == at
    pg.evaluate("window.SLOW=60000"); say("next", "Shop. Sale"); assert txt("#pState") == "Tap to talk"; shot("40_tap"); b0, at = pg.evaluate("BELLS"), txt("#pTitle"); pg.evaluate("()=>{window.TALK=false;window.SLOW=0}"); pg.click("#list .item >> nth=3"); until("document.querySelector('#pState').innerText=='Listening'"); assert pg.evaluate("BELLS") > b0 and txt("#pTitle") == at and pg.is_hidden("#browse"); say("back", "Shop. 700"); say("more", "Latest: Sale")
    say("blah blah", "I heard blah blah"); say("never touch", "won't be touched"); assert "Shop" not in txt("#list"); pg.click("#voiceBtn" if pg.is_visible("#voiceBtn") else "#earBtn")
    pg.evaluate("()=>{window.KEEPDAYS=JSON.parse(localStorage['androidGmailCleaner.days'])}")
    # audio mode is behind the ear, and out of the way until it is tapped
    assert pg.is_visible("#player"); pg.click("#earBtn"); until("document.querySelector('#player').hidden"); assert pg.is_hidden("#player") and pg.get_attribute("#earBtn", "aria-pressed") == "false"; shot("24_quiet")
    pg.click("#earBtn"); until("document.querySelector('#pState').innerText=='Listening'"); say("bin all", "Bin all"); assert pg.is_visible("#ask"); say("no", "Left alone"); shot("25_open"); pg.click("#earBtn"); until("document.querySelector('#player').hidden"); assert pg.is_hidden("#player")
    # a protected subject phrase takes its emails off the list, out of "bin all", and comes back when removed
    pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); pg.fill("#settings .phrIn", "Ride 7"); pg.click("#settings .phrAdd"); shot("20_phrases"); pg.click("#settings [data-close]"); until("document.querySelector('#total').innerText=='35 emails'"); assert "29" in txt("#list .item:first-child")
    pg.click("#list .item:first-child"); pg.click("#allBtn"); pg.wait_for_selector("#ask:not([hidden])"); assert "Bin all 29" in txt("#pText"); pg.click("#ask [data-cmd=yes]"); until("!document.querySelector('#undoBtn').disabled"); assert [m["subject"] for m in box if m["addr"] == "club@ride.nz" and not m["trash"]] == ["Ride 7"]; pg.click("#undoBtn"); until("document.querySelector('#undoBtn').disabled")
    pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); pg.click("#settings .phrList summary"); pg.click("#settings .phrList .line button"); pg.click("#settings .phrList .line button"); pg.click("#settings [data-close]"); pg.click("#scanBtn"); until("document.querySelector('#total').innerText=='36 emails'"); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)")
    # the grey list: "bin all" leaves flagged emails, which can still be binned one at a time
    pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); pg.fill("#settings .greyIn", "Ride 3"); pg.click("#settings .greyAdd"); shot("21_grey"); pg.click("#settings [data-close]"); until("document.querySelector('#list').innerText.includes('1 flagged')"); shot("22_flag")
    fl = lambda b, v: (pg.click(b), pg.check(f"#fpView input[value={v}]"), pg.click("#flagPick [data-close]")); assert txt("#flagBtn") == "⚑ 1 flagged: shown ▾"; pg.click("#flagBtn"); shot("34_flags"); assert txt("#fpList").split() == ["ride", "3", "1"] and pg.is_disabled("#fpList input"); pg.click("#flagPick [data-close]")
    fl("#flagBtn", "only"); until("document.querySelectorAll('#list .item').length===1"); pg.click("#flagBtn"); pg.uncheck("#fpList input"); until("document.querySelector('#list').innerText.includes('No emails have the flags')"); assert "nothing is listed" in txt("#fpNote"); pg.check("#fpList input"); shot("34_only"); pg.click("#flagPick [data-close]"); fl("#flagBtn", "hide"); until("!/flagged/.test(document.querySelector('#list').innerText)"); assert "30" not in txt("#list .item:has-text('Club') .n >> nth=0"), txt("#list"); pg.click("#list .item:has-text('Club')"); until("document.querySelector('#allBtn').textContent==='Bin all 29'"); fl("#flagBtn", "all"); until("document.querySelector('#allBtn').textContent==='Bin all 30'")
    pg.click("#list .item:has-text('Flagged')"); until("!document.querySelector('#bpWhy').hidden"); assert txt("#bpWhy") == "⚑ Flagged. The subject has ride 3, from your grey list." and pg.locator("#bpInfo mark").inner_text() == "Ride 3", txt("#bpWhy"); shot("32_why"); pg.click("#bpBack"); pg.click("#browseBtn"); until("document.querySelector('#bCount').textContent.startsWith('30 of')"); fl("#bFlags", "only"); until("document.querySelectorAll('.bRow').length===1"); fl("#bFlags", "hide"); until("document.querySelector('#bCount').textContent.startsWith('29 of')"); shot("33_hidden"); fl("#bFlags", "all"); until("document.querySelector('#bCount').textContent.startsWith('30 of')"); pg.click("#bTop [data-close]"); pg.click("#upLink"); until("document.querySelector('#list').innerText.includes('1 flagged')")
    pg.click("#list .item:has-text('flagged')"); pg.click("#allBtn"); pg.wait_for_selector("#flagAsk[open]"); assert txt("#faTitle") == "1 of these 30 emails is flagged" and txt("#faYes") == "Bin 29, keep 1" and not pg.is_checked("#faList input"); shot("36_ask"); pg.check("#faList input"); assert txt("#faYes") == "Bin 30"; pg.uncheck("#faList input"); pg.click("#faNo"); until("!document.querySelector('#allBtn').disabled"); assert not any(m["trash"] for m in box); pg.click("#allBtn"); pg.wait_for_selector("#flagAsk[open]"); pg.click("#faYes"); until("!document.querySelector('#undoBtn').disabled")
    assert [m["subject"] for m in box if m["addr"] == "club@ride.nz" and not m["trash"]] == ["Ride 3"]; pg.click("#voiceBtn" if pg.is_visible("#voiceBtn") else "#earBtn"); say("only flagged", "Everything flagged. 1 email"); say("bin all", "The only email here is flagged"); say("open", "Flagged. "); say("bin", "This email is flagged for ride 3. Bin it anyway?"); until("document.querySelector('#ask .bad').innerText==='Yes, bin it'"); say("no", "Left alone"); assert not next(m for m in box if m["subject"] == "Ride 3")["trash"]; say("bin", "Bin it anyway?"); say("yes", "Binned."); assert next(m for m in box if m["subject"] == "Ride 3")["trash"]
    say("undo", "Brought back 1 email"); say("clear filter", "Filter off"); say("undo", "Brought back 29 emails"); pg.click("#voiceBtn" if pg.is_visible("#voiceBtn") else "#earBtn"); assert not any(m["trash"] for m in box)
    pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); pg.click("#settings .greyList summary"); pg.click("#settings .greyList .line button"); pg.click("#settings .greyList .line button"); pg.click("#settings [data-close]"); until("!document.querySelector('#list').innerText.includes('flagged')")
    pg.evaluate("localStorage.removeItem('androidGmailCleaner.days')"); pg.evaluate("()=>{const k='androidGmailCleaner.days';localStorage[k]=JSON.stringify(window.KEEPDAYS)}")
    # rapid delete: one sender at a time, one-step and two-step bins, and the next sender comes up by itself
    who = lambda w: until(f"document.querySelector('#rapidWho').textContent==={json.dumps(w)} && !document.querySelector('#rapidOne').disabled"); inbin = lambda: sum(m["trash"] for m in box)
    says = lambda w: until(f"document.querySelector('#rapidFlash.on')?.textContent==={json.dumps(w)}")
    def undone(n):   # Undo is on the normal screen: leave Rapid delete, undo, and go back in at the first sender
        pg.click("#rapidEnd"); pg.click("#undoBtn"); until(f"document.querySelector('#msg').textContent.includes('Brought back {n} email')||document.querySelector('#undoBtn').offsetHeight===0"); assert inbin() == 0
        pg.evaluate("document.querySelector('#msg').hidden=true"); pg.click("#rapidBtn"); who("club@ride.nz")
    pg.click("#rapidBtn"); who("club@ride.nz"); assert pg.is_hidden("#moreBtn") and pg.is_hidden("#earBtn") and txt("#rapidNum").startswith("30 emails"); until("document.querySelectorAll('#list .item').length===25&&!document.querySelector('#list').innerText.includes('…')"); shot("41_rapid")
    # a very long address is shown whole: it wraps, and isn't cut short or pushed off the side
    assert pg.evaluate("""() => { const w = document.querySelector('#rapidWho'); w.textContent = 'a-very-long-sender-name-that-keeps-going@notifications.marketing.example-company.co.nz';
      const r = w.getBoundingClientRect(), f = document.querySelector('#rapidFrom'), ok = r.left >= 0 && r.right <= innerWidth && f.scrollWidth <= f.clientWidth && getComputedStyle(f).textOverflow !== 'ellipsis'; return ok; }"""); shot("41b_long")
    pg.evaluate("document.querySelector('#rapidWho').textContent = 'club@ride.nz'")
    pg.click("#rapidTwo"); pg.wait_for_selector("#ask:not([hidden])"); assert pg.is_hidden("#rapidPad") and inbin() == 0 and txt("#pText").startswith("Delete all 30 emails") and txt("#yesBtn") == "Yes, delete them"; shot("42_two"); pg.click("#ask [data-cmd=no]"); says("Left alone."); who("club@ride.nz")
    top = lambda: pg.evaluate("document.querySelector('#list .item').getBoundingClientRect().top"); gone = lambda: until("getComputedStyle(document.querySelector('#rapidFlash')).visibility==='hidden'")
    gone(); pg.dblclick("#rapidOne"); says("Deleting 30 emails from club@ride.nz."); who("x.club@ride.nz"); assert inbin() == 30 and "Undo" not in txt("#rapidBar"); shot("43_next"); y = top(); gone(); assert top() == y, "the page moved"; shot("43b_gone"); undone(30)
    pg.click("#rapidNext"); who("x.club@ride.nz"); assert inbin() == 0; pg.click("#rapidTwo"); pg.click("#ask [data-cmd=yes]"); says("Deleting 5 emails from x.club@ride.nz."); who("solo@one.nz"); assert inbin() == 5; undone(5)
    pg.click("#rapidNext"); who("x.club@ride.nz"); pg.click("#rapidNext"); who("solo@one.nz"); pg.click("#rapidNext"); until("document.querySelector('#rapidBar').hidden"); assert "That was the last sender" in txt("#msg") and pg.is_visible("#moreBtn") and inbin() == 0
    # Settings: every heading closed at first, one opens at a time by tap; the message time starts at 0.3 seconds and can be changed
    pg.evaluate("document.querySelector('#msg').hidden=true"); pg.click("#setBtn"); assert pg.locator("#settings .sect").count() == 10 and not pg.locator("#settings .sect[open]").count() and pg.is_hidden("#sFlash"); shot("44_heads")
    pg.click("#settings .sect > summary:text-is('Rapid delete')"); assert pg.input_value("#sFlash") == "0.3" and pg.locator("#settings .sect[open]").count() == 1; pg.wait_for_selector("#settings .sect.last"); shot("45_time")
    def lasts():   # how long "Left alone." shows, in ms
        pg.click("#rapidBtn"); who("club@ride.nz"); pg.evaluate("""() => { const f = document.querySelector('#rapidFlash'); let a = 0; window.LASTS = 0; window.WATCH && window.WATCH.disconnect(); window.WATCH = new MutationObserver(() => { const on = f.classList.contains('on'); if (on && !a) a = performance.now(); if (!on && a && !window.LASTS) window.LASTS = performance.now() - a; }); window.WATCH.observe(f, { attributes: true }); }""")
        pg.click("#rapidTwo"); pg.click("#ask [data-cmd=no]"); until("window.LASTS > 0"); pg.click("#rapidEnd"); return pg.evaluate("window.LASTS")
    pg.fill("#sFlash", "99"); pg.press("#sFlash", "Enter"); assert "Not saved" in txt("#flashText") and pg.input_value("#sFlash") == "0.3"; pg.click("#settings [data-close]"); ms = lasts(); assert 280 <= ms < 700, ms
    pg.click("#setBtn"); assert not pg.locator("#settings .sect[open]").count(); pg.click("#settings .sect > summary:text-is('Rapid delete')"); pg.fill("#sFlash", "1.5"); pg.click("#settings [data-close]"); ms = lasts(); assert 1480 <= ms < 2000, ms
    # notes: an "i" beside each setting, faint when empty and solid when filled
    pg.click("#setBtn"); assert pg.locator("#settings .noteBtn").count() == 14 and not pg.locator(".noteBtn.full").count(); pg.click("#settings .sect > summary:text-is('Rapid delete')"); nb = pg.get_by_role("button", name="Note about Delete message time"); nb.click(); assert txt("#noteFor") == "Delete message time"
    pg.fill("#noteIn", "0.3 s <b>so it's quick</b>"); shot("46_note"); pg.keyboard.press("Escape"); until("document.querySelector('.noteBtn[data-key=flash]').classList.contains('full')"); assert pg.locator(".noteBtn.full").count() == 1; pg.click("#settings .sect > summary:text-is('Audio mode')"); pg.wait_for_timeout(100); shot("47_noted")
    assert "so it's quick" in pg.evaluate("localStorage['androidGmailCleaner.v1']") and pg.evaluate("[...document.querySelectorAll('.sect[open] .noteBtn')].every(b=>b.getBoundingClientRect().right<=document.querySelector('#settings').getBoundingClientRect().right)"); nb.click(); assert pg.input_value("#noteIn") == "0.3 s <b>so it's quick</b>"; pg.fill("#noteIn", " "); pg.click("#noteBox [data-close]"); until("!document.querySelector('.noteBtn.full')"); pg.click("#settings [data-close]")
    # the message shows from the tap: a quick delete's stays for the set time, a slow one's goes as soon as it's done
    pg.evaluate("""() => { const f = window.fetch; window.fetch = async (u, o) => { if (window.SLOW && /batchModify/.test(String(u && u.url || u))) await new Promise(r => setTimeout(r, window.SLOW)); return f(u, o); }; }""")
    def showed(slow, secs):
        pg.click("#setBtn"); pg.click("#settings .sect > summary:text-is('Rapid delete')"); pg.fill("#sFlash", secs); pg.click("#settings [data-close]"); pg.click("#rapidBtn"); who("club@ride.nz")
        pg.evaluate("""slow => { window.SLOW = slow; window.WATCH.disconnect(); const f = document.querySelector('#rapidFlash'), b = document.querySelector('#rapidOne'); let tap = 0; window.T = {}; b.addEventListener('click', () => { tap = performance.now(); window.T.now = f.classList.contains('on') && f.textContent; }, { once: true });
          window.WATCH = new MutationObserver(() => { if (tap && !f.classList.contains('on') && !window.T.off) window.T.off = performance.now() - tap; }); window.WATCH.observe(f, { attributes: true }); }""", slow)
        pg.click("#rapidOne"); until("window.T.off > 0"); got = pg.evaluate("window.T"); pg.evaluate("window.SLOW = 0"); who("x.club@ride.nz"); undone(30); pg.click("#rapidEnd"); assert got["now"] == "Deleting 30 emails from club@ride.nz.", got; return got["off"]
    ms = showed(0, "1.5"); assert 1450 <= ms < 2000, ms
    ms = showed(1500, "0.3"); assert 1500 <= ms < 2600, ms
    assert pg.text_content("#rapidOne").startswith("⚡ Delete: 1 step") and pg.text_content("#rapidTwo").startswith("Delete: 2 step")
    # rapid delete keeps a flagged email
    pg.evaluate("document.querySelector('#msg').hidden=true"); pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); pg.fill("#settings .greyIn", "Ride 3"); pg.click("#settings .greyAdd"); pg.click("#settings [data-close]"); pg.click("#rapidBtn"); who("club@ride.nz"); pg.click("#rapidOne"); says("Deleting 29 emails from club@ride.nz. 1 flagged email kept."); who("x.club@ride.nz"); assert inbin() == 29; undone(29); pg.click("#rapidEnd"); until("document.querySelector('#rapidBar').hidden")
    pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); pg.click("#settings .greyList summary"); pg.click("#settings .greyList .line button"); pg.click("#settings .greyList .line button"); pg.click("#settings [data-close]"); until("!document.querySelector('#list').innerText.includes('flagged')")
    pg.evaluate("localStorage.removeItem('androidGmailCleaner.days')"); pg.evaluate("()=>{const k='androidGmailCleaner.days';localStorage[k]=JSON.stringify(window.KEEPDAYS)}")
    # the folder tree covers every folder
    for m in box[:3]: m["labels"] = ["INBOX", "Label_7"]
    for m in box[3:5]: m["labels"] = ["Label_7"]
    pg.click("#moreBtn"); pg.click("#treeBtn"); until("document.querySelectorAll('#treeBox .tRow').length>2"); T = pg.locator("#treeBox .tRow").all_inner_texts(); assert T[0].startswith("All email") and "760 emails · 100%" in T[0] and any(x.startswith("Inbox") and "758 emails" in x for x in T) and any(x.startswith("Work/Invoices") and "5 emails" in x for x in T), T; shot("44_tree"); pg.click("#treeBox button"); assert pg.locator("#treeBox .tRow").count() == 1; pg.click("#treeBox button"); pg.click("#tree [data-close]")
    for m in box[:5]: m.pop("labels")
    # sizes, progress and parking
    pg.click("#voiceBtn" if pg.is_visible("#voiceBtn") else "#earBtn"); say("rank by size", "Ranked by most megabytes. Club. 30 emails, 15 unread. About 150 megabytes, "); shot("9_size")
    today = "JSON.parse(localStorage['androidGmailCleaner.days']).days.at(-1)"; r = pg.evaluate(today); assert r["binned"] == 0 and r["kept"] == 2 and r["total"] == 36 and r["senders"] == 3, r
    say("how am I doing", "with 736 emails. You've binned 0 so far, and have 36 left"); say("current target", "Club is your current target."); say("rank by name", "Ranked by name"); say("rank by number of emails", "Current target. Club. 30")
    say("next", "Club other"); say("target", "Club other is your current target"); shot("10_target"); assert txt("#list .item:first-child").startswith("Current target\nClub other"); say("partially processed", "partly processed"); say("previous", "Club. 30")
    say("park", "Club is parked for the laptop"); shown = [x.split("\n") for x in pg.locator("#list .item").all_inner_texts()]; assert not any("club@ride.nz" in x for x in shown), shown
    say("only unread", "Everything unread. 4 emails from 2 senders"); say("clear filter", "Club other")   # a parked sender is left out of filters too
    say("hold", "Club other is on hold"); pg.click("#voiceBtn" if pg.is_visible("#voiceBtn") else "#earBtn"); pg.click("#list .item:first-child"); assert txt("#holdBtn") == "Set aside"; pg.click("#moreBtn"); shot("35_more"); pg.click("#total"); assert pg.is_hidden("#moreMenu"); pg.click("#holdBtn"); shot("11_mark"); pg.click("#mark [data-close]"); pg.click("#upLink"); until("document.querySelector('#pageName').textContent==='List by sender'"); pg.click("#moreBtn"); pg.click("#markBtn"); assert pg.is_hidden("#moreMenu"); shot("12_marked")
    with pg.expect_download() as dl: pg.evaluate("()=>{PhoneFiles.save=(n,t,y)=>{PhoneFiles.download(n,t,y);return Promise.resolve('Saved')}}"); pg.click("#markSave")
    f = pathlib.Path(dl.value.path()).read_text("utf-8-sig"); assert "Parked for laptop,Club,club@ride.nz,30,15,150," in f and '"Hold, no processing",Club other' in f and "https://mail.google.com/mail/#search/from%3Aclub%40ride.nz" in f, f
    pg.locator("#markList .btn").first.click(); pg.locator("#markList .btn").first.click(); pg.click("#marked [data-close]"); assert "club@ride.nz" in txt("#list .item:first-child"); assert not any(m["trash"] for m in box)
    # buttons only, then reload keeps the index, then the pass runs out
    pg.click("#list .item:first-child"); pg.click("#allBtn"); pg.wait_for_selector("#ask:not([hidden])"); pg.click("#ask [data-cmd=yes]"); until("!document.querySelector('#undoBtn').disabled"); pg.wait_for_timeout(1800)
    n = sum(m["trash"] for m in box); assert n == 30, n; assert pg.evaluate(today)["binned"] == 30; h = pg.evaluate("JSON.parse(localStorage['androidGmailCleaner.days'])"); assert h["starts"]["INBOX"]["total"] == 736 and [(l["who"], l["n"]) for l in h["lots"] if l["n"]] == [("Club", 30)], h
    k = len(calls); pg.reload(); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); assert len(calls) - k <= 3, calls[k:]; pg.click("#moreBtn"); pg.click("#histBtn"); assert pg.is_hidden("#moreMenu"); shot("15_history"); assert "30 binned" in txt("#hRows") and "Filter: unread" not in txt("#hRows")
    pg.fill("#hText", "Ride 29"); pg.click("#hGo"); until("document.querySelector('#hRows').innerText.includes('1 match')"); pg.click("#hRows .btn"); until("document.querySelector('#hRows').innerText.includes('Ride 29')"); shot("16_emails"); pg.check("#hRows input"); assert txt("#hRestore") == "Restore 1 email"; pg.click("#hRestore"); until("document.querySelector('#hMsg').innerText.includes('Restored 1 email')"); assert [m["subject"] for m in box if m["addr"] == "club@ride.nz" and not m["trash"]] == ["Ride 29"]
    pg.click("#hClear"); pg.fill("#hFrom", "2020-01-01"); pg.fill("#hTo", "2020-01-02"); pg.click("#hGo"); assert "Nothing matches" in txt("#hRows")
    pg.click("#hClear"); pg.check("#hRows .pick:has-text('29 binned') input"); assert txt("#hRestore") == "Restore 29 emails"; pg.click("#hRestore"); until("document.querySelector('#hMsg').innerText.includes('Restored 29 emails')"); pg.click("#history [data-close]"); assert pg.is_disabled("#undoBtn"); assert not any(m["trash"] for m in box); assert pg.evaluate(today)["binned"] == 0 and pg.evaluate("JSON.parse(localStorage['androidGmailCleaner.days']).lots.every(l=>l.n===0)")
    pg.evaluate("""()=>{const DAY=n=>{const t=new Date();t.setDate(t.getDate()+n);return GmailCore.dayKey(t)},k='androidGmailCleaner.days',d=JSON.parse(localStorage[k]);d.days=[[20,9400,120],[21,8100,1300],[22,7900,200]].map(([x,t,b])=>({day:DAY(x-24),total:t,unread:t>>1,senders:t>>4,size:t*6e4,binned:b,kept:12,box:'INBOX'})).concat(d.days.map(x=>({...x,day:DAY(-1),total:6200,unread:2900,senders:410,binned:1700,kept:12,active:1500})));d.starts={INBOX:{day:DAY(-4),total:9520,unread:4700}};d.lots=[['Trade Me',1200],['Alpine Club news',500]].map(([who,n],i)=>({at:Date.parse(DAY(-1)+'T10:1'+i),who,n}));localStorage[k]=JSON.stringify(d)}"""); pg.click("#moreBtn"); pg.click("#progBtn"); assert pg.is_hidden("#moreMenu"); pg.hover("#chart svg", position={"x": 150, "y": 60}); assert "Emails left on " + D22 + ": 7,900" in txt("#chartRead"), txt("#chartRead")
    for k in ["read", "unread", "binned", "size", "rate", "active", "senders"]: pg.select_option("#plotPick", k); assert pg.locator("#chart path").count() == (0 if k == "rate" else 1), k
    pg.select_option("#plotPick", "pareto"); assert "Your top" in txt("#chartRead") and pg.locator("#chart path").count() == 1, txt("#chartRead"); pg.hover("#chart svg", position={"x": 300, "y": 60}); assert "100% of the total" in txt("#chartRead"), txt("#chartRead"); shot("24_pareto")
    pg.select_option("#plotPick", "binned"); pg.hover("#chart svg", position={"x": 150, "y": 60}); assert "running total on " + D22 + ": 1,620" in txt("#chartRead"), txt("#chartRead"); assert "4,109" in txt("#dayRows")   # 1,712 in 25 minutes
    pg.evaluate("()=>{HTMLAnchorElement.prototype.click=function(){window.MAIL=this.href}}"); pg.click("#progMail"); pg.fill("#mailIn", "nope"); pg.click("#mailOk"); assert "doesn't look" in txt("#mailBad") and not pg.evaluate("window.MAIL||0")
    pg.fill("#mailIn", "me@example.com"); pg.click("#mailOk"); mail = U.unquote(pg.evaluate("MAIL")); assert mail.startswith("mailto:me@example.com?subject=Gmail clean-up progress") and D22Y + ": 7,900 emails, 3,950 unread" in mail, mail
    pg.evaluate("window.MAIL=''"); pg.click("#progMail"); assert pg.evaluate("MAIL").startswith("mailto:me@example.com"); shot("13_progress"); pg.evaluate("document.querySelector('#progress').scrollTo(0,900)"); shot("14_progress2"); pg.click("#progress [data-close]")
    pg.evaluate("()=>{const k='androidGmailCleaner.token',t=JSON.parse(sessionStorage[k]);window.T=sessionStorage[k];delete t.drive;sessionStorage[k]=JSON.stringify(t)}"); pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); n = len(auth); pg.click("#syncText .link"); pg.wait_for_url("https://accounts.google.com/**"); assert len(auth) == n + 1 and "drive.appdata" in auth[-1]
    st = U.parse_qs(U.urlparse(auth[-1]).query)["state"][0]; pg.goto(B + f"#access_token=TOK&expires_in=3600&state={st}&scope={U.quote(scope)}"); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)")
    # a second device: gets the lists before reading anything, restores what the first one binned, and both agree
    drive["on"] = False; pg.wait_for_timeout(300); drive["file"] = None; pg.evaluate("localStorage.removeItem('androidGmailCleaner.days')"); drive["on"] = True; pg.reload();   # clear both copies, or Drive's puts the history back until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)")
    pg.click("#list .item:has-text('club@ride.nz') >> nth=0"); pg.click("#allBtn"); pg.click("#ask [data-cmd=yes]"); until("!document.querySelector('#undoBtn').disabled"); binned = [m for m in box if m["trash"]]; assert binned
    w = drive["writes"]; t0 = time.time()
    while drive["writes"] == w and time.time() < t0 + 15: pg.wait_for_timeout(100)
    doc = json.loads(drive["file"]); assert doc["skip"]["bnz.co.nz"]["on"] and "news@shop.nz" in doc["skip"] and "Sale" not in drive["file"], drive["file"][:400]
    first, c2 = pg, b.new_context(viewport={"width": 1200, "height": 800}, service_workers="block"); c2.add_init_script(SPEECH); c2.route("https://gmail.googleapis.com/**", gmail); c2.route("https://www.googleapis.com/**", gdrive)
    c2.route("https://accounts.google.com/**", lambda r: (auth.append(r.request.url), r.fulfill(status=200, body="google"))[1])
    pg = c2.new_page(); pg.on("pageerror", lambda e: errs.append(str(e))); pg.goto(B); pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); pg.fill("#sId", "123-abc.apps.googleusercontent.com"); pg.click("#settings [data-close]"); pg.click("#signIn"); pg.wait_for_url("https://accounts.google.com/**")
    st = U.parse_qs(U.urlparse(auth[-1]).query)["state"][0]; pg.goto(B + f"#access_token=TOK&expires_in=3600&state={st}&scope={U.quote(scope)}"); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); assert not forbidden and "Shop" not in txt("#list"), forbidden
    pg.click("#moreBtn"); pg.click("#histBtn"); assert pg.is_hidden("#moreMenu"); assert f"{len(binned)} binned" in txt("#hRows"), txt("#hRows"); pg.check("#hRows .pick:has-text('binned') input"); pg.click("#hRestore"); until("document.querySelector('#hMsg').innerText.startsWith('Restored')"); assert not any(m["trash"] for m in box); assert f"{len(binned)} restored" in txt("#hRows"); pg.click("#history [data-close]"); assert "club@ride.nz" in txt("#list"); shot("17_laptop")
    w = drive["writes"]; t0 = time.time()
    while drive["writes"] == w and time.time() < t0 + 15: pg.wait_for_timeout(100)
    pg = first; pg.reload(); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); until("document.querySelector('#undoBtn').disabled"); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); assert sum(int(x.split("\n")[-2]) for x in pg.locator("#list .item").all_inner_texts()) >= len(binned)
    pg.click("#moreBtn"); pg.click("#progBtn"); assert pg.is_hidden("#moreMenu"); assert "Binned0" in txt("#tiles").replace("\n", ""), txt("#tiles"); pg.click("#progress [data-close]"); pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); assert "with 1 other device" in txt("#syncText"), txt("#syncText"); shot("18_sync"); pg.click("#settings [data-close]")
    drive["on"] = False; pg.reload(); until("document.querySelector('#syncLine').innerText.includes('Drive API')"); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); shot("19_driveoff"); drive["on"] = True; pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); shot("23_link"); pg.click("#syncText .link"); until("document.querySelector('#syncText').innerText.startsWith('Synced')"); pg.click("#settings [data-close]"); until("document.querySelector('#syncLine').hidden")
    pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); pg.click("#syncDel"); pg.click("#syncDel"); until("document.querySelector('#syncText').innerText.startsWith('Deleted')"); assert drive["file"] is None; pg.click("#settings [data-close]")
    expired[0] = True; pg.click("#scanBtn"); pg.wait_for_selector("#start:not([hidden])"); assert "run out" in txt("#startNote")
    # opening the app signs in without a tap, once; if Google needs you, the button is there and it doesn't go round again
    n = len(auth); pg.goto(B + "?open"); pg.wait_for_url("https://accounts.google.com/**"); q = U.parse_qs(U.urlparse(auth[-1]).query)
    assert len(auth) == n + 1 and q["prompt"] == ["none"] and q["login_hint"] == ["me@gmail.com"], auth[-1]
    pg.goto(B + f"#error=interaction_required&state={q['state'][0]}"); assert "sign in yourself" in txt("#startNote") and pg.is_enabled("#signIn"); shot("26_needs_you")
    pg.reload(); pg.wait_for_timeout(500); assert pg.url.startswith(B) and len(auth) == n + 1
    pg.evaluate("sessionStorage.clear()"); pg.reload(); pg.wait_for_url("https://accounts.google.com/**"); st = U.parse_qs(U.urlparse(auth[-1]).query)["state"][0]; expired[0] = False
    pg.goto(B + f"#access_token=TOK&expires_in=3600&state={st}&scope={U.quote(scope)}"); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); assert pg.evaluate("sessionStorage['androidGmailCleaner.autoTried']===undefined")
    n = len(auth); pg.click("#setBtn"); pg.evaluate("document.querySelectorAll('#settings .sect').forEach(d=>d.open=true)"); pg.click("#forget"); pg.wait_for_selector("#start:not([hidden])"); pg.reload(); pg.wait_for_timeout(500); assert len(auth) == n and pg.url.startswith(B)   # signed out stays signed out
    # practice mode makes no connections
    pg.wait_for_timeout(200); k = len(calls); pg.click("#tryDemo"); until("document.querySelector('#list').innerText.includes('Trade Me')"); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); shot("8_practice"); assert len(calls) == k
    assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not pg.evaluate("window.HACKED||window.OVERLAP||0"); assert not errs, errs; assert all(x.startswith("https://accounts.google.com/") for x in outside), outside; assert not forbidden
    b.close()
print("browser tests pass")
