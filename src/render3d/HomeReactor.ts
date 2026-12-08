// The home screen's hero: a reactor that goes critical on a loop.
//
// A small board recedes into fog. Its centre cell charges one orb at a time
// to critical mass; a fourth orb drops in, it bursts, and the burst chains
// outward through a diamond of rival cells under the real rules (a cell holds
// one orb fewer than its neighbours, then splits one into each of them and
// takes them over). Every frame is a pure function of the loop time: the
// whole cascade is simulated up front, so drawing is just looking things up.
// That keeps it cheap, makes a capture frame-exact, and means a dropped frame
// never desynchronises anything.
//
// Orbs use the game's own material and marbled surface, and the board uses its
// tile colours, so the menu shows what the game actually looks like.
import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DirectionalLight,
  DynamicDrawUsage,
  Euler,
  Fog,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Points,
  PointsMaterial,
  Quaternion,
  RingGeometry,
  Scene,
  SphereGeometry,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
  type Texture,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { Vector2 } from 'three';
import { layoutFor } from '../render/orbLayout';
import { CELL_IDLE, PLAYER_THEMES } from '../render/theme';
import { orbSurfaceTexture } from './orbSurfaceTexture';

// ---------- board and timing ----------
const COLS = 9;
const ROWS = 17;
const CR = 10; // core row: ten rows run off into the fog behind it
const CC = 4; // core column
const TILE_H = 0.14;
const ORB_R = 0.245;
const ORB_Y = TILE_H / 2 + ORB_R + 0.01;
const BG = 0x07090c;

/** The two seats: the player's cyan and one rival. Two accents, never a rainbow. */
const SEATS = [PLAYER_THEMES[0].base, PLAYER_THEMES[1].base];

const T_CHARGE = [0.25, 0.75, 1.25]; // core gains orbs 1, 2, 3
const T_TAP = 2.1; // the fourth orb lands
const DROP = 0.42; // its fall
const STEP = 0.4; // wave to wave
const FLY = 0.32; // one orb's flight to a neighbour
const HOLD = 1.9; // the taken board, before it clears
const CLEAR = 0.8;
const GAP = 0.5;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const easeOutBack = (x: number) => {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(x - 1, 3) + c * Math.pow(x - 1, 2);
};
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
const easeIn = (x: number) => x * x * x;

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

const idx = (r: number, c: number) => r * COLS + c;
const N_CELLS = ROWS * COLS;
const NEIGH: number[][] = [];
for (let r = 0; r < ROWS; r++)
  for (let c = 0; c < COLS; c++) {
    const n: number[] = [];
    if (r > 0) n.push(idx(r - 1, c));
    if (r < ROWS - 1) n.push(idx(r + 1, c));
    if (c > 0) n.push(idx(r, c - 1));
    if (c < COLS - 1) n.push(idx(r, c + 1));
    NEIGH.push(n);
  }
const crit = (i: number) => NEIGH[i].length;
const DIST: number[] = [];
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) DIST.push(Math.abs(r - CR) + Math.abs(c - CC));

interface Board {
  n: Uint8Array;
  o: Int8Array;
}
interface Wave {
  start: number;
  bursts: number[];
  flights: [number, number, number][]; // from, to, owner
}
interface Spark {
  t0: number;
  x: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  seat: number;
}
interface Cycle {
  seed: Board; // before the tap (core shown charging separately)
  states: Board[]; // states[w] = before wave w; the last is the settled board
  waves: Wave[];
  sparks: Spark[];
  end: number; // last landing
  length: number;
}

const cloneBoard = (b: Board): Board => ({ n: b.n.slice(), o: b.o.slice() });

function buildCycle(seedNo: number): Cycle {
  const rand = rng(seedNo * 7919 + 13);
  // mulberry32's first draws from a small seed run low; skip them.
  for (let k = 0; k < 12; k++) rand();
  const seed: Board = { n: new Uint8Array(N_CELLS), o: new Int8Array(N_CELLS).fill(-1) };
  for (let i = 0; i < N_CELLS; i++) {
    const d = DIST[i];
    if (d === 0) {
      seed.n[i] = 3;
      seed.o[i] = 0;
    } else if (d <= 2 || (d === 3 && rand() < 0.45)) {
      // The fuse: rival cells one short of critical, a few two short so the
      // cascade has a ragged edge instead of a perfect diamond.
      seed.n[i] = Math.max(1, crit(i) - (d > 1 && rand() < 0.25 ? 2 : 1));
      seed.o[i] = 1;
    } else if (d <= 5) {
      if (rand() < 0.22) {
        seed.n[i] = 1 + (rand() < 0.3 ? 1 : 0);
        seed.o[i] = 1;
      }
    } else if (d <= 8 && rand() < 0.1) {
      seed.n[i] = 1;
      seed.o[i] = 1;
    }
  }

  const first = cloneBoard(seed);
  first.n[idx(CR, CC)] = 4;
  const states = [first];
  const waves: Wave[] = [];
  const sparks: Spark[] = [];
  let cur = first;
  for (let w = 0; w < 14; w++) {
    const bursts: number[] = [];
    for (let i = 0; i < N_CELLS; i++) if (cur.n[i] >= crit(i)) bursts.push(i);
    if (!bursts.length) break;
    const start = T_TAP + 0.16 + w * STEP;
    const next = cloneBoard(cur);
    const flights: [number, number, number][] = [];
    for (const b of bursts) {
      const owner = cur.o[b];
      next.n[b] -= crit(b);
      if (next.n[b] === 0) next.o[b] = -1;
      for (const nb of NEIGH[b]) flights.push([b, nb, owner]);
      const r = Math.floor(b / COLS);
      const c = b % COLS;
      for (let k = 0; k < 11; k++) {
        const a = rand() * Math.PI * 2;
        const sp = 1.4 + rand() * 2.2;
        sparks.push({
          t0: start,
          x: c - CC,
          z: r - CR,
          vx: Math.cos(a) * sp,
          vz: Math.sin(a) * sp,
          vy: 1.6 + rand() * 2.6,
          life: 0.5 + rand() * 0.45,
          seat: owner,
        });
      }
    }
    for (const [, to, owner] of flights) {
      next.n[to]++;
      next.o[to] = owner;
    }
    waves.push({ start, bursts, flights });
    states.push(next);
    cur = next;
  }
  const end = waves.length ? waves[waves.length - 1].start + FLY : T_TAP;
  return { seed, states, waves, sparks, end, length: end + HOLD + CLEAR + GAP };
}

export interface ReactorReadout {
  /** Orbs in the core, 0-4. */
  mass: number;
  /** Cells that have burst so far this cycle. */
  chain: number;
  phase: 'charge' | 'critical' | 'chain' | 'settled';
}

export interface HomeReactorOptions {
  /** 'low' drops clearcoat, reflections and multisampling for weak phones. */
  quality?: 'high' | 'low';
  /** Draws the frame for the readout only when it changes. */
  onReadout?: (r: ReactorReadout) => void;
  /** Fraction of the view height to lift the core above centre (0.18 → 32% from the top). */
  lift?: number;
  /** Offline film render: bloom and more geometry. Never for a live phone. */
  cinematic?: boolean;
  /** Make every continuous motion repeat exactly every `period` seconds, so a
   *  capture of that length loops without a seam. */
  period?: number;
}

const MAX_ORBS = N_CELLS * 4 + 64;
const MAX_RINGS = 160;
const MAX_SPARKS = 1400;
const MOTES = 150;

export class HomeReactor {
  private renderer!: WebGLRenderer;
  private scene = new Scene();
  private camera = new PerspectiveCamera(40, 1, 0.1, 80);
  private host!: HTMLElement;
  private ro?: ResizeObserver;
  private raf = 0;
  private t0 = 0;
  private paused = false;
  private destroyed = false;
  private quality: 'high' | 'low';
  private lift: number;
  private fitDist = 14;
  private onReadout?: (r: ReactorReadout) => void;
  private lastReadout = '';

  private cycleNo = -1;
  private cycle!: Cycle;
  private cycleStart = 0;

  private orbs: InstancedMesh[] = [];
  private halos: InstancedMesh[] = [];
  private tileGlow!: InstancedMesh;
  private rings!: InstancedMesh;
  private sparkPts!: Points;
  private sparkPos = new Float32Array(MAX_SPARKS * 3);
  private sparkCol = new Float32Array(MAX_SPARKS * 3);
  private motes!: Points;
  private moteBase: Float32Array;
  private coreRing!: Mesh;
  private coreRingMat!: MeshBasicMaterial;
  private coreLight!: PointLight;
  private ticks!: Mesh;
  private ticksMat!: MeshBasicMaterial;
  private cinematic: boolean;
  private period: number;
  private composer: EffectComposer | null = null;
  private env: Texture | null = null;
  private disposables: { dispose(): void }[] = [];

  private parallaxX = 0;
  private parallaxY = 0;
  private aimX = 0;
  private aimY = 0;

  private m = new Matrix4();
  private q = new Quaternion();
  private e = new Euler();
  private v = new Vector3();
  private s = new Vector3();
  private sc = new Vector3();
  private flash = new Float32Array(N_CELLS);
  private col = new Color();
  private seatCol = SEATS.map((c) => new Color(c));
  private white = new Color(0xffffff);

  constructor(opts: HomeReactorOptions = {}) {
    this.quality = opts.quality ?? 'high';
    this.onReadout = opts.onReadout;
    this.lift = opts.lift ?? 0.18;
    this.cinematic = !!opts.cinematic;
    this.period = opts.period ?? 0;
    const rand = rng(99);
    this.moteBase = new Float32Array(MOTES * 4);
    for (let i = 0; i < MOTES; i++) {
      this.moteBase[i * 4] = (rand() - 0.5) * 9;
      this.moteBase[i * 4 + 1] = rand() * 4;
      this.moteBase[i * 4 + 2] = (rand() - 0.5) * 11;
      this.moteBase[i * 4 + 3] = rand();
    }
  }

  async mount(host: HTMLElement) {
    this.host = host;
    const high = this.quality === 'high';
    const renderer = new WebGLRenderer({ antialias: high, alpha: false, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, high ? 2 : 1.25));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.setClearColor(BG, 1);
    renderer.domElement.style.cssText = 'display:block;width:100%;height:100%';
    this.renderer = renderer;
    host.appendChild(renderer.domElement);

    this.scene.background = new Color(BG);
    this.scene.fog = new Fog(BG, 12, 26);
    if (high) {
      const pmrem = new PMREMGenerator(renderer);
      this.env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      pmrem.dispose();
      this.scene.environment = this.env;
      this.scene.environmentIntensity = 0.32;
    }
    this.build();
    if (this.cinematic) {
      const composer = new EffectComposer(renderer);
      composer.addPass(new RenderPass(this.scene, this.camera));
      composer.addPass(new UnrealBloomPass(new Vector2(256, 256), 0.3, 0.35, 0.88));
      composer.addPass(new OutputPass());
      this.composer = composer;
    }
    this.resize();
    this.ro = new ResizeObserver(() => this.resize());
    this.ro.observe(host);
    window.addEventListener('pointermove', this.onPointer, { passive: true });
    window.addEventListener('deviceorientation', this.onTilt, { passive: true });
    document.addEventListener('visibilitychange', this.onVisibility);
    this.t0 = performance.now();
    this.loop();
  }

  /** Stop drawing (another screen is in front) without losing the scene. */
  setPaused(on: boolean) {
    if (this.paused === on) return;
    this.paused = on;
    if (!on && !this.destroyed) {
      cancelAnimationFrame(this.raf);
      this.loop();
    }
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    this.ro?.disconnect();
    window.removeEventListener('pointermove', this.onPointer);
    window.removeEventListener('deviceorientation', this.onTilt);
    document.removeEventListener('visibilitychange', this.onVisibility);
    for (const d of this.disposables) d.dispose();
    this.env?.dispose();
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
  }

  // ---------- setup ----------
  private keep<T extends { dispose(): void }>(d: T): T {
    this.disposables.push(d);
    return d;
  }

  private build() {
    const high = this.quality === 'high';
    const scene = this.scene;

    scene.add(new HemisphereLight(0x9fdcff, 0x06080b, 0.55));
    const key = new DirectionalLight(0xffffff, 1.5);
    key.position.set(4, 9, 6);
    scene.add(key);
    const rim = new DirectionalLight(0x3ad9ff, 0.9);
    rim.position.set(-4, 3, -7);
    scene.add(rim);
    this.coreLight = new PointLight(SEATS[0], 0, 7, 1.6);
    this.coreLight.position.set(0, 0.9, 0);
    scene.add(this.coreLight);

    // The bench under the board.
    const plateGeo = this.keep(new PlaneGeometry(40, 40));
    const plateMat = this.keep(new MeshStandardMaterial({ color: 0x0a0d12, roughness: 0.95, metalness: 0 }));
    const plate = new Mesh(plateGeo, plateMat);
    plate.rotation.x = -Math.PI / 2;
    plate.position.y = -TILE_H / 2 - 0.01;
    scene.add(plate);

    // Tiles: the game's idle cell, one draw call.
    const tileGeo = this.keep(new RoundedBoxGeometry(0.88, TILE_H, 0.88, 2, 0.055));
    const tileMat = this.keep(new MeshStandardMaterial({ color: CELL_IDLE, roughness: 0.82, metalness: 0.12, envMapIntensity: 0.4 }));
    const tiles = new InstancedMesh(tileGeo, tileMat, N_CELLS);
    for (let i = 0; i < N_CELLS; i++) {
      const r = Math.floor(i / COLS);
      const c = i % COLS;
      this.m.makeTranslation(c - CC, 0, r - CR);
      tiles.setMatrixAt(i, this.m);
    }
    scene.add(tiles);

    // Light on the tile tops: territory and the flash of a burst.
    const glowGeo = this.keep(new PlaneGeometry(0.84, 0.84));
    glowGeo.rotateX(-Math.PI / 2);
    const glowMat = this.keep(
      new MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: AdditiveBlending, depthWrite: false, map: this.keep(tileGlowTexture()) })
    );
    this.tileGlow = new InstancedMesh(glowGeo, glowMat, N_CELLS);
    for (let i = 0; i < N_CELLS; i++) {
      const r = Math.floor(i / COLS);
      const c = i % COLS;
      this.m.makeTranslation(c - CC, TILE_H / 2 + 0.003, r - CR);
      this.tileGlow.setMatrixAt(i, this.m);
      this.tileGlow.setColorAt(i, this.col.setRGB(0, 0, 0));
    }
    this.tileGlow.instanceColor!.setUsage(DynamicDrawUsage);
    scene.add(this.tileGlow);

    // The core's containment ring.
    const ringGeo = this.keep(new RingGeometry(0.56, 0.6, 64));
    ringGeo.rotateX(-Math.PI / 2);
    this.coreRingMat = this.keep(new MeshBasicMaterial({ color: SEATS[0], transparent: true, blending: AdditiveBlending, depthWrite: false }));
    this.coreRing = new Mesh(ringGeo, this.coreRingMat);
    this.coreRing.position.y = TILE_H / 2 + 0.006;
    scene.add(this.coreRing);

    // Containment: a broken outer ring that turns faster as the core charges.
    const segs: BufferGeometry[] = [];
    for (let k = 0; k < 12; k++) segs.push(new RingGeometry(0.7, 0.735, 6, 1, (k * Math.PI * 2) / 12, ((Math.PI * 2) / 12) * 0.55));
    const tickGeo = this.keep(mergeGeometries(segs)!);
    segs.forEach((g) => g.dispose());
    tickGeo.rotateX(-Math.PI / 2);
    this.ticksMat = this.keep(new MeshBasicMaterial({ color: SEATS[0], transparent: true, blending: AdditiveBlending, depthWrite: false }));
    this.ticks = new Mesh(tickGeo, this.ticksMat);
    this.ticks.position.y = TILE_H / 2 + 0.006;
    scene.add(this.ticks);

    // Orbs: the game's material, one instanced mesh per seat.
    const orbGeo = this.keep(new SphereGeometry(ORB_R, this.cinematic ? 56 : high ? 32 : 20, this.cinematic ? 36 : high ? 20 : 14));
    const haloGeo = this.keep(new PlaneGeometry(1, 1));
    const haloTex = this.keep(haloTexture());
    for (const seat of [0, 1]) {
      const base = SEATS[seat];
      const common = { color: base, map: orbSurfaceTexture(), emissive: base, emissiveIntensity: 0.62, metalness: 0.1 };
      const mat = this.keep(
        high
          ? new MeshPhysicalMaterial({ ...common, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.12 })
          : new MeshStandardMaterial({ ...common, roughness: 0.24 })
      );
      const orbs = new InstancedMesh(orbGeo, mat, MAX_ORBS);
      orbs.instanceMatrix.setUsage(DynamicDrawUsage);
      orbs.count = 0;
      orbs.frustumCulled = false;
      scene.add(orbs);
      this.orbs.push(orbs);

      const hmat = this.keep(
        new MeshBasicMaterial({ color: base, map: haloTex, transparent: true, opacity: this.cinematic ? 0.16 : 0.3, blending: AdditiveBlending, depthWrite: false })
      );
      const halos = new InstancedMesh(haloGeo, hmat, MAX_ORBS);
      halos.instanceMatrix.setUsage(DynamicDrawUsage);
      halos.count = 0;
      halos.frustumCulled = false;
      halos.renderOrder = 2;
      scene.add(halos);
      this.halos.push(halos);
    }

    // Shock rings, one per burst.
    const shockGeo = this.keep(new RingGeometry(0.9, 1, 48));
    shockGeo.rotateX(-Math.PI / 2);
    const shockMat = this.keep(new MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: AdditiveBlending, depthWrite: false }));
    this.rings = new InstancedMesh(shockGeo, shockMat, MAX_RINGS);
    this.rings.instanceMatrix.setUsage(DynamicDrawUsage);
    this.rings.setColorAt(0, this.col.setRGB(0, 0, 0));
    this.rings.instanceColor!.setUsage(DynamicDrawUsage);
    this.rings.count = 0;
    this.rings.frustumCulled = false;
    scene.add(this.rings);

    // Sparks.
    const sg = this.keep(new BufferGeometry());
    sg.setAttribute('position', new BufferAttribute(this.sparkPos, 3).setUsage(DynamicDrawUsage));
    sg.setAttribute('color', new BufferAttribute(this.sparkCol, 3).setUsage(DynamicDrawUsage));
    sg.setDrawRange(0, 0);
    const sparkTex = this.keep(dotTexture());
    const sm = this.keep(
      new PointsMaterial({ size: 0.11, map: sparkTex, vertexColors: true, transparent: true, blending: AdditiveBlending, depthWrite: false })
    );
    this.sparkPts = new Points(sg, sm);
    this.sparkPts.frustumCulled = false;
    scene.add(this.sparkPts);

    // Dust in the light.
    const mg = this.keep(new BufferGeometry());
    mg.setAttribute('position', new BufferAttribute(new Float32Array(MOTES * 3), 3).setUsage(DynamicDrawUsage));
    const mm = this.keep(
      new PointsMaterial({ size: 0.045, map: sparkTex, color: 0x7fdfff, transparent: true, opacity: 0.5, blending: AdditiveBlending, depthWrite: false })
    );
    this.motes = new Points(mg, mm);
    this.motes.frustumCulled = false;
    scene.add(this.motes);
  }

  private resize() {
    const w = this.host.clientWidth || 1;
    const h = this.host.clientHeight || 1;
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(w, h);
    const aspect = w / h;
    this.camera.aspect = aspect;
    // Frame by width in portrait so a phone sees about five cells across the
    // core; a wide screen is framed by height instead.
    this.camera.fov = 40;
    // Distance that shows about seven cells across at the core.
    const hfov = 2 * Math.atan(Math.tan((this.camera.fov * Math.PI) / 360) * aspect);
    this.fitDist = Math.min(20, Math.max(9, 3.5 / Math.tan(hfov / 2)));
    const fog = this.scene.fog as Fog;
    fog.near = this.fitDist * 0.92;
    fog.far = this.fitDist * 1.85;
    this.camera.setViewOffset(w, h, 0, h * this.lift, w, h);
    this.camera.updateProjectionMatrix();
  }

  private onPointer = (e: PointerEvent) => {
    this.aimX = (e.clientX / window.innerWidth - 0.5) * 2;
    this.aimY = (e.clientY / window.innerHeight - 0.5) * 2;
  };
  private onTilt = (e: DeviceOrientationEvent) => {
    if (e.gamma == null || e.beta == null) return;
    this.aimX = Math.max(-1, Math.min(1, e.gamma / 30));
    this.aimY = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
  };
  private onVisibility = () => {
    if (document.hidden) cancelAnimationFrame(this.raf);
    else if (!this.paused && !this.destroyed) {
      cancelAnimationFrame(this.raf);
      this.loop();
    }
  };

  private loop = () => {
    if (this.paused || this.destroyed) return;
    this.raf = requestAnimationFrame(this.loop);
    this.renderAt((performance.now() - this.t0) / 1000);
  };

  /** `omega` rad/s, nudged to a whole number of turns per period when looping. */
  private omega(omega: number): number {
    if (!this.period) return omega;
    const turn = (Math.PI * 2) / this.period;
    return Math.max(1, Math.round(omega / turn)) * turn;
  }

  /** The first cycle's beats, for syncing a readout to a film of it. */
  static timeline() {
    const cy = buildCycle(0);
    let chain = 0;
    return {
      length: cy.length,
      charge: T_CHARGE.slice(),
      tap: T_TAP,
      waves: cy.waves.map((w) => ({ start: +w.start.toFixed(3), chain: (chain += w.bursts.length) })),
      end: +cy.end.toFixed(3),
    };
  }

  /** Seconds in the first cycle: a capture this long loops seamlessly. */
  static firstCycleLength(): number {
    return buildCycle(0).length;
  }

  // ---------- one frame ----------
  /** Draws the scene at `t` seconds since mount. Pure in `t`: safe to call
   *  directly for a frame-exact capture. */
  renderAt(t: number) {
    // Which cycle, and how far into it.
    if (!this.cycle || t < this.cycleStart || t >= this.cycleStart + this.cycle.length) {
      if (!this.cycle || t < this.cycleStart) {
        this.cycleNo = 0;
        this.cycleStart = 0;
        this.cycle = buildCycle(0);
      }
      while (t >= this.cycleStart + this.cycle.length) {
        this.cycleStart += this.cycle.length;
        this.cycleNo++;
        this.cycle = buildCycle(this.cycleNo);
      }
    }
    const lt = t - this.cycleStart;
    const cy = this.cycle;
    const core = idx(CR, CC);

    // ----- board at lt -----
    let board: Board = cy.seed;
    let flying: { w: Wave; u: number } | null = null;
    let chain = 0;
    let coreN = 0;
    if (lt < T_TAP) {
      coreN = lt < T_CHARGE[0] ? 0 : lt < T_CHARGE[1] ? 1 : lt < T_CHARGE[2] ? 2 : 3;
    } else {
      board = cy.states[0];
      for (let w = 0; w < cy.waves.length; w++) {
        const wave = cy.waves[w];
        if (lt < wave.start) {
          board = cy.states[w];
          break;
        }
        chain += wave.bursts.length;
        if (lt < wave.start + FLY) {
          board = cy.states[w];
          flying = { w: wave, u: (lt - wave.start) / FLY };
          break;
        }
        board = cy.states[w + 1];
      }
    }

    const clearT = cy.end + HOLD;
    const out = (i: number) => 1 - easeIn(clamp01((lt - clearT - DIST[i] * 0.035) / 0.45));
    const pop = (i: number) => (i === core ? 1 : easeOutBack(clamp01((lt - 0.05 - DIST[i] * 0.05) / 0.4)));

    // ----- camera -----
    const k = 0.06;
    this.parallaxX += (this.aimX - this.parallaxX) * k;
    this.parallaxY += (this.aimY - this.parallaxY) * k;
    let shake = 0;
    let punch = 0;
    for (const wave of cy.waves) {
      const dt = lt - wave.start;
      if (dt < 0 || dt > 1) continue;
      const amp = Math.min(1, 0.25 + wave.bursts.length * 0.09);
      shake += amp * Math.exp(-dt * 9);
      if (wave === cy.waves[0]) punch = Math.exp(-dt * 5) * Math.sin(Math.min(dt * 14, Math.PI));
    }
    const w = (omega: number) => this.omega(omega);
    const yaw = Math.sin(t * w(0.21)) * (this.period ? 0.12 : 0.16) + this.parallaxX * 0.14;
    const pitch = 0.66 + Math.cos(t * w(0.21)) * 0.03 - this.parallaxY * 0.06;
    // Smooth charge, 0 at both ends of the cycle: drives the camera's push-in
    // and the core's glow without a step anywhere.
    const clearT0 = cy.end + HOLD;
    let charge: number;
    if (lt < T_CHARGE[0]) charge = 0;
    else if (lt < T_TAP - DROP) charge = 0.75 * ((lt - T_CHARGE[0]) / (T_TAP - DROP - T_CHARGE[0]));
    else if (lt < T_TAP) charge = 0.75 + 0.25 * ((lt - (T_TAP - DROP)) / DROP);
    else if (lt < clearT0) charge = 1;
    else charge = 1 - easeInOut(clamp01((lt - clearT0) / (cy.length - clearT0)));
    const dist = this.fitDist * (1 - charge * 0.035 - punch * 0.045);
    const target = this.v.set(0, 0.2, 0);
    this.camera.position.set(
      target.x + Math.sin(yaw) * Math.cos(pitch) * dist,
      target.y + Math.sin(pitch) * dist,
      target.z + Math.cos(yaw) * Math.cos(pitch) * dist
    );
    this.camera.position.x += Math.sin(t * 61) * shake * 0.05;
    this.camera.position.y += Math.cos(t * 53) * shake * 0.04;
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld();
    const camQ = this.camera.quaternion;

    // ----- orbs -----
    const counts = [0, 0];
    const putOrb = (seat: number, x: number, y: number, z: number, scale: number, phase: number) => {
      if (scale <= 0.001 || seat < 0) return;
      const i = counts[seat]++;
      if (i >= MAX_ORBS) return;
      this.e.set(t * 1.3 + phase, t * 0.9 + phase * 2, 0);
      this.q.setFromEuler(this.e);
      this.m.compose(this.s.set(x, y, z), this.q, this.sc.set(scale, scale, scale));
      this.orbs[seat].setMatrixAt(i, this.m);
      const hs = 0.95 * scale;
      this.m.compose(this.s.set(x, y, z), camQ, this.sc.set(hs, hs, hs));
      this.halos[seat].setMatrixAt(i, this.m);
    };

    const bursting = flying ? new Set(flying.w.bursts) : null;
    for (let i = 0; i < N_CELLS; i++) {
      let n = board.n[i];
      let o = board.o[i];
      if (i === core && lt < T_TAP) {
        n = coreN;
        o = 0;
      }
      if (bursting?.has(i)) n = Math.max(0, n - crit(i));
      if (!n || o < 0) continue;
      const r = Math.floor(i / COLS);
      const c = i % COLS;
      const x0 = c - CC;
      const z0 = r - CR;
      const s = pop(i) * out(i);
      if (s <= 0.001) continue;
      const lay = layoutFor(Math.min(n, 4));
      const ready = n >= crit(i) - 1;
      const spin = t * (ready ? 2.2 : 0.8) + i * 1.7;
      const cs = Math.cos(spin);
      const sn = Math.sin(spin);
      const trem = ready ? 0.022 + (i === core && lt < T_TAP ? 0.012 : 0) : 0;
      for (let j = 0; j < lay.length; j++) {
        const lx = lay[j][0] * 0.5;
        const lz = lay[j][1] * 0.5;
        let x = x0 + lx * cs - lz * sn;
        let z = z0 + lx * sn + lz * cs;
        x += Math.sin(t * 43 + i + j * 2.1) * trem;
        z += Math.cos(t * 39 + i * 1.3 + j) * trem;
        const bob = Math.sin(t * 2.4 + i * 0.7 + j) * 0.02;
        putOrb(o, x, ORB_Y + bob, z, s, i * 0.37 + j);
      }
    }

    // The fourth orb, falling into the core.
    if (lt >= T_TAP - DROP && lt < T_TAP) {
      const u = (lt - (T_TAP - DROP)) / DROP;
      putOrb(0, 0, ORB_Y + 3.6 * (1 - u * u), 0, 1, 0);
    }

    // Orbs in flight to their neighbours.
    if (flying) {
      const u = easeInOut(clamp01(flying.u));
      for (const [from, to, owner] of flying.w.flights) {
        const fx = (from % COLS) - CC;
        const fz = Math.floor(from / COLS) - CR;
        const tx = (to % COLS) - CC;
        const tz = Math.floor(to / COLS) - CR;
        putOrb(owner, fx + (tx - fx) * u, ORB_Y + Math.sin(Math.PI * u) * 0.55, fz + (tz - fz) * u, 1, from + to);
      }
    }
    for (const seat of [0, 1]) {
      this.orbs[seat].count = Math.min(counts[seat], MAX_ORBS);
      this.orbs[seat].instanceMatrix.needsUpdate = true;
      this.halos[seat].count = Math.min(counts[seat], MAX_ORBS);
      this.halos[seat].instanceMatrix.needsUpdate = true;
    }

    // ----- tiles: territory plus burst flashes -----
    const flash = this.flash;
    flash.fill(0);
    for (const wave of cy.waves) {
      const dt = lt - wave.start;
      if (dt < 0 || dt > 1.2) continue;
      for (const b of wave.bursts) flash[b] += 1.1 * Math.exp(-dt * 6);
      const land = dt - FLY;
      if (land >= 0) for (const [, to] of wave.flights) flash[to] += 0.45 * Math.exp(-land * 7);
    }
    if (lt >= T_TAP && lt < T_TAP + 0.6) flash[core] += 0.8 * Math.exp(-(lt - T_TAP) * 8);
    for (let i = 0; i < N_CELLS; i++) {
      let o = board.o[i];
      let n = board.n[i];
      if (i === core && lt < T_TAP) {
        o = 0;
        n = coreN;
      }
      const s = i === core ? out(i) : pop(i) * out(i);
      const owned = o >= 0 && n > 0 ? 0.09 * clamp01(s) : 0;
      const seat = o >= 0 ? o : 0;
      this.col.copy(this.seatCol[seat]).multiplyScalar(owned + flash[i] * 0.7);
      if (flash[i] > 0) this.col.lerp(this.white, Math.min(0.25, flash[i] * 0.15));
      this.tileGlow.setColorAt(i, this.col);
    }
    this.tileGlow.instanceColor!.needsUpdate = true;

    // ----- shock rings -----
    let ri = 0;
    for (const wave of cy.waves) {
      const dt = lt - wave.start;
      if (dt < 0 || dt > 0.6) continue;
      const u = dt / 0.6;
      for (const b of wave.bursts) {
        if (ri >= MAX_RINGS) break;
        const sc = 0.3 + easeOutBack(Math.min(1, u * 1.3)) * 0.55;
        this.m.compose(
          this.s.set((b % COLS) - CC, TILE_H / 2 + 0.02, Math.floor(b / COLS) - CR),
          this.q.identity(),
          this.sc.set(sc, 1, sc)
        );
        this.rings.setMatrixAt(ri, this.m);
        this.col.copy(this.seatCol[board.o[b] >= 0 ? board.o[b] : 0]).lerp(this.white, 0.2).multiplyScalar((1 - u) * (1 - u) * 0.9);
        this.rings.setColorAt(ri, this.col);
        ri++;
      }
    }
    // A small ring where the fourth orb lands.
    if (lt >= T_TAP && lt < T_TAP + 0.45 && ri < MAX_RINGS) {
      const u = (lt - T_TAP) / 0.45;
      const sc = 0.4 + u * 0.5;
      this.m.compose(this.s.set(0, TILE_H / 2 + 0.02, 0), this.q.identity(), this.sc.set(sc, 1, sc));
      this.rings.setMatrixAt(ri, this.m);
      this.rings.setColorAt(ri, this.col.copy(this.white).multiplyScalar((1 - u) * 0.9));
      ri++;
    }
    this.rings.count = ri;
    this.rings.instanceMatrix.needsUpdate = true;
    if (this.rings.instanceColor) this.rings.instanceColor.needsUpdate = true;

    // ----- sparks -----
    let si = 0;
    for (const sp of cy.sparks) {
      const dt = lt - sp.t0;
      if (dt < 0 || dt > sp.life) continue;
      if (si >= MAX_SPARKS) break;
      const u = dt / sp.life;
      this.sparkPos[si * 3] = sp.x + sp.vx * dt;
      this.sparkPos[si * 3 + 1] = Math.max(0.08, ORB_Y + sp.vy * dt - 5.2 * dt * dt);
      this.sparkPos[si * 3 + 2] = sp.z + sp.vz * dt;
      this.col.copy(this.seatCol[sp.seat]).lerp(this.white, 0.5 * (1 - u)).multiplyScalar((1 - u) * 1.6);
      this.sparkCol[si * 3] = this.col.r;
      this.sparkCol[si * 3 + 1] = this.col.g;
      this.sparkCol[si * 3 + 2] = this.col.b;
      si++;
    }
    const sg = this.sparkPts.geometry;
    sg.setDrawRange(0, si);
    sg.attributes.position.needsUpdate = true;
    sg.attributes.color.needsUpdate = true;

    // ----- motes -----
    const mp = this.motes.geometry.attributes.position as BufferAttribute;
    for (let i = 0; i < MOTES; i++) {
      const b = i * 4;
      const ph = this.moteBase[b + 3];
      const y = this.period
        ? this.moteBase[b + 1] + Math.sin(t * w(0.3 + ph * 0.3) + ph * 20) * 0.35
        : (this.moteBase[b + 1] + t * (0.08 + ph * 0.1)) % 4;
      mp.setXYZ(
        i,
        this.moteBase[b] + Math.sin(t * w(0.3) + ph * 9) * 0.3,
        y,
        this.moteBase[b + 2] + Math.cos(t * w(0.25) + ph * 7) * 0.3
      );
    }
    mp.needsUpdate = true;

    // ----- the core: ring and light rise with the charge -----
    const firstBurst = cy.waves.length ? lt - cy.waves[0].start : -1;
    const burstGlow = firstBurst >= 0 ? Math.exp(-firstBurst * 4) : 0;
    const pulse = 0.5 + 0.5 * Math.sin(t * w(7));
    const ringOn =
      lt < T_TAP + 0.2 ? 1 : lt < clearT0 ? 0.35 : 0.35 + 0.65 * easeInOut(clamp01((lt - clearT0) / (cy.length - clearT0)));
    this.coreRingMat.color.copy(this.seatCol[0]).multiplyScalar((0.25 + charge * 0.75 * (0.6 + 0.4 * pulse)) * ringOn + burstGlow * 2);
    const rs = 1 + burstGlow * 0.6;
    this.coreRing.scale.set(rs, 1, rs);
    // A slow turn, plus half a revolution that winds up over the charge and
    // spends itself in the burst. The ring has twelve-fold symmetry and the
    // extra turn is a whole number of segments, so the next cycle picks up
    // exactly where this one leaves off.
    const seg = Math.PI / 6;
    const base = this.period ? Math.max(1, Math.round((0.35 * this.period) / seg)) * (seg / this.period) : 0.35;
    const wind = easeInOut(clamp01((lt - T_CHARGE[0]) / (T_TAP + 0.7 - T_CHARGE[0])));
    this.ticks.rotation.y = t * base + wind * seg * 6;
    this.ticksMat.color.copy(this.seatCol[0]).multiplyScalar((0.18 + charge * 0.5) * ringOn + burstGlow * 1.2);
    const ts = 1 + burstGlow * 0.9;
    this.ticks.scale.set(ts, 1, ts);
    this.coreLight.intensity = (charge * 2.2 * (0.7 + 0.3 * pulse)) * ringOn + burstGlow * 26;

    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);

    // ----- readout -----
    if (this.onReadout) {
      const mass = lt < T_TAP ? coreN : flying || chain > 0 ? 0 : 4;
      const phase: ReactorReadout['phase'] =
        lt < T_TAP ? (coreN >= 3 ? 'critical' : 'charge') : lt < cy.end ? 'chain' : 'settled';
      const key = `${mass}|${chain}|${phase}`;
      if (key !== this.lastReadout) {
        this.lastReadout = key;
        this.onReadout({ mass, chain, phase });
      }
    }
  }
}

function haloTexture(): CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,0.5)');
  g.addColorStop(0.35, 'rgba(255,255,255,0.22)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.05)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}

function dotTexture(): CanvasTexture {
  const size = 32;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.4, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}

/** Bright at the rim, soft inside: a lit tile reads as a cell, not a blob. */
function tileGlowTexture(): CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  const ctx = canvas.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, size * 0.1, size / 2, size / 2, size * 0.72);
  g.addColorStop(0, 'rgba(255,255,255,0.35)');
  g.addColorStop(0.7, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,1)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new CanvasTexture(canvas);
}
