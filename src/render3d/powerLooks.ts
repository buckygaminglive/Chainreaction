/**
 * The textures and shaders behind the standing power looks and the black
 * hole: frosted ice, the hex force field, and an accretion disk. All drawn
 * in code (canvas + GLSL), seeded, so every device sees the same thing and
 * nothing is downloaded.
 */
import {
  AdditiveBlending,
  CanvasTexture,
  Color,
  DoubleSide,
  NormalBlending,
  RepeatWrapping,
  ShaderMaterial,
  SRGBColorSpace,
  type Texture,
} from 'three';

function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let frost: CanvasTexture | null = null;
/**
 * Frosted ice: a cloudy body, a thick frosted rim, frost feathers growing in
 * from the edges, hairline cracks and sparkles. The middle is the clearest
 * part, so the orbs frozen inside still read.
 */
export function frostTexture(): Texture {
  if (frost) return frost;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const r = rng(7331);
  g.fillStyle = 'rgba(150,215,255,0.34)';
  g.fillRect(0, 0, S, S);
  // Clouded body.
  for (let i = 0; i < 160; i++) {
    const x = r() * S, y = r() * S, rad = 8 + r() * 42;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, `rgba(225,246,255,${0.05 + r() * 0.12})`);
    grd.addColorStop(1, 'rgba(225,246,255,0)');
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // Frosted rim: thick and white at the edges, gone by a fifth of the way in.
  const edge = (x0: number, y0: number, x1: number, y1: number) => {
    const grd = g.createLinearGradient(x0, y0, x1, y1);
    grd.addColorStop(0, 'rgba(240,252,255,0.85)');
    grd.addColorStop(0.35, 'rgba(220,245,255,0.35)');
    grd.addColorStop(1, 'rgba(220,245,255,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, S, S);
  };
  edge(0, 0, 0, 56);
  edge(0, S, 0, S - 56);
  edge(0, 0, 56, 0);
  edge(S, 0, S - 56, 0);
  // Frost feathers: branching strokes growing inwards from the edges.
  g.lineCap = 'round';
  const branch = (x: number, y: number, a: number, len: number, w: number, depth: number) => {
    const x2 = x + Math.cos(a) * len, y2 = y + Math.sin(a) * len;
    g.strokeStyle = `rgba(255,255,255,${Math.min(0.85, 0.22 + w * 0.28)})`;
    g.lineWidth = w;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x2, y2);
    g.stroke();
    if (depth <= 0 || len < 3) return;
    branch(x2, y2, a + (r() - 0.5) * 0.5, len * 0.78, w * 0.75, depth - 1);
    const sides = 2 + Math.floor(r() * 2);
    for (let k = 0; k < sides; k++) {
      const t = 0.3 + r() * 0.6;
      const s = k % 2 ? 1 : -1;
      branch(x + (x2 - x) * t, y + (y2 - y) * t, a + s * (0.7 + r() * 0.4), len * 0.42, w * 0.6, depth - 2);
    }
  };
  for (let i = 0; i < 34; i++) {
    const side = i % 4, t = r() * S;
    const [x, y, a] =
      side === 0 ? [t, 0, Math.PI / 2] : side === 1 ? [t, S, -Math.PI / 2] : side === 2 ? [0, t, 0] : [S, t, Math.PI];
    branch(x, y, a + (r() - 0.5) * 0.9, 14 + r() * 22, 1.8 + r() * 1.2, 4);
  }
  // Hairline cracks.
  for (let i = 0; i < 7; i++) {
    let x = r() * S, y = r() * S, a = r() * Math.PI * 2;
    g.strokeStyle = 'rgba(255,255,255,0.55)';
    g.lineWidth = 0.8;
    g.beginPath();
    g.moveTo(x, y);
    for (let k = 0; k < 14; k++) {
      a += (r() - 0.5) * 0.9;
      x += Math.cos(a) * 7;
      y += Math.sin(a) * 7;
      g.lineTo(x, y);
    }
    g.stroke();
  }
  // Sparkles.
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(255,255,255,${0.4 + r() * 0.6})`;
    const s = r() < 0.15 ? 2 : 1;
    g.fillRect(r() * S, r() * S, s, s);
  }
  frost = new CanvasTexture(c);
  frost.colorSpace = SRGBColorSpace;
  frost.anisotropy = 4;
  return frost;
}

let hex: CanvasTexture | null = null;
/** A seamless hex grid, glowing lines on clear, for the shield's field. */
export function hexTexture(): Texture {
  if (hex) return hex;
  const W = 256;
  const s = W / 6; // three hex columns of width 1.5s, twice over
  const H = Math.round(Math.sqrt(3) * s * 3);
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.strokeStyle = 'rgba(255,255,255,1)';
  g.lineWidth = 3;
  g.shadowColor = 'rgba(255,255,255,1)';
  g.shadowBlur = 6;
  const hy = Math.sqrt(3) * s;
  for (let i = -1; i <= 4; i++) {
    for (let j = -1; j <= 3; j++) {
      const cx = i * 1.5 * s, cy = j * hy + (i % 2 ? hy / 2 : 0);
      g.beginPath();
      for (let k = 0; k <= 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        const x = cx + Math.cos(a) * s * 0.92, y = cy + Math.sin(a) * s * 0.92;
        if (k) g.lineTo(x, y);
        else g.moveTo(x, y);
      }
      g.stroke();
    }
  }
  hex = new CanvasTexture(c);
  hex.wrapS = hex.wrapT = RepeatWrapping;
  return hex;
}

/** The shield's energy dome: fresnel rim, a drifting hex field that flickers
 *  cell by cell, and a scan line climbing it. Animate `uniforms.uTime`. */
export function shieldMaterial(color: number) {
  return new ShaderMaterial({
    uniforms: {
      uHex: { value: hexTexture() },
      uColor: { value: new Color(color) },
      uTime: { value: 0 },
      uOpacity: { value: 1 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        vUv = uv;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vN = normalize(normalMatrix * normal);
        vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uHex; uniform vec3 uColor; uniform float uTime; uniform float uOpacity;
      varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      void main() {
        float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0);
        vec2 huv = vUv * vec2(7.0, 2.4) + vec2(uTime * 0.04, 0.0);
        float hx = texture2D(uHex, huv).a * 1.4;
        vec2 cell = floor(huv * 3.0);
        float flick = 0.45 + 0.55 * sin(uTime * 2.6 + cell.x * 1.7 + cell.y * 2.9);
        float scan = smoothstep(0.07, 0.0, abs(vUv.y - fract(uTime * 0.35)));
        vec3 col = uColor * (0.25 + f * 1.5) + uColor * hx * (0.35 + 0.9 * f) * flick + vec3(0.75, 1.0, 0.85) * scan * (0.4 + hx);
        float a = clamp(0.05 + f * 0.8 + hx * (0.2 + 0.5 * f) * flick + scan * 0.35, 0.0, 1.0) * uOpacity;
        gl_FragColor = vec4(col, a);
      }`,
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    blending: NormalBlending,
  });
}

const NOISE = /* glsl */ `
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }
`;

/**
 * Black hole accretion disk on a flat circle. `mode` 0 is the disk itself
 * (one `half` at a time: 1 = far half, -1 = near half, so the event horizon
 * can be drawn between them); mode 1 is the lensed light bent up over and
 * under the horizon, drawn on a ring facing the camera. Hot white at the
 * inner edge cooling to orange and red, Doppler-brighter on the side coming
 * towards you, turning faster near the middle.
 */
export function diskMaterial(mode: 0 | 1, half: 1 | -1 | 0, inner: number, outer: number) {
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uOpacity: { value: 0 },
      uInner: { value: inner },
      uOuter: { value: outer },
      uMode: { value: mode },
      uHalf: { value: half },
    },
    vertexShader: /* glsl */ `
      varying vec2 vP;
      void main() { vP = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform float uTime, uOpacity, uInner, uOuter, uMode, uHalf;
      varying vec2 vP;
      ${NOISE}
      void main() {
        float r = length(vP);
        if (r < uInner || r > uOuter) discard;
        if (uHalf != 0.0 && sign(vP.y) != uHalf) discard;
        float t = (r - uInner) / (uOuter - uInner);
        float a = atan(vP.y, vP.x);
        float spin = uTime * (2.4 / (0.25 + t));
        float sa = a - spin + log(r) * 2.5;
        // Long streaks wound round the hole, not rings: the noise moves
        // slowly with radius and is stretched along the orbit.
        vec2 q = vec2(cos(sa), sin(sa));
        float n = fbm(q * 2.6 + vec2(t * 2.2, -t * 1.6));
        float m = fbm(q * 6.0 + vec2(-t * 3.0, t * 2.0) + 7.3);
        float streak = 0.35 + 1.1 * n * n + 0.35 * m;
        vec3 hot = vec3(1.0, 0.97, 0.9);
        vec3 warm = vec3(1.0, 0.62, 0.22);
        vec3 cool = vec3(0.75, 0.18, 0.08);
        vec3 col = mix(hot, warm, smoothstep(0.0, 0.45, t));
        col = mix(col, cool, smoothstep(0.45, 1.0, t));
        float fall = pow(1.0 - t, 1.6) * smoothstep(0.0, 0.06, t);
        float beam;
        if (uMode < 0.5) beam = 0.55 + 0.75 * max(0.0, cos(a));          // approaching side
        else beam = 0.45 + 0.9 * smoothstep(-0.2, 1.0, vP.y / r) + 0.2 * max(0.0, cos(a)); // bent over the top
        float glow = fall * streak * beam;
        // A thin photon ring hugging the horizon on the lensed layer.
        if (uMode > 0.5) glow += smoothstep(0.06, 0.0, t) * 1.4;
        gl_FragColor = vec4(col * glow * 2.4, clamp(glow * 1.3, 0.0, 1.0) * uOpacity);
      }`,
    transparent: true,
    depthWrite: false,
    depthTest: false,
    side: DoubleSide,
    blending: AdditiveBlending,
  });
}

let frameGlow: CanvasTexture | null = null;
/** A soft glowing square frame, for the last-move marker's halo. The frame
 *  sits at half the texture's width, so a plane twice the tile's size puts
 *  the glow right on the tile edge. */
export function frameGlowTexture(): Texture {
  if (frameGlow) return frameGlow;
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  g.strokeStyle = '#fff';
  g.shadowColor = '#fff';
  for (const [w, blur, a] of [[22, 30, 0.35], [10, 16, 0.6], [4, 6, 0.9]] as const) {
    g.globalAlpha = a;
    g.lineWidth = w;
    g.shadowBlur = blur;
    g.strokeRect(64, 64, 128, 128);
  }
  frameGlow = new CanvasTexture(c);
  return frameGlow;
}
