"""Runs Brew Planner in Chrome with a made-up recipe:  python3 brewing/tests/test_browser.py [screenshot folder]"""
import functools, http.server, json, pathlib, sys, tempfile, threading
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]; shots = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(H, directory=str(root))); threading.Thread(target=srv.serve_forever, daemon=True).start()
B = f"http://127.0.0.1:{srv.server_port}/brewing/"
RECIPE = {"name": "Test Pale", "batchSize": 18, "og": 1.05, "fg": 1.01, "boilTime": 60, "style": {"name": "Pale ale"}, "mash": {"steps": [{"stepTemp": 66, "stepTime": 60}]},
  "hops": [{"name": "Citra", "amount": 50, "use": "Dry Hop", "time": 4}], "fermentables": [{"name": "Pale malt", "amount": 4}], "yeasts": [{"name": "US-05", "amount": 1, "unit": "pkg"}],
  "fermentation": {"steps": [{"name": "Pitch", "type": "Primary", "stepTemp": 18, "stepTime": 10}, {"name": "Dry hop", "stepTemp": 18, "stepTime": 4}, {"name": "Cold crash", "stepTemp": 2, "stepTime": 3}]}}
tmp = pathlib.Path(tempfile.mkdtemp()); (tmp/"r.json").write_text(json.dumps(RECIPE)); (tmp/"b.json").write_text(json.dumps({"recipe": {**RECIPE, "name": "Old Brew"}, "batchNo": 7, "brewDate": 1793923200000}))
ok = 0
def check(name, cond):
    global ok
    if not cond: raise SystemExit("FAILED: " + name)
    ok += 1; print("  ok", name)
with sync_playwright() as p:
    b = p.chromium.launch(); errors = []
    def page(w, hgt, init=None):
        c = b.new_context(viewport={"width": w, "height": hgt}, timezone_id="Pacific/Auckland"); g = c.new_page(); g.on("pageerror", lambda e: errors.append(str(e))); g.clock.set_fixed_time("2026-12-31T10:00:00+13:00")
        g.add_init_script("delete window.showOpenFilePicker;delete window.showDirectoryPicker"); g.goto(B)
        if init: g.evaluate("p=>localStorage.setItem('brewPlanner.plan.v1',JSON.stringify(p))", init); g.reload()
        g.wait_for_selector("#review *"); return g
    def shot(g, n):
        if shots: shots.mkdir(exist_ok=True, parents=True); g.wait_for_timeout(150); g.screenshot(path=str(shots/f"{n}.png"))
    def btn(g, n, exact=True): return g.get_by_role("button", name=n, exact=exact)
    def load(g, f):
        with g.expect_file_chooser() as fc: btn(g, "Open Brewfather file…").click()
        fc.value.set_files(str(tmp/f)); g.wait_for_timeout(200)
    plan = lambda g: g.wait_for_timeout(150) or g.evaluate("JSON.parse(localStorage.getItem('brewPlanner.plan.v1'))")
    day = lambda x, kind: next(a["adj"]["day"] for a in x["acts"] if a["adj"] and a["adj"]["kind"] == kind)
    def drag(g, text, date):
        a = g.locator(".chip.adj:visible", has_text=text).first; t = g.locator(f".cell[data-date='{date}']:visible"); g.wait_for_timeout(150); t.scroll_into_view_if_needed(); a.scroll_into_view_if_needed(); a, t = a.bounding_box(), t.bounding_box()
        g.mouse.move(a["x"]+30, a["y"]+8); g.mouse.down(); g.mouse.move(a["x"]+50, a["y"]+30, steps=5); g.mouse.move(t["x"]+30, t["y"]+20, steps=5); g.mouse.up(); g.wait_for_timeout(200)
    A = page(390, 780)
    load(A, "r.json"); check("a file becomes a recipe, not a batch", len(plan(A)["recipes"]) == 1 and plan(A)["brews"] == []); shot(A, "1_recipe")
    check("the recipe list has day numbers and no dates", "Day 10" in A.locator(".pane.out").inner_text() and "Jan" not in A.locator(".pane.out").inner_text())
    check("not saved yet", "New, not saved yet" in A.locator("#review .state").inner_text()); btn(A, "Save recipe").click(); check("saved", "Saved." in A.locator("#review .state").inner_text() and btn(A, "Save recipe").is_disabled())
    btn(A, "Calendar").click(); check("a recipe can be adjusted on a calendar", A.locator(".reccal .month").is_visible()); chip = lambda g, t: g.locator(".chip.adj", has_text=t).first
    chip(A, "Dry hop").scroll_into_view_if_needed(); chip(A, "Dry hop").click(); A.get_by_label("Day (0 is brew day)").fill("12"); check("day and guide date go together", A.get_by_label("On the calendar guide").input_value() == A.evaluate("BrewCore.addDays(JSON.parse(localStorage['brewPlanner.plan.v1']).recipes[0].brewdate,12)")); shot(A, "2_edit"); btn(A, "Save").click()
    check("the change isn't in the saved recipe yet", day(plan(A)["recipes"][0], "dryhop") == 12 and day(plan(A)["recipes"][0]["saved"], "dryhop") == 10); shot(A, "3_recipe_calendar")
    btn(A, "Save as new…").click(); A.get_by_label("Name").fill("Test Pale"); btn(A, "Save").click(); check("two recipes can't share a name", A.get_by_text("already have a recipe called").is_visible()); A.get_by_label("Name").fill("My Pale"); btn(A, "Save").click(); P = plan(A)
    check("saved as a new recipe, the first left alone", [r["name"] for r in P["recipes"]] == ["Test Pale", "My Pale"] and [day(r, "dryhop") for r in P["recipes"]] == [10, 12])
    A.get_by_label("Show brew day on").fill("2027-02-06"); A.wait_for_timeout(100); check("moving the guide doesn't change the recipe", "Saved." in A.locator("#review .state").inner_text())
    btn(A, "Create batch…").click(); A.locator("dialog").get_by_label("Brew day").fill("2027-01-30"); check("it says when it runs", "Runs from Fri 29 Jan 2027" in A.locator("dialog").inner_text()); shot(A, "4_create"); btn(A, "Create batch").click(); A.wait_for_timeout(150); P = plan(A)
    check("a batch on real dates", len(P["brews"]) == 1 and P["brews"][0]["brewdate"] == "2027-01-30" and P["brews"][0]["recipeid"] == P["recipes"][1]["id"]); check("dates come first in a batch", "Thu 11 Feb · Day 12" in A.locator("#batches").inner_text()); shot(A, "5_batch")
    A.locator("#batches input[type=date]").fill("2027-01-04"); A.locator("#batches input[type=date]").blur(); A.wait_for_timeout(100); t = A.locator("#batches").inner_text()
    check("an earlier brew day moves the whole batch", "Sat 16 Jan · Day 12" in t and "Mon 4 Jan · Brew day" in t and "26 days before" not in t)
    A.locator("#batches .act", has_text="Dry hop").get_by_label("One day later").click(); check("changes show against the recipe", "Recipe: Day 12" in A.locator("#batches").inner_text() and "1 changed from the recipe" in A.locator("#batches").inner_text()); check("the recipe didn't change", day(plan(A)["recipes"][1], "dryhop") == 12)
    btn(A, "See on calendar").click(); check("on the main calendar", A.locator("#calendar .chip.adj", has_text="🍺").count() == 1 and A.locator("#calendar .chip.def").count() == 1); shot(A, "6_calendar")
    A.get_by_role("tab", name="Recipes").click(); A.get_by_label("Show brew day on").fill("2027-01-08"); A.wait_for_timeout(150); check("batches sit behind the recipe on its calendar", A.locator(".chip.behind").count() > 3); shot(A, "7_behind")
    A.get_by_label("Recipe", exact=True).select_option(label="Test Pale"); load(A, "b.json"); r = plan(A)["recipes"][-1]; check("an old brew shows on its original dates", r["name"] == "#7 Old Brew" and r["brewdate"] == "2026-11-06" and "Nov 2026" in A.locator(".reccal .calname").inner_text())
    btn(A, "Create batch…").click(); check("asks to save first", A.get_by_text("Save the recipe first?").is_visible()); btn(A, "Save, then make the batch").click(); check("a past date isn't offered for a new batch", A.locator("dialog").get_by_label("Brew day").input_value() == "2027-01-02"); btn(A, "Cancel").click()
    btn(A, "Remove recipe").click(); btn(A, "Remove").click(); check("removing a recipe leaves batches", len(plan(A)["brews"]) == 1); A.locator("#undo").click(); check("undo", len(plan(A)["recipes"]) == 3)
    check("nothing wider than the phone", A.evaluate("document.documentElement.scrollWidth<=innerWidth"))
    # a plan from version 1, with brew day moved on its own
    old = A.evaluate("()=>{const r=JSON.parse(localStorage['brewPlanner.plan.v1']).recipes[0];delete r.saved;r.brewdate='2027-02-10';r.acts.find(a=>a.key==='brew:day').adj.day=-26;return {brews:[r],events:[],current:r.id}}")
    D = page(1200, 800, old); check("an old plan is converted, and says so", D.get_by_text("Recipes and batches are now separate").is_visible() and D.get_by_text("Fixed: brew day had moved").is_visible()); shot(D, "8_converted"); P = plan(D)
    check("the brew follows brew day", P["brews"][0]["brewdate"] == "2027-01-15" and len(P["recipes"]) == 1); check("the old plan is kept", '"day":-26' in D.evaluate("localStorage['brewPlanner.plan.before_v2']"))
    D.get_by_role("tab", name="Batches").click(); check("no '26 days before brew day'", "26 days before" not in D.locator("#batches").inner_text()); shot(D, "9_wide_batch"); D.reload(); D.wait_for_selector("#batches .act"); check("converted only once", not D.get_by_text("Recipes and batches are now separate").is_visible())
    D.get_by_role("tab", name="Recipes").click(); btn(D, "Calendar").click(); drag(D, "🍺", "2027-01-20"); P = plan(D); check("dragging brew day in a recipe only moves the guide", P["recipes"][0]["brewdate"] == "2027-01-20" and P["brews"][0]["brewdate"] == "2027-01-15" and "Saved." in D.locator("#review .state").inner_text())
    D.locator(".reccal").get_by_label("Later", exact=True).click(); drag(D, "Cold crash", "2027-02-05"); check("dragging an activity changes the recipe", day(plan(D)["recipes"][0], "crash") == 16 and "Changes not saved" in D.locator("#review .state").inner_text()); shot(D, "10_wide_recipe")
    D.get_by_role("tab", name="Batches").click(); D.locator("#batches input[type=date]").fill("2027-02-01"); D.locator("#batches input[type=date]").blur(); D.get_by_role("tab", name="Calendar").click(); drag(D, "🍺", "2027-02-03"); P = plan(D); check("dragging brew day in a batch moves the whole batch", P["brews"][0]["brewdate"] == "2027-02-03" and day(P["brews"][0], "brewday") == 0 and day(P["brews"][0], "dryhop") == 10)
    D.get_by_role("tab", name="Settings").click(); check("settings open", D.get_by_text("Move brew day…").count() == 1)
    check("no errors: " + "; ".join(errors[:4]), not errors); b.close()
print(ok, "checks passed")
