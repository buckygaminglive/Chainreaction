// A real 3D phone (three.js): env-lit metal frame, glass front, buttons, camera hole, status bar,
// with a game capture as the screen. render() returns a trimmed, transparent canvas.
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';

const W = 1400, H = 1800;
let renderer, scene, camera;

function init() {
  renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x000000, 0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(-3, 4, 5); scene.add(key);
  const rim = new THREE.DirectionalLight(0x9fdcff, 1.2); rim.position.set(4, -1, -2); scene.add(rim);
  camera = new THREE.PerspectiveCamera(16, W / H, 0.1, 100);
}

function rrect(w, h, r) {
  const s = new THREE.Shape(), x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y); s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r); s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h); s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

function planar(geo) {
  geo.computeBoundingBox();
  const bb = geo.boundingBox, pos = geo.attributes.position, uv = [];
  for (let i = 0; i < pos.count; i++) uv.push((pos.getX(i) - bb.min.x) / (bb.max.x - bb.min.x), (pos.getY(i) - bb.min.y) / (bb.max.y - bb.min.y));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  return geo;
}

function screenCanvas(img, statusBar) {
  const sb = statusBar ? Math.round(img.width * 62 / 588) : 0, c = document.createElement('canvas');
  c.width = img.width; c.height = img.height + sb;
  const g = c.getContext('2d');
  g.fillStyle = '#07090c'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, sb);
  if (sb) {
    g.fillStyle = '#e8edf4'; g.font = `600 ${Math.round(sb * 0.4)}px "Segoe UI", system-ui`; g.textBaseline = 'middle';
    g.fillText('12:00', sb * 0.95, sb * 0.6);
    const u = sb / 62, ry = sb * 0.6; let x = c.width - sb * 0.85;
    g.strokeStyle = '#e8edf4'; g.lineWidth = 1.8 * u; g.beginPath(); g.roundRect(x - 26 * u, ry - 7 * u, 24 * u, 14 * u, 3.5 * u); g.stroke();
    g.fillRect(x - 23.5 * u, ry - 4.5 * u, 16 * u, 9 * u); g.fillRect(x - 1 * u, ry - 2.5 * u, 2.4 * u, 5 * u);
    x -= 40 * u; for (let i = 0; i < 4; i++) g.fillRect(x - 22 * u + i * 6 * u, ry + 7 * u - (4 + i * 4) * u, 4 * u, (4 + i * 4) * u);
  }
  return { canvas: c, sb };
}

const disposeTree = (o) => o.traverse((n) => { n.geometry?.dispose(); if (n.material) { n.material.map?.dispose(); n.material.dispose(); } });

/**
 * img: decoded HTMLImageElement of the capture.
 * o: { rx, ry, rz (deg), frame '#rrggbb', statusBar bool, quality 1|2 }
 */
let model = null, curQ = 0; // the built phone is reused while only its rotation changes

export function renderPhone(img, o) {
  if (!renderer) init();
  const q = o.quality || 1;
  if (q !== curQ) { renderer.setPixelRatio(q); renderer.setSize(W, H, false); curQ = q; }
  const key = [img.src, o.frame, o.statusBar !== false, o.camera !== false, o.sheen !== false].join('|');
  if (!model || model.key !== key) {
    if (model) { scene.remove(model.phone); disposeTree(model.phone); }
    model = { key, ...build(img, o) };
    scene.add(model.phone);
  }
  const d2r = THREE.MathUtils.degToRad;
  model.phone.rotation.set(d2r(o.rx || 0), d2r(o.ry || 0), d2r(o.rz || 0), 'YXZ');
  camera.position.set(0, 0, (model.BH * 1.25) / 2 / Math.tan(d2r(camera.fov / 2)));
  camera.lookAt(0, 0, 0);
  renderer.render(scene, camera);
  return trim(renderer.domElement);
}

function build(img, o) {
  const { canvas: cv, sb } = screenCanvas(img, o.statusBar !== false);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const BW = 1.0, bez = 0.032, sw = BW - 2 * bez, sh = sw * cv.height / cv.width, BH = sh + 2 * bez, D = 0.1, R = 0.135;
  const phone = new THREE.Group();
  const frameMat = new THREE.MeshPhysicalMaterial({ color: new THREE.Color(o.frame || '#7d8794'), metalness: 1, roughness: 0.22, clearcoat: 0.5, clearcoatRoughness: 0.2 });
  const bevel = 0.022;
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(rrect(BW - 2 * bevel, BH - 2 * bevel, R - bevel), { depth: D - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 10, curveSegments: 40 }), frameMat);
  body.position.z = -D / 2 + bevel; phone.add(body);
  const glass = new THREE.Mesh(new THREE.ShapeGeometry(rrect(BW - 0.012, BH - 0.012, R - 0.006), 40),
    new THREE.MeshPhysicalMaterial({ color: 0x040507, metalness: 0, roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.02 }));
  glass.position.z = D / 2 + 0.0015; phone.add(glass);
  const screen = new THREE.Mesh(planar(new THREE.ShapeGeometry(rrect(sw, sh, R - bez - 0.004), 40)), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false }));
  screen.position.z = D / 2 + 0.003; phone.add(screen);
  const sbH = sb ? sh * sb / cv.height : sh * 0.03;
  const hole = new THREE.Mesh(new THREE.CircleGeometry(0.019, 40), new THREE.MeshPhysicalMaterial({ color: 0x000000, roughness: 0.1, clearcoat: 1 }));
  hole.position.set(0, sh / 2 - sbH * 0.55, D / 2 + 0.004); hole.visible = o.camera !== false; phone.add(hole);
  const lens = new THREE.Mesh(new THREE.RingGeometry(0.008, 0.012, 32), new THREE.MeshBasicMaterial({ color: 0x1c2733 }));
  lens.position.copy(hole.position).add(new THREE.Vector3(0, 0, 0.0005)); lens.visible = hole.visible; phone.add(lens);
  if (o.sheen !== false) {
    const sc = document.createElement('canvas'); sc.width = 256; sc.height = 512; const sg = sc.getContext('2d');
    const gr = sg.createLinearGradient(0, 0, 256, 512);
    gr.addColorStop(0, 'rgba(255,255,255,0.16)'); gr.addColorStop(0.32, 'rgba(255,255,255,0.03)'); gr.addColorStop(0.33, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,0.02)');
    sg.fillStyle = gr; sg.fillRect(0, 0, 256, 512);
    const sheen = new THREE.Mesh(planar(new THREE.ShapeGeometry(rrect(sw, sh, R - bez - 0.004), 40)), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(sc), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
    sheen.position.z = D / 2 + 0.005; phone.add(sheen);
  }
  for (const [y, h] of [[0.42, 0.13], [0.16, 0.24]]) {
    const bt = new THREE.Mesh(new THREE.CapsuleGeometry(0.009, h, 6, 16), frameMat);
    bt.position.set(BW / 2 + 0.002, y, 0); phone.add(bt);
  }
  return { phone, BH };
}

// Copy the render, cut away the transparent margin.
function trim(src) {
  const c2 = document.createElement('canvas');
  c2.width = src.width; c2.height = src.height;
  const g2 = c2.getContext('2d', { willReadFrequently: true }); g2.drawImage(src, 0, 0);
  const d = g2.getImageData(0, 0, c2.width, c2.height).data;
  let x0 = c2.width, y0 = c2.height, x1 = 0, y1 = 0;
  const step = 2;
  for (let y = 0; y < c2.height; y += step) for (let x = 0; x < c2.width; x += step) {
    if (d[(y * c2.width + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  x0 = Math.max(0, x0 - 4); y0 = Math.max(0, y0 - 4); x1 = Math.min(c2.width - 1, x1 + 4); y1 = Math.min(c2.height - 1, y1 + 4);
  const out = document.createElement('canvas'); out.width = x1 - x0; out.height = y1 - y0;
  out.getContext('2d').drawImage(c2, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}
