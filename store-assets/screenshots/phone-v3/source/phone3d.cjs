// Renders a real 3D phone (three.js, env-lit metal frame, glass, buttons) with a game capture as its screen.
//   node phone3d.cjs            -> phones/<name>.png (transparent, trimmed)
// Uses the game's dev server only to load three.js from node_modules (same origin).
const path = require('path'), fs = require('fs');
const T = 'J:/BHAVESH GAIKWAD/DEVLOPER/1 Year - 12 Tools/Buckyislive Vibe coding series/Chain Reaction Remaster/trailer';
const { puppeteer, CHROME } = require(T + '/lib/deps');
const OUT = path.join(__dirname, 'phones'); fs.mkdirSync(OUT, { recursive: true });

// name, capture, rotX, rotY, rotZ (degrees)
const JOBS = [
  ['p1', 'hook-16', 8, -28, -5],
  ['p2', 'hook-20', 6, 26, 5],
  ['p3', 'chaos2-fire-05', 6, 28, 4],
  ['p4', 'intro-05', 8, -26, -4],
  ['p5', 'victory-34', 6, 26, 4],
  ['p6', 'ranks', 6, -28, -4],
  ['p7', 'home', 12, 0, 0],
  ['p8', 'daily', 6, -26, -4],
];
const only = process.argv.slice(2);

(async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const p = await b.newPage(); await p.setViewport({ width: 1400, height: 1800, deviceScaleFactor: 2 });
  p.on('pageerror', e => console.log('PAGEERR', e.message)); p.on('console', m => { if (m.type() === 'error') console.log('ERR', m.text().slice(0, 300)); });
  await p.goto('http://localhost:5174/privacy.html', { waitUntil: 'load' });
  await p.evaluate(async () => {
    document.head.innerHTML = ''; document.body.innerHTML = ''; document.body.style.cssText = 'margin:0;background:transparent';
    const THREE = await import('/node_modules/three/build/three.module.js');
    const { RoomEnvironment } = await import('/node_modules/three/examples/jsm/environments/RoomEnvironment.js');
    const W = 1400, H = 1800;
    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(2); renderer.setSize(W, H); renderer.setClearColor(0x000000, 0);
    renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0; renderer.outputColorSpace = THREE.SRGBColorSpace;
    document.body.appendChild(renderer.domElement);
    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-3, 4, 5); scene.add(key);
    const rim = new THREE.DirectionalLight(0x9fdcff, 1.2); rim.position.set(4, -1, -2); scene.add(rim);
    const camera = new THREE.PerspectiveCamera(16, W / H, 0.1, 100); camera.position.set(0, 0, 11); camera.lookAt(0, 0, 0);

    function rrect(w, h, r) {
      const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
      s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
      s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
      s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y); return s;
    }
    function planar(geo) { // UVs from the bounding box, so a texture maps straight onto a flat shape
      geo.computeBoundingBox(); const bb = geo.boundingBox, pos = geo.attributes.position, uv = [];
      for (let i = 0; i < pos.count; i++) uv.push((pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); return geo;
    }
    function screenCanvas(img) {
      const sb = Math.round(img.width * 62 / 588), c = document.createElement('canvas');
      c.width = img.width; c.height = img.height + sb; const g = c.getContext('2d');
      g.fillStyle = '#07090c'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, sb);
      g.fillStyle = '#e8edf4'; g.font = `600 ${Math.round(sb * 0.4)}px "Segoe UI", system-ui`; g.textBaseline = 'middle';
      g.fillText('12:00', sb * 0.95, sb * 0.6);
      const u = sb / 62, ry = sb * 0.6; let x = c.width - sb * 0.85;
      g.strokeStyle = '#e8edf4'; g.lineWidth = 1.8 * u; g.beginPath(); g.roundRect(x - 26 * u, ry - 7 * u, 24 * u, 14 * u, 3.5 * u); g.stroke();
      g.fillRect(x - 23.5 * u, ry - 4.5 * u, 16 * u, 9 * u); g.fillRect(x - 1 * u, ry - 2.5 * u, 2.4 * u, 5 * u);
      x -= 40 * u; for (let i = 0; i < 4; i++) g.fillRect(x - 22 * u + i * 6 * u, ry + 7 * u - (4 + i * 4) * u, 4 * u, (4 + i * 4) * u);
      return c;
    }

    window.__render = async (dataUrl, rx, ry, rz) => {
      while (scene.children.length > 2) scene.remove(scene.children[2]);
      const img = new Image(); img.src = dataUrl; await img.decode();
      const cv = screenCanvas(img);
      const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
      const BW = 1.0, bez = 0.032, sw = BW - 2 * bez, sh = sw * cv.height / cv.width, BH = sh + 2 * bez, D = 0.1, R = 0.135;
      const phone = new THREE.Group();
      const frameMat = new THREE.MeshPhysicalMaterial({ color: 0x7d8794, metalness: 1, roughness: 0.22, clearcoat: 0.5, clearcoatRoughness: 0.2 });
      const bevel = 0.022;
      const body = new THREE.Mesh(new THREE.ExtrudeGeometry(rrect(BW - 2 * bevel, BH - 2 * bevel, R - bevel), { depth: D - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 10, curveSegments: 40 }), frameMat);
      body.position.z = -D / 2 + bevel; phone.add(body);
      const glass = new THREE.Mesh(new THREE.ShapeGeometry(rrect(BW - 0.012, BH - 0.012, R - 0.006), 40),
        new THREE.MeshPhysicalMaterial({ color: 0x040507, metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 }));
      glass.position.z = D / 2 + 0.0015; phone.add(glass);
      const screen = new THREE.Mesh(planar(new THREE.ShapeGeometry(rrect(sw, sh, R - bez - 0.004), 40)), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
      screen.position.z = D / 2 + 0.003; phone.add(screen);
      // camera hole, centred in the status bar
      const sbH = sh * (cv.height - img.height) / cv.height;
      const hole = new THREE.Mesh(new THREE.CircleGeometry(0.019, 40), new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.1, clearcoat: 1 }));
      hole.position.set(0, sh / 2 - sbH * 0.55, D / 2 + 0.004); phone.add(hole);
      const lens = new THREE.Mesh(new THREE.RingGeometry(0.008, 0.012, 32), new THREE.MeshBasicMaterial({ color: 0x1c2733 }));
      lens.position.copy(hole.position).add(new THREE.Vector3(0, 0, 0.0005)); phone.add(lens);
      // glass sheen
      const sc = document.createElement('canvas'); sc.width = 256; sc.height = 512; const sg = sc.getContext('2d');
      const gr = sg.createLinearGradient(0, 0, 256, 512); gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(0.32, 'rgba(255,255,255,0.03)'); gr.addColorStop(0.33, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0.02)');
      sg.fillStyle = gr; sg.fillRect(0, 0, 256, 512);
      const sheen = new THREE.Mesh(planar(new THREE.ShapeGeometry(rrect(sw, sh, R - bez - 0.004), 40)), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      sheen.position.z = D / 2 + 0.005; phone.add(sheen);
      // buttons on the right edge
      for (const [y, h] of [[0.42, 0.13], [0.16, 0.24]]) {
        const bt = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, h, 6, 16), frameMat);
        bt.position.set(BW / 2 + 0.002, y, 0); phone.add(bt);
      }
      phone.rotation.set(THREE.MathUtils.degToRad(rx), THREE.MathUtils.degToRad(ry), THREE.MathUtils.degToRad(rz), 'YXZ');
      scene.add(phone);
      // fit: phone height ~ 86% of the frame
      const fitH = BH * 1.25; camera.position.z = fitH / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
      renderer.render(scene, camera);
      // trim the transparent margin
      const src = renderer.domElement, c2 = document.createElement('canvas'); c2.width = src.width; c2.height = src.height;
      const g2 = c2.getContext('2d'); g2.drawImage(src, 0, 0); const d = g2.getImageData(0, 0, c2.width, c2.height).data;
      let x0 = c2.width, y0 = c2.height, x1 = 0, y1 = 0;
      for (let y = 0; y < c2.height; y += 2) for (let x = 0; x < c2.width; x += 2) if (d[(y * c2.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
      x0 = Math.max(0, x0 - 4); y0 = Math.max(0, y0 - 4); x1 = Math.min(c2.width - 1, x1 + 4); y1 = Math.min(c2.height - 1, y1 + 4);
      const c3 = document.createElement('canvas'); c3.width = x1 - x0; c3.height = y1 - y0; c3.getContext('2d').drawImage(c2, x0, y0, c3.width, c3.height, 0, 0, c3.width, c3.height);
      tex.dispose();
      return c3.toDataURL('image/png');
    };
  });
  for (const [name, cap, rx, ry, rz] of JOBS) {
    if (only.length && !only.includes(name)) continue;
    const data = 'data:image/png;base64,' + fs.readFileSync(path.join(__dirname, 'raw', cap + '.png')).toString('base64');
    const url = await p.evaluate((d, a, b2, c) => window.__render(d, a, b2, c), data, rx, ry, rz);
    fs.writeFileSync(path.join(OUT, name + '.png'), Buffer.from(url.split(',')[1], 'base64'));
    console.log(name, cap, 'ok');
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
