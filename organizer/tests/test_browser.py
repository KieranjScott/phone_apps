"""Runs the page in Chrome at phone size, with made-up jobs and the clock set to Saturday 26 Dec 2026, 3:30 pm.
   python3 organizer/tests/test_browser.py [screenshot folder]"""
import functools, http.server, pathlib, sys, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]; shots = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
with sync_playwright() as p:
    b = p.chromium.launch(); cx = b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True, timezone_id="Pacific/Auckland", locale="en-NZ")
    pg = cx.new_page(); pg.set_default_timeout(4000); errors = []; outside = []
    pg.on("pageerror", lambda e: errors.append(str(e))); pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
    pg.on("request", lambda r: outside.append(r.url) if "127.0.0.1" not in r.url else None)
    pg.clock.install(time="2026-12-26T15:30:00+13:00"); pg.goto(f"http://127.0.0.1:{srv.server_port}/organizer/")
    # A pretend speech recognizer: the test decides what it hears (no microphone or Google is used)
    cx.add_init_script("""window.SpeechRecognition = class { start() { window.mic = this; window.starts = (window.starts || 0) + 1; } abort() { window.mic = null; } };
      window.hear = (...parts) => mic.onresult({ results: parts.map(t => [{ transcript: t }]) }); window.endRound = err => { if (err) mic.onerror({ error: err }); mic.onend(); };""")
    pg.reload()
    def shot(n):
        if shots: shots.mkdir(parents=True, exist_ok=True); pg.screenshot(path=str(shots / (n + ".png")))
    words = lambda sel: [t.split("\n")[0] for t in pg.locator(sel + " .words").all_inner_texts()]
    def size(name): pg.click("#setBtn"); pg.get_by_label(name + " view").check(); pg.click("#sClose")
    def push(text, slot, kind=None):
        pg.locator("main section:visible .words", has_text=text).click()
        if kind: pg.get_by_label(kind).check()
        pg.click("#jPush"); pg.locator("#jSlots").get_by_text(slot, exact=True).click()
        assert pg.locator("#jSlots").is_hidden() and pg.inner_text("#jPushText") == "Pencil it in: " + slot; pg.click("#jClose")
    # A new job takes half an hour, unless Settings says otherwise; the rest of these tests start from no duration
    mins = lambda: [j["mins"] for j in pg.evaluate("JSON.parse(localStorage['organizer.jobs.v1'])")]
    def usual(m): pg.click("#setBtn"); pg.select_option("#setMins", m); pg.click("#sClose")
    pg.fill("#box", "One"); pg.click("#addBtn"); usual("60"); pg.fill("#box", "Two"); pg.click("#addBtn"); pg.reload(); pg.fill("#box", "Three"); pg.click("#addBtn"); assert mins() == [30, 60, 60], mins()
    pg.click("#setBtn"); assert pg.input_value("#setMins") == "60"; shot("37_settings"); pg.click("#sClose"); pg.evaluate("localStorage.clear()"); pg.reload(); usual("0")
    # Installs as its own app, apart from Phone Apps
    cdp = cx.new_cdp_session(pg); m = cdp.send("Page.getAppManifest"); bad = cdp.send("Page.getInstallabilityErrors")["installabilityErrors"]
    assert m["url"].endswith("/organizer/manifest.json") and not m["errors"] and not [e for e in bad if e["errorId"] != "in-incognito"], (m, bad)
    # What's typed survives the page being closed; then one job per line
    pg.fill("#box", "half typed"); pg.reload(); assert pg.input_value("#box") == "half typed"; assert pg.inner_text("#addBtn") == "Add to list"; pg.fill("#box", " "); assert pg.inner_text("#addBtn") == "New activity"; pg.click("#addBtn"); assert pg.locator("#dumpList li").count() == 0
    pg.fill("#box", "half typed"); pg.click("nav [data-sched=list]"); assert pg.inner_text("#addBtn") == "New activity"; pg.click("#addBtn"); assert pg.inner_text("#addBtn") == "Add to list" and pg.locator("#dumpList li").count() == 0
    pg.fill("#box", "Water the plants\nWash the car\n\nReturn library books by 7 tonight\n<img src=x onerror=alert(1)>\nFix the gate\nSort the shed"); pg.click("#addBtn")
    assert words("#dumpList") == ["Water the plants", "Wash the car", "Return library books by 7 tonight", "<img src=x onerror=alert(1)>", "Fix the gate", "Sort the shed"] and pg.input_value("#box") == ""
    # Drag the first job below the second, and it's remembered
    g = pg.locator("#dumpList .grip"); a = g.nth(0).bounding_box(); c = g.nth(1).bounding_box()
    pg.mouse.move(a["x"] + 20, a["y"] + 20); pg.mouse.down(); pg.mouse.move(c["x"] + 20, c["y"] + 44, steps=8); pg.mouse.up()
    pg.reload(); assert words("#dumpList")[:2] == ["Wash the car", "Water the plants"]
    g.nth(0).press("ArrowDown"); assert words("#dumpList")[:2] == ["Water the plants", "Wash the car"]
    # Delete and undo
    pg.locator("#dumpList .words", has_text="onerror").click(); pg.click("#jDelete"); assert len(words("#dumpList")) == 5
    pg.click("#undo"); assert len(words("#dumpList")) == 6
    pg.locator("#dumpList .words", has_text="onerror").click(); pg.click("#jDelete"); shot("1_dump")
    # Plan: the time that was said is offered; must goes above nice
    pg.click("nav [data-sched=list]")
    push("Wash the car", "Tonight", "Nice to get done"); push("Water the plants", "Tomorrow morning")
    pg.locator("#planList .words", has_text="library").click(); assert "due by today, 7:00 pm" in pg.inner_text("#jHint")
    pg.click("#jHint"); assert pg.input_value("#jBy") == "2026-12-26T19:00"; pg.get_by_label("Must be done").check(); shot("2_job"); pg.click("#jClose")
    assert pg.locator("#planList h2").all_inner_texts() == ["Tonight", "Tomorrow morning", "Not sorted yet"]
    assert words("#planList")[:2] == ["Return library books by 7 tonight", "Wash the car"]; pg.locator("#undo").wait_for(state="hidden"); shot("3_plan")
    pg.emulate_media(color_scheme="dark"); shot("4_plan_dark"); pg.emulate_media(color_scheme="light")
    # Rewording is kept when a rough time is tapped straight after
    pg.locator("#planList .words", has_text="Fix the gate").click(); pg.click("#jEdit"); pg.fill("#jText", "Fix the front gate"); pg.click("#jPush"); pg.locator("#jSlots").get_by_text("Later", exact=True).click(); assert pg.inner_text("#jobTitle") == "Fix the front gate"; pg.click("#jClose")
    assert "Fix the front gate" in words("#planList")
    # Two hours before, the must is flagged; next day, everything from tonight has slipped and only the nice one is moved
    pg.clock.fast_forward(2 * 3600 * 1000); assert pg.locator("#planList .meta.warn").all_inner_texts() == ["Coming up soon"]
    pg.clock.fast_forward(15 * 3600 * 1000); assert pg.locator("#planList h2").all_inner_texts()[:2] == ["From earlier", "This morning"]
    assert pg.locator("#planList .meta.warn").all_inner_texts() == ["Time has passed"]; shot("5_next_day")
    pg.get_by_role("button", name="Move the ones that aren't a must to This morning").click()
    assert pg.locator("#planList ul").nth(0).locator("li").count() == 1 and pg.locator("#planList ul").nth(1).locator("li").count() == 2
    # On a short screen, opening the chevron scrolls to show every choice; choosing one goes back to where it was
    pg.set_viewport_size({"width": 390, "height": 560}); pg.locator("#planList .words", has_text="Sort the shed").click()
    pg.evaluate("job.scrollTop = 10"); top = pg.evaluate("job.scrollTop"); assert top == 10
    pg.evaluate("jPush.click()"); seen = pg.evaluate("[job.scrollTop, jSlots.getBoundingClientRect().bottom <= job.getBoundingClientRect().bottom, jPush.getBoundingClientRect().top >= jHead.getBoundingClientRect().bottom, Math.abs(jHead.getBoundingClientRect().top - job.getBoundingClientRect().top) < 5]")
    assert seen[0] > top and seen[1:] == [True] * 3 and pg.inner_text("#jobTitle") == "Sort the shed", seen; shot("10_chevron_short")
    pg.locator("#jCloseTop").click(trial=True); assert pg.evaluate("job.scrollTop") == seen[0]   # Close at the top is in reach without scrolling
    pg.locator("#jSlots").get_by_text("Tonight", exact=True).click(); assert pg.evaluate("job.scrollTop") == top and pg.locator("#jSlots").is_hidden()
    pg.click("#jPush"); pg.locator("#jSlots").get_by_text("No time", exact=True).click(); assert pg.inner_text("#jPushText") == "Pencil it in…"; pg.click("#jClose")
    pg.set_viewport_size({"width": 390, "height": 844}); pg.locator("#planList .words", has_text="Sort the shed").click(); shot("11_chevron_closed"); pg.click("#jPush"); shot("12_chevron_open"); pg.click("#jCloseTop"); assert not pg.evaluate("job.open"); pg.locator("#planList .words", has_text="Sort the shed").click(); assert pg.locator("#jSlots").is_hidden(); pg.click("#jPush")
    pg.emulate_media(color_scheme="dark"); shot("13_chevron_dark"); pg.emulate_media(color_scheme="light"); pg.click("#jClose")
    # ASAP goes to the top
    push("Water the plants", "ASAP"); assert pg.locator("#planList h2").all_inner_texts()[0] == "ASAP" and words("#planList")[0] == "Water the plants"; shot("9_immediately")
    # Compact: every job on one line, even a long one, with the warning cut to a word; remembered; and back again
    pg.locator("#planList .words", has_text="Sort the shed").click(); pg.click("#jEdit"); pg.fill("#jText", "Sort the shed " + "and everything in it " * 6); pg.click("#jCloseTop")
    tall = pg.evaluate("planList.offsetHeight"); shot("14_standard"); size("Compact"); pg.reload(); pg.click("#setBtn"); assert pg.get_by_label("Compact view").is_checked(); pg.click("#sClose")
    assert set(pg.evaluate("[...document.querySelectorAll('#planList li')].map(x => x.offsetHeight <= 36)")) == {True} and pg.evaluate("planList.offsetHeight") < tall * 0.7
    assert pg.locator("#planList .tag:visible").all_inner_texts() == ["Passed"] and not pg.locator("#planList .meta:visible").count() and pg.evaluate("document.documentElement.scrollWidth <= innerWidth"); shot("15_compact")
    pg.locator("#planList .words", has_text="Sort the shed").click(); pg.click("#jEdit"); pg.fill("#jText", "Sort the shed"); pg.click("#jCloseTop"); size("Standard"); assert pg.locator("#planList .meta:visible").count()
    # Durations: none to start with; shown on the job and added up on the heading; one-line rows still fit
    pg.locator("#planList .words", has_text="Wash the car").click(); assert pg.locator("#jMins option:checked").inner_text() == "No duration"; pg.select_option("#jMins", "90"); pg.click("#jCloseTop")
    pg.locator("#planList .words", has_text="library").click(); pg.select_option("#jMins", "15"); shot("19_job_duration"); pg.click("#jCloseTop")
    t = pg.inner_text("#planList"); assert "This morning · 1½ hours" in t and "From earlier · 15 min" in t and "Nice to get done · 1½ hours" in t and "Later\n" in t; shot("20_durations")
    size("Compact"); assert set(pg.evaluate("[...document.querySelectorAll('#planList li')].map(x => x.offsetHeight <= 36)")) == {True} and pg.evaluate("document.documentElement.scrollWidth <= innerWidth"); shot("21_durations_compact"); size("Standard")
    # Calendar on a phone: place a job by tapping it, then a time; a drag moves it 15 minutes at a time; overlaps sit side by side
    pg.click("[data-sched=calendar]"); assert "Sun 27 Dec (today)" in pg.inner_text("#calName") and pg.locator(".calday").count() == 1 and pg.locator("#planList").is_hidden()
    def swipe(way): g = pg.locator("#calGrid").bounding_box(); x, y = g["x"] + g["width"] / 2, max(g["y"], 0) + 60; pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x + 90 * way, y + 8, steps=5); pg.mouse.up()
    def place(text, hour): pg.click("#trayBtn"); pg.locator("#tray button", has_text=text).click(); assert text in pg.inner_text("#placing"); pg.locator(".calday").click(position={"x": 150, "y": (hour - 6) * 52 + 10}, force=True)
    place("Wash the car", 9); assert "9:00 am, 1½ hours" in pg.locator(".block", has_text="Wash the car").inner_text() and pg.locator("#placing").is_hidden()
    place("Sort the shed", 14); box = lambda t: pg.locator(".block", has_text=t).bounding_box(); assert abs(box("Wash the car")["height"] - 76) < 2 and abs(box("Sort the shed")["height"] - 24) < 2
    pg.locator(".block", has_text="Sort the shed").scroll_into_view_if_needed(); gr = pg.locator(".block", has_text="Sort the shed").locator(".grip").bounding_box(); x, y = gr["x"] + 10, gr["y"] + 10
    pg.mouse.move(x, y); pg.mouse.down(); pg.mouse.move(x, y - 52 * 3, steps=6); pg.mouse.move(x, y - 52 * 4.25, steps=4); pg.mouse.up(); assert "9:45 am" in pg.locator(".block", has_text="Sort the shed").inner_text()
    assert box("Wash the car")["width"] < 170 and box("Sort the shed")["x"] > box("Wash the car")["x"] + 100
    pg.locator(".block", has_text="Sort the shed").locator(".grip").press("ArrowDown"); assert "10:00 am" in pg.locator(".block", has_text="Sort the shed").inner_text(); pg.evaluate("scrollTo(0, 0)"); shot("22_calendar_day"); assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
    # A real finger swipe turns the day, an up-and-down one doesn't; keys and a trackpad do too, once each; Calendar comes back to today
    touch = cx.new_cdp_session(pg); name = lambda: pg.inner_text("#calName")
    def finger(dx, dy):
        x, y = 200, 600; touch.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y}]})
        for i in range(1, 7): touch.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x + dx * i / 6, "y": y + dy * i / 6}]})
        touch.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []})
    finger(-120, 10); assert "Mon 28 Dec" in name(), name(); finger(20, -150); assert "Mon 28 Dec" in name(), name(); pg.evaluate("scrollTo(0, 0)"); finger(120, 0); assert "(today)" in name(), name()
    pg.keyboard.press("ArrowRight"); assert "Mon 28 Dec" in name(); pg.mouse.move(200, 600)
    for i in range(4): pg.mouse.wheel(50, 0)
    pg.wait_for_timeout(300); assert "Tue 29 Dec" in name(), name(); pg.click("nav [data-sched=calendar]"); assert "(today)" in name()
    # A swipe that starts on a job doesn't open it
    w = box("Wash the car"); pg.mouse.move(w["x"] + 20, w["y"] + 20); pg.mouse.down(); pg.mouse.move(w["x"] + 110, w["y"] + 22, steps=4); pg.mouse.up(); assert "Sat 26 Dec" in name() and pg.locator("#job").is_hidden(); pg.click("nav [data-sched=calendar]")
    # Tapping one opens it; a rough time takes it off the calendar; yesterday shows the deadline
    pg.locator(".block .words", has_text="Sort the shed").click(); assert pg.input_value("#jStart") == "2026-12-27T10:00"; shot("23_job_start"); pg.click("#jPush"); pg.locator("#jSlots").get_by_text("Later", exact=True).click(); assert pg.input_value("#jStart") == ""; pg.click("#jCloseTop"); assert pg.locator(".block").count() == 1
    swipe(1); assert "due by 7:00 pm" in pg.inner_text(".due"); pg.click("nav [data-sched=calendar]")
    # A wide screen shows the week, and a job can be dragged to another day
    pg.set_viewport_size({"width": 1280, "height": 900}); pg.locator(".calday").nth(6).wait_for(); assert pg.locator(".calday").count() == 7 and "Mon 21 Dec to Sun 27 Dec" in pg.inner_text("#calName")
    swipe(-1); swipe(1); gr = pg.locator(".block .grip").bounding_box(); to = pg.locator(".calday").nth(4).bounding_box(); pg.mouse.move(gr["x"] + 5, gr["y"] + 10); pg.mouse.down(); pg.mouse.move(to["x"] + 60, gr["y"] + 10, steps=8); pg.mouse.up()
    assert pg.locator(".calday").nth(4).locator(".block").count() == 1 and "9:00 am" in pg.inner_text(".block"); pg.evaluate("scrollTo(0, 0)"); shot("24_calendar_week"); pg.click("#undo"); assert pg.locator(".calday").nth(6).locator(".block").count() == 1
    pg.set_viewport_size({"width": 390, "height": 844}); pg.reload(); assert pg.locator("#cal").is_visible(); pg.click("[data-sched=list]"); assert "Start today, 9:00 am" in pg.inner_text("#planList")
    push("Wash the car", "This morning"); assert "Start" not in pg.inner_text("#planList")
    # The other ranges, on a phone and on a wide screen
    def days(r): pg.click("#setBtn"); pg.select_option("#calRange", r); pg.click("#sClose")
    def shows(r, cols, name): days(r); assert pg.locator(".calday").count() == cols and name in pg.inner_text("#calName"), (r, pg.inner_text("#calName")); assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"), r
    pg.click("[data-sched=calendar]"); place("Wash the car", 9); shows("3", 3, "Sun 27 Dec to Tue 29 Dec"); shot("25_three_days"); shows("5", 5, "Mon 28 Dec to Fri 1 Jan"); shows("7", 7, "Mon 21 Dec to Sun 27 Dec")
    assert pg.locator(".block .grip").is_hidden(); shot("26_week_phone"); pg.locator(".block .words").click(); assert pg.inner_text("#jobTitle") == "Wash the car"; pg.click("#jCloseTop")
    shows("month", 0, "December 2026"); assert pg.locator(".monthday").count() == 35 and "Wash the car" in pg.inner_text(".monthday.today") and pg.locator(".item.deadline").count() == 1; shot("27_month"); pg.reload(); assert pg.locator(".monthday").count() == 35
    swipe(-1); assert pg.inner_text("#calName") == "January 2027"
    # Placing from the month: tap the day, then the time
    pg.click("#trayBtn"); pg.locator("#tray button", has_text="Sort the shed").click(); assert "Tap a day for" in pg.inner_text("#placing"); pg.get_by_label("Tue 5 Jan, 0 jobs").click(); assert pg.inner_text("#calName") == "Tue 5 Jan"
    pg.locator(".calday").click(position={"x": 150, "y": 4 * 52 + 10}); assert "10:00 am" in pg.locator(".block", has_text="Sort the shed").inner_text(); pg.click("#undo")
    pg.evaluate("scrollTo(0, 0)"); shot("32_month_day"); assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"); pg.click("#calUp"); assert pg.inner_text("#calName") == "January 2027" and pg.locator("#calUp").is_hidden(); pg.click("#setBtn"); assert pg.input_value("#calRange") == "month"; shot("33_settings"); pg.click("#sClose")
    pg.set_viewport_size({"width": 1280, "height": 900}); days("month"); pg.click("nav [data-sched=calendar]"); shot("28_month_wide"); pg.set_viewport_size({"width": 390, "height": 844}); pg.click("[data-sched=list]"); push("Wash the car", "This morning")
    # Auto schedule beside Roughly when: each line gets its own gap in that rough time, undone in one go; a start time turns it off
    pg.click("[data-sched=calendar]"); days("1"); assert pg.locator(".block").count() == 0 and pg.locator("#autoAll").count() == 0
    pg.click("nav [data-view=dump]"); pg.click("#aMoreBtn"); pg.fill("#box", "Job one\nJob two"); pg.select_option("#aMins", "60"); pg.select_option("#aSlot", label="This afternoon"); pg.click("#aAuto"); assert "This afternoon, auto schedule" in pg.inner_text("#aMoreText")
    pg.evaluate("scrollTo(0, 0)"); shot("29_auto"); assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth"); pg.click("#addBtn"); assert pg.inner_text("#toastText") == "Scheduled 2" and pg.get_attribute("#aAuto", "aria-pressed") == "false"
    at = [j["start"] for j in pg.evaluate("JSON.parse(localStorage['organizer.jobs.v1'])") if j["text"] in ("Job one", "Job two")]; assert at == ["2026-12-27T12:00", "2026-12-27T13:00"], at
    pg.click("#undo"); pg.click("#aAuto"); pg.fill("#aStart", "2026-12-28T10:00"); pg.locator("#aStart").blur(); assert pg.get_attribute("#aAuto", "aria-pressed") == "false"; pg.click("#aAuto"); assert pg.input_value("#aStart") == ""
    pg.fill("#box", "Job three"); pg.click("#addBtn"); assert "Scheduled today, " in pg.inner_text("#toastText"); pg.click("#undo"); pg.click("#aMoreBtn")
    pg.click("[data-sched=list]"); pg.locator("#planList .words", has_text="Sort the shed").click(); pg.click("#jAuto"); assert pg.input_value("#jStart") == "2026-12-27T08:30" and "today, 8:30 am" in pg.inner_text("#jAutoNote"); shot("30_auto_job"); pg.click("#jStartClear"); pg.click("#jCloseTop")
    # Adding with priority, duration and time: goes on every line, then back to blank
    pg.click("nav [data-view=dump]"); assert pg.locator("#aMore").is_hidden(); pg.click("#aMoreBtn"); pg.fill("#box", "Mow the lawn\nTrim the hedge"); pg.select_option("#aKind", "must"); pg.select_option("#aMins", "60"); pg.fill("#aStart", "2026-12-28T10:00"); pg.locator("#aStart").blur()
    pg.select_option("#aSlot", label="Tomorrow morning"); assert pg.input_value("#aStart") == "" and "Must be done, 1 hour, Tomorrow morning" in pg.inner_text("#aMoreText"); pg.evaluate("scrollTo(0, 0)"); shot("31_add_options"); assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
    pg.click("#addBtn"); assert pg.inner_text("#toastText") == "Added to list" and pg.inner_text("#aMoreText") == "Priority, duration and time…" and pg.input_value("#aKind") == ""
    new = [j for j in pg.evaluate("JSON.parse(localStorage['organizer.jobs.v1'])") if j["text"] in ("Mow the lawn", "Trim the hedge")]; assert len(new) == 2 and all(j["kind"] == "must" and j["mins"] == 60 and j["slot"] == {"d": "2026-12-28", "p": "am"} and j["start"] == "" for j in new)
    pg.fill("#box", "Ring the vet"); pg.select_option("#aSlot", label="Tomorrow morning"); pg.fill("#aStart", "2026-12-28T10:00"); pg.locator("#aStart").blur(); assert pg.input_value("#aSlot") == ""; pg.fill("#aBy", "2026-12-28T12:00"); pg.click("#addBtn")
    vet = [j for j in pg.evaluate("JSON.parse(localStorage['organizer.jobs.v1'])") if j["text"] == "Ring the vet"][0]; assert vet["start"] == "2026-12-28T10:00" and vet["by"] == "2026-12-28T12:00" and vet["slot"] is None
    pg.reload(); assert pg.locator("#aMore").is_visible(); pg.click("#aMoreBtn"); assert pg.locator("#aMore").is_hidden()
    pg.click("nav [data-sched=list]")
    for t in ("Mow the lawn", "Trim the hedge", "Ring the vet"): pg.locator("#planList .words", has_text=t).click(); pg.click("#jDelete")
    # Tapping an empty Start fills in the next half hour; tapping a filled one leaves it
    pg.click("nav [data-view=dump]"); pg.click("#aMoreBtn"); assert pg.input_value("#aStart") == ""; pg.locator("#aStart").click(position={"x": 20, "y": 20}); assert pg.input_value("#aStart") == "2026-12-27T09:00" and "start today, 9:00 am" in pg.inner_text("#aMoreText"), pg.input_value("#aStart")
    pg.click("#aStartClear"); pg.click("#aMoreBtn"); pg.click("nav [data-sched=list]"); pg.locator("#planList .words", has_text="Sort the shed").click(); pg.locator("#jStart").click(position={"x": 20, "y": 20}); assert pg.input_value("#jStart") == "2026-12-27T09:00"
    pg.locator("#jStart").fill("2026-12-27T11:00"); pg.locator("#jStart").click(position={"x": 20, "y": 20}); assert pg.input_value("#jStart") == "2026-12-27T11:00"; pg.click("#jStartClear"); pg.click("#jCloseTop")
    # Placing a job by tapping on its own deadline line, or on another job, sets the time and doesn't open anything
    pg.locator("#planList .words", has_text="Sort the shed").click(); pg.locator("#jBy").fill("2026-12-27T15:00"); pg.locator("#jBy").blur(); pg.click("#jCloseTop"); pg.click("nav [data-sched=calendar]")
    pg.click("#trayBtn"); pg.locator("#tray button", has_text="Sort the shed").click(); pg.locator(".due", has_text="Sort the shed").click(); assert pg.locator("#job").is_hidden(), "the job opened"; assert "3:00 pm" in pg.locator(".block", has_text="Sort the shed").inner_text()
    pg.click("#trayBtn"); pg.locator("#tray button", has_text="Water the plants").click(); pg.locator(".block .words", has_text="Sort the shed").click(); assert pg.locator("#job").is_hidden() and pg.locator(".block", has_text="Water the plants").count() == 1 and "Starts today, 3:00 pm" in pg.inner_text("#toastText")
    pg.click("#undo"); pg.locator(".block .words", has_text="Sort the shed").click(); pg.click("#jStartClear"); pg.click("#jByClear"); pg.click("#jCloseTop"); pg.click("nav [data-sched=list]")
    # On hold: last in the list, and off the calendar until it's taken off hold
    pg.locator("#planList .words", has_text="Sort the shed").click(); pg.locator("#jStart").fill("2026-12-27T15:00"); pg.locator("#jStart").blur(); pg.get_by_label("On hold").check(); pg.click("#jAuto"); assert "on hold" in pg.inner_text("#jAutoNote"); shot("34_on_hold"); pg.click("#jCloseTop")
    assert pg.locator("#planList h2").last.inner_text() == "On hold"; pg.click("nav [data-sched=calendar]"); assert pg.locator(".block").count() == 0; pg.click("nav [data-sched=list]")
    pg.locator("#planList .words", has_text="Sort the shed").click(); pg.get_by_label("Low priority").check(); pg.click("#jCloseTop"); assert "Low priority" in pg.inner_text("#planList"); pg.click("nav [data-sched=calendar]"); assert pg.locator(".block").count() == 1; pg.click("nav [data-sched=list]")
    pg.locator("#planList .words", has_text="Sort the shed").click(); pg.click("#jStartClear"); pg.get_by_label("Not decided").check(); pg.click("#jCloseTop")
    # Settings and help open, and their Close stays in reach at the bottom of a scroll
    pg.set_viewport_size({"width": 360, "height": 560}); shot("16_narrow"); assert pg.evaluate("new Set([...document.querySelectorAll('nav button:not([hidden])')].map(b => b.offsetTop)).size") == 1 and pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
    pg.click("#helpBtn"); shot("17_help"); pg.evaluate("helpBox.scrollTop = 9999"); pg.click("#hClose"); pg.click("#setBtn"); shot("18_settings"); pg.evaluate("syncBox.scrollTop = 9999"); pg.click("#sClose"); assert not pg.locator("dialog[open]").count(); pg.set_viewport_size({"width": 390, "height": 844})
    # Done, shown, put back
    pg.locator("section:visible").get_by_label("Done: Wash the car").click(); assert "Wash the car" not in words("#planList")
    pg.check("#showDone"); assert words("#doneList") == ["Wash the car"]; pg.locator("section:visible").get_by_label("Done: Wash the car").click(); assert "Wash the car" in words("#planList")
    # Let one go: off the list, but it can be put back
    pg.locator("#planList .words", has_text="Sort the shed").click(); pg.click("#jGo"); assert "Sort the shed" not in words("#planList") and pg.inner_text("#toastText") == "One less thing"
    pg.reload(); pg.check("#showDone"); assert "Let go" in pg.inner_text("#doneList"); pg.locator("section:visible").get_by_label("Done: Sort the shed").click(); assert "Sort the shed" in words("#planList") and not pg.locator("#doneList li").count()
    # A damaged list is kept aside, not lost
    pg.evaluate("localStorage.setItem('organizer.jobs.v1', '{bad')"); pg.reload(); assert "couldn't be read" in pg.inner_text("#alert") and pg.evaluate("localStorage.getItem('organizer.jobs.v1.damaged')") == "{bad"
    assert pg.evaluate("document.documentElement.scrollWidth <= innerWidth")
    # Speaking: each pause makes a line, added after what's typed; Android's repeated pieces aren't doubled
    pg.evaluate("localStorage.clear()"); pg.reload(); pg.fill("#box", "Typed one"); shot("35_mic"); pg.click("#speak"); assert pg.get_attribute("#speak", "title") == "Stop"; shot("36_mic_on")
    pg.evaluate("hear('water')"); assert pg.inner_text("#hearing") == "Hearing: water"; shot("6_speak")
    pg.evaluate("hear('water', 'water the plants'); endRound()"); pg.clock.run_for(200); assert pg.evaluate("starts") == 2
    pg.evaluate("hear('wash', ' the car'); endRound()"); pg.clock.run_for(200)
    assert pg.input_value("#box") == "Typed one\nWater the plants\nWash the car\n"
    pg.evaluate("hear('half said')"); pg.click("#addBtn"); assert words("#dumpList") == ["Typed one", "Water the plants", "Wash the car", "Half said"] and pg.get_attribute("#speak", "title") == "Speak"
    pg.click("#speak"); n = pg.evaluate("starts")
    for i in range(4): pg.evaluate("endRound('no-speech')"); pg.clock.run_for(200)
    assert pg.evaluate("starts") == n + 3 and "went quiet" in pg.inner_text("#hearing") and pg.get_attribute("#speak", "title") == "Speak"
    pg.click("#speak"); pg.evaluate("endRound('not-allowed')"); assert "isn't allowed" in pg.inner_text("#hearing")
    pg.click("#speak"); pg.click("nav [data-sched=list]"); assert pg.evaluate("mic") is None and words("#planList")[0] == "Typed one"
    # It's on the home page
    pg.goto(f"http://127.0.0.1:{srv.server_port}/"); assert pg.get_by_text("Organizer", exact=True).count() == 1
    assert not errors, errors; assert not outside, outside
    b.close()
print("browser: all passed")
