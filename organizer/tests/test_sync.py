"""Two devices, a phone and a laptop, kept in step through a pretend Google (nothing real is contacted).
   python3 organizer/tests/test_sync.py [screenshot folder]"""
import functools, http.server, json, pathlib, sys, threading, urllib.parse as U
from playwright.sync_api import expect, sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]; shots = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
B = f"http://127.0.0.1:{srv.server_port}/organizer/"; ID = "123-abc.apps.googleusercontent.com"
g = {"file": None, "email": "me@example.com", "mode": "ok", "writes": 0, "asks": []}
def accounts(r):
    q = {k: v[0] for k, v in U.parse_qs(U.urlparse(r.request.url).query).items()}; g["asks"].append(q)
    assert q["scope"] == "https://www.googleapis.com/auth/drive.appdata" and q["redirect_uri"] == B and q["client_id"] == ID
    a = {"error": "login_required"} if g["mode"] == "ask" and q.get("prompt") == "none" else {"access_token": "TOK", "expires_in": "3600", "scope": q["scope"]}
    r.fulfill(status=302, headers={"location": B + "#" + U.urlencode({**a, "state": "wrong" if g["mode"] == "forged" else q["state"]})})
def drive(r):
    q = r.request; path = U.urlparse(q.url).path; cors = {"access-control-allow-origin": "*", "access-control-allow-headers": "*", "access-control-allow-methods": "*"}
    out = lambda b, s=200: r.fulfill(status=s, headers={**cors, "content-type": "application/json"}, body=b if isinstance(b, str) else json.dumps(b))
    if q.method == "OPTIONS": return r.fulfill(status=200, headers=cors)
    if g["mode"] == "expired" or q.headers.get("authorization") != "Bearer TOK": return out({}, 401)
    if g["mode"] == "down": return out({}, 500)
    if path == "/drive/v3/about": return out({"user": {"emailAddress": g["email"]}})
    if path == "/drive/v3/files" and q.method == "GET": return out({"files": [] if g["file"] is None else [{"id": "F1"}]})
    if path == "/drive/v3/files": assert json.loads(q.post_data) == {"name": "organizer_sync.json", "parents": ["appDataFolder"]}; g["file"] = ""; return out({"id": "F1"})
    if path == "/drive/v3/files/F1": return out(g["file"])
    if path == "/upload/drive/v3/files/F1": g["file"] = q.post_data; g["writes"] += 1; return out({"id": "F1"})
    raise AssertionError(q.method + " " + q.url)
with sync_playwright() as p:
    b = p.chromium.launch(); errors = []
    def device(w, h):
        c = b.new_context(viewport={"width": w, "height": h}, device_scale_factor=2, timezone_id="Pacific/Auckland", locale="en-NZ"); c.set_default_timeout(5000)
        c.route("https://accounts.google.com/**", accounts); c.route("https://www.googleapis.com/**", drive); pg = c.new_page(); pg.on("pageerror", lambda e: errors.append(str(e))); pg.goto(B); return pg
    words = lambda pg, sel="#dumpList": [t.split("\n")[0] for t in pg.locator(sel + " .words").all_inner_texts()]
    says = lambda pg, t: expect(pg.locator("#syncText")).to_contain_text(t)
    ok = lambda pg: says(pg, "Synced at")
    def sync(pg): pg.click("#syncGo"); ok(pg)
    def add(pg, t): pg.fill("#box", t); pg.click("#addBtn")
    def stored(): return json.loads(g["file"])
    phone, laptop = device(390, 844), device(1200, 800)
    # A list saved by the version before sync, in its own order; the Gmail cleaner's ID is offered on the phone
    phone.evaluate("""id => { localStorage.setItem('organizer.jobs.v1', JSON.stringify([['z','Wash the car'],['a','Water the plants'],['m','Fix the gate']].map(([id, text]) => ({ id, text, kind: '', by: '', slot: null, done: 0, gone: false, made: 1, mod: 1 }))));
      localStorage.setItem('androidGmailCleaner.v1', JSON.stringify({ clientId: id })); }""", ID); phone.reload()
    assert words(phone) == ["Wash the car", "Water the plants", "Fix the gate"] and phone.inner_text("#syncText") == "This list is only on this device."
    phone.click("#syncGo"); assert phone.input_value("#sId") == ID and phone.inner_text("#sAddress") == B
    if shots: shots.mkdir(parents=True, exist_ok=True); phone.screenshot(path=str(shots / "7_sync_setup.png"))
    phone.click("#sGo"); ok(phone); assert "access_token" not in phone.url and len(stored()["jobs"]) == 3
    if shots: phone.screenshot(path=str(shots / "8_synced.png"))
    # The laptop already has a job; signing in brings the two together
    add(laptop, "Laptop job"); laptop.click("#syncGo"); laptop.fill("#sId", "nonsense"); laptop.click("#sGo"); assert "isn't a client ID" in laptop.inner_text("#sNote")
    laptop.fill("#sId", ID); laptop.click("#sGo"); ok(laptop); assert sorted(words(laptop)) == sorted(["Wash the car", "Water the plants", "Fix the gate", "Laptop job"])
    sync(phone); assert words(phone) == words(laptop)
    n = g["writes"]; sync(phone); sync(laptop); assert g["writes"] == n   # nothing new, nothing written
    # Undo after another device's job has arrived keeps that job
    add(laptop, "New from laptop"); sync(laptop)
    phone.locator("#dumpList .words", has_text="Fix the gate").click(); phone.click("#jDelete"); sync(phone); assert "New from laptop" in words(phone) and "Fix the gate" not in words(phone)
    phone.click("#undo"); assert {"New from laptop", "Fix the gate"} <= set(words(phone)); sync(phone); sync(laptop); assert "Fix the gate" in words(laptop)
    # A deletion sticks, though the laptop still had the job; order and sorting carry across; changes send themselves
    phone.locator("#dumpList .words", has_text="Fix the gate").click(); phone.click("#jDelete"); sync(phone); sync(laptop); sync(phone); assert "Fix the gate" not in words(laptop) + words(phone)
    laptop.locator("#dumpList .grip").nth(0).press("ArrowDown"); n = g["writes"]; laptop.wait_for_timeout(3200); assert g["writes"] == n + 1
    sync(phone); assert words(phone) == words(laptop)
    phone.locator("#dumpList .words", has_text="Wash the car").click(); phone.get_by_label("Must be done").check(); phone.click("#jPush"); phone.locator("#jSlots").get_by_text("Later", exact=True).click(); phone.click("#jClose"); sync(phone); sync(laptop)
    laptop.click("nav [data-sched=list]"); assert "Must be done" in laptop.locator("#planList li", has_text="Wash the car").inner_text(); laptop.click("nav [data-view=dump]")
    # Google down, a damaged copy, or a newer version: said plainly, nothing lost or overwritten
    keep = words(phone); good = g["file"]; g["mode"] = "down"; phone.click("#syncGo"); says(phone, "error 500"); g["mode"] = "ok"
    for bad in ["{cut off", '{"app":"organizer","v":2,"jobs":[]}', '{"hello":1}']:
        g["file"] = bad; phone.click("#syncGo"); says(phone, "newer version" if '"v":2' in bad else "couldn't be read"); assert g["file"] == bad and words(phone) == keep
    g["file"] = good; sync(phone)
    # Pass run out: change is kept, signing in sends it. Reopening signs in by itself, once; if Google needs you, it asks
    g["mode"] = "expired"; add(phone, "While signed out"); phone.click("#syncGo"); phone.get_by_role("button", name="Sign in to sync").wait_for(); g["mode"] = "ok"
    phone.click("#syncGo"); ok(phone); assert g["asks"][-1]["login_hint"] == "me@example.com" and "While signed out" in g["file"]
    phone.evaluate("sessionStorage.clear()"); phone.reload(); ok(phone); assert g["asks"][-1]["prompt"] == "none"
    g["mode"] = "ask"; phone.evaluate("sessionStorage.clear()"); n = len(g["asks"]); phone.reload(); phone.get_by_role("button", name="Sign in to sync").wait_for(); phone.reload(); phone.get_by_role("button", name="Sign in to sync").wait_for(); assert len(g["asks"]) == n + 1
    # An answer that doesn't match a sign-in started here is refused
    g["mode"] = "forged"; phone.click("#syncGo"); says(phone, "didn't match"); g["mode"] = "ok"
    # Another Google account: nothing is mixed until you say so
    g["email"] = "other@example.com"; before = g["file"]; add(phone, "Private one"); phone.click("#syncGo"); phone.get_by_role("button", name="Use other@example.com instead").wait_for(); assert g["file"] == before
    phone.click("#syncOther"); ok(phone); assert "Private one" in g["file"]
    # Turned off: no more contact
    phone.click("#setBtn"); phone.click("#sOff"); n = g["writes"]; add(phone, "Stays here"); phone.wait_for_timeout(3000); assert g["writes"] == n and "only on this device" in phone.inner_text("#syncText")
    assert not errors, errors
    b.close()
print("sync: all passed")
