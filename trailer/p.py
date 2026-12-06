p='comp/comp.js';s=open(p,encoding='utf-8').read()
def r(a,b,n=1):
    global s
    assert s.count(a)==n,(s.count(a),a[:90]); s=s.replace(a,b)
r("{ bloom = .34, dim = 1, blur = 0 }","{ bloom = .17, dim = 1, blur = 0 }")
r("{ bloom: .3 }","{ bloom: .14 }")
r("blur(9px) saturate(1.3)","blur(8px) saturate(1.5)")
r(".34 - .2 * lin(t, 0, .8)",".1")
r("transform-origin:50% 92%;transform:scale(${sx * pop},${sy * pop})","transform-origin:50% ${m.ko ? 62 : 92}%;transform:scale(${sx * pop},${sy * pop})")
r("const mouth = Math.max(e, m.wide > 1.25 ? .45 : 0, m.happy ? .22 : 0);","const mouth = Math.max(e, m.wide > 1.25 ? .45 : 0);")
r("cy - size * .5 - 6 - (k === 'zorp' && t > 28 && t < 32 && !L ? 0 : 0)","cy - size * .5 - 6 - (k === 'zorp' && t > 28 && t < 32 ? (L ? 118 : 165) : 0)")
r("s.width = (t < 44 ? W * 1.36 : W * .96) + 'px'; if (t < 44) s.left = '0'; else s.left = '0'; }","s.width = (t < 44 ? W * 1.36 : W) + 'px'; s.left = t < 44 ? '0' : '-400px'; }\n        else if (L) { s.left = '0'; s.width = '100%'; }")
r("T(44.28, 46.45, '10 players', 'slam', L ? .40 : .085, L ? 170 : 116, C.volt);","T(44.28, 46.45, '10 players', 'slam', L ? .42 : .085, L ? 158 : 116, C.volt);")
r("L ? .60 : .155, L ? 170 : 116)","L ? .60 : .155, L ? 158 : 116)")
r("T(46.6, 47.5, 'Or go online', 'slam', L ? .075 : .1, L ? 96 : 104);","T(46.58, 47.44, 'Or go online', 'slam', L ? .26 : .30, L ? 140 : 124);")
r("v.fillStyle = 'rgba(0,0,0,.42)'; v.fillRect(0, 0, W, H);","v.fillStyle = 'rgba(0,0,0,.5)'; v.fillRect(0, 0, W, H);")
r("L ? 46 : 46, col, q, 1, .1);","L ? 50 : 50, '#fff', q, 1, .1);")
r("MODES[3][1] = 'Charged cells, new tactics';","MODES[3][1] = 'One engineered board'; MODES[6][1] = 'Outlast the system';")
# mark over the burst
r("        mark(CX, y - (L ? 250 : 250), L ? 3.2 : 3.2, t, 14.0);\n","")
r("        burst(t, 14.0, CX, y, 60, L ? 1300 : 1000, 77);","        burst(t, 14.0, CX, y, 60, L ? 1300 : 1000, 77); mark(CX, y - (L ? 250 : 250), 3.2, t, 14.0);")
r("        mark(CX, y - (L ? 185 : 215), L ? 2.2 : 2.8, t, 55.5); drawLogo","        drawLogo")
r("burst(t, 55.5, CX, y, 44, L ? 1100 : 900, 177);","burst(t, 55.5, CX, y, 44, L ? 1100 : 900, 177); mark(CX, y - (L ? 185 : 215), L ? 2.2 : 2.8, t, 55.5);")
r("const size = L ? 250 : 236, cy = L ? 800 : 1200, xs = L ? [525, 815, 1105, 1395]","const size = L ? 232 : 236, cy = L ? 838 : 1200, xs = L ? [525, 815, 1105, 1395]")
# online beat: four players, linked
r("    } else if (t < 55.5) for (const k of CHARS) { show(ch[k].e, false);","""    } else if (t >= 46.5 && t < 47.45) {
        const size = L ? 250 : 230, pos = L ? [[330, 640], [750, 760], [1170, 760], [1590, 640]] : [[200, 960], [400, 1300], [680, 1300], [880, 960]], out = inQ(lin(t, 47.3, 47.45));
        backdrop(t); fx.save(); fx.globalCompositeOperation = 'lighter'; fx.globalAlpha = 1 - out;
        for (let a = 0; a < 4; a++) for (let b = a + 1; b < 4; b++) { const q = outQ(lin(t, 46.6 + (a + b) * .04, 47)); const [x1, y1] = pos[a], [x2, y2] = pos[b]; fx.strokeStyle = 'rgba(58,217,255,.4)'; fx.lineWidth = 4; fx.shadowBlur = 20; fx.shadowColor = C.volt; fx.beginPath(); fx.moveTo(x1, y1); fx.lineTo(x1 + (x2 - x1) * q, y1 + (y2 - y1) * q); fx.stroke(); const u = (t * 1.9 + a * .3 + b * .17) % 1; if (q >= 1) { fx.fillStyle = '#eaffff'; fx.beginPath(); fx.arc(x1 + (x2 - x1) * u, y1 + (y2 - y1) * u, 9, 0, 7); fx.fill(); } }
        fx.restore(); order.forEach((k, i) => { drawChar(k, t, pos[i][0], pos[i][1], size, lin(t, 46.5 + i * .06, 46.85 + i * .06) * (1 - out)); show(ch[k].bub, false); });
    } else if (t < 55.5) for (const k of CHARS) { show(ch[k].e, false);""")
r("    if (t >= 44 && t < 51) backdrop(t);","    if ((t >= 44 && t < 46.5) || (t >= 47.45 && t < 51)) backdrop(t);")
r("drawImage(await frameOf('UI', name, sec), 0, 0, 975, 2110);","filter = 'brightness(1.22) contrast(1.04)'; ph.g.drawImage(await frameOf('UI', name, sec), 0, 0, 975, 2110);")
open(p,'w',encoding='utf-8').write(s)
