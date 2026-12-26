"""Checks the Family calendar page style in Chrome at phone size, with made-up people and events.
   python3 organizer/tests/test_family.py [screenshot folder]"""
import functools, http.server, json, pathlib, sys, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]; shots = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
FITS = """() => { const top = [...document.querySelectorAll('dialog[open]')].pop() || document; return { wide: document.documentElement.scrollWidth > innerWidth || (top !== document && top.scrollWidth > top.clientWidth),
  low: [...top.querySelectorAll('button')].filter(e => e.offsetParent && !e.closest('#calGrid') && !e.matches('.part, .up, .chev, .cardhead') && e.getBoundingClientRect().height < 43.9).map(e => e.id || e.textContent) }; }"""
with sync_playwright() as p:
    b = p.chromium.launch()
    for scheme, width in (("light", 360), ("dark", 412)):
        cx = b.new_context(viewport={"width": width, "height": 760}, device_scale_factor=2, has_touch=True, is_mobile=True, timezone_id="Pacific/Auckland", locale="en-NZ", color_scheme=scheme, service_workers="block")
        pg = cx.new_page(); pg.set_default_timeout(4000); errors = []
        pg.on("pageerror", lambda e: errors.append(str(e))); pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)
        pg.clock.install(time="2026-12-27T08:20:00+13:00"); pg.goto(f"http://127.0.0.1:{srv.server_port}/organizer/")
        def shot(n):
            r = pg.evaluate(FITS); assert pg.evaluate("[innerWidth, document.documentElement.scrollWidth]") == [width, width], (n, "wider than the screen"); assert not r["wide"] and not r["low"], (n, r); assert "null" not in pg.inner_text("body") and "undefined" not in pg.inner_text("body"), n
            if shots: pg.screenshot(path=str(shots / f"fam_{n}_{scheme}.png"))
        jobs = lambda: pg.evaluate("JSON.parse(localStorage['organizer.jobs.v1'] || '[]')"); job = lambda t: [j for j in jobs() if j["text"] == t]
        top = lambda: pg.locator("dialog[open]").last
        act = lambda name: top().get_by_role("button", name=name, exact=True).click()
        assert not pg.locator("#famHomeBtn").is_visible() and not pg.locator("#famMenu").is_visible()   # nothing shows in the other styles
        pg.click("#setBtn"); pg.select_option("#setStyle", "family"); pg.wait_for_timeout(300)
        # People, one page each
        for n in ("Alex", "Sam", "Robin"): act("+ Add another"); top().get_by_label("Name", exact=True).fill(n); act("Save")
        def colour(name): top().locator(".colour").click(); top().get_by_label(name, exact=True).check(); shot("colour_" + name); act("Save")
        act("Robin"); shot("person"); top().get_by_label("Name", exact=True).fill("Rob"); act("Back"); act("No"); colour("Plum"); assert "Plum" in top().inner_text(); act("Save")
        assert [p["name"] + p["colour"] for p in pg.evaluate("JSON.parse(localStorage['organizer.people']).list")] == ["Alex#e8622a", "Sam#2fa4bb", "Rob#87114f"]
        # An email address each, if wanted
        act("Alex"); top().get_by_label("Email", exact=True).fill("alex@example"); act("Save"); assert "email" in top().get_by_role("alert").inner_text(); shot("email_wrong"); top().get_by_label("Email", exact=True).fill(" alex@example.com "); act("Save"); mails = lambda: [q.get("email") for q in pg.evaluate("JSON.parse(localStorage['organizer.people']).list")]
        assert mails() == ["alex@example.com", None, None] and pg.locator(".pills .ico").count() == 1; act("Alex"); assert top().get_by_label("Email", exact=True).input_value() == "alex@example.com"; shot("email"); top().get_by_label("Email", exact=True).fill("other@example.com"); act("Back"); act("Yes"); assert mails()[0] == "alex@example.com"
        act("+ Add another"); top().get_by_label("Name", exact=True).fill("Pat"); top().get_by_label("Email", exact=True).fill("pat@example.com"); act("Save"); assert mails()[3] == "pat@example.com"; act("Pat"); act("Remove this family member"); act("Yes"); assert len(mails()) == 3
        colour("Yellow"); pg.get_by_label("Family name").fill("The Testers"); pg.get_by_label("Family name").press("Tab"); saved = pg.evaluate("JSON.parse(localStorage['organizer.people'])"); assert (saved["all"], saved["name"], len(saved["list"])) == ("#f2c14b", "The Testers", 3); shot("settings"); pg.click("#sClose")
        pg.reload(); pg.wait_for_timeout(200); assert pg.inner_text("#famTitle") == "Home"; pg.click("#famMenu"); assert "The Testers" in top().inner_text(); shot("menu"); act("Help"); pg.click("#hClose")
        # A new event: next half hour, one hour long; the end moves with the start
        pg.click("nav [data-sched=calendar]"); assert "December" in pg.inner_text("#famTitle"); pg.click("#famAdd"); shot("new")
        for tall in (420, 760): pg.set_viewport_size({"width": width, "height": tall}); pg.wait_for_timeout(100); assert pg.evaluate("(r => r.top <= 0 && r.bottom >= innerHeight)(document.querySelector('dialog.page').getBoundingClientRect())"), tall   # fills the screen, also after the keyboard comes and goes
        def clock(label, h, m, half):   # typed; the face itself is tried further down
            top().get_by_label(label).click(); act("Type the time"); top().get_by_label("Hour", exact=True).fill(h); top().get_by_label("Minutes", exact=True).fill(m); act(half); act("OK")
        at = lambda label: top().get_by_label(label).inner_text()
        act("Save"); assert "description" in top().get_by_role("alert").inner_text()
        top().get_by_label("Description").fill("Swimming"); assert at("Start time") == "8:30 a"; clock("Start time", "4", "00", "PM"); assert at("End time") == "4:30 p" and "30 min" in top().locator(".long").inner_text(); clock("End time", "5", "00", "PM"); assert "1 hour" in top().locator(".long").inner_text()
        top().get_by_label("Start date").fill("2026-12-28"); assert top().get_by_label("End date").input_value() == "2026-12-28"
        top().get_by_label("End time").click(); f = top().locator(".face").bounding_box(); cx0, cy0, rad = f["x"] + f["width"] / 2, f["y"] + f["height"] / 2, f["width"] * .4; shot("clock")
        assert pg.evaluate("[...document.querySelectorAll('.clock .acts button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })")
        pg.mouse.click(cx0 + rad, cy0); assert top().get_by_label("Hour 3").is_visible(); pg.mouse.click(cx0, cy0 + rad); assert top().get_by_label("Minutes 30").is_visible(); shot("clock_minutes")   # 3, then 30
        pg.mouse.move(cx0, cy0 + rad); pg.mouse.down(); pg.mouse.move(cx0 + rad, cy0 + 20, steps=6); pg.mouse.up(); assert not top().get_by_label("Minutes 30").count(); act("Cancel"); assert at("End time") == "5:00 p"
        pg.add_style_tag(content="html { font-size: 26px !important }"); top().get_by_label("End time").click(); shot("clock_big"); assert pg.evaluate("[...document.querySelectorAll('.clock button')].every(b => { const r = b.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth && r.bottom <= innerHeight; })"); act("Cancel"); pg.evaluate("document.head.lastElementChild.remove()")
        act("Never repeats"); top().locator(".switch").check(); assert top().locator(".sentence").inner_text() == "Every week on Mon"; shot("repeat"); act("month (on the 4th Monday)"); top().locator(".part").first.click(); act("Every other")
        assert top().locator(".sentence").inner_text() == "Every other month on the 4th Monday"; 
        part = lambda n: top().locator(".part").get_by_text(n, exact=True).click(); said = lambda: top().locator(".sentence").inner_text()
        assert top().locator(".part").all_inner_texts() == ["Every other", "month", "4th", "Monday"]; part("4th"); act("last"); part("Monday"); act("Friday"); assert said() == "Every other month on the last Friday" and "Fri, 29 Jan 2027" in top().inner_text(), top().inner_text(); shot("repeat_month")
        part("month"); act("year (on the last Friday in January)"); part("January"); act("March"); assert said() == "Every other year on the last Friday in March"; shot("repeat_year"); act("Done"); assert top().get_by_label("Start date").input_value() == "2027-03-26" and top().get_by_label("End date").input_value() == "2027-03-26"
        top().get_by_label("Start date").fill("2026-12-28"); act("Every other year on the last Monday in December"); top().locator(".part").nth(1).click(); act("week (on Monday)"); top().locator(".part").first.click(); act("Every"); act("Done")
        act("All"); top().get_by_label("Alex").check(); top().get_by_label("Rob").check(); shot("who"); act("Done")
        act("Reminders off"); top().get_by_label("1 hour", exact=True).check(); shot("reminders"); act("Done"); top().get_by_label("Add location").fill("Pool"); top().get_by_label("Add note").fill("Bring towels"); shot("filled"); act("Save")
        j = job("Swimming")[0]; assert (j["start"], j["mins"], j["rep"]["u"], len(j["who"]), j["alerts"], j["where"], j["note"], j["event"]) == ("2026-12-28T16:00", 60, "week", 2, [60], "Pool", "Bring towels", True), j
        assert pg.locator(".ev", has_text="Swimming").count() == 5   # five Mondays in 30 days
        # All day over several days; ending before it starts isn't allowed
        pg.click("#famAdd"); top().get_by_label("Description").fill("Lake trip"); top().locator(".switch").check(); top().get_by_label("Start date").fill("2026-12-29"); top().get_by_label("End date").fill("2026-12-28"); act("Save"); assert "before" in top().get_by_role("alert").inner_text()
        top().get_by_label("End date").fill("2026-12-31"); act("Save"); assert pg.locator(".ev", has_text="Lake trip").count() == 3 and job("Lake trip")[0]["until"] == "2026-12-31"; pg.evaluate("scrollTo(0, 0)"); pg.clock.run_for(7000); shot("agenda")
        # Look at it, then change or delete one of a repeat, or all of it
        pg.locator(".ev", has_text="Swimming").nth(1).click(); shot("view"); bx = [top().locator(q).bounding_box() for q in (".bar .tool >> nth=0", ".bar h2", ".bar [title=Edit]", ".bar [title=Delete]")]; assert abs(bx[1]["x"] + bx[1]["width"] / 2 - width / 2) < 1.5 and bx[3]["x"] - bx[2]["x"] - bx[2]["width"] >= 10, bx; act("Edit"); act("Just this one"); assert top().get_by_label("Start date").input_value() == "2027-01-04"; top().get_by_label("Description").fill("Swimming gala"); act("Save")
        assert pg.locator(".ev", has_text="Swimming").count() == 5 and job("Swimming")[0]["skip"] == ["2027-01-04"] and job("Swimming gala")[0]["rep"] is None
        pg.locator(".ev", has_text="Swimming").nth(2).click(); act("Delete"); act("Just this one"); assert pg.locator(".ev", has_text="Swimming").count() == 4; pg.click("#undo"); assert pg.locator(".ev", has_text="Swimming").count() == 5
        # Leaving with changes asks first
        pg.locator(".ev", has_text="gala").click(); act("Edit"); top().get_by_label("Description").fill("Oops"); act("Cancel"); shot("discard"); act("No"); act("Cancel"); act("Yes"); assert not pg.locator("dialog[open]").count() and not job("Oops")
        pg.locator(".ev", has_text="gala").click(); act("Edit"); act("Cancel"); assert not pg.locator("dialog[open]").count()
        # One person's events; 3 days and a month
        pg.click("#famWho"); top().get_by_label("Sam").check(); act("Done"); assert not pg.locator(".ev", has_text="Swimming").count() and pg.locator(".ev", has_text="Lake").count() == 3; pg.click("#famWho"); top().get_by_label("All").check(); act("Done")
        pg.get_by_role("button", name="3-day").click(); assert pg.locator(".allday button", has_text="Lake trip").count() == 1 and pg.locator(".block", has_text="Swimming").count() == 1; shot("3day")
        tab = lambda n: pg.get_by_role("button", name=n, exact=True).click()
        for n, days, first in (("Day", 1, None), ("5-day", 5, "Mon 28"), ("7-day", 7, "Mon 21")):   # on a Sunday the 5-day week is the coming one
            tab(n); assert pg.locator(".calday").count() == days, n; assert first is None or pg.locator(".calhead").first.inner_text().startswith(first), n; shot(n)
        assert pg.evaluate("[...document.querySelectorAll('#famTabs button')].every(b => b.scrollWidth <= b.clientWidth)")
        tab("5-day"); assert pg.locator(".block", has_text="Swimming").count() == 1 and pg.locator(".allday button").count() == 3; pg.evaluate("scrollTo(0, 420)"); shot("5-day_event"); assert pg.evaluate("[...document.querySelectorAll('.times span')].every(s => s.getBoundingClientRect().left >= 0)"); pg.locator(".block", has_text="Swimming").click(); assert "Swimming" in top().inner_text(); act("Back"); pg.reload(); assert pg.locator(".calday").count() == 5
        pg.get_by_role("button", name="Month", exact=True).click(); assert pg.locator(".monthday .item", has_text="Lake").count() == 3
        # The day list slides up: look, copy, edit and delete from it, and it keeps up
        for n in ("Dentist", "Bins", "Library", "Piano"): pg.locator(".monthday", has_text="Swimming").first.click(); act("Add event"); assert top().get_by_label("Start date").input_value() == "2026-12-28"; top().get_by_label("Description").fill(n); act("Save"); act("Close")
        cell = pg.locator(".monthday[aria-label^='Mon 28']"); assert cell.locator(".item").count() == 4 and cell.locator(".more i").count() == 3 and "5 events" in cell.get_attribute("aria-label"); shot("month")
        cell.click(); assert pg.locator(".sheet .ev").count() == 5; pg.wait_for_timeout(300); shot("sheet"); pg.locator(".sheet .ev", has_text="Bins").click(); act("Copy to a new event"); assert top().get_by_label("Description").input_value() == "Bins"; top().get_by_label("Start date").fill("2026-12-30"); act("Save"); assert pg.locator(".sheet .ev").count() == 5 and len(job("Bins")) == 2
        for n in ("Dentist", "Bins", "Library", "Piano"): pg.locator(".sheet .ev", has_text=n).click(); act("Delete")
        assert pg.locator(".sheet .ev").count() == 1; act("Close"); pg.locator(".monthday[aria-label^='Wed 30']").click(); pg.locator(".sheet .ev", has_text="Bins").click(); act("Delete"); act("Close"); assert not job("Bins")
        pg.click("#famWho"); top().get_by_label("Sam").check(); act("Done"); assert not cell.locator(".item").count(); shot("filter"); pg.get_by_role("button", name="Show everyone").click(); assert cell.locator(".item").count() == 1
        pg.get_by_role("button", name="Agenda").click()
        # Jobs still work: added as before, opened in the new page, out of a rough time and into a date
        pg.click("nav #addBtn"); pg.fill("#box", "Fix the gate\nPay the plumber"); shot("add"); pg.click("#aMoreBtn"); assert not pg.locator("#aMins").is_visible() and not pg.locator("#aEnd").is_visible() and pg.locator("#aAuto").is_visible()
        pg.fill("#aStart", "2026-12-27T09:00"); assert pg.input_value("#aEnd") == "2026-12-27T09:30"; pg.fill("#aEnd", "2026-12-27T10:15"); assert pg.inner_text("#aLong") == "1 h 15 min"; pg.fill("#aStart", "2026-12-27T11:00"); assert pg.input_value("#aEnd") == "2026-12-27T12:15"; shot("add_times")
        assert "1 h 15 min" in pg.inner_text("#aMoreText"); pg.click("#aStartClear"); assert not pg.locator("#aEnd").is_visible(); pg.click("#aMoreBtn"); pg.click("#addBtn"); pg.locator("#dumpList .words", has_text="gate").click(); shot("viewjob"); assert "job" not in top().inner_text().lower() and top().locator(".back .ico").bounding_box()["width"] == 40; act("Edit"); act("Priority, deadline and more"); top().get_by_label("Priority").select_option("must"); top().get_by_role("button", name="Add a date").click(); shot("job"); assert all(w in top().inner_text() for w in ("Due by", "Auto schedule", "Let it go")); act("Save")
        # That section is closed again next time, but says what's set
        pg.click("#famHomeBtn"); pg.locator("#famHome .up", has_text="gate").click(); act("Edit"); assert not top().get_by_label("Priority").count() and "Must be done" in top().inner_text(); shot("more_closed"); top().locator("button", has_text="Priority, deadline and more").click(); assert top().get_by_label("Priority").input_value() == "must"; act("Cancel")
        if pg.locator("dialog[open]").count(): act("Back")
        j = job("Fix the gate")[0]; assert (j["kind"], j["start"], j["event"]) == ("must", "2026-12-27T08:30", False), j
        pg.click("nav [data-sched=list]"); assert "Swimming" not in pg.inner_text("#planList"); shot("todo"); pg.click("#famHomeBtn"); assert pg.locator("#famHome .up", has_text="Swimming").is_visible() and pg.locator("#famHome .up", has_text="Fix the gate").count() == 1; shot("home")
        # The date decides: To do holds what has no date. Removing one sends it back; adding one takes it out
        pg.click("nav [data-sched=list]"); assert pg.locator("#planList .name").all_inner_texts() == ["Pay the plumber"]; assert "job" not in pg.inner_text("body").lower()
        pg.click("nav [data-sched=calendar]"); pg.get_by_role("button", name="Agenda").click(); pg.locator(".ev", has_text="Lake trip").first.click(); act("Edit"); assert "Edit event" in top().inner_text(); act("Remove date"); assert "Edit task" in top().inner_text(); shot("undated"); act("Save"); assert pg.inner_text("#toastText") == "Moved to To do" and not pg.locator(".ev", has_text="Lake trip").count()
        pg.click("nav [data-sched=list]"); assert sorted(pg.locator("#planList .name").all_inner_texts()) == ["Lake trip", "Pay the plumber"]; shot("todo"); pg.locator("#planList .words", has_text="Lake trip").click(); assert "View task" in top().inner_text(); act("Edit"); top().get_by_role("button", name="Add a date").click(); assert "Edit event" in top().inner_text(); act("Save"); assert pg.inner_text("#toastText") == "Moved to the calendar" and pg.locator("#planList .name").count() == 1
        pg.click("#famMenu"); act("Help"); assert "The date is the only difference" in top().inner_text() and "List activities" not in top().inner_text(); shot("help"); pg.click("#hClose")
        # A repeating job, once ticked, moves on to its next day
        pg.evaluate("""() => { const a = JSON.parse(localStorage['organizer.jobs.v1']); const j = a.find(x => x.text === 'Pay the plumber'); Object.assign(j, { start: '2026-12-27T09:00', rep: { n: 1, u: 'week', days: [], to: '' } }); localStorage['organizer.jobs.v1'] = JSON.stringify(a); }"""); pg.reload(); pg.click("nav [data-sched=list]"); assert not pg.locator("#planList .name").count(); pg.evaluate("OrganizerStyle.set('original')"); pg.reload(); pg.get_by_label("Done: Pay the plumber").click(); assert job("Pay the plumber")[0]["start"] == "2027-01-03T09:00" and not job("Pay the plumber")[0]["done"]
        # Very long names never widen the page, so every button stays on the screen
        keep = pg.evaluate("localStorage['organizer.jobs.v1']"); pg.evaluate("OrganizerStyle.set('family')")
        pg.evaluate("""() => { const j = (id, text, start, more) => ({ id, text, start, mins: 30, kind: 'must', made: 1, mod: 1, pos: 1, ...more }), long = 'Attach the tracker device to the helmet and then check that it still works', word = 'Averyveryverylongwordwithnospaces_likeawebaddress_thatgoesonandonandon';
          localStorage['organizer.jobs.v1'] = JSON.stringify([j('a', long, '2026-12-27T09:30'), j('b', word, '2026-12-27T10:00'), j('c', long, '2026-12-28T00:00', { whole: true, until: '2026-12-30', where: word, note: word }), j('d', word, ''), j('e', long, '')]); }"""); pg.reload(); pg.wait_for_timeout(200)
        def seen(*names):
            for n in names: r = top().locator(f"[aria-label='{n}'], [title='{n}']").first.bounding_box(); assert r["x"] >= 0 and r["x"] + r["width"] <= width, (n, r)
        pg.click("#famHomeBtn"); shot("long_home"); assert pg.locator("nav").bounding_box()["width"] <= width and pg.locator("nav #addBtn").is_visible()
        for i in range(2): pg.locator("#famHome .up").nth(i).click(); seen("Back", "Edit", "Delete"); shot(f"long_view{i}"); act("Edit"); seen("Cancel"); r = top().get_by_role("button", name="Save").bounding_box(); assert r["x"] + r["width"] <= width; shot(f"long_edit{i}"); act("Cancel")
        pg.click("nav [data-sched=list]"); shot("long_todo"); pg.click("nav #addBtn"); shot("long_add"); pg.click("nav [data-sched=calendar]")
        for n in ("Agenda", "Day", "3-day", "5-day", "7-day", "Month"): pg.get_by_role("button", name=n, exact=True).click(); shot("long_" + n)
        pg.locator(".monthday[aria-label^='Sun 27']").click(); pg.wait_for_timeout(300); shot("long_sheet"); act("Close")
        pg.evaluate("k => { localStorage['organizer.jobs.v1'] = k; }", keep); pg.reload()
        # Public holidays: in every view, and changed or hidden in Settings. Boxing Day 2026 moves to Monday the 28th
        pg.locator("nav [data-sched=calendar]").click(); see = lambda: pg.locator("#cal .hol:visible").all_inner_texts()
        for n in ("Agenda", "3-day", "5-day", "7-day", "Month"): pg.get_by_role("button", name=n, exact=True).click(); pg.evaluate("scrollTo(0, 0)"); pg.wait_for_timeout(80); shot("hol_" + n); assert any("Day" in x for x in see()), (n, see())
        assert "Boxing Day (observed)" in see() and "Boxing Day (observed)" in pg.locator(".monthday[aria-label^='Mon 28']").get_attribute("aria-label"); pg.locator(".monthday[aria-label^='Mon 28']").click(); assert "Boxing Day (observed)" in top().inner_text(); pg.wait_for_timeout(300); shot("hol_sheet"); act("Close"); pg.click("#famHomeBtn"); assert "Boxing Day (observed)" in pg.inner_text("#famHome"); shot("hol_home")
        pg.click("#famMenu"); act("Settings"); pg.locator("#setHols").scroll_into_view_if_needed(); shot("hol_settings"); pg.select_option("#setHols", "no"); pg.click("#sClose"); assert not pg.locator(".hol").count(); pg.reload(); assert not pg.locator(".hol").count(); pg.evaluate("localStorage['organizer.holidays'] = 'canterbury'"); pg.reload()
        # Back to Original: nothing lost, and everything opens there
        pg.evaluate("OrganizerStyle.set('family')"); pg.reload(); pg.click("#famMenu"); act("Settings"); pg.select_option("#setStyle", "original"); pg.click("#sClose"); assert pg.locator("h1").is_visible() and len(jobs()) == 5 and not pg.locator("#famMenu").is_visible(); pg.click("nav [data-sched=calendar]"); assert pg.locator("#calGrid").is_visible()
        assert not errors, errors; cx.close()
    b.close()
print("family: all passed")
