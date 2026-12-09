import {
  ACESFilmicToneMapping,
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Clock,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  EdgesGeometry,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  Line,
  LineBasicMaterial,
  LineSegments,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  OrthographicCamera,
  PCFSoftShadowMap,
  PlaneGeometry,
  Raycaster,
  RingGeometry,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import gsap from 'gsap';
import type { GameEngine } from '../game/GameEngine';
import type { CellEffect, CellKind, MoveEvent } from '../game/types';
import { POWERS, type PowerKey } from '../game/powers';
import { layoutFor } from '../render/orbLayout';
import { CELL_IDLE, GRID_LINE, type ColorTheme } from '../render/theme';
import { orbSurfaceTexture } from './orbSurfaceTexture';
import { diskMaterial, frameGlowTexture, frostTexture, shieldMaterial } from './powerLooks';
import { Fx, haloTexture, punchCamera, shakeCamera, travelOrb3d } from './fx3d';
import { PROXY_LAYER, ProxyBatcher } from './batch';
import {
  FrameWatcher,
  ORB_SEGMENTS,
  ORB_SHADOW_SEGMENTS,
  RefreshPacer,
  PARTICLE_DENSITY,
  SHADOW_MAP_SIZE,
  nextTierDown,
  pixelRatioFor,
  type GraphicsDetail,
} from './quality';
import { currentAutoTier, getGraphics, onGraphicsChange, resolveDetail, setGraphics } from './graphics';
import { waveSpeed } from './timing';
import { CAMERA_TILT, framedSize, swapDims } from '../game/boardFit';

export type OrbStyle = 'dots' | 'emoji';

interface RenderCell {
  owner: number | null;
  orbs: number;
}

interface CellView {
  tile: Mesh;
  orbGroup: Group;
  /** Thin ring etched into the tile, lit only while the cell is one particle
   *  short of critical mass — the board's own "about to go" warning. */
  criticalRing: Mesh;
  /** The tile's settled scale. Not always 1: a dead site is permanently
   *  shrunk and sunk, so the board-in animation has to return it to *its*
   *  resting shape rather than to unit scale. */
  restScale: Vector3;
  /** Light spill on the tile under the orbs, in the owner's colour. Brighter
   *  the closer the cell is to critical, so the board's hot spots read at a
   *  glance — and briefly blazing when the cell changes hands. */
  halo: Mesh;
  haloMat: MeshBasicMaterial;
  /** Transient extra glow from a capture or a landing, decaying each frame. */
  haloBoost: number;
  /** Tweens running on the orb cluster (see track / stopTweens). */
  tweens: gsap.core.Tween[];
}

/** Per-orb idle motion: a revolution around the cluster center on a randomly
 *  tilted plane, plus an independent tumble of the orb's own surface. Angles
 *  accumulate frame to frame (rather than being derived from absolute time)
 *  so the rate can change — e.g. winding up near critical mass — without the
 *  orb jumping to a new position. */
interface OrbitState {
  axis: Vector3;
  speed: number;
  angle: number;
  spinAxis: Vector3;
  spinSpeed: number;
  spinAngle: number;
}

const CELL_SIZE = 1;
const TILE_HEIGHT = 0.14;
const ORB_RADIUS = 0.245;
const ORB_SPREAD = 0.5;
/** How hard the substrate plate glows in the active player's colour.
 *
 *  Very low, and lower than it looks like it should be: the plate shows through
 *  every gap in the lattice, so it covers far more screen than its area
 *  suggests, and tone mapping lifts a saturated emissive hard against a
 *  near-black board. At 0.05 it washed the whole board and competed with the
 *  particles; this is a tint you notice without looking at it. */
const PLATE_TURN_GLOW = 0.014;


export class ThreeRenderer {
  private engine: GameEngine;
  private colorOf: (playerId: number) => ColorTheme;

  private scene = new Scene();
  private camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 100);
  private renderer!: WebGLRenderer;
  private host!: HTMLElement;
  private boardGroup = new Group();
  private fxGroup = new Group();
  private raycaster = new Raycaster();
  private ro?: ResizeObserver;
  private raf = 0;
  private clock = new Clock();
  private t = 0;
  private baseCameraPos = new Vector3();
  private dirLight!: DirectionalLight;
  /** What the board is drawn with right now: the player's preset or custom
   *  mix, or Auto's measured tier. Re-resolved whenever settings change. */
  private gfx: GraphicsDetail;
  /** The board behind the menu: always drawn light, never judges the device. */
  private background: boolean;
  private frames = new FrameWatcher();
  private unsubscribeGraphics: (() => void) | null = null;
  /** Frame-rate cap and FPS meter bookkeeping. */
  /** When the next frame is due under a frame-rate cap. */
  private nextDrawAt = 0;
  private pacer = new RefreshPacer();
  private fpsFrames = 0;
  private fpsSince = 0;
  /** Called about twice a second with the measured frame rate. */
  onStats: ((fps: number) => void) | null = null;

  private cells: CellView[][] = [];
  private tileMeshes: Mesh[] = [];
  private renderState: RenderCell[][] = [];
  private tileGeo!: RoundedBoxGeometry;
  private criticalRingGeo = new RingGeometry(CELL_SIZE * 0.38, CELL_SIZE * 0.405, 48);
  private orbGeo: SphereGeometry;
  private neutralTileMat = new MeshStandardMaterial({ color: CELL_IDLE, roughness: 0.88, metalness: 0.08 });
  // Unowned special sites get their own base tone; once a player takes one the
  // owner tint takes over and the etched perimeter outline (below) is what
  // keeps the site's nature readable.
  private catalystTileMat = new MeshStandardMaterial({ color: 0x241f18, roughness: 0.8, metalness: 0.14 });
  private damperTileMat = new MeshStandardMaterial({ color: 0x11161d, roughness: 0.95, metalness: 0.04 });
  private voidTileMat = new MeshStandardMaterial({ color: 0x080a0e, roughness: 1, metalness: 0 });
  private tileMatCache = new Map<number, MeshStandardMaterial>();
  private orbMatCache = new Map<number, MeshStandardMaterial>();
  /** Orbs locked in ice: the owner's colour gone pale and frosted, dull. */
  private frozenOrbMatCache = new Map<number, MeshStandardMaterial>();
  private ringMatCache = new Map<number, MeshBasicMaterial>();
  /** Substrate plate + etched frame/tick marks, disposed together on teardown. */
  /** The plate's feathered-edge alpha map (see plateFade). */
  private plateTex: CanvasTexture | null = null;
  private substrateParts: { geo: BufferGeometry; mat: MeshBasicMaterial | LineBasicMaterial | MeshStandardMaterial }[] = [];
  /** The two surfaces that carry the active player's colour. Held separately
   *  from substrateParts, which exists only for disposal. */
  private frameMat: LineBasicMaterial | null = null;
  private plateMat: MeshStandardMaterial | null = null;
  /** Pooled sparks, shockwaves and flashes. */
  private fx!: Fx;
  /** performance.now() for the frame being drawn. */
  private nowMs = 0;
  /** 0 to 1 while the winning takeover overloads the board (see finale()). */
  private heat = 0;
  private finaleTl: gsap.core.Timeline | null = null;
  private finaleRestore: (() => void) | null = null;
  private finaleDone: (() => void) | null = null;
  /** Bumped to stop a running takeover's drop-and-blast loop. */
  private finaleRun = 0;
  private haloGeo = new PlaneGeometry(CELL_SIZE * 1.18, CELL_SIZE * 1.18);
  /** Draws the board's repeated meshes (orbs, tiles, glows, rings) in a few
   *  instanced calls instead of one each — see batch.ts. */
  private batcher!: ProxyBatcher;
  /** Orb meshes taken off the board, kept for the next cluster (drawCell). */
  private orbPool: Mesh[] = [];
  /** Outline around the cell the last move was played on, so a player who
   *  looked away — or is passing the phone — can see what just happened. */
  private lastMove!: Mesh;
  private lastMoveMat = new MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
  });
  private lastMoveGeo = new RingGeometry(CELL_SIZE * 0.6, CELL_SIZE * 0.655, 4, 1);
  /** A soft halo in the mover's colour round the last-move frame. */
  private lastMoveGlow!: Mesh;
  private lastMoveGlowMat = new MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending });
  private lastMoveGlowGeo = new PlaneGeometry(CELL_SIZE * 1.7, CELL_SIZE * 1.7);
  /** The lesson's "tap here": a pulsing frame on one cell, built on first use. */
  private hint: Mesh | null = null;
  private hintGeo: RingGeometry | null = null;
  private hintMat = new MeshBasicMaterial({
    color: 0x3ad9ff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: DoubleSide,
    forceSinglePass: true,
  });

  /** Ice blocks and shield domes standing on cells, keyed kind:row:col. */
  private effectViews = new Map<string, {
    group: Group;
    kind: CellEffect['kind'];
    mats: Material[];
    phase: number;
  }>();
  private iceBlockGeo = new RoundedBoxGeometry(CELL_SIZE * 0.9, 0.64, CELL_SIZE * 0.9, 3, 0.07);
  private shieldDomeGeo = new SphereGeometry(CELL_SIZE * 0.47, 40, 18, 0, Math.PI * 2, 0, Math.PI / 2);
  private rimGeo = new RingGeometry(CELL_SIZE * 0.42, CELL_SIZE * 0.5, 40);
  private hexRingGeo = new RingGeometry(CELL_SIZE * 0.52, CELL_SIZE * 0.56, 6);
  private iceGeo = new BoxGeometry(CELL_SIZE * 0.9, 0.62, CELL_SIZE * 0.9);
  private iceEdges = new EdgesGeometry(this.iceGeo);
  private domeGeo = new SphereGeometry(CELL_SIZE * 0.44, 20, 8, 0, Math.PI * 2, 0, Math.PI / 2);
  private domeWireGeo = new SphereGeometry(CELL_SIZE * 0.445, 10, 4, 0, Math.PI * 2, 0, Math.PI / 2);
  /** Outlined cells for aiming a power: where it can go, and where it will hit. */
  private markSets = new Map<string, { meshes: Mesh[]; mat: MeshBasicMaterial }>();
  private markGeo = new RingGeometry(CELL_SIZE * 0.6, CELL_SIZE * 0.68, 4, 1);
  private markFillGeo = new PlaneGeometry(CELL_SIZE * 0.86, CELL_SIZE * 0.86);

  private onCellTap: (row: number, col: number) => void = () => {};
  /** The cell under the cursor, or null. Mouse only — a finger has no hover
   *  state, and faking one would leave a highlight stranded on the last cell
   *  tapped. */
  private hovered: { row: number; col: number } | null = null;
  /** Asked before lighting a cell: hovering somewhere you cannot play is a
   *  worse signal than no hover at all. */
  private canHover: (row: number, col: number) => boolean = () => false;
  private onPointerDownBound = (e: PointerEvent) => {
    this.handlePointerDown(e);
  };
  private onPointerMoveBound = (e: PointerEvent) => {
    this.handlePointerMove(e);
  };
  private onPointerLeaveBound = () => this.setHover(null);
  private onContextLostBound = (e: Event) => this.handleContextLost(e);
  private onContextRestoredBound = () => this.handleContextRestored();

  constructor(
    engine: GameEngine,
    colorOf: (playerId: number) => ColorTheme,
    _orbStyle: OrbStyle = 'dots',
    opts: { background?: boolean } = {}
  ) {
    this.engine = engine;
    this.colorOf = colorOf;
    this.background = opts.background === true;
    this.camera.up.set(0, 0, -1);
    this.gfx = this.resolveGfx();
    const [w, h] = ORB_SEGMENTS[this.gfx.orbDetail];
    this.orbGeo = new SphereGeometry(ORB_RADIUS, w, h);
  }

  /** Screen density to draw at. Auto stops at 2× — on a 3× phone screen the
   *  difference is invisible at arm's length but costs over twice the pixels,
   *  and that fill rate is most of what makes a phone hot. The dimmed title
   *  board needs even less. */
  private densityCap(): number {
    const dpr = window.devicePixelRatio || 1;
    if (this.background) return Math.min(dpr, 1.25);
    return getGraphics().preset === 'auto' ? Math.min(dpr, 2) : dpr;
  }

  /** The detail to draw with, from the player's settings. */
  private resolveGfx(): GraphicsDetail {
    const d = resolveDetail(getGraphics(), currentAutoTier());
    if (!this.background) return d;
    // The attract board sits at a quarter opacity behind a scrim. Spending the
    // GPU on full quality there would take it from the menu in front.
    return { ...d, resolution: Math.min(d.resolution, 0.75), antialias: false, shadows: 'off', particles: 'low' };
  }

  /** The GPU this board is being drawn on, as the driver names it. */
  gpuName(): string {
    try {
      const gl = this.renderer.getContext();
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return String(ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    } catch {
      return '';
    }
  }

  setCellTapHandler(fn: (row: number, col: number) => void) {
    this.onCellTap = fn;
  }

  /** Lets the caller decide which cells are worth lighting under the cursor —
   *  the renderer knows the board, not whose turn it is. */
  setHoverTest(fn: (row: number, col: number) => boolean) {
    this.canHover = fn;
  }

  /** Kept for callers; there is only one orb style now. */
  setOrbStyle(_style: OrbStyle) {}

  async init(host: HTMLElement) {
    this.host = host;
    this.renderer = this.createRenderer();
    host.appendChild(this.renderer.domElement);

    this.scene.add(this.boardGroup, this.fxGroup);
    // World matrices are brought up to date once a frame in prepareFrame, just
    // before the batches read them; the render need not do it a second time.
    this.scene.matrixWorldAutoUpdate = false;
    this.batcher = new ProxyBatcher(this.scene);
    // Batched tiles are on the proxy layer, and taps still have to find them.
    this.raycaster.layers.enable(PROXY_LAYER);
    this.fx = new Fx(this.fxGroup);
    this.fx.setDensity(PARTICLE_DENSITY[this.gfx.particles]);
    this.applyTextureFiltering();
    this.unsubscribeGraphics = onGraphicsChange(() => this.applyGraphics());
    this.setupLights();
    this.buildGrid();
    this.buildLastMoveMarker();
    this.batchOrbs();
    this.batcher.add(this.tileGeo);
    this.batcher.add(this.criticalRingGeo);
    // Every glow has its own colour and opacity, so they are drawn with one
    // shared material that takes both per instance.
    this.batcher.add(
      this.haloGeo,
      new MeshBasicMaterial({ map: haloTexture(), transparent: true, depthWrite: false, blending: AdditiveBlending })
    );
    this.layout();

    this.ro = new ResizeObserver(() => this.layout());
    this.ro.observe(host);

    this.clock.start();
    this.startLoop();
  }

  private createRenderer(): WebGLRenderer {
    // Multisampling is fixed when the WebGL context is created, so changing it
    // later means a new renderer — see replaceRenderer.
    const renderer = new WebGLRenderer({
      antialias: this.gfx.antialias,
      alpha: true,
      // Ask for the discrete / performance GPU where a device has a choice.
      powerPreference: 'high-performance',
    });
    renderer.setClearColor(0x000000, 0);
    renderer.setPixelRatio(pixelRatioFor(this.gfx, this.densityCap()));
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.toneMapping = ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.1;
    renderer.shadowMap.enabled = this.gfx.shadows !== 'off';
    renderer.shadowMap.type = PCFSoftShadowMap;
    renderer.domElement.style.width = '100%';
    renderer.domElement.style.height = '100%';
    renderer.domElement.style.display = 'block';
    renderer.domElement.style.touchAction = 'none';
    renderer.domElement.addEventListener('pointerdown', this.onPointerDownBound);
    renderer.domElement.addEventListener('pointermove', this.onPointerMoveBound);
    renderer.domElement.addEventListener('pointerleave', this.onPointerLeaveBound);
    renderer.domElement.addEventListener('webglcontextlost', this.onContextLostBound, false);
    renderer.domElement.addEventListener('webglcontextrestored', this.onContextRestoredBound, false);
    return renderer;
  }

  /** Stops drawing while something opaque covers the board (the victory
   *  cinematic), so two WebGL scenes are never both rendering. */
  private suspended = false;
  setSuspended(on: boolean) {
    this.suspended = on;
  }

  private startLoop() {
    cancelAnimationFrame(this.raf);
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      if (this.suspended) return;
      const settings = getGraphics();
      let cap: number = settings.fps;
      // The title-screen board sits dimmed behind the menu: 24fps is plenty.
      // A live board runs at the player's cap even when nothing is going
      // off: the orbs never stop orbiting, and dropping the rate between
      // moves made the board visibly stutter every time it switched.
      if (this.background) {
        cap = 24;
      } else {
        if (this.pacer.tick(now)) console.info('[render] trying the full refresh rate again');
        if (this.pacer.limit && (cap === 0 || cap > this.pacer.limit)) cap = this.pacer.limit;
      }
      // Frame-rate cap: skip the vsync ticks in between. The due time is
      // accumulated rather than measured from the last frame, so the average
      // rate holds on a screen whose rate isn't a multiple of the cap: 60 on
      // a 90Hz screen draws two refreshes in three, where "16ms since the
      // last frame" drew one in two and gave 45. Vsync times jitter, so a
      // frame a little early still counts as on time.
      if (cap > 0) {
        const interval = 1000 / cap;
        if (now < this.nextDrawAt - Math.min(2, interval * 0.2)) return;
        // After a stall, start again from now rather than racing to catch up.
        this.nextDrawAt = this.nextDrawAt + interval < now ? now + interval : this.nextDrawAt + interval;
      }
      if (!this.background) {
        if (this.pacer.drew(now, cap > 0 ? 1000 / cap : 0)) {
          console.info(`[render] capped at ${this.pacer.limit}fps: frames kept missing a ${Math.round(1000 / this.pacer.refreshMs)}Hz screen`);
        }
        if (settings.preset === 'auto') {
          // Judged against the cap: a 30fps cap is not a slow device.
          const budget = cap > 0 && cap <= 30 ? 45 : 22;
          if (this.frames.sample(now, budget)) this.stepDownQuality();
        }
      }
      this.tick();
      this.prepareFrame();
      this.renderer.render(this.scene, this.camera);
      this.countFrame(now);
    };
    this.raf = requestAnimationFrame(loop);
  }

  /** Draws one frame now and returns it as an image (a data URL). Read in the
   *  same task as the draw, so the drawing buffer is still there. Used for
   *  stills of a real position on menus, which never run WebGL themselves. */
  snapshot(type = 'image/webp', quality = 0.92): string {
    this.tick();
    this.prepareFrame();
    this.renderer.render(this.scene, this.camera);
    return this.renderer.domElement.toDataURL(type, quality);
  }

  /** World matrices, then the instanced batches that are drawn in place of
   *  the board's individual meshes. */
  private prepareFrame() {
    this.scene.updateMatrixWorld();
    this.batcher.sync([this.boardGroup, this.fxGroup]);
    this.fx.sync(this.camera);
  }

  private countFrame(now: number) {
    if (!this.onStats) return;
    if (!this.fpsSince) {
      this.fpsSince = now;
      this.fpsFrames = 0;
      return;
    }
    this.fpsFrames++;
    const span = now - this.fpsSince;
    if (span >= 500) {
      this.onStats(Math.round((this.fpsFrames * 1000) / span));
      this.fpsSince = now;
      this.fpsFrames = 0;
    }
  }

  /**
   * Auto only: drops a tier after sustained bad frame times, and remembers the
   * tier for this device so the next match starts where this one settled.
   *
   * One way only. Climbing back up when frames recover means the recovery
   * itself makes things heavy again, and the renderer spends the match
   * oscillating between looks.
   */
  private stepDownQuality() {
    const next = nextTierDown(currentAutoTier());
    if (!next) return;
    console.info(`[render] Auto stepped down to ${next} — sustained low frame rate`);
    // Broadcast: this renderer and any other live one re-apply through
    // applyGraphics.
    setGraphics({ autoTier: next });
  }

  /** Re-reads the settings and changes whatever differs, on the live board. */
  /** Whether held cells are tinted in their owner's colour (Settings). */
  private get cellColorOn(): boolean {
    return getGraphics().cellColor;
  }
  private lastCellColor = getGraphics().cellColor;

  private applyGraphics() {
    if (!this.renderer) return;
    if (this.cellColorOn !== this.lastCellColor) {
      this.lastCellColor = this.cellColorOn;
      this.syncToEngine();
    }
    const prev = this.gfx;
    const next = this.resolveGfx();
    this.gfx = next;
    if (next.antialias !== prev.antialias) {
      this.replaceRenderer();
    } else {
      this.layout();
      this.applyShadows(false);
    }
    if (next.orbDetail !== prev.orbDetail) this.rebuildOrbs();
    this.applyTextureFiltering();
    this.fx.setDensity(PARTICLE_DENSITY[next.particles]);
    // Judge the new settings on their own frames, not the old ones'.
    this.frames.reset();
    this.pacer.reset();
    this.nextDrawAt = 0;
  }

  private applyShadows(force: boolean) {
    const on = this.gfx.shadows !== 'off';
    const size = SHADOW_MAP_SIZE[this.gfx.shadows] || 512;
    const changed = force || this.renderer.shadowMap.enabled !== on || this.dirLight.shadow.mapSize.x !== size;
    this.renderer.shadowMap.enabled = on;
    this.dirLight.castShadow = on;
    if (!changed) return;
    this.dirLight.shadow.mapSize.set(size, size);
    // The old depth target was allocated at the old size; Three keeps drawing
    // into it unless it is dropped.
    this.dirLight.shadow.map?.dispose();
    this.dirLight.shadow.map = null as unknown as typeof this.dirLight.shadow.map;
    // Materials compiled against the old shadow configuration still carry it.
    this.scene.traverse((o) => {
      const mesh = o as { material?: { needsUpdate?: boolean } | { needsUpdate?: boolean }[] };
      if (!mesh.material) return;
      for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) m.needsUpdate = true;
    });
    this.batchOrbs();
  }

  /** The coarse sphere orbs cast their shadows with (ORB_SHADOW_SEGMENTS). */
  private orbShadowGeo: SphereGeometry | null = null;

  /** Registers the orb sphere with the batcher, with a shadow stand-in for
   *  the current shadow level. */
  private batchOrbs() {
    if (!this.batcher) return;
    const old = this.orbShadowGeo;
    const level = this.gfx.shadows;
    this.orbShadowGeo = level === 'off' ? null : new SphereGeometry(ORB_RADIUS, ...ORB_SHADOW_SEGMENTS[level]);
    this.batcher.add(this.orbGeo, undefined, this.orbShadowGeo ?? undefined);
    old?.dispose();
  }

  /** New orb geometry and materials for a different orb detail level. */
  private rebuildOrbs() {
    const [w, h] = ORB_SEGMENTS[this.gfx.orbDetail];
    const old = this.orbGeo;
    this.batcher.forget(old);
    this.orbGeo = new SphereGeometry(ORB_RADIUS, w, h);
    this.batchOrbs();
    for (const m of this.orbMatCache.values()) m.dispose();
    this.orbMatCache.clear();
    for (const m of this.frozenOrbMatCache.values()) m.dispose();
    this.frozenOrbMatCache.clear();
    for (let r = 0; r < this.engine.rows; r++) {
      for (let c = 0; c < this.engine.cols; c++) this.drawCell(r, c);
    }
    old.dispose();
  }

  /** Anisotropic filtering keeps the orb surface sharp where the camera's
   *  lean views it at a grazing angle. */
  private applyTextureFiltering() {
    const tex = orbSurfaceTexture();
    const want =
      this.gfx.orbDetail === 'ultra'
        ? this.renderer?.capabilities.getMaxAnisotropy() ?? 8
        : this.gfx.orbDetail === 'high'
          ? 4
          : 1;
    if (tex.anisotropy !== want) {
      tex.anisotropy = want;
      tex.needsUpdate = true;
    }
  }

  /** Swaps in a new WebGL renderer on a fresh canvas. The scene graph —
   *  meshes, materials, game state — carries over untouched; only the GPU
   *  side is rebuilt. Used for anti-aliasing changes and context restores. */
  private replaceRenderer() {
    const old = this.renderer;
    old.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    old.domElement.removeEventListener('pointermove', this.onPointerMoveBound);
    old.domElement.removeEventListener('pointerleave', this.onPointerLeaveBound);
    old.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    old.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    const canvasIndex = Array.from(this.host.children).indexOf(old.domElement);
    old.domElement.remove();
    old.dispose();

    this.renderer = this.createRenderer();
    // Back into the same slot, so the HUD overlays drawn after it stay on top.
    const after = this.host.children[canvasIndex] ?? null;
    this.host.insertBefore(this.renderer.domElement, after);
    this.applyShadows(true);
    this.layout();
    this.startLoop();
  }

  /** Mobile GPUs reclaim the WebGL context when backgrounded/low on memory —
   *  without this the board just goes black forever until the page reloads. */
  private handleContextLost(e: Event) {
    e.preventDefault();
    cancelAnimationFrame(this.raf);
    console.warn('WebGL context lost — waiting for the browser to restore it.');
  }

  private handleContextRestored() {
    console.warn('WebGL context restored — rebuilding the renderer.');
    // The dead context can't reliably resume rendering even after this event in
    // some browsers, so swap in a fresh canvas/renderer bound to a new context.
    this.replaceRenderer();
  }

  /** Clinical, not warm: a cool overhead key with a cyan bounce, so the board
   *  reads as an instrument surface rather than a lit playfield. */
  private setupLights() {
    const hemi = new HemisphereLight(0xbcd4e8, 0x05070a, 0.72);
    this.scene.add(hemi);

    this.dirLight = new DirectionalLight(0xf2f8ff, 1.25);
    this.dirLight.position.set(2.4, 6, 3.2);
    this.dirLight.castShadow = this.gfx.shadows !== 'off';
    const mapSize = SHADOW_MAP_SIZE[this.gfx.shadows] || 512;
    this.dirLight.shadow.mapSize.set(mapSize, mapSize);
    this.dirLight.shadow.bias = -0.002;
    this.scene.add(this.dirLight, this.dirLight.target);

    const fill = new DirectionalLight(0x3ad9ff, 0.26);
    fill.position.set(-3, 3, -2);
    this.scene.add(fill);
  }

  private buildGrid() {
    const rows = this.engine.rows;
    const cols = this.engine.cols;
    // Squarer tiles with a tighter fillet: precise machined cells rather than
    // soft rounded game pieces. The gap between them reads as the grid itself.
    this.tileGeo = new RoundedBoxGeometry(CELL_SIZE * 0.88, TILE_HEIGHT, CELL_SIZE * 0.88, 2, 0.055);

    const boardW = cols * CELL_SIZE;
    const boardD = rows * CELL_SIZE;

    this.buildSubstrate(boardW, boardD);

    for (let r = 0; r < rows; r++) {
      const rowCells: CellView[] = [];
      const rowState: RenderCell[] = [];
      for (let c = 0; c < cols; c++) {
        const x = (c - (cols - 1) / 2) * CELL_SIZE;
        const z = (r - (rows - 1) / 2) * CELL_SIZE;
        const kind = this.engine.kindAt(r, c);
        const isVoid = kind === 'void';

        const tile = new Mesh(this.tileGeo, this.materialForKind(kind));
        // A dead site is sunk into the substrate and shrunk, so the lattice
        // visibly has a hole in it rather than just a differently-shaded cell.
        tile.position.set(x, isVoid ? TILE_HEIGHT * 0.18 : TILE_HEIGHT / 2, z);
        if (isVoid) tile.scale.set(0.72, 0.35, 0.72);
        tile.receiveShadow = true;
        tile.userData = { row: r, col: c };
        this.boardGroup.add(tile);
        // Left out of the raycast list entirely, so a tap on a dead site
        // doesn't even produce the press animation.
        if (!isVoid) this.tileMeshes.push(tile);

        const criticalRing = new Mesh(this.criticalRingGeo, this.getRingMaterial(0));
        criticalRing.rotation.x = -Math.PI / 2;
        criticalRing.position.set(x, TILE_HEIGHT + 0.004, z);
        criticalRing.visible = false;
        this.boardGroup.add(criticalRing);

        const orbGroup = new Group();
        orbGroup.position.set(x, TILE_HEIGHT, z);
        this.boardGroup.add(orbGroup);

        const haloMat = new MeshBasicMaterial({
          map: haloTexture(),
          color: 0xffffff,
          transparent: true,
          opacity: 0,
          depthWrite: false,
          blending: AdditiveBlending,
        });
        const halo = new Mesh(this.haloGeo, haloMat);
        halo.rotation.x = -Math.PI / 2;
        halo.position.set(x, TILE_HEIGHT + 0.006, z);
        halo.renderOrder = 2;
        halo.visible = false;
        this.boardGroup.add(halo);

        rowCells.push({ tile, orbGroup, criticalRing, restScale: tile.scale.clone(), halo, haloMat, haloBoost: 0, tweens: [] });
        rowState.push({ owner: null, orbs: 0 });
      }
      this.cells.push(rowCells);
      this.renderState.push(rowState);
    }

    this.buildSpecialMarkings();

    const half = Math.max(boardW, boardD) / 2 + 1;
    this.dirLight.shadow.camera.left = -half;
    this.dirLight.shadow.camera.right = half;
    this.dirLight.shadow.camera.top = half;
    this.dirLight.shadow.camera.bottom = -half;
    this.dirLight.shadow.camera.near = 1;
    this.dirLight.shadow.camera.far = 20;
    this.dirLight.target.position.set(0, 0, 0);
    this.dirLight.shadow.camera.updateProjectionMatrix();
  }

  private buildLastMoveMarker() {
    this.lastMove = new Mesh(this.lastMoveGeo, this.lastMoveMat);
    // A four-segment ring is a diamond; a quarter turn makes it a square frame
    // hugging the tile's edge.
    this.lastMove.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    this.lastMove.renderOrder = 3;
    this.lastMove.visible = false;
    this.boardGroup.add(this.lastMove);
    this.lastMoveGlowMat.map = frameGlowTexture();
    this.lastMoveGlow = new Mesh(this.lastMoveGlowGeo, this.lastMoveGlowMat);
    this.lastMoveGlow.rotation.x = -Math.PI / 2;
    this.lastMoveGlow.renderOrder = 2;
    this.lastMoveGlow.visible = false;
    this.boardGroup.add(this.lastMoveGlow);
  }

  /** Puts the pulsing hint frame on a cell, or takes it away with null. */
  setHint(cell: { row: number; col: number } | null, color = 0x3ad9ff) {
    if (!this.hint) {
      this.hintGeo = new RingGeometry(CELL_SIZE * 0.58, CELL_SIZE * 0.7, 4, 1);
      this.hint = new Mesh(this.hintGeo, this.hintMat);
      this.hint.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
      this.hint.renderOrder = 4;
      this.hint.visible = false;
      this.boardGroup.add(this.hint);
    }
    gsap.killTweensOf(this.hintMat);
    gsap.killTweensOf(this.hint.scale);
    if (!cell) {
      this.hint.visible = false;
      return;
    }
    const p = this.cellPos(cell.row, cell.col);
    this.hint.position.set(p.x, TILE_HEIGHT + 0.012, p.z);
    this.hintMat.color.set(color);
    this.hintMat.opacity = 1;
    this.hint.scale.set(1, 1, 1);
    this.hint.visible = true;
    gsap.to(this.hint.scale, { x: 1.16, y: 1.16, duration: 0.55, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    gsap.to(this.hintMat, { opacity: 0.4, duration: 0.55, ease: 'sine.inOut', yoyo: true, repeat: -1 });
  }

  /** Moves the last-move frame onto a cell, in the mover's colour. */
  private markLastMove(row: number, col: number, color: number) {
    if (!this.lastMove) return;
    const p = this.cellPos(row, col);
    this.lastMove.position.set(p.x, TILE_HEIGHT + 0.008, p.z);
    this.lastMoveMat.color.set(color);
    this.lastMove.visible = true;
    gsap.killTweensOf(this.lastMoveMat);
    gsap.killTweensOf(this.lastMove.scale);
    this.lastMoveMat.opacity = 1;
    this.lastMove.scale.set(1.25, 1.25, 1);
    gsap.to(this.lastMove.scale, { x: 1, y: 1, duration: 0.35, ease: 'back.out(2.5)' });
    gsap.to(this.lastMoveMat, { opacity: 0.9, duration: 0.6, ease: 'power2.out' });
    // The halo flares as the move lands, then settles to a soft breathing glow.
    const glow = this.lastMoveGlow;
    if (glow) {
      glow.position.set(p.x, TILE_HEIGHT + 0.006, p.z);
      glow.visible = true;
      this.lastMoveGlowMat.color.set(color);
      gsap.killTweensOf(this.lastMoveGlowMat);
      this.lastMoveGlowMat.opacity = 0.95;
      gsap.timeline()
        .to(this.lastMoveGlowMat, { opacity: 0.5, duration: 0.6, ease: 'power2.out' })
        .to(this.lastMoveGlowMat, { opacity: 0.3, duration: 1.4, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    }
  }

  private materialForKind(kind: CellKind): MeshStandardMaterial {
    switch (kind) {
      case 'void':
        return this.voidTileMat;
      case 'catalyst':
        return this.catalystTileMat;
      case 'damper':
        return this.damperTileMat;
      default:
        return this.neutralTileMat;
    }
  }

  /** Etches a square outline around every catalyst and damper site.
   *
   *  It sits on the tile's perimeter (±0.44 of a cell) on purpose: an orb
   *  cluster only ever reaches ±0.40, so the marking stays visible no matter
   *  how full the cell is — which a centred glyph would not. Colour carries
   *  the meaning (warm = goes critical early, cold = goes critical late) and
   *  is kept deliberately neutral so it never reads as a player's emission. */
  private buildSpecialMarkings() {
    const pts: number[] = [];
    const cols: number[] = [];
    const warm = new Color(0xffca7a);
    const cold = new Color(0x5f708a);
    const y = TILE_HEIGHT + 0.005;
    const e = CELL_SIZE * 0.44;

    for (let r = 0; r < this.engine.rows; r++) {
      for (let c = 0; c < this.engine.cols; c++) {
        const kind = this.engine.kindAt(r, c);
        if (kind !== 'catalyst' && kind !== 'damper') continue;
        const x = (c - (this.engine.cols - 1) / 2) * CELL_SIZE;
        const z = (r - (this.engine.rows - 1) / 2) * CELL_SIZE;
        const col = kind === 'catalyst' ? warm : cold;
        const corners: [number, number][] = [
          [-e, -e],
          [e, -e],
          [e, e],
          [-e, e],
        ];
        for (let i = 0; i < 4; i++) {
          const [ax, az] = corners[i];
          const [bx, bz] = corners[(i + 1) % 4];
          pts.push(x + ax, y, z + az, x + bx, y, z + bz);
          cols.push(col.r, col.g, col.b, col.r, col.g, col.b);
        }
      }
    }
    if (pts.length === 0) return;

    const geo = new BufferGeometry();
    geo.setAttribute('position', new Float32BufferAttribute(pts, 3));
    geo.setAttribute('color', new Float32BufferAttribute(cols, 3));
    const mat = new LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.9 });
    this.boardGroup.add(new LineSegments(geo, mat));
    this.substrateParts.push({ geo, mat });
  }

  /** An alpha map that is solid in the middle and eases to nothing across
   *  the outer `fx` / `fy` of the plate (fractions of its width / depth). */
  private plateFade(fx: number, fy: number): CanvasTexture | null {
    const N = 128;
    const c = document.createElement('canvas');
    c.width = c.height = N;
    const g = c.getContext('2d');
    if (!g) return null;
    const img = g.createImageData(N, N);
    const ease = (t: number) => {
      const k = Math.min(1, Math.max(0, t));
      return k * k * (3 - 2 * k);
    };
    for (let y = 0; y < N; y++) {
      const v = (y + 0.5) / N;
      const ay = ease(Math.min(v, 1 - v) / (fy * 1.15));
      for (let x = 0; x < N; x++) {
        const u = (x + 0.5) / N;
        const a = Math.round(255 * ay * ease(Math.min(u, 1 - u) / (fx * 1.15)));
        const i = (y * N + x) * 4;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = a;
        img.data[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const tex = new CanvasTexture(c);
    this.plateTex?.dispose();
    this.plateTex = tex;
    return tex;
  }

  /** The plate the lattice is mounted on, plus the etched frame and per-row/
   *  column tick marks around it. Purely visual, and the part that does most
   *  of the work of making the board read as laboratory apparatus rather than
   *  a game grid floating in space. */
  private buildSubstrate(boardW: number, boardD: number) {
    const pad = CELL_SIZE * 0.34;
    const plateW = boardW + pad * 2;
    const plateD = boardD + pad * 2;
    const plateGeo = new PlaneGeometry(plateW, plateD);
    const plateMat = new MeshStandardMaterial({
      // Slate, not black: the tiles sit darker than it, so the lattice reads.
      color: 0x1a2533,
      roughness: 0.95,
      metalness: 0.12,
      side: DoubleSide,
      // Its rim feathers into the field behind the canvas: a hard-edged plate
      // read as a panel pasted onto the screen rather than the board being
      // part of it.
      transparent: true,
      alphaMap: this.plateFade(pad / plateW, pad / plateD),
      depthWrite: false,
    });
    const plate = new Mesh(plateGeo, plateMat);
    plate.rotation.x = -Math.PI / 2;
    plate.position.y = 0.002;
    plate.receiveShadow = true;
    this.boardGroup.add(plate);
    this.substrateParts.push({ geo: plateGeo, mat: plateMat });

    const hw = boardW / 2 + pad * 0.62;
    const hd = boardD / 2 + pad * 0.62;
    const y = 0.006;
    const pts: number[] = [];

    // Frame, drawn as four corner brackets rather than a closed rectangle —
    // registration marks, the way a measurement plate is cornered.
    const bracket = Math.min(boardW, boardD) * 0.11;
    for (const [sx, sz] of [
      [1, 1],
      [1, -1],
      [-1, 1],
      [-1, -1],
    ]) {
      pts.push(sx * hw, y, sz * hd, sx * (hw - bracket), y, sz * hd);
      pts.push(sx * hw, y, sz * hd, sx * hw, y, sz * (hd - bracket));
    }

    // Tick marks on all four edges, one per lattice row/column.
    const tick = pad * 0.4;
    const cols = this.engine.cols;
    const rows = this.engine.rows;
    for (let c = 0; c < cols; c++) {
      const x = (c - (cols - 1) / 2) * CELL_SIZE;
      pts.push(x, y, hd, x, y, hd - tick);
      pts.push(x, y, -hd, x, y, -hd + tick);
    }
    for (let r = 0; r < rows; r++) {
      const z = (r - (rows - 1) / 2) * CELL_SIZE;
      pts.push(hw, y, z, hw - tick, y, z);
      pts.push(-hw, y, z, -hw + tick, y, z);
    }

    const lineGeo = new BufferGeometry();
    lineGeo.setAttribute('position', new Float32BufferAttribute(pts, 3));
    const lineMat = new LineBasicMaterial({ color: GRID_LINE, transparent: true, opacity: 0.85 });
    this.boardGroup.add(new LineSegments(lineGeo, lineMat));
    this.substrateParts.push({ geo: lineGeo, mat: lineMat });
    // Held so the frame can carry the active player's emission — see
    // setTurnColor.
    this.frameMat = lineMat;
    this.plateMat = plateMat;
  }

  /**
   * Tints the substrate — the corner brackets, edge ticks and the plate itself —
   * towards whoever is to move.
   *
   * The frame is the right surface for this precisely because nothing is played
   * on it: whose turn it is stays legible in peripheral vision while you are
   * looking at the middle of the board, without competing with the particles
   * for the space that actually carries the game state.
   *
   * Blended rather than replaced. Full saturation would read as a neon border
   * and undo the etched, instrument-panel look the whole art direction rests
   * on; this keeps it graphite that has been *charged* by someone.
   */
  setTurnColor(colorHex: number, immediate = false) {
    if (!this.frameMat || !this.plateMat) return;
    // The frame carries most of the signal, so it takes most of the colour.
    const frameTarget = new Color(GRID_LINE).lerp(new Color(colorHex), 0.9);
    const plateTarget = new Color(colorHex);

    gsap.killTweensOf([this.frameMat.color, this.plateMat.emissive]);
    if (immediate) {
      this.frameMat.color.copy(frameTarget);
      this.plateMat.emissive.copy(plateTarget);
      this.plateMat.emissiveIntensity = PLATE_TURN_GLOW;
      return;
    }
    // Eased rather than snapped: a turn change is a hand-off, and the board
    // reading as though the charge flows across it sells that better than a
    // hard cut would.
    gsap.to(this.frameMat.color, {
      r: frameTarget.r,
      g: frameTarget.g,
      b: frameTarget.b,
      duration: 0.45,
      ease: 'power2.out',
    });
    this.plateMat.emissiveIntensity = PLATE_TURN_GLOW;
    gsap.to(this.plateMat.emissive, {
      r: plateTarget.r,
      g: plateTarget.g,
      b: plateTarget.b,
      duration: 0.45,
      ease: 'power2.out',
    });
  }

  /** Straight-down orthographic camera, exact-fit to the board so the grid fills the screen. */
  /** Shows the board turned a quarter on its side. Only the camera moves, so
   *  taps, animations and the game itself are unaffected. */
  setTurned(on: boolean) {
    if (on === this.turned) return;
    this.turned = on;
    this.layout();
  }
  private turned = false;

  private layout() {
    const w = this.host.clientWidth;
    const h = this.host.clientHeight;
    if (w < 10 || h < 10) return;
    // Re-applied on every layout, not just at construction. The device pixel
    // ratio is not a constant: it changes when the window moves between a
    // HiDPI and a standard monitor, and when the browser zooms. A renderer
    // holding the ratio it saw at startup draws at the wrong scale for the
    // buffer it is drawing into.
    this.renderer.setPixelRatio(pixelRatioFor(this.gfx, this.densityCap()));
    this.renderer.setSize(w, h, false);

    const aspect = w / h;

    // Absolute rather than proportional padding, so the substrate's corner
    // brackets and edge ticks stay inside frame at every board size. Depth is
    // foreshortened by the camera's lean, and the far row's orbs stand up
    // into the frame by their height times its sine.
    const cos = Math.cos(CAMERA_TILT);
    const sin = Math.sin(CAMERA_TILT);
    const framed = framedSize(this.turned ? swapDims(this.engine) : this.engine);
    const targetHalfW = framed.w / 2;
    const targetHalfH = framed.h / 2;
    let halfW: number;
    let halfH: number;
    if (targetHalfW / aspect > targetHalfH) {
      halfW = targetHalfW;
      halfH = halfW / aspect;
    } else {
      halfH = targetHalfH;
      halfW = halfH * aspect;
    }

    this.camera.left = -halfW;
    this.camera.right = halfW;
    this.camera.top = halfH;
    this.camera.bottom = -halfH;
    this.camera.near = 0.1;
    this.camera.far = 40;
    // Aimed a touch above the plate so the orbs standing on the far row are
    // centred along with the tiles, rather than the tiles alone.
    const lift = 0.16 * sin;
    if (this.turned) {
      this.camera.up.set(-1, 0, 0);
      this.camera.position.set(12 * sin, 12 * cos + lift, 0);
    } else {
      this.camera.up.set(0, 0, -1);
      this.camera.position.set(0, 12 * cos + lift, 12 * sin);
    }
    this.camera.lookAt(0, lift, 0);
    this.camera.zoom = 1;
    this.camera.updateProjectionMatrix();
    this.baseCameraPos.copy(this.camera.position);
  }

  /** Where a cell's orbs rest. Unlike cellPos, a fresh vector that does not
   *  move while the cluster is being animated. */
  private homeOf(r: number, c: number): Vector3 {
    return new Vector3((c - (this.engine.cols - 1) / 2) * CELL_SIZE, TILE_HEIGHT, (r - (this.engine.rows - 1) / 2) * CELL_SIZE);
  }

  private cellPos(r: number, c: number): Vector3 {
    return this.cells[r][c].orbGroup.position;
  }

  private getTileMaterial(playerId: number): MeshStandardMaterial {
    let mat = this.tileMatCache.get(playerId);
    if (!mat) {
      const theme = this.colorOf(playerId);
      // A held cell is tinted, not coloured in: the substrate stays graphite
      // and the emission colour lives in the particles, which is what keeps a
      // six-player board from turning into the rainbow the brief rules out.
      const blended = new Color(CELL_IDLE).lerp(new Color(theme.base), 0.13);
      mat = new MeshStandardMaterial({
        color: blended,
        emissive: theme.base,
        emissiveIntensity: 0.05,
        roughness: 0.86,
        metalness: 0.09,
      });
      this.tileMatCache.set(playerId, mat);
    }
    return mat;
  }

  private getRingMaterial(playerId: number): MeshBasicMaterial {
    let mat = this.ringMatCache.get(playerId);
    if (!mat) {
      mat = new MeshBasicMaterial({
        color: this.colorOf(playerId).base,
        transparent: true,
        opacity: 0.7,
        side: DoubleSide,
        // Transparent + DoubleSide makes Three draw back faces then front
        // faces, flagging the material for a program rebuild around each
        // pass, every frame. A flat ring has nothing to gain from it.
        forceSinglePass: true,
        depthWrite: false,
      });
      this.ringMatCache.set(playerId, mat);
    }
    return mat;
  }

  private getOrbMaterial(playerId: number): MeshStandardMaterial {
    let mat = this.orbMatCache.get(playerId);
    if (!mat) {
      const theme = this.colorOf(playerId);
      const common = {
        color: theme.base,
        map: orbSurfaceTexture(),
        emissive: theme.base,
        emissiveIntensity: 0.62,
        metalness: 0.1,
      };
      // Clearcoat is a second specular layer on every orb pixel — the single
      // most expensive thing in the scene's shaders, so Standard orb detail
      // goes without it.
      mat =
        this.gfx.orbDetail === 'standard'
          ? new MeshStandardMaterial({ ...common, roughness: 0.24 })
          : new MeshPhysicalMaterial({ ...common, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.12 });
      this.orbMatCache.set(playerId, mat);
    }
    return mat;
  }

  private isFrozenView(r: number, c: number) {
    return this.effectViews.has(`freeze:${r}:${c}`);
  }

  private getFrozenOrbMaterial(playerId: number): MeshStandardMaterial {
    let mat = this.frozenOrbMatCache.get(playerId);
    if (!mat) {
      const base = new Color(this.colorOf(playerId).base);
      mat = new MeshStandardMaterial({
        color: base.clone().lerp(new Color(0xd8f1ff), 0.38),
        map: frostTexture(),
        emissive: base.clone().lerp(new Color(0x3aa6e0), 0.45),
        emissiveIntensity: 0.22,
        roughness: 0.62,
        metalness: 0.05,
      });
      this.frozenOrbMatCache.set(playerId, mat);
    }
    return mat;
  }

  private drawCell(r: number, c: number) {
    const view = this.cells[r][c];
    const state = this.renderState[r][c];

    while (view.orbGroup.children.length) {
      const child = view.orbGroup.children[view.orbGroup.children.length - 1];
      view.orbGroup.remove(child);
      if (child instanceof Sprite) (child.material as SpriteMaterial).dispose();
      else if (child instanceof Mesh && child.userData.orbit) this.orbPool.push(child);
    }

    view.tile.material =
      state.owner !== null && this.cellColorOn
        ? this.getTileMaterial(state.owner)
        : this.materialForKind(this.engine.kindAt(r, c));
    // Fresh children means any in-flight explosion animation for this cell is
    // over — hand control of these orbs back to the idle orbit in tick().
    view.orbGroup.userData.exploding = false;

    const nearCritical =
      state.owner !== null && state.orbs > 0 && state.orbs >= this.engine.criticalMass(r, c) - 1;
    view.criticalRing.visible = nearCritical;
    if (nearCritical) view.criticalRing.material = this.getRingMaterial(state.owner!);
    if (state.owner !== null && state.orbs > 0) {
      view.haloMat.color.setHex(this.colorOf(state.owner).base);
      if (this.gfx.glow && this.cellColorOn) view.halo.visible = true;
    }

    if (state.owner === null || state.orbs <= 0) {
      // A cell that just emptied out (e.g. after exploding) may still have
      // leftover spin-up rotation/scale — clear it so a future orb here
      // doesn't inherit a stray twist.
      view.orbGroup.rotation.set(0, 0, 0);
      view.orbGroup.scale.set(1, 1, 1);
      return;
    }

    const positions = layoutFor(state.orbs);
    const frozen = this.isFrozenView(r, c);
    const orbMat = frozen ? this.getFrozenOrbMaterial(state.owner) : this.getOrbMaterial(state.owner);

    for (const [ox, oy] of positions) {
      const px = ox * CELL_SIZE * ORB_SPREAD;
      const pz = oy * CELL_SIZE * ORB_SPREAD;
      // Reused rather than built: a takeover or a long cascade rebuilds
      // hundreds of clusters a second.
      const sphere = this.orbPool.pop() ?? this.newOrbMesh(orbMat);
      sphere.geometry = this.orbGeo;
      sphere.material = orbMat;
      sphere.visible = true;
      sphere.scale.set(1, 1, 1);
      sphere.position.set(px, ORB_RADIUS, pz);
      sphere.castShadow = true;
      // Each orb revolves around the cluster's center on its OWN randomly
      // tilted plane, at its own speed and direction. Because the planes are
      // tilted (not flat in XZ), orbs rise and dip and cross over/under each
      // other — that vertical parallax is what actually reads as 3D depth
      // from a fixed top-down camera, where a flat spin looks like a 2D
      // turntable no matter how fast it goes.
      this.attachOrbitState(sphere, px, ORB_RADIUS, pz);
      view.orbGroup.add(sphere);
    }
  }

  /** An orb mesh whose rotation is only ever set as a quaternion (the tumble
   *  in updateOrbits). Three keeps an Euler copy in step with every quaternion
   *  change, which nothing reads for an orb and which cost more than the
   *  tumble itself across a full board, so that copy is switched off. */
  private newOrbMesh(mat: MeshStandardMaterial): Mesh {
    const m = new Mesh(this.orbGeo, mat);
    m.quaternion._onChange(() => {});
    return m;
  }

  /** Gives one orb (or its emoji sprite) a random 3D orbit around the cluster
   *  center, plus its own tumble axis so its surface visibly turns too. Pass
   *  `share` to make a sprite follow the same orbit as its sphere. */
  private attachOrbitState(obj: Object3D, px: number, py: number, pz: number, share?: OrbitState) {
    const rnd = () => Math.random() * 2 - 1;
    let orbit = share;
    if (!orbit) {
      // A pooled orb keeps its old state objects; they are re-rolled in place.
      const old = obj.userData.orbit as OrbitState | undefined;
      orbit = old ?? { axis: new Vector3(), speed: 0, angle: 0, spinAxis: new Vector3(), spinSpeed: 0, spinAngle: 0 };
      orbit.axis.set(rnd(), rnd(), rnd()).normalize();
      orbit.speed = (0.006 + Math.random() * 0.011) * (Math.random() < 0.5 ? -1 : 1);
      orbit.angle = Math.random() * Math.PI * 2;
      orbit.spinAxis.set(rnd(), rnd(), rnd()).normalize();
      orbit.spinSpeed = (0.005 + Math.random() * 0.012) * (Math.random() < 0.5 ? -1 : 1);
      orbit.spinAngle = Math.random() * Math.PI * 2;
    }
    obj.userData.orbit = orbit;
    const base = obj.userData.orbitBase as Vector3 | undefined;
    if (base && !share) base.set(px, py, pz);
    else obj.userData.orbitBase = new Vector3(px, py, pz);

    // The orbit is the offset from the cluster centre swung round a fixed
    // axis. By Rodrigues' formula that is p + a·cos(angle) + b·sin(angle),
    // with p, a and b fixed for the orb's life, so each frame costs one
    // sin/cos pair instead of building and applying a quaternion.
    const k = orbit.axis;
    const rx = px, ry = py - ORB_RADIUS, rz = pz;
    const d = k.x * rx + k.y * ry + k.z * rz;
    const path = (obj.userData.orbitPath as Float32Array | undefined) ?? new Float32Array(9);
    path[0] = k.x * d; path[1] = k.y * d; path[2] = k.z * d;
    path[3] = rx - path[0]; path[4] = ry - path[1]; path[5] = rz - path[2];
    path[6] = k.y * rz - k.z * ry; path[7] = k.z * rx - k.x * rz; path[8] = k.x * ry - k.y * rx;
    obj.userData.orbitPath = path;
  }

  /** Adopts the engine's current board wholesale.
   *
   *  Every other path into the renderer replays events from an empty board, so
   *  the animation and the engine stay in step. A client rejoining a match in
   *  progress has no events to replay — it is handed a finished position — and
   *  has to show it as it already stands. */
  syncToEngine() {
    for (let r = 0; r < this.engine.rows; r++) {
      for (let c = 0; c < this.engine.cols; c++) {
        const cell = this.engine.getCell(r, c);
        this.renderState[r][c] = { owner: cell.owner, orbs: cell.orbs };
        this.drawCell(r, c);
      }
    }
    this.syncEffects();
  }

  resetVisual() {
    this.endFinale();
    for (let r = 0; r < this.engine.rows; r++) {
      for (let c = 0; c < this.engine.cols; c++) {
        this.renderState[r][c] = { owner: null, orbs: 0 };
        const view = this.cells[r][c];
        this.drawCell(r, c);
        view.tile.scale.set(0.001, 0.001, 0.001);
      }
    }
    const tl = gsap.timeline();
    let i = 0;
    for (let r = 0; r < this.engine.rows; r++) {
      for (let c = 0; c < this.engine.cols; c++) {
        const view = this.cells[r][c];
        const s = view.restScale;
        tl.to(view.tile.scale, { x: s.x, y: s.y, z: s.z, duration: 0.32, ease: 'back.out(2.2)' }, i * 0.006);
        i++;
      }
    }
  }

  /** Which cell is under this pointer event, or null. */
  private cellAt(e: PointerEvent): { row: number; col: number } | null {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new Vector2(((e.clientX - rect.left) / rect.width) * 2 - 1, -(((e.clientY - rect.top) / rect.height) * 2 - 1));
    this.raycaster.setFromCamera(ndc, this.camera);
    const hits = this.raycaster.intersectObjects(this.tileMeshes, false);
    if (!hits.length) return null;
    return hits[0].object.userData as { row: number; col: number };
  }

  /**
   * Lifts the cell under the cursor.
   *
   * Mouse only: `pointerType` is checked because a touch device fires
   * pointermove on the way to a tap, which would leave a highlight sitting on
   * whatever was last touched with nothing hovering it.
   */
  private handlePointerMove(e: PointerEvent) {
    if (e.pointerType === 'touch') return;
    const cell = this.cellAt(e);
    this.setHover(cell && this.canHover(cell.row, cell.col) ? cell : null);
  }

  private setHover(next: { row: number; col: number } | null) {
    const same =
      (!next && !this.hovered) ||
      (next && this.hovered && next.row === this.hovered.row && next.col === this.hovered.col);
    if (same) return;

    if (this.hovered) {
      const prev = this.cells[this.hovered.row]?.[this.hovered.col];
      if (prev) gsap.to(prev.tile.position, { y: TILE_HEIGHT / 2, duration: 0.16, ease: 'power2.out' });
    }
    this.hovered = next;
    this.renderer.domElement.style.cursor = next ? 'pointer' : 'default';
    if (next) {
      const view = this.cells[next.row]?.[next.col];
      if (view) gsap.to(view.tile.position, { y: TILE_HEIGHT / 2 + 0.09, duration: 0.16, ease: 'power2.out' });
    }
  }

  private handlePointerDown(e: PointerEvent) {
    const cell = this.cellAt(e);
    if (!cell) return;
    const { row, col } = cell;
    const view = this.cells[row][col];
    gsap.to(view.tile.position, {
      y: TILE_HEIGHT / 2 - 0.03,
      duration: 0.06,
      onComplete: () => {
        gsap.to(view.tile.position, { y: TILE_HEIGHT / 2, duration: 0.14, ease: 'back.out(3)' });
      },
    });
    this.onCellTap(row, col);
  }

  private tick() {
    const dt = Math.min(this.clock.getDelta(), 0.05);
    this.nowMs = performance.now();
    this.t += dt * 60;
    this.fx.update(dt);
    for (const v of this.effectViews.values()) {
      const k = this.t * 0.08 + v.phase;
      if (v.kind === 'shield') {
        const field = v.group.getObjectByName('field') as Mesh | undefined;
        if (field) (field.material as ShaderMaterial).uniforms.uTime.value = this.nowMs / 1000 + v.phase;
        const ring = v.group.getObjectByName('ring');
        if (ring) ring.rotation.z += dt * 0.5;
        const rim = v.group.getObjectByName('rim') as Mesh | undefined;
        if (rim) {
          const pulse = (Math.sin(k * 1.6) + 1) / 2;
          (rim.material as MeshBasicMaterial).opacity = 0.25 + 0.45 * pulse;
          rim.scale.setScalar(1 + 0.06 * pulse);
        }
      } else {
        // The ice catches the light as it breathes.
        const ice = v.group.getObjectByName('ice') as Mesh | undefined;
        if (ice) (ice.material as MeshStandardMaterial).emissiveIntensity = 0.55 + 0.12 * Math.sin(k * 0.9);
      }
    }
    const boostDecay = Math.exp(-dt * 5.5);
    const glowOn = this.gfx.glow && this.cellColorOn;
    for (let r = 0; r < this.engine.rows; r++) {
      for (let c = 0; c < this.engine.cols; c++) {
        const state = this.renderState[r][c];
        const view = this.cells[r][c];
        const owned = state.owner !== null && state.orbs > 0;
        // Halo: a resting glow that grows with how full the cell is, plus any
        // capture flare still decaying. An empty cell keeps only the flare.
        view.haloBoost = glowOn ? view.haloBoost * boostDecay : 0;
        if (view.haloBoost < 0.01) view.haloBoost = 0;
        if (!owned && view.haloBoost === 0) {
          if (view.halo.visible) view.halo.visible = false;
          continue;
        }
        const massHere = this.engine.criticalMass(r, c);
        const fill = owned ? Math.min(1, state.orbs / Math.max(1, massHere)) : 0;
        const hot = owned && state.orbs >= massHere - 1;
        const pulse = hot ? 0.5 + 0.5 * Math.sin(this.t * 0.22 + r * 1.7 + c) : 0;
        if (glowOn) {
          view.halo.visible = true;
          view.haloMat.opacity = Math.min(1, 0.16 + fill * 0.34 + pulse * 0.28 + view.haloBoost);
          const hs = 0.85 + fill * 0.25 + pulse * 0.1 + view.haloBoost * 0.3;
          view.halo.scale.set(hs, hs, 1);
        } else if (view.halo.visible) {
          view.halo.visible = false;
        }
        if (!owned) continue;
        const mass = this.engine.criticalMass(r, c);
        const seed = r * 7.3 + c * 13.1;
        // A cell one orb short of blowing is visibly agitated: its orbs whip
        // around much faster, so you can read "this one is about to go" at a
        // glance without having to count orbs.
        const nearCritical = state.orbs >= mass - 1;

        // Note: no group-level rotation here on purpose. Rotating the whole
        // orbGroup would swing every orb in a cell together at one shared
        // rate — the rigid "spinning as one piece" look. Instead each orb
        // below drives its own orbit around the cluster center.
        // A drop, squash or landing pop owns the cluster's position and scale
        // until it finishes; the idle motion below must not overwrite it each
        // frame, or every one of those animations is flattened to nothing.
        const animating = this.nowMs < (view.orbGroup.userData.animUntil ?? 0);
        // Frozen: the orbs stop dead where the ice caught them. No orbit, no
        // bob, no "about to blow" shiver.
        if (this.isFrozenView(r, c)) {
          if (!animating) {
            view.orbGroup.position.y = TILE_HEIGHT;
            view.orbGroup.scale.set(1, 1, 1);
            view.orbGroup.userData.pulsing = false;
          }
          continue;
        }
        const bob = Math.sin(this.t * 0.05 + seed) * 0.007;
        if (!animating) view.orbGroup.position.y = TILE_HEIGHT + bob;

        // While a cell is mid-explosion its orbs are driven by GSAP tweens;
        // don't fight them for control of position/rotation.
        if (!view.orbGroup.userData.exploding) {
          this.updateOrbits(view.orbGroup, dt * 60, (nearCritical ? 3.6 : 1) * (1 + this.heat * 3), (nearCritical ? 0.022 : 0) + this.heat * 0.035);
        }

        if (animating) {
          // leave scale to the tween
        } else if (nearCritical) {
          const speed = 0.25;
          const amount = 0.04;
          const pulse = 1 + Math.sin(this.t * speed + seed) * amount;
          view.orbGroup.scale.set(pulse, pulse, pulse);
          // The ring expands on the same phase as the cluster but with a much
          // bigger swing, so "about to go" is readable from the tile alone —
          // you don't have to count particles or judge orbit speed.
          const ring = 0.9 + (Math.sin(this.t * speed + seed) * 0.5 + 0.5) * 0.16;
          view.criticalRing.scale.set(ring, ring, 1);
        } else if (view.orbGroup.userData.pulsing) {
          view.orbGroup.scale.set(1, 1, 1);
        }
        view.orbGroup.userData.pulsing = nearCritical && !animating;
      }
    }
  }

  /**
   * Remembers a tween (or every tween in a timeline) on a cell's orb cluster,
   * so stopTweens can stop it. gsap.killTweensOf does the same job by
   * searching every running tween, and a big chain reaction calls it hundreds
   * of times a beat with hundreds of tweens running.
   */
  private track<T extends gsap.core.Animation>(view: CellView, anim: T): T {
    if (view.tweens.length > 8) view.tweens = view.tweens.filter((t) => t.progress() < 1);
    if (anim instanceof gsap.core.Timeline) {
      for (const t of anim.getChildren(true, true, false)) view.tweens.push(t as gsap.core.Tween);
    } else {
      view.tweens.push(anim as unknown as gsap.core.Tween);
    }
    return anim;
  }

  /** Stops a cell's cluster tweens that animate any of `targets`. */
  private stopTweens(view: CellView, ...targets: object[]) {
    view.tweens = view.tweens.filter((t) => {
      if (!targets.includes(t.targets()[0] as object)) return true;
      t.kill();
      return false;
    });
  }

  /** Marks a cell's cluster as tween-driven for the next `ms`. */
  private holdForAnimation(view: CellView, ms: number) {
    view.orbGroup.userData.animUntil = performance.now() + ms;
  }

  /** Advances every orb in a cell along its own tilted 3D orbit around the
   *  cluster center, and tumbles each orb's surface on its own axis. Multiple
   *  orbs in one cell therefore never move as a rigid unit — they sweep past
   *  each other on crossing planes, which is what gives the group real
   *  volume when viewed straight down. */
  private updateOrbits(group: Group, step: number, speedMul: number, jitter = 0) {
    const cy = ORB_RADIUS;
    for (const child of group.children) {
      const orbit = child.userData.orbit as OrbitState | undefined;
      const path = child.userData.orbitPath as Float32Array | undefined;
      if (!orbit || !path) continue;
      orbit.angle += orbit.speed * speedMul * step;
      orbit.spinAngle += orbit.spinSpeed * speedMul * step;

      // Damp the vertical swing so an orb never dips through the tile it sits
      // on, while still keeping obvious rise/fall parallax. A lone orb has a
      // zero path and so sits on its base (the centre) every frame: re-based,
      // never accumulated, so the tremble below can't walk it off its cell.
      const co = Math.cos(orbit.angle), si = Math.sin(orbit.angle);
      let x = path[0] + path[3] * co + path[6] * si;
      let y = cy + (path[1] + path[4] * co + path[7] * si) * 0.7;
      let z = path[2] + path[5] * co + path[8] * si;
      // A cell on the brink trembles. Re-based from the orbit every frame,
      // so the jitter never accumulates into drift.
      if (jitter > 0) {
        x += (Math.random() - 0.5) * jitter;
        y += (Math.random() - 0.5) * jitter * 0.6;
        z += (Math.random() - 0.5) * jitter;
      }
      child.position.set(x, y, z);

      const h = orbit.spinAngle * 0.5, sh = Math.sin(h), a = orbit.spinAxis;
      child.quaternion.set(a.x * sh, a.y * sh, a.z * sh, Math.cos(h));
    }
  }

  /** Sums orbs currently shown on the board for one player — reflects the
   *  live animation state, not the (already-final) engine state, so callers
   *  can tell exactly when a player's last orb visually disappears mid-cascade. */
  getPlayerOrbCount(playerId: number): number {
    let total = 0;
    for (let r = 0; r < this.engine.rows; r++) {
      for (let c = 0; c < this.engine.cols; c++) {
        const cell = this.renderState[r][c];
        if (cell.owner === playerId) total += cell.orbs;
      }
    }
    return total;
  }

  async playEvents(
    events: MoveEvent[],
    onEventStart?: (ev: MoveEvent) => void,
    onWaveSettled?: (wave: number, cellsExploded: number, captured: number) => void,
    onBlast?: (wave: number, cellsExploded: number) => void
  ): Promise<void> {
    await this.playEventsInner(events, onEventStart, onWaveSettled, onBlast);
  }

  private async playEventsInner(
    events: MoveEvent[],
    onEventStart?: (ev: MoveEvent) => void,
    onWaveSettled?: (wave: number, cellsExploded: number, captured: number) => void,
    onBlast?: (wave: number, cellsExploded: number) => void
  ): Promise<void> {
    // `onWaveSettled` fires right after each wave's ownership and orb counts
    // are applied, with the 1-based depth reached so far — a caller can drive
    // a live chain counter from it, and spot the exact moment an opponent's
    // last orb disappears without waiting for the rest of the cascade.
    // `onBlast` fires at the instant a wave detonates, which is where the boom
    // and the haptic belong.
    let i = 0;
    while (i < events.length) {
      const ev = events[i];
      if (ev.type === 'place') {
        onEventStart?.(ev);
        if (events[i + 1]?.type === 'explode') {
          // The orb that sets a cell off never lands: the tap is the blast.
          // Dropping it in first made every burst wait out the landing.
          this.renderState[ev.row][ev.col] = { owner: ev.player, orbs: ev.orbs };
          this.drawCell(ev.row, ev.col);
          this.markLastMove(ev.row, ev.col, this.colorOf(ev.player).base);
        } else {
          await this.animatePlace(ev.row, ev.col, ev.player, ev.orbs);
        }
        i++;
      } else if (ev.type === 'explode') {
        const wave = ev.wave;
        const batch: Extract<MoveEvent, { type: 'explode' }>[] = [];
        while (i < events.length && events[i].type === 'explode' && (events[i] as any).wave === wave) {
          batch.push(events[i] as any);
          i++;
        }
        onEventStart?.(batch[0]);
        const captured = await this.animateExplodeWave(batch, waveSpeed(wave), () => onBlast?.(wave, batch.length));
        onWaveSettled?.(wave + 1, batch.length, captured);
      } else if (ev.type === 'usePower' || ev.type === 'surge' || ev.type === 'steal' || ev.type === 'blackhole' || ev.type === 'effect') {
        onEventStart?.(ev);
        await this.animatePower(ev);
        i++;
      } else {
        onEventStart?.(ev);
        i++;
      }
    }
    // Freezes and shields that ran out, or that a steal or a black hole wiped.
    this.syncEffects();
  }

  // ---------- powers ----------
  private powerColor(power: PowerKey): number {
    return new Color(POWERS[power].color).getHex();
  }

  private pause(sec: number): Promise<void> {
    return new Promise<void>((resolve) => gsap.delayedCall(sec, resolve));
  }

  /**
   * Adds one effect's own meshes to the board and returns the function that
   * fades and frees them. Only for geometry and materials made for that one
   * effect: everything under the objects is disposed afterwards.
   */
  private scratchFx(...objs: Object3D[]): (dur?: number) => void {
    this.fxGroup.add(...objs);
    let done = false;
    return (dur = 0.3) => {
      if (done) return;
      done = true;
      const mats = new Set<{ opacity: number; dispose(): void }>();
      const geos = new Set<BufferGeometry>();
      for (const o of objs)
        o.traverse((n) => {
          const m = (n as Mesh).material as unknown;
          if (m) (Array.isArray(m) ? m : [m]).forEach((x) => mats.add(x as { opacity: number; dispose(): void }));
          const g = (n as Mesh).geometry;
          if (g) geos.add(g);
        });
      gsap.to([...mats], {
        opacity: 0,
        duration: dur,
        onComplete: () => {
          this.fxGroup.remove(...objs);
          mats.forEach((m) => m.dispose());
          geos.forEach((g) => g.dispose());
        },
      });
    };
  }

  /** A jagged strike of light from one point to another: three strands, the
   *  first white-hot, the others in the power's colour. */
  private bolt(from: Vector3, to: Vector3, color: number, jitter = 0.16, segs = 10): Group {
    const g = new Group();
    for (let k = 0; k < 3; k++) {
      const pts: number[] = [];
      for (let i = 0; i <= segs; i++) {
        const q = from.clone().lerp(to, i / segs);
        if (i > 0 && i < segs) {
          q.x += (Math.random() - 0.5) * jitter * 2;
          q.z += (Math.random() - 0.5) * jitter * 2;
          q.y += (Math.random() - 0.5) * jitter;
        }
        pts.push(q.x + k * 0.012, q.y, q.z);
      }
      const geo = new BufferGeometry();
      geo.setAttribute('position', new Float32BufferAttribute(pts, 3));
      const mat = new LineBasicMaterial({ color: k === 0 ? 0xffffff : color, transparent: true, opacity: 1, depthWrite: false, blending: AdditiveBlending });
      const line = new Line(geo, mat);
      line.renderOrder = 11;
      g.add(line);
    }
    return g;
  }

  /** A flat additive mesh lying on the board. */
  private floorMesh(geo: BufferGeometry, color: number, opacity = 1): Mesh {
    const mat = new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: DoubleSide, forceSinglePass: true, blending: AdditiveBlending });
    const m = new Mesh(geo, mat);
    m.rotation.x = -Math.PI / 2;
    m.renderOrder = 8;
    return m;
  }

  /** Where the last aimed power landed, for the event that follows it. */
  private lastPowerAt: Vector3 | null = null;

  private async animatePower(ev: Extract<MoveEvent, { type: 'usePower' | 'surge' | 'steal' | 'blackhole' | 'effect' }>) {
    switch (ev.type) {
      case 'usePower': {
        if (ev.row === undefined || ev.col === undefined) {
          await this.animateTimeWarp();
          return;
        }
        const at = this.homeOf(ev.row, ev.col);
        this.lastPowerAt = at;
        if (ev.power === 'bomb') {
          await this.animateBomb(ev.row, ev.col);
          // The cell fills to bursting, and the blast that follows takes it.
          const state = this.renderState[ev.row][ev.col];
          state.orbs = Math.max(state.orbs, this.engine.criticalMass(ev.row, ev.col));
          this.drawCell(ev.row, ev.col);
          const view = this.cells[ev.row][ev.col];
          view.haloBoost = 1;
          this.holdForAnimation(view, 260);
          this.track(view, gsap.fromTo(view.orbGroup.scale, { x: 0.6, y: 0.6, z: 0.6 }, { x: 1.25, y: 1.25, z: 1.25, duration: 0.2, ease: 'back.out(3)' }));
          await this.pause(0.18);
        } else if (ev.power === 'surge') {
          await this.strikeSurge(at);
        } else if (ev.power === 'blackhole') {
          // The pull starts before the hole opens.
          this.fx.implode(at.clone().setY(at.y + 0.1), this.powerColor('blackhole'), 40, CELL_SIZE * 2.4, 0.6);
          await this.pause(0.2);
        } else if (ev.power === 'steal') {
          await this.chargeIn(at, this.powerColor('steal'));
        }
        // Freeze and Shield play out in full on their effect event.
        return;
      }
      case 'surge': {
        const color = this.powerColor('surge');
        const centre = (this.lastPowerAt ?? this.homeOf(ev.cells[0]?.row ?? 0, ev.cells[0]?.col ?? 0)).clone().setY(TILE_HEIGHT + 0.35);
        ev.cells.forEach((cell, k) => {
          gsap.delayedCall(k * 0.06, () => {
            const home = this.homeOf(cell.row, cell.col);
            // An arc from the strike to each of your cells, then the cell pumps.
            const arc = this.bolt(centre, home.clone().setY(TILE_HEIGHT + 0.3), color, 0.08, 6);
            const release = this.scratchFx(arc);
            gsap.delayedCall(0.1, () => release(0.18));
            this.renderState[cell.row][cell.col] = { owner: ev.player, orbs: cell.orbs };
            this.drawCell(cell.row, cell.col);
            const view = this.cells[cell.row][cell.col];
            view.haloBoost = 1;
            this.holdForAnimation(view, 560);
            view.orbGroup.scale.set(0.5, 1.7, 0.5);
            this.track(view, gsap.to(view.orbGroup.scale, { x: 1, y: 1, z: 1, duration: 0.55, ease: 'elastic.out(1.2, 0.4)' }));
            this.fx.ring(home, color, CELL_SIZE * 0.75, 0.42);
            this.fx.rise(home.clone().setY(home.y + 0.05), color, 10, 0.3, 2.2);
            this.fx.burst(home.clone().setY(home.y + ORB_RADIUS), color, 8, 0.7);
          });
        });
        await this.pause(0.18 + ev.cells.length * 0.06 + 0.3);
        return;
      }
      case 'steal': {
        await this.animateSteal(ev.row, ev.col, ev.from, ev.player);
        return;
      }
      case 'blackhole': {
        await this.animateBlackHole(ev.cells);
        return;
      }
      case 'effect': {
        if (ev.effect.kind === 'freeze') await this.animateFreeze(ev.effect);
        else await this.animateShield(ev.effect);
        return;
      }
    }
  }

  /** Bomb: dropped from above with its fuse lit, lands, swells, and blows. */
  private async animateBomb(row: number, col: number) {
    const color = this.powerColor('bomb');
    const home = this.homeOf(row, col);
    const bomb = new Group();
    const shellMat = new MeshStandardMaterial({ color: 0x1b1f25, roughness: 0.32, metalness: 0.65, emissive: new Color(color), emissiveIntensity: 0, transparent: true, opacity: 1 });
    const shell = new Mesh(new SphereGeometry(0.21, 22, 16), shellMat);
    const capMat = new MeshStandardMaterial({ color: 0x6a7380, roughness: 0.4, metalness: 0.85, transparent: true, opacity: 1 });
    const cap = new Mesh(new CylinderGeometry(0.075, 0.08, 0.08, 14), capMat);
    cap.position.y = 0.21;
    const fuseMat = new MeshBasicMaterial({ color: 0xd8b37a, transparent: true, opacity: 1 });
    const fuse = new Mesh(new CylinderGeometry(0.016, 0.016, 0.14, 6), fuseMat);
    fuse.position.set(0.035, 0.3, 0);
    fuse.rotation.z = -0.5;
    bomb.add(shell, cap, fuse);
    const restY = home.y + 0.22;
    bomb.position.set(home.x, restY + 3.4, home.z);
    bomb.rotation.set(0.3, 0, 0.2);
    const release = this.scratchFx(bomb);
    const spark = () => this.fx.trail(new Vector3(bomb.position.x + 0.08 * bomb.scale.x, bomb.position.y + 0.37 * bomb.scale.y, bomb.position.z), Math.random() < 0.5 ? 0xffd27a : color, 0.13);
    // A shadow that tightens as it falls, so the drop reads from straight above.
    const shadow = this.floorMesh(new CircleGeometry(0.3, 28), color, 0);
    shadow.position.set(home.x, TILE_HEIGHT + 0.015, home.z);
    const releaseShadow = this.scratchFx(shadow);
    gsap.fromTo(shadow.scale, { x: 2.4, y: 2.4 }, { x: 1, y: 1, duration: 0.42, ease: 'power2.in' });
    gsap.to(shadow.material as MeshBasicMaterial, { opacity: 0.45, duration: 0.42 });

    await new Promise<void>((resolve) => {
      gsap.timeline({ onComplete: resolve })
        .to(bomb.position, { y: restY, duration: 0.42, ease: 'power2.in', onUpdate: spark })
        .to(bomb.rotation, { x: 0, z: 0, y: Math.PI * 1.5, duration: 0.42, ease: 'power1.in' }, 0);
    });
    // Landing.
    this.fx.ring(home, color, CELL_SIZE * 0.8, 0.35);
    this.fx.burst(home.clone().setY(home.y + 0.05), 0x8a929e, 8, 0.45);
    punchCamera(this.camera, 0.025);
    gsap.fromTo(bomb.scale, { x: 1.3, y: 0.7, z: 1.3 }, { x: 1, y: 1, z: 1, duration: 0.3, ease: 'elastic.out(1.1, 0.4)' });
    await this.pause(0.12);
    // The fuse burns down; the shell glows and swells.
    await new Promise<void>((resolve) => {
      gsap.timeline({ onComplete: resolve })
        .to(shellMat, { emissiveIntensity: 1.8, duration: 0.42, ease: 'power2.in', onUpdate: () => { spark(); spark(); } })
        .to(bomb.scale, { x: 1.4, y: 1.4, z: 1.4, duration: 0.42, ease: 'power3.in' }, 0)
        .to(fuse.scale, { y: 0.15, duration: 0.42, ease: 'none' }, 0);
    });
    // Boom.
    bomb.visible = false;
    release(0.01);
    releaseShadow(0.15);
    const at = home.clone().setY(home.y + 0.3);
    this.fx.flash(at, color, 3.4);
    this.fx.flash(at, 0xffd27a, 2);
    this.fx.burst(at, color, 36, 1.5);
    this.fx.burst(at, 0xffd27a, 14, 1.1);
    this.fx.ring(home, 0xffffff, CELL_SIZE * 1.1, 0.35);
    this.fx.ring(home, color, CELL_SIZE * 2, 0.6);
    shakeCamera(this.camera, this.baseCameraPos, 0.16);
  }

  /** Surge: a bolt out of the sky onto the centre of the area. */
  private async strikeSurge(at: Vector3) {
    const color = this.powerColor('surge');
    const top = at.clone().setY(at.y + 5);
    const ground = at.clone().setY(at.y + 0.1);
    for (let flick = 0; flick < 3; flick++) {
      const strike = this.bolt(top, ground, color, 0.32, 14);
      const release = this.scratchFx(strike);
      if (flick === 0) {
        this.fx.flash(ground, color, 2.8);
        this.fx.ring(at, color, CELL_SIZE * 1.6, 0.5);
        this.fx.burst(ground, color, 20, 1.1);
        punchCamera(this.camera, 0.035);
      }
      await this.pause(0.06);
      release(0.08);
      await this.pause(0.03);
    }
    this.fx.ring(at, 0xffffff, CELL_SIZE * 1.1, 0.35);
  }

  /** Steal: a vortex lifts the cell's orbs, they turn your colour at the top,
   *  and drop back down yours. */
  private async animateSteal(row: number, col: number, from: number, to: number) {
    const color = this.powerColor('steal');
    const view = this.cells[row][col];
    const home = this.homeOf(row, col);
    const fromColor = this.colorOf(from).base;
    const toColor = this.colorOf(to).base;

    // The vortex: three arcs wound the same way, spinning over the cell.
    const vortex = new Group();
    for (let k = 0; k < 3; k++) {
      const arc = this.floorMesh(new RingGeometry(CELL_SIZE * 0.36, CELL_SIZE * 0.44, 32, 1, 0, Math.PI * 0.8), color, 0);
      arc.rotation.set(-Math.PI / 2, 0, (k * Math.PI * 2) / 3);
      vortex.add(arc);
    }
    vortex.position.set(home.x, TILE_HEIGHT + 0.03, home.z);
    // A column of light the orbs are lifted up.
    const beamMat = new MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending });
    const beam = new Mesh(new CylinderGeometry(0.3, 0.38, 1.6, 24, 1, true), beamMat);
    beam.position.set(home.x, TILE_HEIGHT + 0.8, home.z);
    beam.renderOrder = 7;
    const release = this.scratchFx(vortex, beam);
    vortex.children.forEach((m) => gsap.to((m as Mesh).material as MeshBasicMaterial, { opacity: 0.95, duration: 0.2 }));
    gsap.to(beamMat, { opacity: 0.22, duration: 0.25 });
    gsap.to(vortex.rotation, { y: Math.PI * 5, duration: 1.2, ease: 'power1.inOut' });
    gsap.fromTo(vortex.scale, { x: 1.8, y: 1.8, z: 1.8 }, { x: 1, y: 1, z: 1, duration: 0.35, ease: 'back.out(1.6)' });
    this.fx.implode(home.clone().setY(home.y + 0.2), color, 20, 1, 0.38);

    const lifted = home.y + 0.78;
    this.holdForAnimation(view, 1300);
    this.track(view, gsap.to(view.orbGroup.position, { y: lifted, duration: 0.36, ease: 'power2.out' }));
    this.track(view, gsap.to(view.orbGroup.rotation, { y: view.orbGroup.rotation.y + Math.PI * 4, duration: 0.9, ease: 'power1.inOut' }));
    await this.pause(0.38);

    // At the top the old colour is shaken off and yours takes over.
    const top = home.clone().setY(lifted + ORB_RADIUS);
    this.fx.burst(top, fromColor, 18, 0.85);
    const state = this.renderState[row][col];
    const engineCell = this.engine.getCell(row, col);
    state.owner = to;
    if (engineCell.owner === to) state.orbs = engineCell.orbs;
    this.drawCell(row, col);
    view.orbGroup.position.y = lifted;
    view.haloBoost = 1;
    this.fx.flash(top, toColor, 1.8);
    this.fx.flash(top, color, 1.2);
    await this.pause(0.16);

    // Back down, yours.
    this.track(view, gsap.to(view.orbGroup.position, { y: home.y, duration: 0.42, ease: 'bounce.out' }));
    gsap.to(beam.scale, { x: 0.2, z: 0.2, duration: 0.35, ease: 'power2.in' });
    await this.pause(0.2);
    this.fx.ring(home, toColor, CELL_SIZE * 0.9, 0.45);
    this.fx.ring(home, color, CELL_SIZE * 1.3, 0.55);
    this.fx.burst(home.clone().setY(home.y + ORB_RADIUS), toColor, 14, 0.8);
    punchCamera(this.camera, 0.02);
    release(0.3);
    await this.pause(0.24);
  }

  /** Freeze: frost runs out across the tile, ice shards spike up, snow falls,
   *  and the cell locks in a block of ice. */
  private async animateFreeze(e: CellEffect) {
    const color = this.powerColor('freeze');
    const home = this.homeOf(e.row, e.col);
    this.fx.ring(home, 0xffffff, CELL_SIZE * 1.4, 0.6);
    this.fx.ring(home, color, CELL_SIZE * 0.9, 0.5);
    this.fx.flash(home.clone().setY(home.y + 0.3), color, 2);
    this.fx.snow(home, color, 24, 0.7, 1.5);

    const shards = new Group();
    const n = 8;
    for (let k = 0; k < n; k++) {
      const mat = new MeshBasicMaterial({ color: k % 2 ? 0xd9fbff : color, transparent: true, opacity: 0.85, depthWrite: false });
      const len = 0.32 + Math.random() * 0.22;
      const geo = new ConeGeometry(0.055, len, 5);
      geo.translate(0, len / 2, 0);
      const shard = new Mesh(geo, mat);
      const a = (k / n) * Math.PI * 2;
      shard.position.set(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3);
      // Leaning outwards, like frost crystals.
      shard.rotation.set(Math.sin(a) * 0.55, 0, -Math.cos(a) * 0.55);
      shard.scale.set(1, 0.01, 1);
      shard.renderOrder = 10;
      shards.add(shard);
      gsap.to(shard.scale, { y: 1, duration: 0.3, delay: k * 0.025, ease: 'back.out(2.4)' });
    }
    shards.position.set(home.x, TILE_HEIGHT, home.z);
    const release = this.scratchFx(shards);
    await this.pause(0.34);
    this.syncEffects(e);
    this.fx.burst(home.clone().setY(home.y + 0.4), 0xd9fbff, 16, 0.6);
    punchCamera(this.camera, 0.02);
    gsap.to(shards.scale, { x: 0.6, y: 0.4, z: 0.6, duration: 0.4, ease: 'power2.in' });
    release(0.4);
    await this.pause(0.4);
  }

  /** Shield: hex rings sweep up off the tile and the dome closes over it. */
  private async animateShield(e: CellEffect) {
    const color = this.powerColor('shield');
    const home = this.homeOf(e.row, e.col);
    const rings = new Group();
    for (let k = 0; k < 3; k++) {
      const hex = this.floorMesh(new RingGeometry(CELL_SIZE * 0.38, CELL_SIZE * 0.46, 6), color, 0);
      hex.rotation.z = Math.PI / 6;
      rings.add(hex);
      gsap.timeline({ delay: k * 0.12 })
        .to(hex.material as MeshBasicMaterial, { opacity: 0.95, duration: 0.08 })
        .fromTo(hex.position, { y: 0 }, { y: 0.62, duration: 0.5, ease: 'power2.out' }, 0)
        .fromTo(hex.scale, { x: 1.35, y: 1.35, z: 1 }, { x: 0.85, y: 0.85, z: 1, duration: 0.5, ease: 'power2.out' }, 0)
        .to(hex.material as MeshBasicMaterial, { opacity: 0, duration: 0.25 }, 0.3);
    }
    rings.position.set(home.x, TILE_HEIGHT + 0.02, home.z);
    const release = this.scratchFx(rings);
    this.fx.rise(home.clone().setY(home.y + 0.02), color, 18, 0.36, 2);
    this.fx.flash(home.clone().setY(home.y + 0.3), color, 1.6);
    await this.pause(0.18);
    this.syncEffects(e);
    await this.pause(0.3);
    // The field settles with a ripple.
    this.fx.ring(home, color, CELL_SIZE * 0.95, 0.45);
    this.fx.ring(home, 0xffffff, CELL_SIZE * 0.6, 0.35);
    await this.pause(0.12);
    release(0.2);
    this.fx.ring(home, color, CELL_SIZE * 1.25, 0.5);
    await this.pause(0.2);
  }

  /** Time Warp: a clock face opens over the board, its hands spin backwards,
   *  and it shatters. The skipped player's turn is the one it took. */
  private async animateTimeWarp() {
    const color = this.powerColor('timewarp');
    const centre = new Vector3(0, TILE_HEIGHT + 0.06, 0);
    const R = Math.max(1.2, Math.min(this.engine.rows, this.engine.cols) * 0.36) * CELL_SIZE;
    const face = new Group();
    const add = (geo: BufferGeometry, c: number, o: number) => {
      const m = new Mesh(geo, new MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false, side: DoubleSide, forceSinglePass: true, blending: AdditiveBlending }));
      m.renderOrder = 9;
      face.add(m);
      return m;
    };
    add(new CircleGeometry(R * 0.94, 64), color, 0.1);
    add(new RingGeometry(R * 0.94, R, 72), color, 0.95);
    add(new RingGeometry(R * 0.74, R * 0.76, 72), color, 0.35);
    for (let k = 0; k < 12; k++) {
      const big = k % 3 === 0;
      const geo = new PlaneGeometry(big ? 0.07 : 0.04, R * (big ? 0.16 : 0.1));
      geo.translate(0, R * (big ? 0.82 : 0.85), 0);
      const tick = add(geo, big ? 0xffffff : color, 0.9);
      tick.rotation.z = (k / 12) * Math.PI * 2;
    }
    const hourGeo = new PlaneGeometry(0.09, R * 0.5);
    hourGeo.translate(0, R * 0.25, 0);
    const minuteGeo = new PlaneGeometry(0.06, R * 0.72);
    minuteGeo.translate(0, R * 0.36, 0);
    const hour = add(hourGeo, 0xffffff, 0.95);
    const minute = add(minuteGeo, color, 1);
    add(new CircleGeometry(0.08, 20), 0xffffff, 1);
    face.rotation.x = -Math.PI / 2;
    face.position.copy(centre);
    face.scale.setScalar(0.01);
    const release = this.scratchFx(face);

    gsap.to(face.scale, { x: 1, y: 1, z: 1, duration: 0.32, ease: 'back.out(1.8)' });
    this.fx.flash(centre.clone().setY(1), color, 3);
    this.fx.ring(centre, color, R * 1.2, 0.5);
    // Backwards: minute hand four turns, hour hand one, speeding up.
    gsap.to(minute.rotation, { z: Math.PI * 8, duration: 1, ease: 'power2.in' });
    gsap.to(hour.rotation, { z: Math.PI * 2, duration: 1, ease: 'power2.in' });
    gsap.to(face.rotation, { z: Math.PI * 0.5, duration: 1.1, ease: 'power1.in' });
    this.fx.implode(centre.clone().setY(centre.y + 0.1), color, 36, R * 1.15, 0.9);
    await this.pause(1);

    // Shatter.
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2;
      this.fx.burst(new Vector3(Math.sin(a) * R * 0.9, centre.y + 0.1, Math.cos(a) * R * 0.9), k % 3 === 0 ? 0xffffff : color, 6, 0.9);
    }
    this.fx.flash(centre.clone().setY(0.8), color, 4);
    this.fx.ring(centre, color, R * 1.7, 0.6);
    this.fx.ring(centre, 0xffffff, R * 1.1, 0.4);
    shakeCamera(this.camera, this.baseCameraPos, 0.1);
    gsap.to(face.scale, { x: 1.35, y: 1.35, z: 1.35, duration: 0.3, ease: 'power2.out' });
    release(0.3);
    await this.pause(0.3);
  }

  /** A ring of the power's colour collapsing onto a cell, and a strike of light. */
  private async chargeIn(p: Vector3, color: number) {
    const mat = new MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, forceSinglePass: true, blending: AdditiveBlending });
    const ring = new Mesh(this.markGeo, mat);
    ring.rotation.set(-Math.PI / 2, 0, Math.PI / 4);
    ring.position.set(p.x, TILE_HEIGHT + 0.02, p.z);
    ring.scale.set(3.2, 3.2, 1);
    ring.renderOrder = 6;
    this.fxGroup.add(ring);
    const beamMat = new MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending });
    const beam = new Mesh(this.markFillGeo, beamMat);
    beam.position.set(p.x, TILE_HEIGHT + 0.03, p.z);
    beam.rotation.x = -Math.PI / 2;
    beam.renderOrder = 6;
    this.fxGroup.add(beam);
    await new Promise<void>((resolve) => {
      gsap.timeline({ onComplete: resolve })
        .to(mat, { opacity: 1, duration: 0.12 })
        .to(ring.scale, { x: 0.9, y: 0.9, duration: 0.32, ease: 'power3.in' }, 0)
        .to(beamMat, { opacity: 0.85, duration: 0.3, ease: 'power2.in' }, 0)
        .add(() => {
          this.fx.flash(p.clone().setY(p.y + 0.4), color, 1.8);
          this.fx.burst(p.clone().setY(p.y + 0.2), color, 16, 0.9);
          punchCamera(this.camera, 0.025);
        });
    });
    gsap.to([mat, beamMat], {
      opacity: 0,
      duration: 0.3,
      onComplete: () => {
        this.fxGroup.remove(ring, beam);
        mat.dispose();
        beamMat.dispose();
      },
    });
  }

  /**
   * Black hole: a real-looking one, facing the camera. A black event horizon,
   * an accretion disk of hot gas spinning round it (white at the inner edge,
   * cooling to orange and red, brighter on the side coming towards you), and
   * the disk's far side bent up over and under the horizon by its gravity,
   * with a thin photon ring. Orbs spiral in and are gone, and it collapses
   * with a shockwave.
   */
  private async animateBlackHole(cells: { row: number; col: number }[]) {
    const color = this.powerColor('blackhole');
    const sum = cells.reduce((a, c) => a.add(this.homeOf(c.row, c.col)), new Vector3());
    const centre = sum.multiplyScalar(1 / Math.max(1, cells.length));
    const H = CELL_SIZE * 0.38; // horizon radius
    const at = centre.clone().setY(TILE_HEIGHT + 0.55);

    // Space darkened round the hole.
    const shadeMat = new MeshBasicMaterial({ map: haloTexture(), color: 0x000000, transparent: true, opacity: 0, depthWrite: false });
    const shade = new Mesh(this.markFillGeo, shadeMat);
    shade.rotation.x = -Math.PI / 2;
    shade.position.set(centre.x, TILE_HEIGHT + 0.03, centre.z);
    shade.scale.set(4.4, 4.4, 1);
    shade.renderOrder = 6;

    const hole = new Group();
    hole.position.copy(at);
    hole.quaternion.copy(this.camera.quaternion);
    const circle = new CircleGeometry(CELL_SIZE * 1.75, 128);
    const lensMat = diskMaterial(1, 0, H * 1.0, H * 2.4);
    const farMat = diskMaterial(0, 1, H * 1.3, CELL_SIZE * 1.75);
    const nearMat = diskMaterial(0, -1, H * 1.3, CELL_SIZE * 1.75);
    const horizonMat = new MeshBasicMaterial({ color: 0x000000, transparent: true, opacity: 0, depthWrite: false, depthTest: false });
    const lens = new Mesh(circle, lensMat);
    lens.renderOrder = 19;
    const tilt = -(Math.PI / 2 - 0.5);
    const far = new Mesh(circle, farMat);
    far.rotation.x = tilt;
    far.renderOrder = 20;
    const horizonGeo = new CircleGeometry(H, 64);
    const horizon = new Mesh(horizonGeo, horizonMat);
    horizon.renderOrder = 21;
    const near = new Mesh(circle, nearMat);
    near.rotation.x = tilt;
    near.renderOrder = 22;
    hole.add(lens, far, horizon, near);
    hole.scale.setScalar(0.01);
    this.fxGroup.add(shade, hole);
    const shaders = [lensMat, farMat, nearMat];
    const t0 = performance.now();
    const spin = () => {
      const t = (performance.now() - t0) / 1000;
      for (const m of shaders) m.uniforms.uTime.value = t;
    };
    gsap.ticker.add(spin);
    const fade = { v: 0 };
    const applyFade = () => {
      for (const m of shaders) m.uniforms.uOpacity.value = fade.v;
      horizonMat.opacity = Math.min(1, fade.v * 1.2);
      shadeMat.opacity = fade.v * 0.75;
    };

    gsap.to(fade, { v: 1, duration: 0.3, onUpdate: applyFade });
    gsap.to(hole.scale, { x: 1, y: 1, z: 1, duration: 0.45, ease: 'back.out(1.5)' });
    shakeCamera(this.camera, this.baseCameraPos, 0.08);
    this.fx.implode(at, 0xffb060, 36, CELL_SIZE * 2.2, 0.7);
    gsap.delayedCall(0.3, () => this.fx.implode(at, color, 24, CELL_SIZE * 1.6, 0.5));
    await this.pause(0.3);

    // Orbs spiral in along the disk, faster as they fall.
    for (const c of cells) {
      const view = this.cells[c.row][c.col];
      if (this.renderState[c.row][c.col].orbs <= 0) continue;
      const home = this.homeOf(c.row, c.col);
      const off = home.clone().sub(centre);
      const r0 = Math.max(0.3, Math.hypot(off.x, off.z));
      const a0 = Math.atan2(off.z, off.x);
      view.orbGroup.userData.exploding = true;
      this.holdForAnimation(view, 1100);
      const k = { t: 0 };
      this.track(view, gsap.to(k, {
        t: 1,
        duration: 0.75 + Math.random() * 0.15,
        ease: 'power2.in',
        onUpdate: () => {
          const rr = r0 * Math.pow(1 - k.t, 1.4);
          const a = a0 + k.t * Math.PI * 2.4;
          view.orbGroup.position.set(centre.x + Math.cos(a) * rr, home.y + (at.y - home.y) * k.t, centre.z + Math.sin(a) * rr);
          const sc = Math.max(0.03, 1 - k.t * 0.97);
          view.orbGroup.scale.set(sc * (1 + k.t * 1.5), sc, sc);
        },
        onComplete: () => {
          view.orbGroup.position.copy(home);
        },
      }));
    }
    await this.pause(0.95);
    for (const c of cells) {
      const view = this.cells[c.row][c.col];
      this.stopTweens(view, view.orbGroup.position, view.orbGroup.scale, view.orbGroup.rotation);
      view.orbGroup.position.copy(this.homeOf(c.row, c.col));
      view.orbGroup.scale.set(1, 1, 1);
      this.renderState[c.row][c.col] = { owner: null, orbs: 0 };
      this.drawCell(c.row, c.col);
      view.haloBoost = 0;
    }
    // It flares as it feeds, then collapses and lets go a shockwave.
    gsap.to(hole.scale, { x: 1.15, y: 1.15, z: 1.15, duration: 0.15, ease: 'power2.out' });
    await this.pause(0.15);
    gsap.to(hole.scale, { x: 0.02, y: 0.02, z: 0.02, duration: 0.3, ease: 'power3.in' });
    await this.pause(0.27);
    this.fx.flash(at, 0xffffff, 3.2);
    this.fx.flash(at, color, 2.4);
    this.fx.ring(centre, 0xffc080, CELL_SIZE * 2.6, 0.55);
    this.fx.ring(centre, color, CELL_SIZE * 1.8, 0.45);
    this.fx.burst(at, 0xffd9a0, 22, 1.2);
    punchCamera(this.camera, 0.05);
    gsap.to(fade, {
      v: 0,
      duration: 0.25,
      onUpdate: applyFade,
      onComplete: () => {
        gsap.ticker.remove(spin);
        this.fxGroup.remove(shade, hole);
        [...shaders, horizonMat, shadeMat].forEach((m) => m.dispose());
        circle.dispose();
        horizonGeo.dispose();
      },
    });
    await this.pause(0.2);
  }

  /**
   * Puts ice on frozen cells and domes on shielded ones, exactly as the engine
   * has them. `fresh` is an effect that has only just been cast, which gets
   * its entrance.
   */
  syncEffects(fresh?: CellEffect) {
    const live = this.engine.powers?.effects ?? [];
    const want = new Set(live.map((e) => `${e.kind}:${e.row}:${e.col}`));
    if (fresh) want.add(`${fresh.kind}:${fresh.row}:${fresh.col}`);
    for (const [key, v] of this.effectViews) {
      if (want.has(key)) continue;
      this.effectViews.delete(key);
      if (v.kind === 'freeze') {
        // Thawed: the orbs get their colour back and start moving again.
        const [, rs, cs] = key.split(':');
        this.drawCell(Number(rs), Number(cs));
      }
      const mats = v.mats;
      gsap.to(v.group.scale, { x: 1.25, y: 0.01, z: 1.25, duration: 0.3, ease: 'power2.in', onComplete: () => {
        this.boardGroup.remove(v.group);
        mats.forEach((m) => m.dispose());
      } });
    }
    for (const key of want) {
      if (this.effectViews.has(key)) continue;
      const [kind, rs, cs] = key.split(':');
      const r = Number(rs), c = Number(cs);
      if (!this.cells[r]?.[c]) continue;
      const p = this.homeOf(r, c);
      const group = new Group();
      group.position.set(p.x, TILE_HEIGHT, p.z);
      const mats: Material[] = [];
      const add = (m: Mesh, order: number, name = '') => {
        m.renderOrder = order;
        if (name) m.name = name;
        group.add(m);
        return m;
      };
      if (kind === 'freeze') {
        const tex = frostTexture();
        // Frosted glass: the inside faces first, dimmer, for thickness, then
        // the outside with the frost on it, lit from within so it reads on a
        // dark board.
        const back = new MeshStandardMaterial({ map: tex, color: 0x9fdcff, transparent: true, opacity: 0.45, roughness: 0.25, metalness: 0, side: BackSide, depthWrite: false, emissive: new Color(0x2a7fb8), emissiveMap: tex, emissiveIntensity: 0.35 });
        const front = new MeshStandardMaterial({ map: tex, color: 0xd6f1ff, transparent: true, opacity: 0.9, roughness: 0.3, metalness: 0.05, depthWrite: false, emissive: new Color(0x5cc8ff), emissiveMap: tex, emissiveIntensity: 0.6 });
        add(new Mesh(this.iceBlockGeo, back), 9).position.y = 0.32;
        add(new Mesh(this.iceBlockGeo, front), 10, 'ice').position.y = 0.32;
        mats.push(back, front);
      } else {
        const field = shieldMaterial(0x46f08a);
        const rim = new MeshBasicMaterial({ color: 0x5df08a, transparent: true, opacity: 0.5, depthWrite: false, side: DoubleSide, forceSinglePass: true, blending: AdditiveBlending });
        const tile = new MeshBasicMaterial({ color: 0x8dffb0, transparent: true, opacity: 0.7, depthWrite: false, side: DoubleSide, forceSinglePass: true });
        add(new Mesh(this.shieldDomeGeo, field), 10, 'field');
        const r1 = add(new Mesh(this.rimGeo, rim), 8, 'rim');
        r1.rotation.x = -Math.PI / 2;
        r1.position.y = 0.012;
        const r2 = add(new Mesh(this.hexRingGeo, tile), 8, 'ring');
        r2.rotation.x = -Math.PI / 2;
        r2.position.y = 0.016;
        mats.push(field, rim, tile);
      }
      this.boardGroup.add(group);
      const view = { group, kind: kind as CellEffect['kind'], mats, phase: (r * 7 + c * 3) % 10 };
      this.effectViews.set(key, view);
      if (kind === 'freeze') this.freezeOrbs(r, c);
      group.scale.set(0.01, 0.01, 0.01);
      gsap.to(group.scale, { x: 1, y: 1, z: 1, duration: 0.45, ease: 'back.out(2.2)' });
    }
  }

  /** The orbs in a cell freeze: redrawn in ice where they stand, with a
   *  quick shudder as they lock. */
  private freezeOrbs(r: number, c: number) {
    const view = this.cells[r]?.[c];
    if (!view) return;
    this.drawCell(r, c);
    this.holdForAnimation(view, 360);
    view.orbGroup.position.y = TILE_HEIGHT;
    this.track(view, gsap.fromTo(view.orbGroup.scale, { x: 1.12, y: 0.9, z: 1.12 }, { x: 1, y: 1, z: 1, duration: 0.34, ease: 'elastic.out(1.4, 0.35)' }));
  }

  /** Lights a set of cells in one colour; null or [] clears the set. */
  setMarks(name: 'targets' | 'preview' | 'goal', cells: { row: number; col: number }[] | null, color = 0xffffff) {
    let set = this.markSets.get(name);
    if (!set) {
      const mat = new MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, side: DoubleSide, forceSinglePass: true, blending: AdditiveBlending });
      set = { meshes: [], mat };
      this.markSets.set(name, set);
    }
    gsap.killTweensOf(set.mat);
    for (const m of set.meshes) this.boardGroup.remove(m);
    set.meshes = [];
    if (!cells || !cells.length) return;
    set.mat.color.setHex(color);
    const fill = name === 'preview';
    for (const cell of cells) {
      const p = this.homeOf(cell.row, cell.col);
      const mesh = new Mesh(fill ? this.markFillGeo : this.markGeo, set.mat);
      mesh.rotation.set(-Math.PI / 2, 0, fill ? 0 : Math.PI / 4);
      mesh.position.set(p.x, TILE_HEIGHT + (fill ? 0.02 : 0.014), p.z);
      mesh.renderOrder = 5;
      this.boardGroup.add(mesh);
      set.meshes.push(mesh);
    }
    set.mat.opacity = fill ? 0.5 : 0.95;
    // Mission marks (Daily cores and zones) stay put and breathe slowly; they
    // are part of the board, not a prompt.
    if (name === 'goal') gsap.to(set.mat, { opacity: 0.55, duration: 1.4, ease: 'sine.inOut', yoyo: true, repeat: -1 });
    else gsap.to(set.mat, { opacity: fill ? 0.22 : 0.35, duration: 0.6, ease: 'sine.inOut', yoyo: true, repeat: -1 });
  }

  /** An orb dropped in from above: falls, squashes on impact, and springs
   *  back — the tilted camera is what makes the fall and the squash visible. */
  private async animatePlace(row: number, col: number, player: number, orbs: number) {
    this.renderState[row][col] = { owner: player, orbs };
    this.drawCell(row, col);

    const pos = this.cellPos(row, col);
    const theme = this.colorOf(player);
    this.markLastMove(row, col, theme.base);

    const view = this.cells[row][col];
    view.orbGroup.userData.exploding = false;
    this.stopTweens(view, view.orbGroup.position, view.orbGroup.scale);
    view.orbGroup.scale.set(0.8, 1.25, 0.8);
    view.orbGroup.position.y = TILE_HEIGHT + 0.7;
    this.holdForAnimation(view, 720);
    await new Promise<void>((resolve) => {
      const tl = gsap.timeline({ onComplete: () => resolve() });
      tl.to(view.orbGroup.position, { y: TILE_HEIGHT - 0.03, duration: 0.17, ease: 'power2.in' })
        .add(() => {
          this.fx.ring(pos, theme.base, CELL_SIZE * 0.55, 0.36);
          this.fx.burst(pos, theme.base, 7, 0.45);
          view.haloBoost = Math.max(view.haloBoost, 0.35);
          // The tile takes the hit too.
          gsap.fromTo(
            view.tile.position,
            { y: TILE_HEIGHT / 2 - 0.035 },
            { y: TILE_HEIGHT / 2, duration: 0.3, ease: 'elastic.out(1, 0.45)' }
          );
        })
        .to(view.orbGroup.scale, { x: 1.32, y: 0.62, z: 1.32, duration: 0.07, ease: 'power2.out' }, '<')
        .to(view.orbGroup.position, { y: TILE_HEIGHT, duration: 0.24, ease: 'back.out(3)' })
        .to(view.orbGroup.scale, { x: 1, y: 1, z: 1, duration: 0.42, ease: 'elastic.out(1.1, 0.4)' }, '<');
      this.track(view, tl);
    });
  }

  private async animateExplodeWave(
    batch: Extract<MoveEvent, { type: 'explode' }>[],
    speed: number,
    onBlast: () => void,
    punch = true
  ): Promise<number> {
    // No wind-up: a cell that reaches critical mass goes that same frame, so a
    // full cluster is never seen sitting there waiting.
    onBlast();
    // Shake grows with both the width of this wave and how deep into the chain
    // it is, so a long cascade escalates instead of flatlining at wave two.
    const depth = batch[0].wave;
    const amount = Math.min(0.22, 0.06 + batch.length * 0.014 + depth * 0.01);
    shakeCamera(this.camera, this.baseCameraPos, amount);
    if (punch && (batch.length >= 3 || depth >= 4)) punchCamera(this.camera, Math.min(0.045, 0.015 + batch.length * 0.004));

    const travelPromises: Promise<void>[] = [];
    for (const ev of batch) {
      const view = this.cells[ev.row][ev.col];
      const cellCenter = this.cellPos(ev.row, ev.col);
      const theme = this.colorOf(ev.player);
      const orbMat = this.getOrbMaterial(ev.player);
      const mass = this.engine.criticalMass(ev.row, ev.col);
      const positions = layoutFor(mass);

      const blastAt = cellCenter.clone();
      blastAt.y += ORB_RADIUS;
      this.fx.flash(blastAt, theme.base, 1.3);
      this.fx.ring(cellCenter, theme.base, CELL_SIZE * 0.8, 0.4 / Math.sqrt(speed));
      // Fewer sparks per cell as a wave gets wide, so a 12-cell wave costs
      // about what a 4-cell one does but still fills the board with light.
      const sparks = Math.max(6, Math.round(18 - batch.length * 0.8));
      this.fx.burst(blastAt, theme.base, sparks, 1);
      view.haloBoost = 0.9;
      gsap.fromTo(
        view.tile.position,
        { y: TILE_HEIGHT / 2 - 0.06 },
        { y: TILE_HEIGHT / 2, duration: 0.4, ease: 'elastic.out(1, 0.35)' }
      );

      // The clustered orbs physically detach here — hide the sitting cluster
      // and let individually positioned projectiles take over from exactly
      // where each one sat.
      // `exploding` keeps the idle motion off this cell until drawCell rebuilds
      // it; any landing still playing here is cut short.
      view.orbGroup.userData.exploding = true;
      this.stopTweens(view, view.orbGroup.position, view.orbGroup.scale);
      view.orbGroup.position.y = TILE_HEIGHT;
      view.orbGroup.scale.set(1, 1, 1);
      view.orbGroup.rotation.set(0, 0, 0);
      for (const child of view.orbGroup.children) child.visible = false;

      ev.targets.forEach((target, i) => {
        const [ox, oy] = positions[i % positions.length];
        const from = cellCenter
          .clone()
          .add(new Vector3(ox * CELL_SIZE * ORB_SPREAD, ORB_RADIUS, oy * CELL_SIZE * ORB_SPREAD));
        const to = this.cellPos(target.row, target.col).clone();
        to.y += ORB_RADIUS;
        travelPromises.push(
          travelOrb3d(this.fxGroup, from, to, orbMat, this.orbGeo, ORB_RADIUS, {
            speed,
            fx: this.fx,
            color: theme.base,
          })
        );
      });
    }

    await Promise.all(travelPromises);

    for (const ev of batch) {
      const mass = this.engine.criticalMass(ev.row, ev.col);
      const cell = this.renderState[ev.row][ev.col];
      cell.orbs -= mass;
      if (cell.orbs <= 0) {
        cell.orbs = 0;
        cell.owner = null;
      }
      this.drawCell(ev.row, ev.col);
    }
    const settle = 0.42 / Math.sqrt(speed);
    let capturedCount = 0;
    for (const ev of batch) {
      const theme = this.colorOf(ev.player);
      for (const target of ev.targets) {
        const cell = this.renderState[target.row][target.col];
        // Taken off someone else: the cell flares in its new owner's colour.
        // That flare is the capture — the thing the whole game is about — so
        // it gets more than a recolour.
        const captured = cell.owner !== null && cell.owner !== ev.player;
        cell.owner = ev.player;
        cell.orbs += 1;
        this.drawCell(target.row, target.col);
        const view = this.cells[target.row][target.col];
        const p = this.cellPos(target.row, target.col);
        this.stopTweens(view, view.orbGroup.scale);
        view.orbGroup.scale.set(1.35, 0.7, 1.35);
        this.holdForAnimation(view, settle * 1000 + 30);
        this.track(view, gsap.to(view.orbGroup.scale, { x: 1, y: 1, z: 1, duration: settle, ease: 'elastic.out(1.2, 0.45)' }));
        if (captured) {
          capturedCount++;
          view.haloBoost = 1;
          this.fx.ring(p, theme.base, CELL_SIZE * 0.62, 0.34);
          this.fx.burst(p.clone().setY(p.y + ORB_RADIUS), theme.base, 5, 0.5);
          gsap.fromTo(
            view.tile.rotation,
            { z: (Math.random() < 0.5 ? -1 : 1) * 0.32 },
            { z: 0, duration: 0.5, ease: 'elastic.out(1.3, 0.35)' }
          );
        } else {
          view.haloBoost = Math.max(view.haloBoost, 0.4);
          this.fx.ring(p, theme.base, CELL_SIZE * 0.42, 0.3);
        }
      }
    }
    return capturedCount;
  }

  /** A celebratory flare on every cell the winner holds, rippling outward
   *  from the cell that ended it. Purely visual. */
  celebrate(playerId: number, from?: { row: number; col: number }) {
    const theme = this.colorOf(playerId);
    const origin = from ?? { row: (this.engine.rows - 1) / 2, col: (this.engine.cols - 1) / 2 };
    for (let r = 0; r < this.engine.rows; r++) {
      for (let c = 0; c < this.engine.cols; c++) {
        if (this.renderState[r][c].owner !== playerId) continue;
        const d = Math.hypot(r - origin.row, c - origin.col);
        const view = this.cells[r][c];
        gsap.delayedCall(d * 0.045, () => {
          view.haloBoost = 1;
          this.fx.ring(this.cellPos(r, c), theme.base, CELL_SIZE * 0.7, 0.5);
          gsap.fromTo(
            view.tile.position,
            { y: TILE_HEIGHT / 2 + 0.08 },
            { y: TILE_HEIGHT / 2, duration: 0.5, ease: 'bounce.out' }
          );
        });
      }
    }
  }

  /**
   * The winning takeover, played once the winning cascade has settled: the
   * board keeps playing itself. Orbs drop onto random cells like moves, every
   * cell that reaches critical mass blows with the real blast, its orbs flying
   * into its neighbours, and the drops come faster and faster, so the board
   * ends up one chain reaction feeding the next. Meanwhile the camera slowly
   * pulls back to show all of it and the orbs heat from the winner's colour to
   * white. Visual only; the engine is untouched.
   *
   * It starts where the winning reaction stopped (`from`): the cells it left
   * over critical mass go first, as the reaction's next wave, and the drops
   * land round that cell before spreading out over the board, so the takeover
   * reads as the winning reaction carrying on rather than a new one starting
   * somewhere at random.
   *
   * Resolves at the peak. `onWhite` fires a little before that, for the
   * screen's white-out; `onWave` for every wave of blasts and `onDrop` for
   * every batch of drops, for sound.
   */
  finale(
    playerId: number,
    o: {
      from?: { row: number; col: number };
      onWave?: (wave: number, cells: number, heat: number) => void;
      onDrop?: (count: number, heat: number) => void;
      onOverload?: (seconds: number) => void;
      onWhite?: () => void;
    } = {}
  ): Promise<void> {
    this.endFinale();
    const run = this.finaleRun;
    const rows = this.engine.rows;
    const cols = this.engine.cols;
    const theme = this.colorOf(playerId);
    const cells: { r: number; c: number }[] = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) if (!this.engine.isVoid(r, c)) cells.push({ r, c });
    const end = 3.6; // seconds of the board reacting before it is white
    const tl = gsap.timeline();
    this.finaleTl = tl;

    const orbMat = this.getOrbMaterial(playerId);
    const tileMat = this.getTileMaterial(playerId);
    const ringMat = this.getRingMaterial(playerId);
    const saved = {
      orbE: orbMat.emissive.clone(),
      orbI: orbMat.emissiveIntensity,
      tileE: tileMat.emissive.clone(),
      tileI: tileMat.emissiveIntensity,
      ring: ringMat.color.clone(),
      exposure: this.renderer.toneMappingExposure,
    };
    this.finaleRestore = () => {
      orbMat.emissive.copy(saved.orbE);
      orbMat.emissiveIntensity = saved.orbI;
      tileMat.emissive.copy(saved.tileE);
      tileMat.emissiveIntensity = saved.tileI;
      ringMat.color.copy(saved.ring);
      this.renderer.toneMappingExposure = saved.exposure;
      this.camera.zoom = 1;
      this.camera.updateProjectionMatrix();
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const owner = this.renderState[r]?.[c]?.owner;
          if (owner !== null && owner !== undefined) this.cells[r][c].haloMat.color.setHex(this.colorOf(owner).base);
        }
      }
    };

    // The camera: a gentle push in on the win, then a slow pull back. A quick
    // punch here landed on the same frames as the winning capture and read
    // as a jolt.
    const cam = { z: 1 };
    const zoom = () => {
      this.camera.zoom = cam.z;
      this.camera.updateProjectionMatrix();
    };
    tl.to(cam, { z: 1.04, duration: 0.5, ease: 'sine.out', onUpdate: zoom }, 0);
    tl.to(cam, { z: 0.8, duration: end - 0.5, ease: 'sine.inOut', onUpdate: zoom }, 0.5);

    // The heat: colour slowly burning off to white as the reaction runs on.
    const base = new Color(theme.base);
    const white = new Color(0xffffff);
    const now = new Color(theme.base);
    const heat = { k: 0 };
    tl.to(
      heat,
      {
        k: 1,
        duration: end,
        ease: 'power2.in',
        onUpdate: () => {
          const k = heat.k;
          this.heat = k;
          now.copy(base).lerp(white, k);
          orbMat.emissive.copy(now);
          orbMat.emissiveIntensity = saved.orbI + k * k * 3;
          tileMat.emissive.copy(base).lerp(white, k * 0.85);
          tileMat.emissiveIntensity = saved.tileI + k * k * 1.5;
          ringMat.color.copy(now);
          this.renderer.toneMappingExposure = saved.exposure * (1 + k * k * 1.3);
          for (const { r, c } of cells) {
            const view = this.cells[r][c];
            view.haloMat.color.copy(now);
            view.haloBoost = Math.max(view.haloBoost, k * k * 0.8);
          }
        },
      },
      0
    );
    tl.call(() => o.onOverload?.(end + 0.4), undefined, 0.3);
    tl.call(() => o.onWhite?.(), undefined, end - 0.5);

    // The board playing itself. `sim` runs ahead of the picture: a blast is
    // counted the moment it goes off, the picture catches up as orbs land.
    const sim = cells.map(({ r, c }) => ({ r, c, orbs: this.renderState[r][c].orbs, mass: this.engine.criticalMass(r, c) }));
    const at = new Map(sim.map((x) => [x.r * cols + x.c, x]));
    const blowing = new Set<number>(); // cells whose orbs are still in the air
    const sleep = (s: number) => new Promise<void>((res) => setTimeout(res, s * 1000));
    // Distance of every cell from where the winning reaction stopped. The
    // circle the drops land in starts round that cell and widens until it
    // covers the board two thirds of the way in.
    const origin = o.from ?? { row: (rows - 1) / 2, col: (cols - 1) / 2 };
    const dist = sim.map((x) => Math.hypot(x.r - origin.row, x.c - origin.col));
    const far = Math.max(1.5, ...dist);
    const startAt = performance.now();
    void (async () => {
      // The winning capture's own landing plays out first: its squash and
      // flare are the payoff of the move, and the first beat would cut them.
      await sleep(0.3);
      for (let wave = 0; ; wave++) {
        const t = (performance.now() - startAt) / 1000;
        if (run !== this.finaleRun || t >= end) return;
        const k = t / end;
        const tick = 0.22 - 0.14 * k; // a beat every 0.22 s at first, 0.08 s by the end
        // Every cell at critical mass goes, this wave.
        const batch: Extract<MoveEvent, { type: 'explode' }>[] = [];
        for (const x of sim) {
          const key = x.r * cols + x.c;
          if (x.orbs < x.mass || blowing.has(key)) continue;
          const targets = this.engine.neighborsOf(x.r, x.c);
          x.orbs -= x.mass;
          for (const n of targets) {
            const y = at.get(n.row * cols + n.col);
            if (y) y.orbs += 1;
          }
          blowing.add(key);
          batch.push({ type: 'explode', row: x.r, col: x.c, player: playerId, wave, targets });
        }
        if (batch.length) {
          o.onWave?.(wave, batch.length, heat.k);
          void this.animateExplodeWave(batch, 0.3 / tick, () => {}, false).then(() => {
            for (const ev of batch) blowing.delete(ev.row * cols + ev.col);
          });
        }
        // More orbs dropping in, more of them every beat, inside the circle.
        const reach = 1.5 + (far - 1.5) * Math.min(1, k / 0.65);
        const near: number[] = [];
        for (let i = 0; i < sim.length; i++) if (dist[i] <= reach) near.push(i);
        const drops = Math.max(1, Math.round(near.length * (0.14 + 0.16 * k)));
        let dropped = 0;
        for (let i = 0; i < drops; i++) {
          const x = sim[near[Math.floor(Math.random() * near.length)]];
          if (!x || blowing.has(x.r * cols + x.c)) continue;
          x.orbs += 1;
          this.finaleDrop(x.r, x.c, playerId, now.getHex());
          dropped++;
        }
        if (dropped) o.onDrop?.(dropped, heat.k);
        await sleep(tick);
      }
    })();

    return new Promise<void>((resolve) => {
      this.finaleDone = resolve;
      tl.call(
        () => {
          this.finaleDone = null;
          resolve();
        },
        undefined,
        end
      );
    });
  }

  /** One orb of the takeover landing, like a move: a quick drop and a squash. */
  private finaleDrop(r: number, c: number, playerId: number, color: number) {
    const was = this.renderState[r][c];
    this.renderState[r][c] = { owner: playerId, orbs: Math.max(0, was.orbs) + 1 };
    this.drawCell(r, c);
    const view = this.cells[r][c];
    const p = this.cellPos(r, c);
    this.stopTweens(view, view.orbGroup.position, view.orbGroup.scale);
    view.orbGroup.position.y = TILE_HEIGHT + 0.6;
    view.orbGroup.scale.set(0.85, 1.2, 0.85);
    this.holdForAnimation(view, 360);
    const tl = gsap.timeline();
    tl
      .to(view.orbGroup.position, { y: TILE_HEIGHT, duration: 0.1, ease: 'power2.in' })
      .add(() => {
        this.fx.ring(p, color, CELL_SIZE * 0.5, 0.3);
        view.haloBoost = Math.max(view.haloBoost, 0.5);
      })
      .to(view.orbGroup.scale, { x: 1.25, y: 0.7, z: 1.25, duration: 0.06, ease: 'power2.out' }, '<')
      .to(view.orbGroup.scale, { x: 1, y: 1, z: 1, duration: 0.26, ease: 'elastic.out(1.1, 0.4)' });
    this.track(view, tl);
  }

  /** Stops the takeover and puts the board's colours back. */
  endFinale() {
    this.finaleRun++;
    this.finaleTl?.kill();
    this.finaleTl = null;
    this.finaleRestore?.();
    this.finaleRestore = null;
    this.heat = 0;
    const done = this.finaleDone;
    this.finaleDone = null;
    done?.();
  }

  destroy() {
    this.endFinale();
    this.unsubscribeGraphics?.();
    this.unsubscribeGraphics = null;
    this.onStats = null;
    this.ro?.disconnect();
    cancelAnimationFrame(this.raf);
    this.renderer.domElement.removeEventListener('pointerdown', this.onPointerDownBound);
    this.renderer.domElement.removeEventListener('pointermove', this.onPointerMoveBound);
    this.renderer.domElement.removeEventListener('pointerleave', this.onPointerLeaveBound);
    this.renderer.domElement.removeEventListener('webglcontextlost', this.onContextLostBound);
    this.renderer.domElement.removeEventListener('webglcontextrestored', this.onContextRestoredBound);
    this.plateTex?.dispose();
    this.plateTex = null;
    for (const part of this.substrateParts) {
      part.geo.dispose();
      part.mat.dispose();
    }
    this.substrateParts.length = 0;
    this.fx?.dispose();
    this.batcher?.dispose();
    this.orbShadowGeo?.dispose();
    for (const row of this.cells) for (const v of row) v.haloMat.dispose();
    this.haloGeo.dispose();
    this.lastMoveGeo.dispose();
    this.lastMoveMat.dispose();
    gsap.killTweensOf(this.lastMoveGlowMat);
    this.lastMoveGlowGeo.dispose();
    this.lastMoveGlowMat.dispose();
    if (this.hint) gsap.killTweensOf([this.hintMat, this.hint.scale]);
    this.hintGeo?.dispose();
    this.hintMat.dispose();
    for (const v of this.effectViews.values()) v.mats.forEach((m) => m.dispose());
    this.effectViews.clear();
    for (const set of this.markSets.values()) {
      gsap.killTweensOf(set.mat);
      set.mat.dispose();
    }
    this.markSets.clear();
    this.iceGeo.dispose();
    this.iceEdges.dispose();
    this.domeGeo.dispose();
    this.domeWireGeo.dispose();
    for (const g of [this.iceBlockGeo, this.shieldDomeGeo, this.rimGeo, this.hexRingGeo]) g.dispose();
    this.markGeo.dispose();
    this.markFillGeo.dispose();
    for (const m of this.orbMatCache.values()) m.dispose();
    this.orbMatCache.clear();
    for (const m of this.frozenOrbMatCache.values()) m.dispose();
    this.frozenOrbMatCache.clear();
    this.orbGeo.dispose();
    this.criticalRingGeo.dispose();
    for (const mat of this.ringMatCache.values()) mat.dispose();
    this.ringMatCache.clear();
    this.catalystTileMat.dispose();
    this.damperTileMat.dispose();
    this.voidTileMat.dispose();
    this.renderer.dispose();
    this.host.removeChild(this.renderer.domElement);
  }
}
