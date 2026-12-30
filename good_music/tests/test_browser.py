"""Runs the whole add-on against a stand-in YouTube page (Chromium with a pretend Firefox add-on system).
   python3 good_music/tests/test_browser.py [folder for screenshots]
It checks Good Music's own behaviour. It can't check that real YouTube pages still look the way the code expects."""
import asyncio, datetime, json, pathlib, subprocess, sys, tempfile
from urllib.parse import urlparse, parse_qs
from playwright.async_api import async_playwright
EXT = pathlib.Path(__file__).resolve().parent.parent / "extension"
SHOTS = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else None
tmp = pathlib.Path(tempfile.mkdtemp())
subprocess.run(["ffmpeg","-v","error","-f","lavfi","-i","testsrc=size=320x180:rate=10","-f","lavfi","-i","sine=440","-t","6","-c:v","libvpx","-c:a","libvorbis",str(tmp/"v.webm")], check=True)
VID = (tmp/"v.webm").read_bytes()
SONGS = {  # id: title, channel, handle, seconds as YouTube reports them, description
 "good0000001": ("Star Band - Blue Night (Official Video)","Star Band","@starband",6,"A song"),
 "good0000002": ("Second Tune","Star Band - Topic","@starband",6,""),
 "good0000003": ("Third Tune","Other","@other",6,""),
 "long0000001": ("Very Long Song","Other","@other",900,""),
 "albm0000001": ("Star Band - Night Sky (Full Album)","Star Band","@starband",2400,"0:00 One\n10:00 Two\n20:00 Three"),
 "comp0000001": ("Hits","Clips","@clips",300,"\n".join(f"{i//2}:{i%2*30:02d} Song {i}" for i in range(10))),
 "slop0000001": ("Robot Song","Bot","@SLOP_HANDLE",200,""),
 "mixx0000001": ("Pop Mix 2026","Other","@other",200,""),
}
def tile(i):
    t,c,h,s,_ = SONGS[i]
    return f"<ytm-video-with-context-renderer style='display:block;padding:10px;min-height:90px;background:#fff;margin:6px'><a href='/watch?v={i}'><h3>{t}</h3><ytm-thumbnail-overlay-time-status-renderer>{s//60}:{s%60:02d}</ytm-thumbnail-overlay-time-status-renderer></a><a href='/{h}'><span class='ytm-badge-and-byline-item-byline'>{c}</span></a></ytm-video-with-context-renderer>"
def yt(url):
    u = urlparse(url); q = parse_qs(u.query)
    if u.path == "/watch":
        return f"""<html><head><meta name=viewport content='width=device-width'><title>x - YouTube</title></head><body style='margin:0;background:#eee'><ytm-mobile-topbar-renderer>YouTube bar</ytm-mobile-topbar-renderer>
        <div id=movie_player class=html5-video-player><video class=html5-main-video style='width:100%' playsinline></video></div><ytm-item-section-renderer style='display:block'>{''.join(map(tile,['mixx0000001','long0000001','good0000002','good0000003']))}</ytm-item-section-renderer>
        <script>const S={json.dumps(SONGS)};let id={json.dumps(q['v'][0])};const p=document.getElementById('movie_player'),v=p.firstChild;
        p.getPlayerResponse=()=>({{videoDetails:{{videoId:id,title:S[id][0],author:S[id][1],channelId:'UCx',lengthSeconds:String(S[id][3]),shortDescription:S[id][4]}},microformat:{{playerMicroformatRenderer:{{ownerProfileUrl:'http://www.youtube.com/'+S[id][2]}}}}}});
        p.loadVideoById=(n)=>{{id=n;window.loads=(window.loads||0)+1;v.src='/v.webm?'+n;v.play()}};v.src='/v.webm';v.play().catch(()=>{{}});</script></body></html>"""
    return f"<html><head><meta name=viewport content='width=device-width'></head><body style='margin:0;background:#eee'><ytm-mobile-topbar-renderer>YouTube bar</ytm-mobile-topbar-renderer>{''.join(tile(i) for i in SONGS)}<ytm-reel-shelf-renderer>SHORTS</ytm-reel-shelf-renderer></body></html>"

BG = """window.__s={};const L=()=>({f:[],addListener(x){this.f.push(x)}});window.browser={runtime:{getURL:p=>'https://gm.test/'+p,getManifest:()=>({version:'0.10.0'}),onStartup:L(),onInstalled:L(),onMessage:L()},
extension:{isAllowedIncognitoAccess:async()=>false},browserAction:{onClicked:L()},
storage:{local:{get:async k=>{const o={};for(const x of [].concat(k))if(x in __s)o[x]=JSON.parse(__s[x]);return o},set:async o=>{for(const k in o)__s[k]=JSON.stringify(o[k])},remove:async k=>{for(const x of [].concat(k))delete __s[x]}}},
tabs:{create:async()=>{},query:async()=>[],update:async(id,o)=>{__tab('update',id,o.url)},remove:async id=>{__tab('remove',id,'')},onCreated:L(),onUpdated:L()}};"""
PAGE = """window.__awake=0;try{Object.defineProperty(navigator,'wakeLock',{value:{request:async()=>{window.__awake++;return {addEventListener(){},release(){window.__awake--}}}}})}catch(e){}window.browser={runtime:{getManifest:()=>({version:'0.10.0'}),getURL:p=>'https://gm.test/'+p,sendMessage:async m=>JSON.parse(await __send(JSON.stringify(m)))}};"""

async def main():
    ok = 0
    def check(name, cond):
        nonlocal ok
        if not cond: raise SystemExit("FAILED: " + name)
        ok += 1; print("  ok", name)
    slop = next(l for l in (EXT/"data/slop_channels.txt").read_text().splitlines() if l.startswith("@") and l.isascii() and l[1:].isalnum())
    SONGS["slop0000001"] = SONGS["slop0000001"][:2] + (slop,) + SONGS["slop0000001"][3:]
    async with async_playwright() as p:
        b = await p.chromium.launch(args=["--autoplay-policy=no-user-gesture-required"])
        off = 12 - datetime.datetime.now(datetime.timezone.utc).hour   # run as if it's about noon, so bedtime doesn't get in the way
        tz = f"Etc/GMT{-off:+d}" if off else "Etc/GMT"
        here = {"latitude":-43.5,"longitude":172.7,"accuracy":10}; far = {"latitude":-43.51,"longitude":172.7,"accuracy":10}
        bgc = await b.new_context(timezone_id=tz, geolocation=here, permissions=["geolocation"]); bg = await bgc.new_page()
        ctx = await b.new_context(timezone_id=tz, geolocation=here, permissions=["geolocation"], viewport={"width":390,"height":780}, device_scale_factor=2)
        tabs, removed, errors = {}, [], []
        async def tabop(_s, op, i, url):
            if op == "remove": removed.append(i); return
            async def go():
                try: await tabs[i].goto(url)
                except Exception as e:
                    if "interrupted" not in str(e) and "ERR_ABORTED" not in str(e): print("nav", e)
            asyncio.get_event_loop().create_task(go())
        await bgc.expose_binding("__tab", tabop)
        async def files(route):
            f = EXT/urlparse(route.request.url).path.lstrip("/")
            await route.fulfill(path=str(f)) if f.is_file() else await route.fulfill(body="<html></html>", content_type="text/html")
        async def youtube(route):
            u = route.request.url
            if "v.webm" in u: await route.fulfill(body=VID, content_type="video/webm")
            else: await route.fulfill(body=yt(u), content_type="text/html")
        for c in (bgc, ctx): await c.route("https://gm.test/**", files)
        await ctx.route("https://m.youtube.com/**", youtube)
        await bg.add_init_script(BG); bg.on("pageerror", lambda e: (errors.append("bg " + str(e)), print("BG ERROR", e)))
        await bg.goto("https://gm.test/blank")
        for f in ("core.js","background.js"): await bg.add_script_tag(path=str(EXT/f))
        async def send(src, m):
            i = next(k for k,v in tabs.items() if v == src["page"])
            return await bg.evaluate("async([m,i])=>JSON.stringify(await browser.runtime.onMessage.f[0](JSON.parse(m),{tab:{id:i}})??null)", [m, i])
        await ctx.expose_binding("__send", send)
        css = json.dumps((EXT/"good_music.css").read_text())
        content = "\n".join((EXT/f).read_text() for f in ("core.js","themes.js","sign.js","good_music.js"))
        await ctx.add_init_script(PAGE + "if(location.hostname.endsWith('youtube.com')){const go=()=>{const s=document.createElement('style');s.textContent="+css+";document.documentElement.append(s);\n"+content+"\n};if(document.documentElement)go();else new MutationObserver((_,o)=>{if(document.documentElement){o.disconnect();go()}}).observe(document,{childList:true});}")
        async def tab(i, url):
            pg = await ctx.new_page(); tabs[i] = pg
            pg.on("pageerror", lambda e: (errors.append(str(e)), print("PAGE ERROR", e)))
            await pg.goto(url); return pg
        n = 0
        async def shot(pg, name):
            if SHOTS: SHOTS.mkdir(exist_ok=True, parents=True); await pg.wait_for_timeout(350); await pg.screenshot(path=str(SHOTS/f"{name}.png"))
        async def bgm(m, i=1): return json.loads(await bg.evaluate("async([m,i])=>JSON.stringify(await browser.runtime.onMessage.f[0](m,{tab:{id:i}})??null)", [m, i]))
        SIGN = [[20,20,80,110,140,20]]
        async def unlock(): await bgm({"m":"unlock","pin":"2468"}); return await bgm({"m":"sign","s":SIGN})
        async def scribble(pg):
            r = await pg.locator(".gm-pad").bounding_box(); X = lambda f: r["x"]+r["width"]*f; Y = lambda f: r["y"]+r["height"]*f
            for pts in ([(.2,.8),(.2,.2),(.4,.2),(.4,.5),(.2,.5)],[(.55,.2),(.55,.8)],[(.75,.25),(.6,.5),(.75,.8)]):
                await pg.mouse.move(X(pts[0][0]),Y(pts[0][1])); await pg.mouse.down()
                for a,c in pts[1:]: await pg.mouse.move(X(a),Y(c), steps=5)
                await pg.mouse.up()
        async def st(): return (await bgm({"m":"view"}))["st"]
        async def until(f, secs=12, what=""):
            for _ in range(int(secs*5)):
                if await f(): return True
                await asyncio.sleep(.2)
            print("timed out:", what, await st(), [t.url for t in tabs.values()]); return False
        A = await tab(1, "https://gm.test/app.html")
        on_app = lambda: A.url.startswith("https://gm.test/app.html")

        print("Setting up")
        await A.wait_for_selector("text=Who's listening?"); await shot(A, "01_setup")
        await A.get_by_label("Name 1").fill("Ava"); await A.get_by_label("Name 2").fill("Ben")
        await A.get_by_label("PIN", exact=True).fill("2468"); await A.get_by_label("PIN again").fill("2467"); await A.get_by_text("Start Good Music").click()
        check("different PINs are refused", await A.get_by_text("don't match").is_visible())
        await A.get_by_label("PIN again").fill("2468"); await A.get_by_text("Start Good Music").click()
        await A.wait_for_selector("text=What would you like to hear?"); await shot(A, "02_search")
        check("PIN isn't stored readable", "2468" not in await bg.evaluate("JSON.stringify(__s)"))
        check("settings can't be changed without the PIN", (await bgm({"m":"set","set":{"limits":False}})).get("error") == "locked")
        check("wrong PIN refused", not (await bgm({"m":"unlock","pin":"1111"}))["ok"])
        await bgm({"m":"unlock","pin":"2468"}); check("the PIN alone isn't enough", (await bgm({"m":"set","set":{}})).get("error") == "locked")
        check("a dot isn't a signature", "initials" in (await bgm({"m":"sign","s":[[5,5]]}))["error"]); check("signing without the PIN does nothing", (await bgm({"m":"lock"})) == {} and "error" in await bgm({"m":"sign","s":SIGN}))
        await unlock(); await bgm({"m":"set","set":{"searchSecs":15,"failWaitSecs":5,"bedtime":False}}); await bgm({"m":"lock"})

        print("Searching")
        await A.goto("https://m.youtube.com/"); check("YouTube's home page goes to Good Music", await until(lambda: aio(on_app())))
        await A.get_by_label("Song or artist").fill("blue night"); await A.locator(".card .btn", has_text="Search").click()
        await A.wait_for_url("**/results**"); await A.wait_for_selector("#gm-bar"); await A.wait_for_timeout(1800)
        vis = lambda i: A.locator(f"ytm-video-with-context-renderer:has(a[href='/watch?v={i}'])").is_visible()
        check("good songs show", await vis("good0000001"))
        for i in ("long0000001","slop0000001","mixx0000001"): check(i[:4] + " is hidden", not await vis(i))
        check("a full album shows, though it's 40 minutes", await vis("albm0000001"))
        check("Shorts are hidden", not await A.get_by_text("SHORTS").is_visible())
        await A.wait_for_timeout(1500); check("no clock until the first touch", (await st())["fresh"] and "from your first touch" in await A.locator("#gm-bar-text").inner_text()); await shot(A, "03a_untouched")
        await bg.evaluate("(()=>{const d=Date.now;Date.now=()=>d()+600000;tick();Date.now=d})()"); check("ten untouched minutes don't use up the search", (await st())["k"] == "searching")
        await A.mouse.click(385, 300); await A.wait_for_timeout(400); check("the first touch starts it", not (await st()).get("fresh"))
        check("countdown shows", "to pick a song" in await A.locator("#gm-bar-text").inner_text()); await shot(A, "03_results")
        await A.locator("ytm-video-with-context-renderer:has(a[href='/watch?v=good0000002']) .gm-tile-add").click()
        await A.get_by_placeholder("New playlist name").fill("Game night"); await shot(A, "04_add"); await A.get_by_text("Make and add").click()
        await A.wait_for_selector("text=Added to Game night")
        check("album opened: allowed, and blocked as too long with the setting off", await bg.evaluate("""(()=>{const keep=stats().st,up=browser.tabs.update;browser.tabs.update=async()=>{};const v={id:'albm0000001',title:'Star Band - Night Sky (Full Album)',author:'Star Band',secs:2400,stamps:3};
          const go=on=>{cur().settings.albums=on;stats().st=GM.startSong(v.id,'pick',Date.now());return details({v},1).go||'plays'};const r=[go(true),go(false)];cur().settings.albums=true;stats().st=keep;toast='';browser.tabs.update=up;return r.join()})()""") == "plays,app")
        await A.locator("a[href='/watch?v=comp0000001']").click()
        check("a compilation is found out when opened, and it's back to the results", await until(lambda: aio("/results" in A.url), 8))
        check("with a message", await A.wait_for_selector("text=lots of clips") is not None)
        check("search clock wasn't restarted", (await st())["k"] == "searching")
        check("search runs out into a wait", await until(lambda: kind(st, "waiting"), 20) and await until(lambda: aio(on_app())))
        await A.wait_for_selector("text=No song picked in time"); await shot(A, "05_wait")
        check("no searching during the wait", (await bgm({"m":"search","q":"x"})).get("setup") and (await st())["k"] == "waiting")
        check("search opens again", await until(lambda: kind(st, "idle"), 8))

        print("Playing, autoplay and favourites")
        await unlock(); await bgm({"m":"set","set":{"searchSecs":60,"autoplayMax":1}})
        await A.wait_for_selector("text=What would you like to hear?")
        await A.get_by_label("Song or artist").fill("blue night"); await A.get_by_label("Song or artist").press("Enter"); await A.wait_for_url("**/results**"); await A.wait_for_selector("#gm-bar")
        await A.locator("a[href='/watch?v=good0000001']").click(); await A.wait_for_url("**/watch**"); await A.wait_for_timeout(1800)
        check("suggestions are hidden", not await A.locator("ytm-item-section-renderer").is_visible())
        check("title is tidied", "Blue Night · Star Band" in await A.locator("#gm-bar-text").inner_text()); await shot(A, "06_playing")
        await A.evaluate("document.querySelector('video').currentTime=5.8"); await A.wait_for_timeout(300)
        check("can't skip to the end", await A.evaluate("document.querySelector('video').currentTime") < 5)
        B = await tab(2, "https://m.youtube.com/results?search_query=x")
        check("a second tab can't search meanwhile", await until(lambda: aio(B.url.startswith("https://gm.test")))); await B.wait_for_selector("text=isn't finished"); await shot(B, "07_not_finished"); await B.close(); del tabs[2]
        check("autoplay goes on to an allowed song, without leaving the page", await until(lambda: field(st, "vid", "good0000002"), 12) and await until(lambda: A.evaluate("window.loads===1"), 3))
        check("autoplay stops at the limit", await until(lambda: kind(st, "idle"), 14) and await until(lambda: aio(on_app())))
        F = (await bgm({"m":"lists"}))["favs"]
        check("only the searched-for song became a favourite", list(F) == ["good0000001"] and F["good0000001"]["title"] == "Blue Night" and F["good0000001"]["plays"] == 1)

        print("Votes and searching own songs")
        await bg.evaluate("setSt(GM.idle());upNext=null"); idA, idB = [x["id"] for x in await bgm({"m":"profiles"})]
        await bgm({"m":"play","vid":"good0000001"}); await A.wait_for_url("**/watch**"); await A.wait_for_timeout(1500)
        await A.get_by_label("Vote on this song").click(); await A.get_by_text("Love it").wait_for(); await shot(A, "21_vote"); await A.get_by_text("Love it").click(); await A.get_by_label("Your vote: Love it").wait_for(); await shot(A, "21a_voted")
        check("a vote is saved from the song's page", (await bgm({"m":"view"}))["votes"]["mine"] == 2); await bg.evaluate("setSt(GM.idle())"); await A.goto("https://gm.test/app.html")
        V2 = lambda i,t,n: bgm({"m":"vote","v":{"id":i,"title":t,"artist":"Other","secs":6},"n":n}); vids = lambda L: [x["id"] for x in L]; S = lambda k: bgm({"m":"songs","scope":k})
        await V2("good0000003","Third Tune",1); await V2("good0000002","Second Tune",-2); check("nonsense votes are refused", "error" in await V2("good0000002","x",7) and "error" in await V2("../bad","x",1))
        check("one vote isn't both", await S("both") == []); await bg.evaluate("i=>{meta.current=i}", idB)
        await V2("good0000001","Blue Night",1); await V2("good0000003","Third Tune",-1); await V2("good0000002","Second Tune",None); check("each person has their own vote", (await S("rated"))[0]["votes"] == {"mine":1,"others":[["Ava",2]]})
        await bg.evaluate("i=>{meta.current=i}", idA); check("both like only the one nobody voted down", vids(await S("both")) == ["good0000001"]); check("rated is best first", vids(await S("rated")) == ["good0000001","good0000003","good0000002"])
        await A.reload(); await A.get_by_text("What would you like to hear?").wait_for(); chip = lambda n: A.locator(".chip", has_text=n)
        for n in ("Playlists","Played before","Rated","We both like"): await chip(n).click(); await A.locator(".song").first.wait_for(); await shot(A, "22_" + n.split()[0].lower())
        check("others' votes show", await A.get_by_text("Ben: Like it").is_visible()); await chip("Rated").click(); await A.locator(".song").nth(2).wait_for(); await A.get_by_label("Song or artist").fill("tune THIRD"); await A.wait_for_timeout(200)
        check("typing narrows it down, without YouTube", await A.locator(".song").count() == 1 and on_app()); await A.get_by_label("Song or artist").press("Enter"); check("and the YouTube search isn't used up", (await st())["k"] == "idle")
        await A.locator(".song").get_by_label("Your vote on Third Tune").click(); await A.get_by_text("Take my vote back").click(); await A.get_by_label("Vote on Third Tune", exact=True).wait_for(); check("a vote can be taken back", (await S("rated"))[1]["votes"].get("mine") is None)
        await A.get_by_label("Play Third Tune").click(); await A.wait_for_url("**/watch**"); check("a rated song plays from there", (await st())["vid"] == "good0000003")
        await bg.evaluate("setSt({k:'waiting',until:Date.now()+60000})"); await A.goto("https://gm.test/app.html"); await A.get_by_label("Play Second Tune").wait_for(); check("own songs can be searched during a wait, but not YouTube", await chip("All of YouTube").count() == 0); await shot(A, "23_wait_search")
        check("autoplay slider needs the PIN", (await bgm({"m":"lock"})) == {} and (await bgm({"m":"set","set":{"together":100}})).get("error") == "locked")
        await unlock(); await bgm({"m":"set","set":{"together":100}}); await bg.evaluate("i=>{RATES['good0000002'].v={[i[0]]:1,[i[1]]:2}}", [idA,idB]); await bg.evaluate("setSt(GM.idle())")
        await bgm({"m":"play","vid":"good0000003"}); await A.wait_for_url("**/watch**"); check("autoplay picks one we both like", await until(lambda: aio2(st, lambda x: x.get("src") == "auto" and x["vid"] in ("good0000001","good0000002")), 14)); await bgm({"m":"set","set":{"together":0}})
        await bg.evaluate("setSt(GM.idle());upNext=null"); await A.goto("https://gm.test/app.html"); await chip("All of YouTube").click() if await chip("All of YouTube").count() else None

        print("Album track")
        for u, want in (("&list=OLAK5uy_abc", "playing"), ("&list=PLabc", "searching")):
            await bg.evaluate("setSt(GM.startSearch(cur().settings,Date.now(),'https://m.youtube.com/results?search_query=x'))")
            await A.goto("https://m.youtube.com/watch?v=long0000001" + u); await A.wait_for_timeout(2500)
            check("a long song opened from " + ("an album plays" if want == "playing" else "an ordinary list doesn't"), (await st())["k"] == want)
        await bg.evaluate("setSt(GM.idle());toast=''"); await A.goto("https://gm.test/app.html")

        print("Leaving early")
        await A.wait_for_selector("text=What would you like to hear?"); await A.get_by_label("Song or artist").fill("x"); await A.get_by_label("Song or artist").press("Enter"); await A.wait_for_url("**/results**"); await A.wait_for_selector("#gm-bar")
        await A.locator("a[href='/watch?v=good0000003']").click(); await A.wait_for_url("**/watch**"); await A.wait_for_timeout(2500)
        await A.get_by_label("Good Music home").click(); await A.wait_for_selector("text=isn't finished")
        check("still locked after leaving", not (await bgm({"m":"view"}))["canSearch"])
        check("opens once the song's time is up", await until(lambda: kind(st, "idle"), 60))
        check("a song left early isn't a favourite", "good0000003" not in (await bgm({"m":"lists"}))["favs"])

        print("Playlist and game mode")
        lid = (await bgm({"m":"lists"}))["playlists"][0]["id"]
        await bgm({"m":"listAdd","id":lid,"v":{"id":"good0000003","title":"Third Tune","artist":"Other","secs":6}})
        check("the same song isn't added twice", "already" in (await bgm({"m":"listAdd","id":lid,"v":{"id":"good0000003","title":"T","artist":"O","secs":6}}))["error"])
        await unlock(); await bgm({"m":"set","set":{"autoplay":False,"gameDelay":2}}); await bgm({"m":"lock"})
        await A.locator("nav button", has_text="Playlists").click(); await A.wait_for_selector("text=Game night"); await shot(A, "08_playlists")
        await A.get_by_label("Quick settings").click(); await A.wait_for_selector("text=Colours"); await shot(A, "09_quick"); await A.get_by_role("switch").click(); await A.wait_for_timeout(400)
        check("game mode goes on without the PIN", (await bgm({"m":"view"}))["game"]); check("but not off", (await bgm({"m":"gameOff"})).get("error") == "locked"); await A.get_by_label("Close").click()
        await A.get_by_label("Play Game night").click(); await A.wait_for_url("**/watch**"); await A.wait_for_timeout(1300)
        check("bright at first", not await A.evaluate("!!document.querySelector('#gm-dim.gm-on')"))
        check("no saved places, so it doesn't hold the screen awake", await A.evaluate("window.__awake") == 0)
        await bg.evaluate("meta.places=[{name:'t',lat:-43.5,lon:172.7}];checkNear(true)")
        check("then dims", await until(lambda: A.evaluate("!!document.querySelector('#gm-dim.gm-on')"), 5)); await A.wait_for_timeout(1000)
        check("the next song starts by itself with autoplay off", await until(lambda: field(st, "vid", "good0000003"), 10)); await A.wait_for_timeout(1500)
        check("held awake at a saved place", await A.evaluate("window.__awake") == 1); await bg.evaluate("meta.places=[];near=false")
        check("and stays dim", await A.evaluate("!!document.querySelector('#gm-dim.gm-on')"))
        lit = lambda e="#gm-dim": A.evaluate("e=>getComputedStyle(document.querySelector(e+' .gm-lit')).opacity", e)
        async def slide(e, part=1):
            k = await A.locator(e + " .gm-knob").bounding_box(); w = await A.locator(e + " .gm-track").bounding_box(); y = k["y"] + 22
            await A.mouse.move(k["x"]+22, y); await A.mouse.down(); await A.mouse.move(k["x"]+22+(w["width"]-52)*part, y, steps=6); await A.mouse.up()
        check("all dark until it's touched", await lit() == "0"); await slide("#gm-dim"); await A.wait_for_timeout(400)
        check("a swipe only lights it up", await lit() == "1" and not await A.locator(".gm-sheet").count()); txt = await A.locator("#gm-dim").inner_text(); print("    ", txt.split("\n"))
        check("it says dark mode is on and for how long", "Dark mode is on" in txt and "0:0" in txt and "to go" in txt); check("the rest stays black", await A.evaluate("getComputedStyle(document.querySelector('#gm-dim')).backgroundColor") == "rgb(0, 0, 0)"); await shot(A, "10_dimmed")
        await slide("#gm-dim", .4); check("half a slide does nothing", not await A.locator(".gm-sheet").count()); await slide("#gm-dim"); await A.get_by_label("PIN", exact=True).fill("2468"); await A.get_by_text("OK", exact=True).click(); await A.locator(".gm-pad").wait_for()
        check("still dim until it's signed for", await A.evaluate("!!document.querySelector('#gm-dim.gm-on')")); await scribble(A); await shot(A, "10a_sign_youtube"); await A.locator(".gm-sheet").get_by_text("Done", exact=True).click(); await A.wait_for_timeout(700)
        check("the PIN brightens it", not await A.evaluate("!!document.querySelector('#gm-dim.gm-on')"))
        await A.evaluate("document.querySelector('video').currentTime=0"); await A.get_by_label("Black screen").click(); await A.wait_for_timeout(500); check("the black screen says so too", await lit("#gm-black") == "1" and "Black screen is on" in await A.locator("#gm-black").inner_text()); await shot(A, "10b_black")
        await slide("#gm-black"); check("and slides away without a PIN", not await A.locator("#gm-black").is_visible())
        check("the playlist stops at its end", await until(lambda: kind(st, "idle"), 14) and await until(lambda: aio(on_app())))
        d = list((await bgm({"m":"stats"}))["days"].values())[0]
        check(f"listening was counted ({d['total']:.0f}s, {d['dark']:.0f}s dark)", 20 < d["total"] < 45 and 3 < d["dark"] < d["total"])

        print("Out and about, phone not touched")
        await unlock(); await bgm({"m":"gameOff"}); await A.locator("nav button", has_text="Playlists").click(); await A.get_by_label("Play Game night").click(); await A.wait_for_url("**/watch**"); await A.wait_for_timeout(1500)
        await A.evaluate("(()=>{const d=Date.now;Date.now=()=>d()+(window.__skip||0);window.__skip=180000})()")
        await A.wait_for_selector("text=Tap for the next song", timeout=15000); await A.wait_for_timeout(1500)
        check("the music stops, so the phone can lock", await A.evaluate("document.querySelector('video').paused && !window.loads")); await shot(A, "18_stopped")
        await bg.evaluate("setSt(GM.idle())"); await A.get_by_text("Tap for the next song").click(); check("a tap carries on, even much later", await until(lambda: A.evaluate("window.loads===1&&!document.querySelector('video').paused"), 5))
        check("then it ends as usual", await until(lambda: kind(st, "idle"), 14) and await until(lambda: aio(on_app())))

        print("Bedtime, profiles and tabs")
        await unlock(); await bgm({"m":"gameOff"})
        now = await bg.evaluate("[new Date().getHours(),new Date().getMinutes()]"); hm = lambda m: f"{m//60%24:02d}:{m%60:02d}"; base = now[0]*60+now[1]
        await bgm({"m":"set","set":{"bedtime":True,"bedAt":hm(base+15),"wakeAt":hm(base+200)}}); await A.reload(); await A.wait_for_selector("text=Nearly bedtime", timeout=70000); await shot(A, "11_warning"); await A.get_by_label("Close").click()
        await bgm({"m":"set","set":{"bedAt":hm(base-60),"wakeAt":hm(base+200)}}); await A.wait_for_selector("text=Good night!"); await shot(A, "12_night")
        await A.goto("https://m.youtube.com/watch?v=good0000001"); check("nothing plays after bedtime", await until(lambda: aio(on_app())))
        await bgm({"m":"bedOk","on":True}); check("the PIN opens it", not (await bgm({"m":"view"}))["bed"])
        await bgm({"m":"set","set":{"bedtime":False}})
        ps = await bgm({"m":"profiles"}); await bgm({"m":"profileGo","id":ps[1]["id"],"pin":True}); L = await bgm({"m":"lists"})
        check("the other profile is separate", L["playlists"] == [] and L["favs"] == {}); await bgm({"m":"profileGo","id":ps[0]["id"],"pin":True})
        bgtab = lambda url, inc=False: bg.evaluate("([u,i])=>browser.tabs.onUpdated.f[0](1,{url:u},{id:1,url:u,incognito:i})", [url, inc])
        await A.goto("about:blank"); await bgtab("https://www.example.com/"); check("another website goes to Good Music", await until(lambda: aio(on_app()))); await A.wait_for_selector("text=Only YouTube is open here")
        await bg.evaluate("browser.tabs.onCreated.f[0]({id:9,url:'about:privatebrowsing',incognito:true})"); check("private tabs are closed", await until(lambda: aio(9 in removed)))

        print("Screens")
        await A.get_by_role("button", name="Favourites").first.click(); await A.wait_for_selector("text=Blue Night"); await shot(A, "13_favourites")
        await A.get_by_role("button", name="Listening").click(); await A.wait_for_selector("text=This week"); await shot(A, "14_listening")
        await A.get_by_label("PIN settings").click(); await A.get_by_label("PIN", exact=True).fill("2468"); await A.get_by_text("OK", exact=True).click(); await A.locator(".gm-pad").wait_for()
        await A.get_by_text("Done", exact=True).click(); check("an empty signature is refused", await A.wait_for_selector("text=in the box") is not None)
        await scribble(A); await A.get_by_text("Start again").click(); check("start again clears it", await A.locator(".gm-pad path").count() == 0); await scribble(A); await shot(A, "19_sign"); await A.get_by_text("Done", exact=True).click(); await A.wait_for_selector("text=Longest video")
        if SHOTS: await A.screenshot(path=str(SHOTS/"15_settings.png"), full_page=True)
        await A.get_by_label("Longest video").fill("8"); await A.get_by_label("Longest video").press("Tab"); await A.wait_for_timeout(400); check("a setting saves", (await bgm({"m":"view"}))["set"]["maxMins"] == 8)
        sw = A.get_by_role("switch", name="Albums can be any length"); check("albums setting is on to start with", await sw.get_attribute("aria-checked") == "true"); await sw.scroll_into_view_if_needed(); await shot(A, "15a_albums"); await sw.click(); await A.wait_for_timeout(400)
        check("and switches off", (await bgm({"m":"view"}))["set"]["albums"] is False); await A.get_by_role("switch", name="Albums can be any length").click(); await A.wait_for_timeout(400)
        sl = A.get_by_label("What autoplay picks"); await sl.scroll_into_view_if_needed(); await sl.fill("50"); await A.wait_for_timeout(400); check("the slider saves", (await bgm({"m":"view"}))["set"]["together"] == 50 and "5 in 10" in await A.locator("#mix").inner_text()); await A.get_by_label("What autoplay picks").scroll_into_view_if_needed(); await shot(A, "24_slider")
        check("adding a place", await A.get_by_text("No places yet").is_visible()); await A.get_by_text("Add where I am now").click(); await A.get_by_text("Save this place").click(); await A.get_by_label("Remove Home").wait_for()
        await A.wait_for_timeout(500); check("awake allowed at home", (await bgm({"m":"view"}))["near"])
        await bgc.set_geolocation(far); await bg.evaluate("checkNear(true)"); await A.wait_for_timeout(500); check("not 1 km away", not (await bgm({"m":"view"}))["near"])
        if SHOTS: await A.get_by_text("Keeping the screen awake").scroll_into_view_if_needed(); await shot(A, "17_places")
        await A.get_by_text("See the log").click(); await A.wait_for_selector(".log li"); await shot(A, "16_log"); log = await A.locator(".log").inner_text()
        for w in ("Searched for: blue night","Picked: Blue Night by Star Band","Finished: Blue Night","Search ended with no song picked","Left before the end: Third Tune","Private tab closed","Sent back from another website: www.example.com","Blocked (compilation)"): check("log: " + w, w in log)
        await A.get_by_label("Close", exact=True).click(); await bgm({"m":"clear","what":"log"}); await A.get_by_text("See the signatures").click(); await A.wait_for_selector(".signed svg"); await shot(A, "20_signatures")
        first = await A.locator(".signed").first.inner_text(); check("signature shows what was changed", "longest video (minutes) from 6 to 8" in first and "Place added" in first and "PIN settings, on Ava" in first)
        check("clearing the log leaves the signatures, and says so", "Log cleared" in (await bgm({"m":"signs"}))[0]["did"][-1]); check("the signature is drawn", await A.locator(".signed").first.locator("path").count() == 3)
        check("brightening is there too", any("brightened" in " ".join(x["did"]) for x in await bgm({"m":"signs"})))
        await bg.evaluate("SIGNS[0].t-=8*864e5"); n0 = await bg.evaluate("SIGNS.length"); check("gone after a week", len(await bgm({"m":"signs"})) == n0-1)
        await A.get_by_label("Close", exact=True).click(); await A.get_by_text("Done", exact=True).click(); await A.wait_for_timeout(500)
        check("signatures need the PIN", (await bgm({"m":"signs"})).get("error") == "locked"); check("places need the PIN", (await bgm({"m":"placeAdd","name":"X","lat":1,"lon":1,"acc":5})).get("error") == "locked"); check("leaving the settings locks them", (await bgm({"m":"set","set":{}})).get("error") == "locked")
        wide = []
        for t in await A.evaluate("GM.THEMES"):
            await bgm({"m":"look","theme":t}); await A.reload(); await A.locator("nav button", has_text="Playlists").click(); await A.wait_for_selector("text=Game night"); await shot(A, "theme_" + t)
            if await A.evaluate("document.documentElement.scrollWidth>innerWidth"): wide.append(t)
        check("no theme is wider than the screen", not wide)

        print("Changing user, and a small screen")
        await bgm({"m":"lock"}); who = lambda: bgm({"m":"view"}); PW = " é😀 'x\" 1"
        async def pick(n): await A.locator(".user", has_text=n).click()
        check("no password, no change", "error" in await bgm({"m":"profileGo","id":ps[1]["id"]}) and "error" in await bgm({"m":"profileGo","id":ps[1]["id"],"pin":True}) and (await who())["name"] == "Ava")
        await A.get_by_label("Change user", exact=True).click(); await pick("Ben"); f = lambda n: A.get_by_label(n, exact=True)
        await f("New password").fill(PW); await f("New password again").fill("x"); await A.get_by_text("Save and change user").click(); check("two different passwords are refused", await A.get_by_text("don't match").is_visible())
        await f("New password again").fill(PW); await f("Hint, shown after a wrong try").fill("is " + PW); await A.get_by_text("Save and change user").click(); await A.wait_for_selector("text=gives the password away")
        await f("Hint, shown after a wrong try").fill("the usual"); await A.get_by_text("Save and change user").click(); await A.wait_for_selector("text=on Ben's profile")
        check("first time: choose a password, any characters", (await who())["name"] == "Ben"); check("settings still need the PIN", (await bgm({"m":"set","set":{}})).get("error") == "locked"); check("adding a user still needs the PIN", (await bgm({"m":"profileAdd","name":"Z"})).get("error") == "locked"); check("clearing a password needs the PIN", (await bgm({"m":"pwClear","id":ps[1]["id"]})).get("error") == "locked")
        check("the password isn't stored or sent", "the usual" in await bg.evaluate("JSON.stringify(__s)") and "\U0001F600" not in await bg.evaluate("JSON.stringify(__s)") and "salt" not in json.dumps([await bgm({"m":"profiles"}), await who(), await bgm({"m":"lists"})]))
        await A.get_by_label("Ben, change user").click(); await pick("Ava"); await f("New password").fill("a"); await f("New password again").fill("a"); await f("New password again").press("Enter"); await A.wait_for_timeout(400); check("one character is enough", (await who())["name"] == "Ava")
        await A.get_by_label("Change user", exact=True).click(); await pick("Ben"); check("no hint yet", not await A.get_by_text("the usual").is_visible()); await f("Password").fill(PW.strip()); await A.locator(".box .btn").click(); await A.wait_for_selector("text=Hint: the usual"); check("a wrong try shows the hint and changes nothing", (await who())["name"] == "Ava"); await shot(A, "password")
        await f("Password").fill(PW); await A.locator(".box .btn").click(); await A.wait_for_timeout(400); check("the right one works", (await who())["name"] == "Ben")
        for _ in range(5): r = await bgm({"m":"profileGo","id":ps[0]["id"],"pw":"no"})
        check("five wrong passwords mean a wait", "Wait" in r["error"] and "Wait" in (await bgm({"m":"profileGo","id":ps[0]["id"],"pw":"a"}))["error"])
        check("changing your own needs the old one", "error" in await bgm({"m":"pwSet","pw":"b","old":"no"}) and (await bgm({"m":"pwSet","pw":"b","old":PW})) == {})
        await unlock(); await bgm({"m":"pwClear","id":ps[0]["id"]}); check("the PIN clears a forgotten one and changes user", not (await bgm({"m":"profiles"}))[0]["hasPw"] and (await bgm({"m":"profileGo","id":ps[0]["id"],"pin":True}))["name"] == "Ava")
        await A.set_viewport_size({"width":270,"height":476}); await unlock(); await bgm({"m":"profileName","id":ps[0]["id"],"name":"Rosalinde"}); await bgm({"m":"lock"})
        bad = []
        FIT = """()=>{const o=[],n=document.querySelector('nav').getBoundingClientRect();if(document.documentElement.scrollWidth>innerWidth)o.push('wide');
          document.querySelectorAll('nav button').forEach(b=>{const r=b.getBoundingClientRect(),t=b.querySelector('span').getBoundingClientRect();if(r.right>n.right||t.left<r.left-1||t.right>r.right+1)o.push('tab '+b.innerText)});
          const h=document.querySelector('header h1'),r=document.createRange();if(h)r.selectNodeContents(h);if(h&&r.getBoundingClientRect().right>document.querySelector('.tool').getBoundingClientRect().left)o.push('title '+h.innerText);
          const w=document.querySelector('.whobtn span');if(w&&w.scrollWidth>w.clientWidth)o.push('name');
          const f=[...document.querySelectorAll('.card .btn')].find(b=>b.innerText==='Search');if(f&&f.getBoundingClientRect().bottom>n.top)o.push('search button');return o}"""
        for t in await A.evaluate("GM.THEMES"):
            await bgm({"m":"look","theme":t}); await A.reload()
            for name in ("Search","Playlists","Favourites","Listening"):
                await A.locator("nav button", has_text=name).click(); await A.wait_for_timeout(120); bad += [t + " " + name + ": " + x for x in await A.evaluate(FIT)]
                if t in ("blueprint","blossom","classic"): await shot(A, f"small_{t}_{name}")
        await bg.evaluate("setSt(GM.idle())"); await A.goto("https://m.youtube.com/results?search_query=x"); await bg.evaluate("setSt(GM.startSong('good0000001','fav',Date.now(),{title:'Blue Night',artist:'Star Band'}))"); await A.goto("https://m.youtube.com/watch?v=good0000001"); await A.locator("#gm-bar").wait_for(); await A.wait_for_timeout(1200); await shot(A, "small_bar")
        check("the bar's buttons fit a 270 wide screen", await A.evaluate("(()=>{const r=document.querySelector('#gm-bar-btns').getBoundingClientRect();return r.right<=innerWidth-8&&document.querySelector('#gm-bar-text').clientWidth>24})()"))
        await bg.evaluate("setSt(GM.idle())"); await A.goto("https://gm.test/app.html")
        await bgm({"m":"look","theme":"classic"}); await A.reload(); await A.wait_for_selector(".tool")
        check("YouTube style: one icon, no picture or name", await A.locator("header .tool").count() == 1 and await A.locator("header img").count() == 0 and "Rosalinde" not in await A.locator("header").inner_text())
        await A.locator("nav button", has_text="Search").click(); await A.get_by_label("Song or artist").fill("abc"); await A.locator(".topsearch button").click(); await A.wait_for_url("**/results**"); check("its search box is at the top and works", "search_query=abc" in A.url)
        await bg.evaluate("setSt(GM.idle())"); await A.goto("https://gm.test/app.html"); await A.wait_for_selector(".tool")
        await A.get_by_label("Quick settings").click(); await A.wait_for_timeout(200); await shot(A, "classic_quick"); await A.locator(".cogrow", has_text="PIN settings").click(); check("its cog is inside quick settings and asks for the PIN", await A.get_by_label("PIN", exact=True).is_visible()); await A.get_by_label("Close").click()
        await A.get_by_label("Quick settings").click(); await A.locator(".cogrow", has_text="Change user").click(); await A.locator(".user").first.wait_for(); check("changing user is in there too", await A.locator(".user").count() == 2); await A.get_by_label("Close").click()
        await A.get_by_label("Quick settings").click(); await A.locator(".themes button", has_text="My room").click(); await A.wait_for_timeout(400)
        check("tapping a style changes it and closes the settings", (await bgm({"m":"view"}))["theme"] == "room" and await A.locator(".shade").count() == 0 and await A.locator("header .tool").count() == 2)
        check("everything fits on a 270 wide screen: " + "; ".join(bad), not bad)
        await A.get_by_label("Change user", exact=True).click(); await A.wait_for_timeout(200); await shot(A, "small_users"); await A.locator(".user", has_text="Rosalinde").click(); await A.wait_for_timeout(200); await shot(A, "small_password"); await A.get_by_label("Close").click()
        await A.get_by_label("Quick settings").click(); await shot(A, "small_quick"); await A.get_by_label("Close").click()
        await A.get_by_label("PIN settings").click(); await A.get_by_label("PIN", exact=True).fill("2468"); await A.get_by_text("OK", exact=True).click(); await A.locator(".gm-pad").wait_for(); await scribble(A); await A.get_by_text("Done", exact=True).click(); await A.wait_for_selector("text=Longest video"); await shot(A, "small_settings")
        check("the settings fit too", await A.evaluate("document.documentElement.scrollWidth<=innerWidth"))
        for _ in range(5): r = await bgm({"m":"unlock","pin":"0000"})
        check("five wrong PINs mean a wait", r["wait"] > 30 and not (await bgm({"m":"unlock","pin":"2468"}))["ok"])
        await bg.evaluate("__s"); check("no errors: " + "; ".join(errors[:5]), not errors)
        await b.close()
    print(ok, "checks passed")
async def aio(x): return x
async def aio2(f, g): return g(await f())
async def kind(st, k): return (await st())["k"] == k
async def field(st, k, v): return (await st()).get(k) == v
asyncio.run(main())
