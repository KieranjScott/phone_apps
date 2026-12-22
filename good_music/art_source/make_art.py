#!/usr/bin/env python3
"""Draws Good Music's theme backgrounds (extension/art) and profile icons (extension/icons).
Run it again after changing a drawing:  python3 good_music/art_source/make_art.py
Everything here is original artwork made of simple shapes."""
import math, random, pathlib
OUT = pathlib.Path(__file__).resolve().parent.parent / "extension"

def spark(x,y,r,c,op=1): return f"<path d='M{x} {y-r}Q{x} {y} {x+r} {y}Q{x} {y} {x} {y+r}Q{x} {y} {x-r} {y}Q{x} {y} {x} {y-r}Z' fill='{c}' opacity='{op}'/>"
def petal(x,y,s,a,c,op): return f"<path transform='translate({x} {y}) rotate({a}) scale({s})' d='M0 10C-9 3-8-8-2-11L0-8L2-11C8-8 9 3 0 10Z' fill='{c}' opacity='{op}'/>"
def flower(x,y,s,c="#ffd3e4"):
    return f"<g transform='translate({x} {y}) scale({s})'>"+"".join(f"<path transform='rotate({k*72}) translate(0 -11)' d='M0 10C-9 3-8-8-2-11L0-8L2-11C8-8 9 3 0 10Z' fill='{c}' stroke='#f29bbd' stroke-width='.8'/>" for k in range(5))+"<circle r='3.4' fill='#ef6f9f'/></g>"
def cloud(x,y,s,op=1):
    b="".join(f"<circle cx='{a}' cy='{c}' r='{r}'/>" for a,c,r in[(-70,10,34),(-35,-18,44),(12,-44,56),(58,-14,44),(92,12,32),(20,6,50)])
    return f"<g transform='translate({x} {y}) scale({s})' opacity='{op}'><g fill='#bfe3fb' transform='translate(0 9)'>{b}</g><g fill='#fff'>{b}</g></g>"
def raven(x,y,s,mood,iris="#8f7bff"):
    o=f"<g transform='translate({x} {y}) scale({s})' stroke-linejoin='round' stroke-linecap='round'>"
    for bx,by,bw,c,c2 in[(-62,78,124,"#e2678f","#b9436c"),(-54,60,112,"#4fb3bf","#2f8792"),(-60,42,116,"#f0b54a","#c78a24")]:
        o+=f"<rect x='{bx}' y='{by}' width='{bw}' height='18' rx='5' fill='{c}'/><rect x='{bx+bw-15}' y='{by+3.5}' width='15' height='11' rx='2' fill='#fff6e2'/><rect x='{bx+12}' y='{by}' width='6' height='18' fill='{c2}'/>"
    D,L="#2c2848","#46406e"
    o+=f"<path d='M38 18L78 34L52 40Z' fill='{D}'/>"
    o+=f"<path d='M-20 42v-8M-20 42h-9M-20 42h7M18 42v-8M18 42h-7M18 42h9' stroke='#f0a13c' stroke-width='5' fill='none'/>"
    o+=f"<path d='M-50 -28C-58 20-36 38 0 38C38 38 58 16 50 -28C46-76-46-76-50-28Z' fill='{D}'/>"
    o+=f"<path d='M-8-62L-22-86L-3-74L2-94L12-72L28-82L16-60Z' fill='{D}'/>"
    o+=f"<path d='M-26 14Q0 34 26 14Q22 33 0 34Q-22 33-26 14Z' fill='{L}'/><path d='M-14 20q5 6 10 0q5 6 10 0q4 5 8 0' stroke='#6a63a0' stroke-width='2' fill='none'/>"
    if mood=="cross": o+=f"<path d='M-49-6C-76 4-70 28-44 24' fill='{L}'/><path d='M49-6C78 2 72 30 42 22' fill='{L}'/>"
    else: o+=f"<path d='M-49-8C-62 14-52 32-34 28C-42 14-42 4-49-8Z' fill='{L}'/><path d='M49-8C62 14 52 32 34 28C42 14 42 4 49-8Z' fill='{L}'/>"
    for sx in(-1,1):
        cx=sx*22
        if mood=="sleep": o+=f"<path d='M{cx-15} -26Q{cx} -12 {cx+15} -26M{cx-11} -19l-4 5M{cx} -16v6M{cx+11} -19l4 5' stroke='#e9e5ff' stroke-width='3.6' fill='none'/>"
        else:
            o+=f"<ellipse cx='{cx}' cy='-28' rx='19' ry='22' fill='#fff'/><ellipse cx='{cx-sx*2}' cy='-24' rx='13' ry='16' fill='{iris}'/><ellipse cx='{cx-sx*2}' cy='-23' rx='7' ry='10' fill='#1b1733'/><circle cx='{cx-sx*2-5}' cy='-32' r='5' fill='#fff'/><circle cx='{cx-sx*2+5}' cy='-16' r='2.6' fill='#fff'/>"
            if mood=="cross": o+=f"<path d='M{cx-21*sx} -34L{cx-21*sx} -56L{cx+22*sx} -56L{cx+22*sx} -48Z' fill='{D}'/><path d='M{cx-17*sx} -35L{cx+19*sx} -47' stroke='#8a82c4' stroke-width='4.5'/>"
        o+=f"<ellipse cx='{sx*38}' cy='-4' rx='8' ry='4.5' fill='#ff86a8' opacity='.75'/>"
    o+="<path d='M-11-12Q0-20 11-12Q6 8 0 10Q-6 8-11-12Z' fill='#f5b03e'/>"+("<path d='M-7-3Q0-7 7-3' stroke='#b8741a' stroke-width='2.4' fill='none'/>" if mood=="cross" else "<path d='M-9-6Q0 0 9-6' stroke='#b8741a' stroke-width='2.4' fill='none'/>")
    if mood=="cross": o+="<path d='M58-70q6 6 0 14M66-74q-2 9 8 8M58-52q7-1 8 7M74-60q-8 1-7 9' stroke='#ff4f7d' stroke-width='4' fill='none'/>"
    return o+"</g>"
def panda(x,y,s):
    def one(dx,wink):
        e="<path d='M7-3q5-5 10 0' stroke='#fff' stroke-width='2.4' fill='none'/>" if wink else "<circle cx='11' cy='-2' r='4.6' fill='#fff'/><circle cx='11.6' cy='-1.5' r='2.9' fill='#1d1a2b'/>"
        return f"<g transform='translate({dx} 0)'><circle cx='-17' cy='-19' r='9' fill='#2a2638'/><circle cx='17' cy='-19' r='9' fill='#2a2638'/><ellipse rx='26' ry='23' fill='#fff'/><ellipse cx='-11' cy='-2' rx='8' ry='9.5' fill='#2a2638' transform='rotate(18 -11 -2)'/><ellipse cx='11' cy='-2' rx='8' ry='9.5' fill='#2a2638' transform='rotate(-18 11 -2)'/><circle cx='-10.5' cy='-2' r='4.6' fill='#fff'/><circle cx='-10' cy='-1.5' r='2.9' fill='#1d1a2b'/>{e}<ellipse cy='8' rx='3.6' ry='2.4' fill='#2a2638'/><path d='M-5 12q2.500 3 5 0q2.500 3 5 0' stroke='#2a2638' stroke-width='1.800' fill='none'/><circle cx='-18' cy='9' r='4' fill='#ff9dbb' opacity='.7'/><circle cx='18' cy='9' r='4' fill='#ff9dbb' opacity='.7'/></g>"
    return f"<g transform='translate({x} {y}) scale({s})'>{one(13,True)}{one(-15,False)}</g>"
def axo(x,y,s):
    g=""
    for k in(-1,1):
        for ang,l in((-38,19),(-6,20),(26,17)):
            g+=f"<g transform='translate({k*20} {-3}) scale({k} 1) rotate({ang})'><path d='M0-4Q{l*.6}-9 {l} 0Q{l*.6} 9 0 4Z' fill='#ff6f9f'/><path d='M2 0H{l-5}' stroke='#d9437a' stroke-width='1.600' stroke-linecap='round'/></g>"
    e="".join(f"<ellipse cx='{c}' cy='-1' rx='6' ry='7.500' fill='#2a2638'/><circle cx='{c-2}' cy='-4' r='2.600' fill='#fff'/><circle cx='{c+2}' cy='3' r='1.300' fill='#fff'/><ellipse cx='{c*1.45}' cy='9' rx='4' ry='2.500' fill='#ff7fa8' opacity='.8'/>" for c in(-13,13))
    return f"<g transform='translate({x} {y}) scale({s})'>{g}<path d='M-28 0C-28-17-14-22 0-22S28-17 28 0C28 15 14 21 0 21S-28 15-28 0Z' fill='#ffd0df'/>{e}<path d='M-6 7q3 4 6 0q3 4 6 0' stroke='#b03a66' stroke-width='2.200' fill='none' stroke-linecap='round'/></g>"

def grad(i, *st): return f"<linearGradient id='{i}' x1='0' y1='0' x2='0' y2='1'>" + "".join(f"<stop offset='{o}' stop-color='{c}'/>" for o, c in st) + "</linearGradient>"
def rnd(n): random.seed(n)
R = random
W, H = 400, 800
def bg(*st): return "<defs>" + grad("g", *st) + "</defs><rect width='400' height='800' fill='url(#g)'/>"
def stars(n, y1, c="#fff"): return "".join(f"<circle cx='{R.randint(0,400)}' cy='{R.randint(0,y1)}' r='{R.uniform(.6,1.9):.1f}' fill='{c}' opacity='{R.uniform(.4,1):.2f}'/>" for _ in range(n))

# ---------- Theme backgrounds ----------
def blossom():
    rnd(7); o = bg((0,"#ffe3ef"),(.5,"#ffc4dc"),(1,"#cfb6f5")) + "<circle cx='310' cy='170' r='105' fill='#fff' opacity='.35'/>"
    o += "<path d='M410 62C340 84 310 72 246 116M332 79C310 110 300 118 272 160M372 70C362 112 366 130 348 170' stroke='#8f5a72' stroke-width='8' fill='none' stroke-linecap='round'/>"
    for x,y,s in [(246,116,1.2),(272,160,1),(300,94,1.3),(348,170,1.1),(365,112,1.35),(328,72,1.1),(310,128,.9),(384,60,1.3),(280,98,.8)]: o += flower(x,y,s)
    for _ in range(26): o += petal(R.randint(5,395),R.randint(170,790),R.uniform(.6,1.2),R.randint(0,360),"#ff9cc0",R.uniform(.35,.8))
    return o
def blueprint():
    o = "<rect width='400' height='800' fill='#0f4c81'/>"
    o += "<path d='" + "".join(f"M{x} 0V800" for x in range(0,401,10)) + "".join(f"M0 {y}H400" for y in range(0,801,10)) + "' stroke='#fff' stroke-width='.5' opacity='.12'/>"
    o += "<path d='" + "".join(f"M{x} 0V800" for x in range(0,401,50)) + "".join(f"M0 {y}H400" for y in range(0,801,50)) + "' stroke='#fff' stroke-width='1' opacity='.2'/>"
    # a turntable, drawn as a plan with dimension lines
    o += "<g fill='none' stroke='#cfe8fb' stroke-width='1.600' opacity='.6'><rect x='150' y='590' width='210' height='150'/><circle cx='232' cy='665' r='60'/><circle cx='232' cy='665' r='22'/><circle cx='232' cy='665' r='3'/><path d='M332 612L320 690L292 706M332 612m-9 0a9 9 0 1 0 18 0a9 9 0 1 0-18 0'/><path d='M150 575V562M360 575V562M150 568H360M150 568l9-4M150 568l9 4M360 568l-9-4M360 568l-9 4M375 590H388M375 740H388M382 590V740M382 590l-4 9M382 590l4 9M382 740l-4-9M382 740l4-9'/><path d='M165 665H300M232 598V732' stroke-dasharray='12 4 3 4'/></g>"
    o += "<g fill='#cfe8fb' opacity='.7' font-family='monospace' font-size='11'><text x='242' y='560'>210</text><text x='24' y='770'>TURNTABLE, PLAN VIEW</text><text x='24' y='785'>SCALE 1:2</text></g>"
    o += "<g fill='none' stroke='#cfe8fb' stroke-width='1.600' opacity='.4'><circle cx='330' cy='78' r='34'/><circle cx='330' cy='78' r='12'/>" + "".join(f"<path transform='rotate({a} 330 78)' d='M324 45v-9h12v9'/>" for a in range(0,360,30)) + "</g>"
    return o
def classic(): return "<rect width='400' height='800' fill='#0f0f0f'/>"
def starry():
    rnd(3); o = bg((0,"#120f3d"),(.55,"#3b2a86"),(1,"#8a5cc0")) + stars(110,600)
    for x,y,r in [(60,190,9),(340,270,11),(110,340,7),(28,430,8),(372,470,8)]: o += spark(x,y,r,"#ffe9a8")
    o += "<defs><linearGradient id='t'><stop offset='0' stop-color='#fff' stop-opacity='0'/><stop offset='1' stop-color='#fff'/></linearGradient></defs>"
    for x,y,l in [(352,62,110),(190,150,70)]: o += f"<path d='M{x-l} {y+l*.5}L{x} {y}' stroke='#fff' stroke-width='3' stroke-linecap='round' opacity='.55'/>" + spark(x,y,10,"#fff")
    o += "<circle cx='318' cy='140' r='42' fill='#ffe9a8'/><circle cx='303' cy='128' r='6' fill='#f0d488'/><circle cx='330' cy='152' r='8' fill='#f0d488'/>"
    o += "<path d='M0 800V695L45 662L90 695V710H120V650H132V680L178 646L226 682V716H252V680L300 640L348 680V700H400V800Z' fill='#120f33'/>"
    for x,y in [(38,702),(172,688),(292,682),(312,682),(62,730),(192,720),(360,722)]: o += f"<rect x='{x}' y='{y}' width='13' height='16' rx='2' fill='#ffcf70'/>"
    return o
def summer():
    rnd(5); o = bg((0,"#3fb2f5"),(.6,"#a5e2ff"),(1,"#e6f9ff")) + cloud(315,180,1.05) + cloud(40,330,.8) + cloud(260,560,.75,.8)
    o += "<rect y='690' width='400' height='110' fill='#1c86c9'/><rect y='690' width='400' height='5' fill='#a8e6ff'/>"
    for _ in range(26): o += f"<path d='M{R.randint(0,380)} {R.randint(705,795)}h{R.randint(10,34)}' stroke='#bdf0ff' stroke-width='2.500' stroke-linecap='round' opacity='.7'/>"
    return o + "<path d='M210 96q9-10 18 0q9-10 18 0M262 118q6-7 12 0q6-7 12 0' stroke='#fff' stroke-width='3.500' fill='none' stroke-linecap='round'/>"
def skyline(items, c, base, wins, seed):
    rnd(seed); o = ""
    for x,w,h in items:
        o += f"<rect x='{x}' y='{base-h}' width='{w}' height='{h}' fill='{c}'/>"
        for i in range(int(w/13)-1):
            for j in range(int(h/22)-1):
                if R.random() < .4: o += f"<rect x='{x+8+i*13}' y='{base-h+12+j*22}' width='6' height='9' fill='{R.choice(wins)}' opacity='.55'/>"
    return o
def neon():
    o = bg((0,"#1a0b3f"),(.6,"#5a1c86"),(1,"#c0347f")) + "<circle cx='300' cy='190' r='76' fill='#ff7ac8' opacity='.35'/>"
    o += skyline([(0,58,360),(62,44,250),(110,60,420),(176,40,290),(220,66,350),(290,42,240),(336,70,430)],"#1b0f3d",640,["#ff5fc0","#4be3e8","#ffd76b"],7)
    for x,y,w,h,c in [(14,320,20,96,"#ff4fb8"),(358,250,22,110,"#3fe5e8")]:
        o += f"<rect x='{x-5}' y='{y-5}' width='{w+10}' height='{h+10}' rx='9' fill='{c}' opacity='.25'/><rect x='{x}' y='{y}' width='{w}' height='{h}' rx='6' fill='none' stroke='{c}' stroke-width='3'/>" + "".join(f"<circle cx='{x+w/2}' cy='{y+15+k*22}' r='4.500' fill='{c}'/>" for k in range(int(h/24)))
    o += "<rect y='640' width='400' height='160' fill='#0e0726'/>"
    for _ in range(46): o += f"<path d='M{R.randint(0,390)} {R.randint(646,792)}h{R.randint(12,60)}' stroke='{R.choice(['#ff4fb8','#3fe5e8','#8b5cff'])}' stroke-width='3' stroke-linecap='round' opacity='.45'/>"
    return o
def lofi():
    rnd(11); o = "<rect width='400' height='800' fill='#4a3a4f'/><defs>" + grad("g",(0,"#1f2a44"),(.7,"#465b7c"),(1,"#6d7f97")) + "</defs><rect x='26' y='60' width='348' height='520' rx='10' fill='url(#g)'/>"
    o += "<g transform='translate(0 -60)'>" + skyline([(26,60,170),(92,46,240),(142,70,140),(220,52,210),(280,40,120),(326,48,190)],"#1b2438",640,["#ffcf70"],5) + "</g>"
    for _ in range(70):
        x,y,l = R.randint(30,366),R.randint(66,540),R.randint(8,26); o += f"<path d='M{x} {y}l-3 {l}' stroke='#d7e8ff' stroke-width='1.600' stroke-linecap='round' opacity='{R.uniform(.25,.6):.2f}'/>"
    o += "<path d='M200 60V580M26 320H374' stroke='#7a5a4a' stroke-width='9'/><rect x='22' y='56' width='356' height='528' rx='12' fill='none' stroke='#7a5a4a' stroke-width='14'/><rect x='6' y='580' width='388' height='22' rx='6' fill='#8f6a55'/>"
    o += "<path d='M0 26Q60 74 120 34T240 36T400 24' stroke='#2b2230' stroke-width='2.500' fill='none'/>"
    for x,y,c in [(26,43,"#ffd98a"),(66,52,"#ffb27a"),(104,43,"#ffe9b8"),(146,30,"#ffd98a"),(186,38,"#ffb27a"),(228,42,"#ffe9b8"),(270,28,"#ffd98a"),(314,29,"#ffb27a"),(360,32,"#ffe9b8")]: o += f"<circle cx='{x}' cy='{y+9}' r='15' fill='{c}' opacity='.25'/><circle cx='{x}' cy='{y+9}' r='6' fill='{c}'/>"
    # plant, mug and a sleeping cat on the sill
    o += "<path d='M46 540c-20-26-22-52-6-66c12 18 14 40 8 66M52 540c0-34 12-60 34-66c4 26-8 52-30 66' fill='#5f9a78'/><path d='M28 540h46l-6 42H34Z' fill='#c76b43'/>"
    o += "<path d='M118 552h34v22a8 8 0 0 1-8 8h-18a8 8 0 0 1-8-8ZM152 558q14 0 12 9t-14 8' fill='#fff3e0' stroke='#fff3e0' stroke-width='3'/><path d='M128 544q-5-8 1-14t0-13M142 544q-5-8 1-14t0-13' stroke='#fff' stroke-width='2.500' fill='none' opacity='.6'/>"
    o += "<path d='M262 582c-6-40 30-52 58-48c34 2 50 26 44 48Z' fill='#e8a25c'/><path d='M262 582c-14-2-18-26-6-34l0-14l12 8h12l10-9l2 16c8 10 4 30-12 33Z' fill='#f0b06c'/><path d='M260 562q4 4 8 0M276 562q4 4 8 0' stroke='#5b3a22' stroke-width='2.200' fill='none' stroke-linecap='round'/><path d='M316 540l4 12M334 540l3 12M350 548l2 10' stroke='#c67f3d' stroke-width='4' stroke-linecap='round'/>"
    o += "<rect y='602' width='400' height='198' fill='#3c2e40'/>"
    return o
def concert():
    rnd(13); o = bg((0,"#1a0b2e"),(.7,"#4a1f7a"),(1,"#2a1048")) + stars(40,300,"#ffd6f3")
    for x,a,c in [(40,16,"#ff7ac6"),(140,6,"#8f7bff"),(260,-6,"#57d6ff"),(360,-16,"#ff7ac6")]: o += f"<path transform='rotate({-a} {x} 0)' d='M{x-6} 0L{x-60} 620H{x+60}L{x+6} 0Z' fill='{c}' opacity='.2'/><rect x='{x-14}' y='0' width='28' height='16' rx='5' fill='#0e0619'/>"
    o += "<ellipse cx='200' cy='610' rx='190' ry='26' fill='#ffd6f3' opacity='.25'/><path d='M176 600v-70q24-14 48 0v70Z' fill='#1a0b2e'/><circle cx='200' cy='508' r='19' fill='#1a0b2e'/><path d='M176 536l-30-24M224 536l26-44' stroke='#1a0b2e' stroke-width='12' stroke-linecap='round'/>"
    for row in range(3):
        for i in range(9):
            x=i*48+row*22-10; y=700+row*34; c=R.choice(["#ff7ac6","#8f7bff","#57d6ff","#ffe08a"]); t=R.randint(-16,16)
            o += f"<g transform='translate({x} {y}) rotate({t})'><rect x='-3' y='-34' width='6' height='26' fill='#efe6ff'/><circle cy='-44' r='20' fill='{c}' opacity='.25'/><circle cy='-44' r='11' fill='{c}'/></g><path d='M{x-22} 800V{y+26}q22-30 44 0V800Z' fill='#0e0619'/>"
    return o
def bat(x,y,s,c="#14060f"): return f"<path transform='translate({x} {y}) scale({s})' d='M0-6L-5-13L-7-4C-22-18-38-14-48-4C-38-6-32 0-30 6C-24 0-16 2-12 9C-8 5-4 8 0 14C4 8 8 5 12 9C16 2 24 0 30 6C32 0 38-6 48-4C38-14 22-18 7-4L5-13Z' fill='{c}'/>"
def vampire():
    rnd(17); o = bg((0,"#1a0716"),(.5,"#5c1530"),(1,"#a5304a")) + stars(50,320,"#ffd9e0")
    o += "<circle cx='286' cy='210' r='130' fill='#ffd9c4' opacity='.12'/><circle cx='286' cy='210' r='96' fill='#ffe3cf'/><circle cx='256' cy='180' r='14' fill='#f2c9ae'/><circle cx='316' cy='236' r='20' fill='#f2c9ae'/><circle cx='300' cy='166' r='8' fill='#f2c9ae'/>"
    o += bat(250,226,1)+bat(150,140,.7)+bat(330,120,.55)+bat(76,240,.5)
    C="#170711"
    o += f"<path d='M60 800V560H76V500L94 440L112 500V560H128V530H140V542H152V530H164V542H176V460H168L196 380L224 460H216V542H228V530H240V542H252V530H264V500L282 452L300 500V800Z' fill='{C}'/><path d='M0 800V640Q60 596 120 650T250 646T400 616V800Z' fill='{C}'/>"
    for x,y in [(90,508),(190,474),(278,510),(120,590),(196,580),(244,600)]: o += f"<path d='M{x} {y+24}V{y+8}q6-12 12 0V{y+24}Z' fill='#e8b04a'/>"
    for y,op in [(664,.12),(700,.16),(742,.2)]: o += f"<path d='M-10 {y}q60-22 120 0t120 0t120 0t120 0v26q-60 22-120 0t-120 0t-120 0t-120 0Z' fill='#ffd9e0' opacity='{op}'/>"
    return o + "<path d='M18 800V640M18 700l-22-24M18 672l24-26M18 730l30-18M382 800V600M382 690l-26-28M382 650l22-26' stroke='#0d030a' stroke-width='6' stroke-linecap='round' fill='none'/>"
def armageddon():
    rnd(19); o = bg((0,"#1d0705"),(.45,"#8a1f0c"),(.8,"#f0641c"),(1,"#ffb347")) + stars(30,220,"#ffd9a8")
    def met(x,y,s): return f"<g transform='translate({x} {y}) scale({s})'><path d='M-14-10L120-170L22 8Z' fill='#ffd23f' opacity='.35'/><path d='M-10-8L80-112L14 6Z' fill='#ff8a1f' opacity='.75'/><path d='M-6-6L48-66L10 4Z' fill='#fff1b8'/><path d='M-20 2L-12-14L6-18L18-6L16 12L0 20L-16 16Z' fill='#3a1a12'/><circle cx='-3' cy='0' r='5' fill='#5a2a1c'/><circle cx='8' cy='8' r='3' fill='#5a2a1c'/></g>"
    o += met(230,190,1.05)+met(92,330,.6)+met(330,420,.7)+met(60,120,.4)
    o += "<ellipse cx='200' cy='690' rx='300' ry='90' fill='#ffe08a' opacity='.35'/>"
    for x,w,h,k in [(0,54,190,8),(60,40,120,-14),(106,58,260,12),(172,36,150,-10),(214,62,220,16),(284,40,140,-8),(330,70,250,-18)]:
        o += f"<path d='M{x} 800V{700-h}l{w*.3} {k}l{w*.2} {-k*1.4}l{w*.25} {k*1.8}l{w*.25} {-k}V800Z' fill='#240c08'/>"
        for i in range(int(w/14)):
            for j in range(int(h/26)):
                if R.random()<.28: o += f"<rect x='{x+6+i*13}' y='{730-h+j*26}' width='6' height='10' fill='#ff8a1f' opacity='.8'/>"
    o += "<path d='M0 800V730L40 716L90 742L150 722L210 744L280 720L340 740L400 718V800Z' fill='#140604'/>"
    for _ in range(34): o += f"<circle cx='{R.randint(0,400)}' cy='{R.randint(240,760)}' r='{R.uniform(1,3):.1f}' fill='#ffd23f' opacity='{R.uniform(.4,.9):.2f}'/>"
    return o
def room():
    rnd(23); o = "<rect width='400' height='800' fill='#cfe3d6'/><path d='" + "".join(f"M{x} 0V640" for x in range(20,400,40)) + "' stroke='#bcd6c5' stroke-width='8'/><rect y='640' width='400' height='160' fill='#d9b48f'/><rect y='632' width='400' height='14' fill='#fff8ec'/>"
    o += "<path d='M0 150Q70 200 140 158T280 160T400 144' stroke='#5a5a72' stroke-width='2.500' fill='none'/>"
    def pol(x,y,a,c,inner): return f"<g transform='translate({x} {y}) rotate({a})'><rect x='-32' y='-6' width='64' height='76' rx='3' fill='#fff'/><rect x='-26' y='0' width='52' height='50' fill='{c}'/>{inner}<rect x='-4' y='-14' width='8' height='16' rx='2' fill='#e0a458'/></g>"
    o += pol(52,190,-5,"#8fd0f0","<circle cx='10' cy='16' r='9' fill='#ffe08a'/><path d='M-26 50V34q26-12 52 0V50Z' fill='#4fa3c7'/>")
    o += pol(142,170,4,"#ffc2d6","<path d='M-12 40V26a12 12 0 0 1 24 0V40Z' fill='#d9486e'/><circle cx='0' cy='16' r='9' fill='#ffe0c4'/>")
    o += pol(236,180,-4,"#cdbcff","<path d='M-4 36V12l16-5v24' stroke='#5b5bd6' stroke-width='4' fill='none'/><circle cx='-8' cy='37' r='6' fill='#5b5bd6'/><circle cx='8' cy='32' r='6' fill='#5b5bd6'/>")
    o += pol(338,166,6,"#bfe8b8","<path d='M-20 44L-4 16L8 34L14 26L24 44Z' fill='#4e9a63'/>")
    # headphones, trainers, stickers
    o += "<g transform='translate(330 560)'><path d='M-42 20A42 46 0 0 1 42 20' fill='none' stroke='#33344f' stroke-width='10'/><rect x='-54' y='12' width='22' height='42' rx='10' fill='#d9486e'/><rect x='32' y='12' width='22' height='42' rx='10' fill='#d9486e'/></g>"
    for x in (70,136): o += f"<g transform='translate({x} 716)'><path d='M-46 30V-14h22l10 16q30 6 44 28Z' fill='#5b5bd6'/><rect x='-48' y='28' width='82' height='12' rx='6' fill='#fff'/><path d='M-20 2l12-6M-12 9l12-6' stroke='#fff' stroke-width='3.500' stroke-linecap='round'/><circle cx='-32' cy='8' r='8' fill='#fff'/></g>"
    o += "<g transform='translate(238 706) rotate(-8)'><rect x='-36' y='-22' width='72' height='62' rx='8' fill='#33344f'/><path d='M-20-6h40M-20 8h40M-20 22h24' stroke='#cdbcff' stroke-width='4' stroke-linecap='round'/></g>"
    o += spark(200,520,14,"#fff") + spark(60,470,10,"#fff") + spark(372,330,11,"#fff")
    return o + "<path d='M28 560q-12-14 0-20q8-2 10 8q2-10 10-8q12 6 0 20l-10 10Z' fill='#d9486e'/>"

# ---------- Profile icons (100 x 100) ----------
K = "#2a2638"
def eye(x,y,s=1): return f"<g transform='translate({x} {y}) scale({s})'><ellipse rx='6.500' ry='8' fill='{K}'/><circle cx='-2.200' cy='-3' r='2.800' fill='#fff'/><circle cx='2' cy='3.200' r='1.400' fill='#fff'/></g>"
def cheeks(d,y,c="#ff7fa8"): return f"<ellipse cx='{50-d}' cy='{y}' rx='5' ry='3' fill='{c}' opacity='.75'/><ellipse cx='{50+d}' cy='{y}' rx='5' ry='3' fill='{c}' opacity='.75'/>"
def grin(x,y,c=K): return f"<path d='M{x-6} {y}q3 4.500 6 0q3 4.500 6 0' stroke='{c}' stroke-width='2.200' fill='none' stroke-linecap='round'/>"
def face(y,d=13,s=1,m=11): return eye(50-d,y,s)+eye(50+d,y,s)+cheeks(d+9,y+9)+grin(50,y+m)
def disc(c): return f"<circle cx='50' cy='50' r='50' fill='{c}'/>"
def ears(c,c2,p,q): return f"<path d='{p}' fill='{c}'/><path d='{q}' fill='{c2}'/>"
IC = {
 "panda": disc("#bfe8c9")+panda(50,56,1.05),
 "axolotl": disc("#d9f1ff")+axo(50,52,1.25),
 "cat": disc("#ffd9a8")+"<path d='M24 60V26L40 36H60L76 26V60C76 78 64 84 50 84S24 78 24 60Z' fill='#6d6a86'/><path d='M29 36l7 5l-7 6ZM71 36l-7 5l7 6Z' fill='#ffb3c8'/>"+face(58)+"<path d='M20 58A30 32 0 0 1 80 58' fill='none' stroke='#d9486e' stroke-width='6'/><rect x='13' y='52' width='12' height='22' rx='6' fill='#d9486e'/><rect x='75' y='52' width='12' height='22' rx='6' fill='#d9486e'/>",
 "frog": disc("#ffe08a")+"<circle cx='32' cy='36' r='15' fill='#6cc070'/><circle cx='68' cy='36' r='15' fill='#6cc070'/><ellipse cx='50' cy='60' rx='34' ry='24' fill='#6cc070'/><circle cx='32' cy='35' r='10' fill='#fff'/><circle cx='68' cy='35' r='10' fill='#fff'/>"+eye(33,36,.9)+eye(67,36,.9)+f"<path d='M32 60q18 14 36 0' stroke='{K}' stroke-width='2.600' fill='none' stroke-linecap='round'/>"+cheeks(25,58),
 "capybara": disc("#cfe8ff")+"<circle cx='30' cy='32' r='7' fill='#8f5f3c'/><circle cx='70' cy='32' r='7' fill='#8f5f3c'/><path d='M22 56c0-20 12-28 28-28s28 8 28 28v12c0 12-10 16-28 16s-28-4-28-16Z' fill='#b07a4e'/><rect x='33' y='54' width='34' height='24' rx='12' fill='#8f5f3c'/><ellipse cx='43' cy='62' rx='3' ry='2.200' fill='#3a2416'/><ellipse cx='57' cy='62' rx='3' ry='2.200' fill='#3a2416'/><path d='M44 71q6 4 12 0' stroke='#3a2416' stroke-width='2.200' fill='none' stroke-linecap='round'/>"+f"<path d='M29 47h9M62 47h9' stroke='{K}' stroke-width='3.500' stroke-linecap='round'/>"+"<circle cx='50' cy='24' r='9' fill='#ff9f3f'/><path d='M50 16q5-6 9-3q-3 5-9 3' fill='#5aa35a'/>",
 "fox": disc("#c9ecd6")+"<path d='M20 22L42 34H58L80 22L78 54C76 70 62 84 50 86C38 84 24 70 22 54Z' fill='#f08a3c'/><path d='M22 56C32 54 42 62 50 84C38 82 26 72 22 56ZM78 56C68 54 58 62 50 84C62 82 74 72 78 56Z' fill='#fff'/><path d='M26 29l9 8l-8 6ZM74 29l-9 8l8 6Z' fill='#5a2f1c'/>"+eye(37,54)+eye(63,54)+f"<ellipse cx='50' cy='80' rx='5' ry='4' fill='{K}'/>",
 "bunny": disc("#d8ccff")+"<ellipse cx='37' cy='26' rx='9' ry='22' fill='#fff' transform='rotate(-8 37 26)'/><ellipse cx='63' cy='26' rx='9' ry='22' fill='#fff' transform='rotate(8 63 26)'/><ellipse cx='37' cy='27' rx='4' ry='15' fill='#ffc2d6' transform='rotate(-8 37 27)'/><ellipse cx='63' cy='27' rx='4' ry='15' fill='#ffc2d6' transform='rotate(8 63 27)'/><circle cx='50' cy='62' r='26' fill='#fff'/>"+face(60),
 "raven": disc("#ffd9e7")+raven(50,53,.44,"wide"),
 "octopus": disc("#bdeef2")+"<path d='M22 50C22 30 34 20 50 20S78 30 78 50V66"+"q-3 12-9 12t-7-10q-3 14-12 14t-12-14q-1 10-7 10t-9-12Z' fill='#b06be0'/><circle cx='34' cy='30' r='3' fill='#c98cf0'/><circle cx='66' cy='28' r='4' fill='#c98cf0'/>"+face(50),
 "butterfly": disc("#e4f6c8")+"<path d='M50 50C40 16 12 18 14 40C15 54 32 58 50 54C30 58 24 76 36 82C46 84 50 68 50 56C50 68 54 84 64 82C76 76 70 58 50 54C68 58 85 54 86 40C88 18 60 16 50 50Z' fill='#4f8fe8'/><circle cx='29' cy='38' r='7' fill='#ffd76b'/><circle cx='71' cy='38' r='7' fill='#ffd76b'/><circle cx='38' cy='72' r='4.500' fill='#ffb3d1'/><circle cx='62' cy='72' r='4.500' fill='#ffb3d1'/>"+f"<path d='M50 40q-3-14-11-17M50 40q3-14 11-17' stroke='{K}' stroke-width='2.400' fill='none' stroke-linecap='round'/><rect x='45.500' y='36' width='9' height='36' rx='4.500' fill='{K}'/>",
 "mushroom": disc("#d2e9ff")+"<path d='M36 50h28q-2 14 4 26q2 8-18 8t-18-8q6-12 4-26Z' fill='#fff1dc'/><path d='M14 54C14 30 32 16 50 16S86 30 86 54Q68 62 50 62T14 54Z' fill='#e5484d'/><circle cx='34' cy='36' r='7' fill='#fff'/><circle cx='60' cy='28' r='6' fill='#fff'/><circle cx='70' cy='46' r='5' fill='#fff'/><circle cx='47' cy='49' r='4.500' fill='#fff'/>"+eye(43,69,.72)+eye(57,69,.72)+grin(50,76),
 "note": disc("#ffe3b8")+"<path d='M58 60V16Q80 20 82 42Q70 32 64 34V60Z' fill='#6d4bd8'/><ellipse cx='43' cy='62' rx='27' ry='21' fill='#7f5cf0'/><ellipse cx='34' cy='60' rx='7' ry='8.500' fill='#fff'/><ellipse cx='52' cy='60' rx='7' ry='8.500' fill='#fff'/>"+eye(35,61,.78)+eye(53,61,.78)+"<path d='M37 73q6 5 12 0' stroke='#fff' stroke-width='2.400' fill='none' stroke-linecap='round'/>",
 "moon": disc("#2b2468")+"<path d='M62 14A38 38 0 1 0 86 66A32 32 0 1 1 62 14Z' fill='#ffe08a'/><path d='M27 52q4 4 8 0M42 60q4 4 8 0' stroke='#7a5a1c' stroke-width='2.600' fill='none' stroke-linecap='round'/>"+spark(72,34,9,"#fff")+spark(80,54,5,"#fff")+spark(58,46,5,"#ffd6f3"),
 "planet": disc("#1d1850")+"<circle cx='50' cy='50' r='25' fill='#ff9f6b'/><path d='M26 44q24 8 48 0M28 58q22 8 44 0' stroke='#ffc79f' stroke-width='5' fill='none'/><path d='M27 42C4 58 6 68 22 66S84 46 92 34S86 26 73 38' fill='none' stroke='#8fe3e8' stroke-width='5' stroke-linecap='round'/>"+eye(42,50,.75)+eye(58,50,.75)+grin(50,58)+spark(20,24,6,"#fff")+spark(80,78,7,"#fff"),
 "cloud": disc("#cfe6ff")+"".join(f"<path d='M{16+i*5} 62A{34-i*5} {36-i*5} 0 0 1 {84-i*5} 62' fill='none' stroke='{c}' stroke-width='5.400'/>" for i,c in enumerate(["#ff6b6b","#ffb04a","#ffe36b","#6fcf7f","#6aa8ff"]))+"<g fill='#fff'><circle cx='22' cy='66' r='12'/><circle cx='36' cy='68' r='13'/><circle cx='64' cy='68' r='13'/><circle cx='78' cy='66' r='12'/><rect x='18' y='66' width='64' height='14' rx='7'/></g>"+eye(42,68,.7)+eye(58,68,.7)+grin(50,75),
 "strawberry": disc("#d6f5e0")+"<path d='M50 88C28 78 18 56 24 40C30 28 42 30 50 34C58 30 70 28 76 40C82 56 72 78 50 88Z' fill='#f0455a'/><path d='M50 34L30 28L42 24L44 12L52 22L64 14L62 26L72 30Z' fill='#4e9a4e'/><g fill='#ffe08a'><ellipse cx='34' cy='68' rx='1.800' ry='2.800'/><ellipse cx='66' cy='68' rx='1.800' ry='2.800'/><ellipse cx='50' cy='78' rx='1.800' ry='2.800'/><ellipse cx='30' cy='42' rx='1.800' ry='2.800'/><ellipse cx='70' cy='42' rx='1.800' ry='2.800'/></g>"+face(52,11,.9,10),
 "bubbletea": disc("#ffd9e7")+"<path d='M58 8L52 40' stroke='#7fd0c0' stroke-width='7' stroke-linecap='round'/><path d='M28 32H72L66 84Q65 90 58 90H42Q35 90 34 84Z' fill='#e8bd94'/><path d='M28 32H72L71 41H29Z' fill='#fff5e6'/><rect x='24' y='27' width='52' height='8' rx='4' fill='#fff'/><g fill='#4a2a1c'><circle cx='41' cy='82' r='4'/><circle cx='51' cy='83' r='4'/><circle cx='60' cy='80' r='4'/><circle cx='46' cy='75' r='4'/><circle cx='56' cy='74' r='4'/></g>"+eye(42,54,.8)+eye(58,54,.8)+cheeks(16,61)+grin(50,62),
 "vinyl": disc("#fff0b8")+f"<circle cx='50' cy='50' r='38' fill='{K}'/><circle cx='50' cy='50' r='31' fill='none' stroke='#544e70' stroke-width='1.500'/><circle cx='50' cy='50' r='25' fill='none' stroke='#544e70' stroke-width='1.500'/><circle cx='50' cy='50' r='18' fill='#ff7fae'/>"+eye(43,48,.62)+eye(57,48,.62)+grin(50,55)+"<path d='M24 34A32 32 0 0 1 38 21' stroke='#fff' stroke-width='3.500' fill='none' stroke-linecap='round' opacity='.7'/>",
 "guitar": disc("#cfeee6")+"<g transform='rotate(38 50 50)'><rect x='46' y='2' width='8' height='48' rx='2' fill='#7a4a2c'/><rect x='43' y='-6' width='14' height='13' rx='3' fill='#4a2a1c'/><path d='M50 42C62 38 68 46 65 55C78 62 74 90 50 90S22 62 35 55C32 46 38 38 50 42Z' fill='#e8893a'/><circle cx='50' cy='58' r='7' fill='#4a2a1c'/><rect x='41' y='77' width='18' height='4' rx='2' fill='#4a2a1c'/><path d='M48 0V78M52 0V78' stroke='#fff3df' stroke-width='1'/></g>",
 "skate": disc("#e1d6ff")+"<path d='M28 16H54V40Q58 48 76 50Q82 52 82 64H28Z' fill='#ff7fae'/><path d='M28 16H54V24H28Z' fill='#fff'/><path d='M46 32h12M47 40h13' stroke='#fff' stroke-width='3.500' stroke-linecap='round'/><rect x='24' y='63' width='62' height='8' rx='4' fill='#fff'/>"+f"<circle cx='36' cy='80' r='9' fill='#5bc7d6'/><circle cx='72' cy='80' r='9' fill='#5bc7d6'/><circle cx='36' cy='80' r='3' fill='{K}'/><circle cx='72' cy='80' r='3' fill='{K}'/>"+spark(20,34,6,"#fff")+spark(78,30,8,"#fff"),
}
def save(p, vb, body, extra=""):
    p.write_text(f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='{vb}' {extra}>{body}</svg>\n")
for f in (blossom, blueprint, classic, starry, summer, neon, lofi, concert, vampire, armageddon, room):
    save(OUT/"art"/f"{f.__name__}.svg", "0 0 400 800", f(), "width='400' height='800' preserveAspectRatio='xMidYMid slice'")
for k, b in IC.items(): save(OUT/"icons"/f"{k}.svg", "0 0 100 100", b, "width='100' height='100'")
for m in ("wide", "sleep", "cross"): save(OUT/"art"/f"raven_{m}.svg", "-90 -100 180 200", raven(0, 0, 1, m), "width='180' height='200'")
assert len(IC) == 20
print("drawn")
