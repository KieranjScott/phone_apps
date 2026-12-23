"""Draft drawings for the next update: Armageddon, Wolves and Steampunk. Not in the add-on yet.
Writes them to art_source/planned:  python3 good_music/art_source/planned_themes.py
Everything here is original artwork made of simple shapes."""
import re,math,pathlib
HERE=pathlib.Path(__file__).resolve().parent
src=(HERE/'make_art.py').read_text()
exec(src[:src.index('def save(')].replace('__file__',repr(str(HERE/'make_art.py'))))
S=HERE/'planned'; S.mkdir(exist_ok=True)
SK="#ffe0cc"
def head(skin,iris,hair_back,hair_front,extra="",mouth="M-5 21Q0 27 5 21",blush="#ff8fa3",dark="#2a1830",brow=None):
    o=hair_back+f"<rect x='-6' y='26' width='12' height='14' fill='{skin}'/><path d='M-6 32Q0 38 6 32V36Q0 42-6 36Z' fill='#000' opacity='.14'/>"
    o+=f"<ellipse cx='-27' cy='6' rx='4.500' ry='7' fill='{skin}'/><ellipse cx='27' cy='6' rx='4.500' ry='7' fill='{skin}'/><path d='M-27-6C-27 18-12 30 0 33C12 30 27 18 27-6C27-34-27-34-27-6Z' fill='{skin}'/>"
    for s in(-1,1):
        c=s*12
        o+=f"<ellipse cx='{c}' cy='7' rx='6.600' ry='8.800' fill='#fff'/><ellipse cx='{c}' cy='7.500' rx='5.600' ry='8' fill='{iris}'/><ellipse cx='{c}' cy='6' rx='3' ry='5' fill='{dark}'/><circle cx='{c-2}' cy='3.500' r='2.200' fill='#fff'/><circle cx='{c+2.200}' cy='11.500' r='1.200' fill='#fff'/>"
        o+=f"<path d='M{c-s*7} 0Q{c} -5.500 {c+s*7.500} 1L{c+s*9} 3' stroke='{dark}' stroke-width='2.600' fill='none' stroke-linecap='round' stroke-linejoin='round'/><path d='M{c-s*5}-9Q{c+s*1}-12 {c+s*6}-9' stroke='{brow or dark}' stroke-width='1.600' fill='none' stroke-linecap='round'/><ellipse cx='{s*18}' cy='18' rx='4.500' ry='2.400' fill='{blush}' opacity='.6'/>"
    return o+f"<path d='{mouth}' stroke='{dark}' stroke-width='1.800' fill='none' stroke-linecap='round'/>"+hair_front+extra
def at(x,y,s,b,flip=1): return f"<g transform='translate({x} {y}) scale({s*flip} {s})' stroke-linejoin='round'>{b}</g>"
def legs(c,shoe,y=92,l=52,w=13):
    return "".join(f"<rect x='{x-w/2}' y='{y}' width='{w}' height='{l}' rx='4' fill='{c}'/><path d='M{x-w/2-1} {y+l-5}h{w+2}v8q0 4-4 4h-{w+2-6}q-4 0-4-4Z' fill='{shoe}'/>" for x in(-10,10))
def limb(pts,c,w,hand=None):
    o=f"<path d='{pts}' stroke='{c}' stroke-width='{w}' fill='none' stroke-linecap='round'/>"
    if hand:o+=f"<circle cx='{hand[0]}' cy='{hand[1]}' r='6' fill='{hand[2]}'/>"
    return o
def bangs(c,hi):
    return f"<path d='M-29 2C-34-42 34-42 29 2C27-6 24-11 20-14C19-7 16-4 13-2C13-8 11-13 8-16C5-7-2-3-8-1C-6-6-6-11-7-14C-13-9-18-5-21 3C-23-2-26-4-29 2Z' fill='{c}'/><path d='M-19-20Q0-32 19-20' stroke='{hi}' stroke-width='4' fill='none' stroke-linecap='round' opacity='.75'/>"
def gear(x,y,r,n,c,hub="#0000",op=1,rot=0):
    p="";a=2*math.pi/n
    for i in range(n):
        for k,rr in((-.30,r),(-.17,r*1.17),(.17,r*1.17),(.30,r)):
            t=a*(i+k)+rot;p+=f"{'L' if p else 'M'}{x+rr*math.cos(t):.1f} {y+rr*math.sin(t):.1f}"
    q=r*.68;h=r*.2
    o=f"<g opacity='{op}'><path fill-rule='evenodd' fill='{c}' d='{p}ZM{x-q:.1f} {y}a{q:.1f} {q:.1f} 0 1 0 {2*q:.1f} 0a{q:.1f} {q:.1f} 0 1 0 {-2*q:.1f} 0Z'/><g stroke='{c}' stroke-width='{r*.16:.1f}'>"
    for i in range(3):
        t=math.pi*i/3+rot;o+=f"<path d='M{x-q*math.cos(t):.1f} {y-q*math.sin(t):.1f}L{x+q*math.cos(t):.1f} {y+q*math.sin(t):.1f}'/>"
    return o+f"</g><circle cx='{x}' cy='{y}' r='{h*1.5:.1f}' fill='{c}'/><circle cx='{x}' cy='{y}' r='{h*.7:.1f}' fill='#2a160c'/></g>"

# ---------- Armageddon: a convention hall ----------
def armageddon():
    rnd(5);o=bg((0,"#120a3a"),(.45,"#3a1a86"),(.75,"#7a2bb0"),(1,"#2a1266"))
    o+="<g opacity='.10' fill='#fff'>"+"".join(f"<path d='M200 560L{200+900*math.cos(a):.0f} {560+900*math.sin(a):.0f}L{200+900*math.cos(a+.035):.0f} {560+900*math.sin(a+.035):.0f}Z'/>" for a in [math.pi+i*math.pi/22 for i in range(23)])+"</g>"
    # city through the hall's arched glass
    o+="<path d='M24 470V250Q200 60 376 250V470Z' fill='#1b0f55'/><clipPath id='w'><path d='M24 470V250Q200 60 376 250V470Z'/></clipPath><g clip-path='url(#w)'><circle cx='292' cy='232' r='30' fill='#ffe45c'/>"
    for x,w,h,c in[(20,44,150,"#2f1d86"),(70,34,210,"#3a23a0"),(108,50,130,"#2f1d86"),(160,30,250,"#4a2cc0"),(194,54,170,"#33209a"),(252,36,130,"#3a23a0"),(292,40,190,"#2f1d86"),(336,44,150,"#3a23a0")]:
        o+=f"<rect x='{x}' y='{470-h}' width='{w}' height='{h}' fill='{c}'/>"
        for i in range(w//11):
            for j in range(h//16):
                if R.random()<.5:o+=f"<rect x='{x+4+i*11}' y='{478-h+j*16}' width='5' height='8' fill='{R.choice(['#ffe45c','#45d6ff','#ff5fb7'])}' opacity='.85'/>"
    o+="</g><g stroke='#c9a8ff' stroke-width='4' fill='none'><path d='M24 470V250Q200 60 376 250V470'/><path d='M112 470V182M200 470V155M288 470V182M24 330H376' opacity='.45' stroke-width='3'/></g>"
    for x,a,c in[(40,24,"#ff4fb0"),(150,8,"#45d6ff"),(250,-8,"#ffe45c"),(360,-24,"#ff4fb0")]:
        o+=f"<g transform='rotate({a} {x} 30)'><path d='M{x-6} 30L{x-70} 520H{x+70}L{x+6} 30Z' fill='{c}' opacity='.13'/></g><rect x='{x-11}' y='14' width='22' height='22' rx='5' fill='#0c0628'/><circle cx='{x}' cy='36' r='8' fill='{c}'/>"
    o+="<path d='M-5 14H405' stroke='#0c0628' stroke-width='8'/>"
    # bunting
    for i in range(11):
        x=i*40;y=60+26*math.sin(math.pi*((x%200)/200));o+=f"<path d='M{x-13} {y:.0f}h26l-13 26Z' fill='{['#ff4fb0','#45d6ff','#ffe45c'][i%3]}'/>"
    # stalls and crowd
    for x,c,d in[(-10,"#ff4fb0","#c42f83"),(135,"#45d6ff","#2391c4"),(280,"#ffe45c","#d9a92a")]:
        o+=f"<rect x='{x+4}' y='470' width='122' height='90' fill='#1a0d4a'/><rect x='{x+4}' y='516' width='122' height='44' fill='{d}'/>"
        o+="".join(f"<path d='M{x+i*13} 446h13v24a6.500 7 0 0 1-13 0Z' fill='{c if i%2 else '#fff'}'/>" for i in range(10))
        o+="".join(f"<rect x='{x+14+i*22}' y='{490+(i%2)*4}' width='15' height='22' rx='2' fill='{R.choice(['#fff','#ff9ad2','#9ae9ff','#fff0a0'])}'/>" for i in range(5))
    o+="<rect y='556' width='400' height='244' fill='#24105e'/><g stroke='#45d6ff' opacity='.28'>"+"".join(f"<path d='M{200+(i-6)*22} 556L{200+(i-6)*90} 800'/>" for i in range(13))+"".join(f"<path d='M0 {y}H400'/>" for y in(566,582,606,640,690,760))+"</g>"
    o+="<g fill='#ff4fb0'>"+"".join(f"<circle cx='{x*13}' cy='{800-y*13}' r='{max(0,5.200-y*.42):.1f}' opacity='.5'/>" for x in range(32) for y in range(12))+"</g>"
    # hero (back left)
    cape="<path d='M-20 44C-62 70-66 118-58 142C-40 132-24 138-14 128L14 128C24 138 40 132 58 142C66 118 62 70 20 44Z' fill='#ffd62e'/><path d='M-20 44C-46 74-50 112-44 136' stroke='#d99f14' stroke-width='3' fill='none'/>"
    hero=cape+legs("#1f7fd1","#ff4fb0")+"<path d='M-21 46Q0 38 21 46L17 98H-17Z' fill='#2b9bf0'/><rect x='-18' y='88' width='36' height='8' fill='#ffd62e'/><circle cx='0' cy='66' r='11' fill='#fff'/><path d='M-3 72V60l8-2.500v11' stroke='#ff4fb0' stroke-width='2.600' fill='none'/><circle cx='-5' cy='72' r='3' fill='#ff4fb0'/><circle cx='3' cy='69' r='3' fill='#ff4fb0'/>"
    hero+=limb("M-20 52L-38 74L-22 86","#2b9bf0",12,(-20,86,"#ff4fb0"))+limb("M20 52L40 34L38 6","#2b9bf0",12,(38,2,"#ff4fb0"))
    hero+=head("#b97a56","#2f8f5b","",bangs("#1f1a3a","#5a52a0"),"",mouth="M-7 20Q0 29 7 20",dark="#1b1430")
    hero=hero.replace("<ellipse cx='-12' cy='7' rx='6.600'","<path d='M-25 0Q0-7 25 0L21 15Q12 20 4 11H-4Q-12 20-21 15Z' fill='#ff4fb0'/><ellipse cx='-12' cy='7' rx='6.600'")
    o+=at(338,556,.96,hero)
    # swamp monster
    m="<path d='M-52 96C-60 20-34-26 0-26C34-26 60 20 52 96Q40 106 30 97Q18 108 6 98Q-6 108-18 98Q-34 108-52 96Z' fill='#4fbf6b'/><path d='M-30 98C-34 60-20 40 0 40C20 40 34 60 30 98Q18 108 6 98Q-6 108-18 98Q-26 103-30 98Z' fill='#a6e88f'/>"
    m+="<path d='M-48 40C-72 44-78 66-66 78M48 40C70 34 78 14 72 0' stroke='#4fbf6b' stroke-width='15' stroke-linecap='round' fill='none'/><g fill='#2f8f52'><circle cx='-38' cy='26' r='5'/><circle cx='-44' cy='52' r='4'/><circle cx='40' cy='60' r='5'/><circle cx='36' cy='20' r='3.500'/></g>"
    m+="<ellipse cx='0' cy='-27' rx='30' ry='9' fill='#2f8f52'/><path d='M0-27L26-34L30-26Z' fill='#4fbf6b'/><path d='M-8-32C-14-42-8-50 0-52C8-50 14-42 8-32Z' fill='#ff9ad2'/><path d='M-14-32C-22-38-20-46-14-48C-8-44-6-38-6-32ZM14-32C22-38 20-46 14-48C8-44 6-38 6-32Z' fill='#ff6fbd'/>"
    for c in(-17,17):m+=f"<circle cx='{c}' cy='4' r='15' fill='#fff'/><circle cx='{c}' cy='6' r='10' fill='#ff9d2e'/><circle cx='{c}' cy='6' r='5.500' fill='#1b2a1f'/><circle cx='{c-4}' cy='1' r='3.600' fill='#fff'/><ellipse cx='{c*1.900}' cy='22' rx='6' ry='3.500' fill='#ff8fa3' opacity='.7'/>"
    m+="<path d='M-14 24Q0 40 14 24Z' fill='#1f5a35'/><path d='M-8 24.500l3 6 3-6ZM3 24.500l3 6 3-6Z' fill='#fff'/><path d='M-24 40L0 62L24 40' stroke='#ff4fb0' stroke-width='3' fill='none'/><rect x='-12' y='60' width='24' height='18' rx='3' fill='#fff'/><rect x='-12' y='60' width='24' height='6' fill='#45d6ff'/>"
    o+=at(62,600,.88,m)
    # pilot and panda
    p=legs("#e8edf8","#ff7a2e")+"<path d='M-22 46Q0 38 22 46L19 98H-19Z' fill='#e8edf8'/><path d='M-6 42h12v56H-6Z' fill='#45d6ff'/><rect x='-19' y='86' width='38' height='7' fill='#ff7a2e'/><rect x='-18' y='56' width='10' height='9' rx='2' fill='#ff4fb0'/><rect x='9' y='56' width='8' height='4' fill='#ffd62e'/>"
    p+=limb("M-21 53L-40 70L-52 52","#e8edf8",13,(-54,48,"#ff7a2e"))+limb("M21 53L36 76L22 88","#e8edf8",13,(20,88,"#ff7a2e"))
    p+="<ellipse cx='0' cy='40' rx='25' ry='7' fill='#ff7a2e'/><circle cx='0' cy='0' r='44' fill='#cfeeff' opacity='.28'/>"
    p+=head("#f7cfae","#7a4bd6","<path d='M-28-4C-34 16-30 28-24 32H24C30 28 34 16 28-4Z' fill='#19b5a5'/>",bangs("#23cdbb","#a5fff2"),"<circle cx='0' cy='0' r='44' fill='none' stroke='#eaf8ff' stroke-width='3'/><path d='M-32-16Q-24-32-8-37' stroke='#fff' stroke-width='5' fill='none' stroke-linecap='round'/>",dark="#24183a")
    o+=at(254,584,.98,p)+panda(318,716,.85)
    # girl in home-made robot armour
    H,HI="#ff5fa8","#ffc0de"
    g=legs("#7a86a8","#4a5478",w=17)+"<path d='M-19 98h38l4 14H-23Z' fill='#5c6690'/><path d='M-25 44H25L20 98H-20Z' fill='#b9c4e0'/><path d='M-25 44H25L23 60H-23Z' fill='#8e9ac0'/><circle cx='0' cy='74' r='11' fill='#1b0f55'/><circle cx='0' cy='74' r='8' fill='#45d6ff'/><circle cx='-2' cy='72' r='3' fill='#fff'/><path d='M12 92l12-8' stroke='#ffe9a8' stroke-width='5'/><path d='M-20 66l10 4' stroke='#ffe9a8' stroke-width='5'/>"
    g+=limb("M-28 54L-44 76L-42 96","#5c6690",11)+limb("M28 54L48 36L50 10","#5c6690",11)
    g+="<rect x='-54' y='76' width='22' height='30' rx='5' fill='#b9c4e0'/><rect x='-54' y='82' width='22' height='5' fill='#ff4fb0'/><g transform='rotate(4 50 8)'><rect x='39' y='-8' width='23' height='32' rx='5' fill='#b9c4e0'/><rect x='39' y='12' width='23' height='5' fill='#ff4fb0'/></g><path d='M46-8v-10M52-10v-10' stroke='"+SK+"' stroke-width='6' stroke-linecap='round'/><circle cx='-43' cy='110' r='6' fill='"+SK+"'/>"
    g+="<path d='M-46 60V46q0-12 16-12h8v26ZM46 60V46q0-12-16-12h-8v26Z' fill='#dfe6f7' stroke='#8e9ac0' stroke-width='2'/><circle cx='-34' cy='48' r='4' fill='#ffd62e'/><circle cx='34' cy='48' r='4' fill='#ffd62e'/>"
    bk=f"<circle cx='-27' cy='-26' r='15' fill='{H}'/><circle cx='27' cy='-26' r='15' fill='{H}'/><path d='M-34-30q7-8 14-4M20-34q9 0 13 7' stroke='{HI}' stroke-width='3' fill='none' stroke-linecap='round'/><path d='M-28-4C-33 20-32 34-28 44L-18 30H18L28 44C32 34 33 20 28-4Z' fill='#d93f88'/>"
    g+=head(SK,"#2f7fe0",bk,bangs(H,HI),"<path d='M-22-24Q0-38 22-24' stroke='#8e9ac0' stroke-width='6' fill='none'/><path d='M14-32L24-58' stroke='#8e9ac0' stroke-width='3'/><circle cx='25' cy='-60' r='5' fill='#ffd62e'/>",mouth="M-6 20Q0 30 6 20Z")
    o+=at(150,576,1.08,g)
    for x,y,r,c in[(30,210,10,"#ffe45c"),(368,190,12,"#45d6ff"),(60,140,7,"#ff9ad2"),(330,120,8,"#fff"),(206,520,8,"#fff"),(374,520,9,"#ff9ad2")]:o+=spark(x,y,r,c)
    return o
# ---------- Vampire dusk: rainy forest town ----------
def wolves():
    rnd(41);o=bg((0,"#5f7880"),(.35,"#8fa9ab"),(.6,"#6f8f90"),(1,"#1c3236"))
    o+="<circle cx='278' cy='128' r='70' fill='#e6f0ee' opacity='.18'/><circle cx='278' cy='128' r='40' fill='#edf5f2' opacity='.65'/>"
    for x,y,w,op in[(60,90,150,.35),(300,60,170,.3),(200,170,200,.28),(360,200,130,.3),(40,220,140,.25)]:o+=f"<ellipse cx='{x}' cy='{y}' rx='{w}' ry='24' fill='#dbe7e6' opacity='{op}'/>"
    o+="<path d='M0 360L50 290L92 330L160 236L214 312L262 268L322 336L372 290L400 316V560H0Z' fill='#64838a'/>"
    def fir(x,y,h,c):
        n=7;w=h*.23;p=f"M{x} {y-h}"
        L=[];Rr=[]
        for i in range(n):
            t=(i+1)/n;yy=y-h+h*t*.95;ww=w*t
            Rr.append(f"L{x+ww:.0f} {yy:.0f}L{x+ww*.5:.0f} {yy-h*.025:.0f}");L.append(f"L{x-ww*.5:.0f} {yy-h*.025:.0f}L{x-ww:.0f} {yy:.0f}")
        return f"<path d='{p}{''.join(Rr)}L{x} {y}{''.join(reversed(L))}Z' fill='{c}'/><rect x='{x-h*.015:.1f}' y='{y-h*.06:.0f}' width='{h*.03:.1f}' height='{h*.09:.0f}' fill='#14201f'/>"
    fog=lambda y,op:f"<path d='M-20 {y}q70-26 140 0t140 0t160 0v52q-80 24-160 0t-140 0t-140 0Z' fill='#dbe7e6' opacity='{op}'/>"
    for x in range(-8,420,22):o+=fir(x+R.randint(-6,6),470+R.randint(-6,12),R.randint(110,180),"#4d6d70")
    o+=fog(430,.4)
    # little town
    for x,y,w,h in[(150,456,34,26),(188,462,26,20),(218,452,30,30)]:o+=f"<path d='M{x} {y+h}V{y}l{w/2}-14l{w/2} 14v{h}Z' fill='#2c4347'/><rect x='{x+w/2-4}' y='{y+6}' width='8' height='9' fill='#ffd58a'/>"
    for x in list(range(-6,120,30))+list(range(268,420,30)):o+=fir(x+R.randint(-6,6),540+R.randint(-8,14),R.randint(200,280),"#2f4f50")
    o+=fog(500,.3)
    o+="<path d='M0 560Q100 520 200 536T400 552V800H0Z' fill='#2a4a3c'/><path d='M190 530Q216 570 168 630T116 800H330Q290 700 256 640T212 530Z' fill='#46565c'/><path d='M201 540Q222 590 208 650T216 800' stroke='#c3cfd0' stroke-width='4' stroke-dasharray='18 16' fill='none' opacity='.6'/>"
    o+="<g fill='#5d8a57'>"+"".join(f"<ellipse cx='{x}' cy='{y}' rx='{r}' ry='{r*.4:.0f}'/>" for x,y,r in[(30,590,40),(96,632,30),(360,600,46),(320,660,28),(60,700,50),(370,740,44),(86,770,30)])+"</g>"
    # wolf
    F="#3a3f49";f2="#59606d"
    w="<path d='M-44 70C-60 20-46-6-30-16L-34-52L-8-34H8L34-52L30-16C46-6 60 20 44 70Z' fill='"+F+"'/><path d='M-30-44L-27-24L-14-32ZM30-44L27-24L14-32Z' fill='#7d6a74'/><path d='M-26-14Q-34 8-20 16L-10 34Q0 42 10 34L20 16Q34 8 26-14Q12-24 0-8Q-12-24-26-14Z' fill='"+f2+"'/><path d='M-9 12Q0 6 9 12L10 30Q0 40-10 30Z' fill='#c4cad2'/><path d='M-7 16Q0 11 7 16Q4 24 0 24Q-4 24-7 16Z' fill='#15171c'/><path d='M0 24v6M-7 31Q0 35 7 31' stroke='#15171c' stroke-width='2' fill='none'/>"
    w+="".join(f"<path d='M{s*8} 2L{s*22}-6Q{s*22} 6 {s*12} 6Z' fill='#ffc64a'/><circle cx='{s*15}' cy='1' r='3' fill='#15171c'/>" for s in(-1,1))+"<path d='M-30 34l8 14 6-10 7 16 9-14 9 14 7-16 6 10 8-14' stroke='"+f2+"' stroke-width='5' fill='none'/>"
    howl="<path d='M-34 60C-38 30-24 6-8-8C-2-20 6-34 20-52L22-40L30-46C30-34 26-24 20-14C22 6 16 24 14 60H4L2 34L-10 38L-16 60Z' fill='#24363a'/><path d='M-32 56C-52 52-58 34-50 22C-46 38-38 42-28 40Z' fill='#24363a'/>"
    o+="<path d='M250 452Q286 404 330 410T410 396V480H250Z' fill='#36565a'/>"+at(330,356,.95,howl)+at(384,362,.7,howl)
    o+=at(66,528,.8,w.replace(F,"#6f7680").replace(f2,"#99a1aa").replace("#ffc64a","#a9d8ff"))+at(338,520,1.02,w)
    for x,y,h in[(-62,640,430),(424,690,330)]:o+=fir(x,y,h,"#173032")
    o+="<path d='M-6 588q20-20 34-4q14-22 32-2q16-20 34 4v24H-6Z' fill='#2c5642'/><path d='M286 596q16-22 30-2q12-26 28-4q12-22 26-2q14-14 34 6v34H280Z' fill='#2c5642'/>"
    # the pair
    b=legs("#23272f","#101216")+"<path d='M-24 46Q0 36 24 46L31 122Q0 130-31 122Z' fill='#262c38'/><path d='M-9 42L0 66L9 42Z' fill='#e9eef0'/><path d='M-9 42L0 70L-14 60ZM9 42L0 70L14 60Z' fill='#3d4658'/><path d='M0 70V124' stroke='#12151c' stroke-width='2'/><circle cx='5' cy='82' r='2' fill='#aeb8c4'/><circle cx='5' cy='98' r='2' fill='#aeb8c4'/>"
    b+=limb("M-24 54L-34 82L-30 104","#262c38",13,(-30,108,"#f3efee"))+limb("M24 54L36 76L42 96","#262c38",13,(43,100,"#f3efee"))
    b+=head("#f6f1ef","#e09a1e","","<path d='M-29 4C-40-34-18-46-6-42C2-52 24-46 26-34C38-28 32-6 29 4C27-4 25-8 22-12C14-6 4-8-4-16C-8-8-18-6-22-10C-25-6-27-2-29 4Z' fill='#4a3230'/><path d='M-20-26Q-6-38 8-32' stroke='#8a625a' stroke-width='4' fill='none' stroke-linecap='round'/>","<path d='M4 21.500l1.500 4 1.500-4Z' fill='#fff' stroke='#c9b9bb' stroke-width='.5'/>",mouth="M-6 21Q1 24 7 20",blush="#d9c3c8",dark="#241a1e")
    o+=at(150,574,1.14,b)
    c="#b3202e"
    g=legs("#3b4a63","#d9a93a")+"<path d='M-22 46Q0 38 22 46L32 112Q0 122-32 112Z' fill='#c4303c'/><path d='M0 44V116' stroke='#8a1622' stroke-width='2'/><circle cx='-4' cy='62' r='2.200' fill='#ffe2a8'/><circle cx='-4' cy='78' r='2.200' fill='#ffe2a8'/><circle cx='-4' cy='94' r='2.200' fill='#ffe2a8'/><path d='M12 92h12l2 12H12Z' fill='#8a1622'/>"
    g+=limb("M-22 54L-32 76L-40 94","#c4303c",13,(-42,98,SK))+limb("M22 54L34 78L26 96","#c4303c",13,(25,99,SK))
    g+=head(SK,"#4a7a5a","<path d='M-36 4C-40-46 40-46 36 4C38 28 30 42 18 46H-18C-30 42-38 28-36 4Z' fill='#c4303c'/><path d='M-30 4C-34-38 34-38 30 4C32 26 26 36 16 42H-16C-26 36-32 26-30 4Z' fill='#7f1420'/><path d='M-28-4C-32 22-28 38-24 52L-14 34H14L24 52C28 38 32 22 28-4Z' fill='#2f2230'/>","<path d='M-28 2C-32-36 32-36 28 2C24-8 18-14 6-20C-2-12-20-8-28 2Z' fill='#3a2a3a'/><path d='M-16-20Q-2-28 12-22' stroke='#77597a' stroke-width='3.500' fill='none' stroke-linecap='round'/>","<path d='M-33 2C-36-44 36-44 33 2' stroke='#c4303c' stroke-width='7' fill='none'/>",mouth="M-4 21Q0 25 4 21")
    o+=at(246,584,1.08,g)
    o+="<g stroke='#eaf4f4' stroke-width='1.500' opacity='.42' stroke-linecap='round'>"+"".join(f"<path d='M{(X:=R.randint(0,410))} {(Y:=R.randint(0,790))}l-4 {R.randint(12,24)}'/>" for _ in range(110))+"</g>"
    o+=fog(752,.22)
    for x,y,r in[(120,560,6),(176,548,8),(188,620,5),(112,640,5)]:o+=spark(x,y,r,"#fff",.9)
    return o
# ---------- Steampunk ----------
def steampunk():
    rnd(9);o=bg((0,"#3b2230"),(.35,"#8a4a35"),(.62,"#e09a4e"),(1,"#5a2f1c"))
    o+="<circle cx='110' cy='330' r='74' fill='#ffe0a0' opacity='.35'/><circle cx='110' cy='330' r='52' fill='#ffe9bd' opacity='.8'/>"
    o+=gear(372,60,66,14,"#5c3526",op=.75)+gear(276,16,40,10,"#6e4230",op=.75,rot=.2)+gear(18,190,44,11,"#6b3c2c",op=.55)
    for x,y,rx in[(70,140,80),(330,300,90),(200,390,130),(40,420,90)]:o+=f"<ellipse cx='{x}' cy='{y}' rx='{rx}' ry='15' fill='#ffd9a3' opacity='.22'/>"
    # airship
    A="<path d='M-104 0C-98-44-40-54 6-54C62-54 104-26 112 0C104 26 62 52 6 52C-40 52-98 42-104 0Z' fill='#b5533c'/><path d='M-104 0C-60-14 60-14 112 0C104 26 62 52 6 52C-40 52-98 42-104 0Z' fill='#8f3a2c'/><path d='M-56-46Q-78 0-56 46M-8-54Q-18 0-8 52M44-49Q58 0 44 46' stroke='#e2ad4e' stroke-width='5' fill='none'/><path d='M-96-10L-138-42L-128-4L-138 40L-96 12Z' fill='#d08a3a' stroke='#7a4a20' stroke-width='2'/><circle cx='112' cy='0' r='8' fill='#e2ad4e'/><path d='M-60-34Q0-46 60-34' stroke='#e88a6a' stroke-width='6' fill='none' stroke-linecap='round' opacity='.7'/>"
    A+="<path d='M-36 50L-28 78M36 48L30 78M0 52V78' stroke='#4a2a1a' stroke-width='3'/><path d='M-44 76H48L36 102H-32Z' fill='#6b3f24'/><path d='M-44 76H48L46 82H-42Z' fill='#e2ad4e'/>"+"".join(f"<circle cx='{x}' cy='92' r='5' fill='#ffe08a' stroke='#e2ad4e' stroke-width='2'/>" for x in(-20,2,24))+"<ellipse cx='-54' cy='88' rx='4' ry='19' fill='#e2ad4e'/><path d='M-54 88h12' stroke='#4a2a1a' stroke-width='4'/>"
    o+=at(196,150,.98,A)
    # city
    for x,w,h,c in[(0,60,150,"#8a4a30"),(64,44,220,"#9a5636"),(112,60,130,"#8a4a30"),(236,50,170,"#8a4a30"),(290,40,240,"#9a5636"),(334,70,160,"#8a4a30")]:
        o+=f"<path d='M{x} 600V{600-h}l{w/2}-26l{w/2} 26V600Z' fill='{c}'/>"
    o+="<path d='M178 600V336h52V600Z' fill='#6b3726'/><path d='M172 336L204 282L236 336Z' fill='#4a241a'/><path d='M204 282v-20' stroke='#e2ad4e' stroke-width='4'/><circle cx='204' cy='366' r='21' fill='#e2ad4e'/><circle cx='204' cy='366' r='16' fill='#fff1cf'/><path d='M204 366V354M204 366l8 5' stroke='#4a241a' stroke-width='3' stroke-linecap='round'/>"
    for x,w,h,c in[(-10,64,120,"#4f281c"),(48,50,90,"#5c3020"),(100,54,130,"#4f281c"),(232,56,110,"#4f281c"),(286,48,150,"#5c3020"),(336,74,104,"#4f281c")]:
        o+=f"<path d='M{x} 620V{610-h}h{w}V620Z' fill='{c}'/><rect x='{x+w*.6:.0f}' y='{584-h}' width='11' height='28' fill='{c}'/>"
        o+="".join(f"<circle cx='{x+w*.6+6+i*7:.0f}' cy='{576-h-i*15}' r='{7+i*4}' fill='#fff0dc' opacity='{.34-i*.08:.2f}'/>" for i in range(4))
        for i in range(w//18):
            for j in range(h//28):
                if R.random()<.7:o+=f"<path d='M{x+7+i*18} {640-h+j*28}v-9a4.500 5 0 0 1 9 0v9Z' fill='#ffcf6b'/>"
    # floor, pipes and gears along the bottom
    o+="<rect y='600' width='400' height='200' fill='#3a1e14'/><rect y='600' width='400' height='10' fill='#c8873a'/>"+"".join(f"<circle cx='{x}' cy='605' r='2.500' fill='#6b3f1c'/>" for x in range(12,400,25))
    P=lambda d,w=20:f"<path d='{d}' stroke='#7a3a1c' stroke-width='{w+5}' fill='none' stroke-linejoin='round'/><path d='{d}' stroke='#c46a38' stroke-width='{w}' fill='none' stroke-linejoin='round'/><path d='{d}' stroke='#f0a673' stroke-width='{w*.22:.0f}' fill='none' transform='translate(-4 -4)' stroke-linejoin='round' opacity='.8'/>"
    o+=P("M-10 744H90V690H150V744H410",20)+P("M20 610V800",16)+P("M376 610V744",16)
    for x,y in[(48,744),(196,744),(330,744)]:o+=f"<rect x='{x-7}' y='{y-16}' width='14' height='32' rx='3' fill='#e2ad4e'/>"
    o+=gear(338,690,46,12,"#e2ad4e")+gear(392,642,26,9,"#c8873a",rot=.2)+gear(64,668,34,10,"#d99a3c")+gear(280,782,34,10,"#a8672c")+gear(130,790,42,12,"#c8873a",rot=.1)
    for x,y in[(84,600),(326,600)]:o+=f"<path d='M{x} {y}V{y-108}' stroke='#22120c' stroke-width='6'/><circle cx='{x}' cy='{y-122}' r='34' fill='#ffd36b' opacity='.28'/><path d='M{x-10} {y-134}h20l-4 26h-12Z' fill='#fff0b0' stroke='#22120c' stroke-width='3'/><path d='M{x-13} {y-134}L{x} {y-146}L{x+13} {y-134}Z' fill='#22120c'/>"
    # inventor with goggles
    H,HI="#c4552d","#f5a071"
    g=legs("#4a3a30","#2a1a12")+"<path d='M-20 46Q0 38 20 46L17 80H-17Z' fill='#fff3dc'/><path d='M-19 52L-12 44L-9 80H-18ZM19 52L12 44L9 80H18Z' fill='#4b7a78'/><path d='M-19 76H19L30 112Q0 122-30 112Z' fill='#6b3f24'/><rect x='-20' y='74' width='40' height='9' fill='#3a1e14'/><rect x='-6' y='73' width='12' height='11' rx='2' fill='#e2ad4e'/><path d='M-6 44L0 52L6 44L0 40Z' fill='#d9486e'/><rect x='14' y='84' width='12' height='14' rx='2' fill='#a8672c'/>"
    g+=limb("M-20 52L-36 72L-28 88","#fff3dc",12)+limb("M20 52L42 44L50 22","#fff3dc",12)+f"<circle cx='-26' cy='90' r='7' fill='#6b3f24'/><circle cx='51' cy='16' r='7' fill='#6b3f24'/>"
    bird="<g transform='translate(56 -8)'><ellipse cx='0' cy='4' rx='15' ry='12' fill='#e2ad4e'/><path d='M-14 6L-30-2L-26 12Z' fill='#a8672c'/><circle cx='10' cy='-8' r='10' fill='#f0c46a'/><path d='M19-9l10 3-10 4Z' fill='#7a3a1c'/><circle cx='13' cy='-9' r='4' fill='#3fd0c0'/><circle cx='12' cy='-10' r='1.500' fill='#fff'/><path d='M-8 4q8 12 16 0Z' fill='#a8672c'/><path d='M-2-10v-10m-5 0h10' stroke='#7a3a1c' stroke-width='3'/><path d='M-3 15v5M4 15v5' stroke='#7a3a1c' stroke-width='2.500'/></g>"
    bk=f"<path d='M-26-6C-46 6-50 34-42 58C-34 50-28 52-22 40ZM26-6C46 6 50 34 42 58C34 50 28 52 22 40Z' fill='#a03f1e'/><path d='M-36 20Q-38 36-36 46M36 20Q38 36 36 46' stroke='{HI}' stroke-width='3' fill='none' opacity='.6'/>"
    gog="<path d='M-29-16Q0-34 29-16' stroke='#3a1e14' stroke-width='7' fill='none'/>"+"".join(f"<circle cx='{x}' cy='-25' r='11' fill='#e2ad4e'/><circle cx='{x}' cy='-25' r='7.500' fill='#3fa8a0'/><path d='M{x-5}-27a5 5 0 0 1 6-3' stroke='#fff' stroke-width='2.200' fill='none'/>" for x in(-12,12))
    g+=head(SK,"#2f9a8c",bk,bangs(H,HI),gog,mouth="M-7 20Q0 30 7 20Z",dark="#3a1c18")+bird
    o+=at(196,592,1.18,g)
    return o
for f in(armageddon,wolves,steampunk):
    (S/f"{f.__name__}.svg").write_text(f"<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 400 800' width='400' height='800' preserveAspectRatio='xMidYMid slice'>{f()}</svg>\n")
