"""Runs the page in Chrome against a pretend Gmail (nothing real is contacted).
   python3 android_gmail_cleaner/tests/test_browser.py [screenshot folder]"""
import time, http.server, json, pathlib, re, sys, threading, functools, urllib.parse as U
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]; shots = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
B = f"http://127.0.0.1:{srv.server_port}/android_gmail_cleaner/"
box = []
def add(name, addr, n, subj, **k):
    for i in range(n): box.append(dict(id=f"m{len(box):04x}", name=name, addr=addr, subject=f"{subj} {i}", unread=i % 2 == 0, trash=False, **k))
add("Shop", "news@shop.nz", 700, "Sale <img src=x onerror=window.HACKED=1>"); add("Club", "club@ride.nz", 30, "Ride"); add("Club other", "x.club@ride.nz", 5, "Other")
add("My Bank", "alerts@mail.bnz.co.nz", 20, "Statement"); add("Mum", "mum@x.nz", 4, "Hello"); add("Solo", "solo@one.nz", 1, "One")
calls = []; expired = [False]; forbidden = []
def gmail(route):
    r = route.request; u = U.urlparse(r.url); q = U.parse_qs(u.query); path = u.path.split("/users/me/")[1]; cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "*"}
    if r.method == "OPTIONS": return route.fulfill(status=200, headers=cors)
    calls.append((r.method, path, q.get("q", [""])[0]))
    def out(j, s=200): route.fulfill(status=s, headers={**cors, "content-type": "application/json"}, body=json.dumps(j))
    if expired[0] or r.headers.get("authorization") != "Bearer TOK": return out({}, 401)
    if path == "profile": return out({"emailAddress": "Me@gmail.com"})
    if path == "messages":
        def ok(m):
            if m["trash"]: return False
            for t in q["q"][0].split():
                if t.startswith("-from:") and (m["addr"] == t[6:] or m["addr"].split("@")[1].endswith(t[6:])): return False
                if t.startswith("from:") and not re.search(r"(^|[.@])" + re.escape(t[5:]) + "$", m["addr"]): return False   # like Gmail: also catches x.club@ for club@
                if t == "is:unread" and not m["unread"]: return False
            return True
        L = [m["id"] for m in box if ok(m)]; s = int(q.get("pageToken", ["0"])[0]); o = {"messages": [{"id": i} for i in L[s:s + 500]]}
        if len(L) > s + 500: o["nextPageToken"] = str(s + 500)
        return out(o)
    if path == "messages/batchModify":
        b = json.loads(r.post_data); assert set(b) <= {"ids", "addLabelIds", "removeLabelIds"} and (b.get("addLabelIds") or b.get("removeLabelIds")) == ["TRASH"] and len(b["ids"]) <= 1000
        for m in box:
            if m["id"] in b["ids"]: m["trash"] = "addLabelIds" in b
        return route.fulfill(status=204, headers=cors)
    if path.startswith("messages/") and r.method == "GET" and q["format"] == ["metadata"]:
        m = next(x for x in box if x["id"] == path[9:]); 
        if "bnz" in m["addr"] or "mum" in m["addr"]: forbidden.append(m["addr"])
        return out({"id": m["id"], "snippet": "Preview of " + m["name"], "internalDate": "1766000000000", "payload": {"headers": [{"name": "From", "value": f'"{m["name"]}" <{m["addr"]}>'}, {"name": "Subject", "value": m["subject"]}]}})
    raise AssertionError("unexpected call " + r.method + " " + path)
SPEECH = """window.SAID=[];window.HEAR=[];
 Object.defineProperty(window,'speechSynthesis',{value:{speaking:false,pending:false,getVoices:()=>[],cancel(){},speak(u){window.TALK=true;SAID.push(u.text);setTimeout(()=>{window.TALK=false;u.onend&&u.onend()},40)}}});
 window.SpeechSynthesisUtterance=function(t){this.text=t};
 window.SpeechRecognition=window.webkitSpeechRecognition=function(){this.start=()=>{if(window.TALK)window.OVERLAP=1;const go=()=>{if(this.dead)return;if(HEAR.length){const w=HEAR.shift();const a=(Array.isArray(w)?w:[w]).map(x=>({transcript:x}));this.onresult&&this.onresult({results:[a]});this.onend&&this.onend()}else setTimeout(go,30)};setTimeout(go,30)};this.abort=()=>{this.dead=true}};"""
with sync_playwright() as p:
    b = p.chromium.launch(executable_path="/usr/bin/google-chrome", args=["--no-sandbox"]); c = b.new_context(viewport={"width": 390, "height": 760}, service_workers="block"); c.add_init_script(SPEECH)
    outside = []; c.on("request", lambda r: None if r.url.startswith((B.rsplit("/", 2)[0], "https://gmail.googleapis.com/", "data:")) else outside.append(r.url))
    c.route("https://gmail.googleapis.com/**", gmail)
    auth = []; c.route("https://accounts.google.com/**", lambda r: (auth.append(r.request.url), r.fulfill(status=200, body="google"))[1])
    pg = c.new_page(); errs = []; pg.on("pageerror", lambda e: errs.append(str(e))); pg.on("console", lambda m: errs.append(m.text) if m.type == "error" and "401" not in m.text else None)
    txt = lambda s: pg.inner_text(s)
    def shot(n): shots and pg.screenshot(path=str(shots / (n + ".png")))
    def until(js, ms=30000):   # polled from here, as the page's own policy blocks Playwright's in-page waiting
        t = time.time() + ms / 1000
        while not pg.evaluate(js):
            if time.time() > t: raise AssertionError("never true: " + js + " / " + str(errs) + str(pg.evaluate("[SAID, document.querySelector('#msg').innerText, document.querySelector('#pText').innerText]")))
            pg.wait_for_timeout(40)
    def say(w, want):
        n = pg.evaluate("SAID.length"); pg.evaluate("w=>HEAR.push(w)", w)
        try: until(f"SAID.slice({n}).some(x=>x.includes({json.dumps(want)}))")
        except Exception: raise AssertionError(f"said {w!r}, wanted {want!r}, got {pg.evaluate('SAID.slice(-3)')} state {txt('#pState')} {txt('#pTitle')} heard-left {pg.evaluate('HEAR.length')} errs {errs} msg {txt('#msg')} last {calls[-6:]}")
    # start: no client ID, so no sign-in
    pg.goto(B); assert pg.is_disabled("#signIn"); shot("1_start")
    pg.fill("#start .skipIn", "bnz.co.nz"); pg.click("#start .skipAdd"); pg.fill("#start .skipIn", "mum@x.nz"); pg.click("#start .skipAdd")
    pg.click("#setBtn"); shot("2_settings"); pg.fill("#sId", "123-abc.apps.googleusercontent.com"); pg.click("#settings [data-close]"); pg.click("#signIn"); pg.wait_for_url("https://accounts.google.com/**")
    a = U.parse_qs(U.urlparse(auth[0]).query); assert a["response_type"] == ["token"] and a["redirect_uri"] == [B]
    scope = a["scope"][0]
    # a forged return is refused; a real one works and leaves no pass in the address
    pg.goto(B + "#access_token=EVIL&state=nope&scope=" + scope); assert "didn't match" in txt("#startNote") and not calls
    pg.click("#signIn"); pg.wait_for_url("https://accounts.google.com/**"); st = U.parse_qs(U.urlparse(auth[-1]).query)["state"][0]
    pg.goto(B + f"#access_token=TOK&expires_in=3600&state={st}&scope={U.quote(scope)}"); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); assert "access_token" not in pg.url
    first = txt("#list .item:first-child"); assert "Shop" in first and "700" in first, first; assert not forbidden, forbidden; assert "Bank" not in txt("#list") and "Mum" not in txt("#list"); shot("3_senders")
    print("calls to sort 736 emails:", len(calls)); assert len(calls) < 40
    # voice
    pg.click("#voiceBtn"); until("SAID.some(x=>x.startsWith('Shop. 700 emails, 350 unread'))"); until("document.querySelector('#pState').innerText=='Listening'"); shot("4_listening")
    say("next", "Club"); say("bin all", "Bin all 30 emails from Club?"); shot("5_confirm")   # the 5 from the near-identical address were found and left out
    say("maybe", "Please say yes or no"); say(["yesterday", "yes"], "I wasn't sure"); say("no", "Left alone."); assert not any(m["trash"] for m in box)
    say("bin all", "Bin all 30 emails"); say("yes", "Binned 30."); assert sum(m["trash"] for m in box) == 30 and all(m["addr"] == "club@ride.nz" for m in box if m["trash"])
    say("undo", "Brought back 30 emails."); assert not any(m["trash"] for m in box)
    say("rank by name", "Ranked by name"); say("rank by number of emails", "Shop"); say("only unread", "Everything unread"); shot("6_filter")
    say("bin all", "matching your filter?"); say("no", "Left alone."); say("clear filter", "Shop. 700"); say("open", "Sale"); assert "<" not in pg.evaluate("SAID.at(-1)"); shot("7_emails")
    say("bin", "Binned."); assert sum(m["trash"] for m in box) == 1; say("undo", "Brought back 1 email."); say("next", "Preview of Shop"); say("back", "Shop. 700")
    say("blah blah", "I heard blah blah"); say("never touch", "won't be touched"); assert "Shop" not in txt("#list"); pg.click("#voiceBtn")
    # buttons only, then reload keeps the index, then the pass runs out
    pg.click("#list .item:first-child"); pg.click("#allBtn"); pg.wait_for_selector("#ask:not([hidden])"); pg.click("#ask [data-cmd=yes]"); until("!document.querySelector('#undoBtn').disabled"); pg.wait_for_timeout(1800)
    n = sum(m["trash"] for m in box); assert n == 30, n
    k = len(calls); pg.reload(); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); assert len(calls) - k <= 3, calls[k:]; pg.click("#undoBtn"); until("document.querySelector('#undoBtn').disabled"); assert not any(m["trash"] for m in box)
    expired[0] = True; pg.click("#scanBtn"); pg.wait_for_selector("#start:not([hidden])"); assert "run out" in txt("#startNote")
    # practice mode makes no connections
    pg.wait_for_timeout(200); k = len(calls); pg.click("#tryDemo"); until("document.querySelector('#list').innerText.includes('Trade Me')"); until("document.querySelector('#scanText').innerText.match(/^[0-9]+ sender/)"); shot("8_practice"); assert len(calls) == k
    assert pg.evaluate("document.documentElement.scrollWidth<=innerWidth")
    assert not pg.evaluate("window.HACKED||window.OVERLAP||0"); assert not errs, errs; assert all(x.startswith("https://accounts.google.com/") for x in outside), outside; assert not forbidden
    b.close()
print("browser tests pass")
