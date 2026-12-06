import re
def ed(p,prs):
    s=open(p,encoding='utf-8').read()
    for a,b,n in prs:
        assert s.count(a)>=1 and (n==0 or s.count(a)==n),(p,s.count(a),a); s=s.replace(a,b)
    open(p,'w',encoding='utf-8').write(s)
ed('capture-board.js',[("deviceScaleFactor: 1 }","deviceScaleFactor: 4 / 3 }",1)])
ed('render.js',[("await page.setViewport({ width: W, height: H, deviceScaleFactor: 1 });","await page.setViewport({ width: W, height: H, deviceScaleFactor: 4 / 3 });",1),
 ("'-crf', '14'","'-crf', '15'",1),("'-level', '4.2'","'-level', '5.2'",1),("+ '-silent.mp4'","+ '-2k-silent.mp4'",1)])
p='comp/comp.js';s=open(p,encoding='utf-8').read()
s=s.replace("const $ = id =>","const Q = devicePixelRatio;   // everything is laid out at 1080p and drawn at this density\nconst $ = id =>",1)
a="$(id).width = W; $(id).height = H; }"; assert s.count(a)==1
s=s.replace(a,"$(id).width = Math.round(W * Q); $(id).height = Math.round(H * Q); $(id).style.width = W + 'px'; $(id).style.height = H + 'px'; }")
s=s.replace("setTransform(1, 0, 0, 1, 0, 0)","setTransform(Q, 0, 0, Q, 0, 0)")
s=re.sub(r"shadowBlur = (\d+);",r"shadowBlur = \1 * Q;",s)
a="v.filter = `blur(${blur}px)`"; assert s.count(a)==1
s=s.replace(a,"v.filter = `blur(${blur * Q}px)`")
s=s.replace("tmp.width = W / 4; tmp.height = H / 4;","tmp.width = W / 4; tmp.height = H / 4;")
# spheres stay crisp
s=s.replace("s.width = s.height = r * 2 + 4; const g = s.getContext('2d');","s.width = s.height = Math.ceil((r * 2 + 4) * Q); const g = s.getContext('2d'); g.scale(Q, Q);")
s=s.replace("fx.drawImage(sphere(c, r), px - r, py - r);","fx.drawImage(sphere(c, r), px - r, py - r, r * 2 + 4, r * 2 + 4);")
s=s.replace("gc.width = 480; gc.height = Math.round(480 * H / W);","gc.width = L ? 960 : 540; gc.height = Math.round(gc.width * H / W);")
open(p,'w',encoding='utf-8').write(s)
