/**
 * The victory cinematic — the match intro's other half.
 *
 * The intro dives into the bomb and the match is played in its reactor. When
 * somebody wins, this picks up from there, in one unbroken move:
 *
 *  - Fusion. The core charges in the winner's colour and fires rings of
 *    energy down the chamber while the camera backs away from it.
 *  - The drop. Out through the porthole, the camera keeps pulling back and up
 *    as the bomb falls, glowing and trailing light, towards a city at night:
 *    a downtown of lit skyscrapers with blinking masts, mid-rise blocks,
 *    suburbs, street lights, traffic, an orange haze over it all.
 *  - The blast. A white flash, a fireball that cools from white to orange to
 *    a dull red, and a mushroom cloud that takes about nine seconds to roll up
 *    out of it. The heat scorches the buildings that face it and sets fires;
 *    the shock front then runs out across the city — towers topple away from
 *    ground zero, blocks pancake, houses flatten, debris flies, the lights go
 *    out behind it — and hits the camera.
 *  - The winner drops in, the result card settles on frosted glass, and the
 *    cloud keeps towering over the burning city behind it.
 *
 * Stages: reactor → exit → blast → winner → board. `short` opens a beat before
 * the detonation, for wins that are one step of something longer.
 *
 * It extends MatchIntro for the bomb, the reactor and the night sky, so the
 * two read as one film. Everything else is built here from primitives, canvas
 * textures and small shaders; no models, no images. Every shader is compiled
 * and every texture uploaded in prepare(), before the first frame, so nothing
 * hitches mid-shot. With glow on, frames go through a bloom pass.
 *
 * The cloud is ~600–1800 soft billboards in one instanced draw: a vortex ring
 * rolling as it rises (the cap), an updraft feeding it (the stem), a base
 * surge, a dust wall riding the shock front and a condensation ring. They are
 * placed on the CPU each frame, sorted back to front, and lit in the shader by
 * the fireball, the moon and their own heat.
 */
import {
  AdditiveBlending,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CustomBlending,
  DirectionalLight,
  DoubleSide,
  DynamicDrawUsage,
  Euler,
  Float32BufferAttribute,
  FogExp2,
  Group,
  HalfFloatType,
  HemisphereLight,
  InstancedBufferAttribute,
  InstancedBufferGeometry,
  InstancedMesh,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Points,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  Texture,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderTarget,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { INSIDE, MatchIntro, PORTHOLE, canvas, cloudTexture, radial, wait } from './MatchIntro';
import type { GraphicsDetail } from './quality';

export type VictoryCue = 'critical' | 'exit' | 'fall' | 'blast' | 'shock' | 'win' | 'aftermath' | 'skip';

export interface VictoryWinner {
  /** The character, drawn bare (no portrait backdrop). */
  svg: string;
  name: string;
  css: string;
}

export interface VictoryOptions {
  detail: GraphicsDetail;
  /** The winner's colour: the core, the bomb's glow, the stage. */
  color: number;
  css: string;
  winners: VictoryWinner[];
  eyebrow: string;
  name: string;
  verb: string;
  /** Open just before the detonation. */
  short?: boolean;
  onCue?: (cue: VictoryCue) => void;
  /** Time for the result card: lay it out (still hidden) and return the slot
   *  the winner should fly into, or null to just fade them out. */
  onBoard?: () => HTMLElement | null;
  /** The winner has landed in the slot: show the card. */
  onCard?: () => void;
}

type Stage = 'reactor' | 'exit' | 'blast' | 'winner' | 'board' | 'closed';

// ---------- Timeline (seconds of cinematic) ----------
const EXIT_AT = 2.2;
const DET_AT = 6.0;
/** Shock hits the camera → the winner drops in. */
const HIT_TO_WINNER = 0.65;
/** The winner alone on stage before the card comes up. */
const WINNER_HOLD = 3.1;

// ---------- Places ----------
const BURST_H = 180;
const FALL_H = 560;
const CITY = { radius: 1400, block: 70, street: 10, downtown: 430, suburbs: 950 };
/** Streets fall on multiples of the block, so lights and traffic find them. */
const GRID0 = -Math.ceil(CITY.radius / CITY.block) * CITY.block;
/** Where the pull-back ends up: looking at the burst point from up and away. */
const FOCUS_END = new Vector3(0, BURST_H - 30, 0);
const CAM_END = { d: 950, el: 0.26, az: 0.38 };
/** A slow orbit that never stops, so the camera is never quite still. */
const DRIFT = 0.012;
const DH0 = CAM_END.d * Math.cos(CAM_END.el);
const Y0 = FOCUS_END.y + CAM_END.d * Math.sin(CAM_END.el);
const AZ0 = CAM_END.az + DRIFT * (DET_AT - EXIT_AT);
const MOON_DIR = new Vector3(-0.6, 0.36, -0.72).normalize();
const FOG_COLOR = new Color(0x0a1220);
const FOG_DENSITY = 0.00034;

// Building kinds (also the shader's facade switch).
const HOUSE = 0;
const MID = 1;
const TOWER = 2;
const ROOFTOP = 3;

// Puff kinds.
const CAP = 0;
const STEM = 1;
const SKIRT = 2;
const WALL = 3;
const COND = 4;
/** Smoke rising from the wreck of a building, and the low pall left behind the front. */
const SMOKE = 5;
const PALL = 6;
const WIND = { x: 0.82, z: -0.36 };

const sstep = (a: number, b: number, x: number) => {
  const k = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return k * k * (3 - 2 * k);
};
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));
const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeOut = (k: number) => 1 - Math.pow(1 - k, 3);
const easeIn = (k: number) => k * k * k;
const smoother = (k: number) => k * k * k * (k * (k * 6 - 15) + 10);

// ---------- The blast (τ: seconds since detonation) ----------
/** Height of the cap's centre. */
const capY = (t: number) => BURST_H + 760 * (1 - Math.exp(-t / 3.4)) + 10 * t;
/** Radius of the vortex ring, and of its tube. */
const ringR = (t: number) => 40 + 250 * (1 - Math.exp(-t / 3.2)) + 6 * t;
const tubeR = (t: number) => 36 + 175 * (1 - Math.exp(-t / 2.6)) + 4 * t;
/** The shock front along the ground, and when it reaches a radius. */
const shockR = (t: number) => (t <= 0 ? 0 : 240 * Math.pow(t, 0.8));
const shockAt = (r: number) => Math.pow(r / 240, 1 / 0.8);
/** Fireball temperature (1.5 white-hot … 0.1 dull red) and radius. */
const fireHeat = (t: number) => Math.min(1.5, 1.35 * Math.exp(-t / 1.4) + 0.6 * Math.exp(-t / 9));
const fireR = (t: number) => (t <= 0 ? 0 : 140 * (1 - Math.exp(-3.2 * t)) * (1 - sstep(1.6, 4.2, t)));
/** The camera's retreat before the front reaches it. */
const preDh = (t: number, portrait: boolean) => DH0 + 430 * sstep(0, 10, t) * (portrait ? 1 : 1.12);
const preY = (t: number) => Y0 - 250 * sstep(0, 9, t);
const preAz = (t: number) => AZ0 + DRIFT * t + 0.06 * sstep(0, 10, t);

/** Blackbody-ish ramp shared by every hot thing (GLSL). */
const GLSL_BB = /* glsl */ `
vec3 bb(float h) {
  h = max(h, 0.0);
  vec3 c = vec3(smoothstep(0.02, 0.38, h), smoothstep(0.22, 0.8, h) * 0.92, smoothstep(0.62, 1.25, h) * 0.95);
  return c * (0.25 + 3.2 * h * h);
}`;

/** 3D simplex noise (Ashima Arts / Stefan Gustavson, MIT) and a little fbm. */
const GLSL_NOISE = /* glsl */ `
vec3 mod289(vec3 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 mod289(vec4 x){return x-floor(x*(1.0/289.0))*289.0;}
vec4 permute(vec4 x){return mod289(((x*34.0)+10.0)*x);}
vec4 taylorInvSqrt(vec4 r){return 1.79284291400159-0.85373472095314*r;}
float snoise(vec3 v){
  const vec2 C=vec2(1.0/6.0,1.0/3.0); const vec4 D=vec4(0.0,0.5,1.0,2.0);
  vec3 i=floor(v+dot(v,C.yyy)); vec3 x0=v-i+dot(i,C.xxx);
  vec3 g=step(x0.yzx,x0.xyz); vec3 l=1.0-g; vec3 i1=min(g.xyz,l.zxy); vec3 i2=max(g.xyz,l.zxy);
  vec3 x1=x0-i1+C.xxx; vec3 x2=x0-i2+C.yyy; vec3 x3=x0-D.yyy;
  i=mod289(i);
  vec4 p=permute(permute(permute(i.z+vec4(0.0,i1.z,i2.z,1.0))+i.y+vec4(0.0,i1.y,i2.y,1.0))+i.x+vec4(0.0,i1.x,i2.x,1.0));
  float n_=0.142857142857; vec3 ns=n_*D.wyz-D.xzx;
  vec4 j=p-49.0*floor(p*ns.z*ns.z); vec4 x_=floor(j*ns.z); vec4 y_=floor(j-7.0*x_);
  vec4 x=x_*ns.x+ns.yyyy; vec4 y=y_*ns.x+ns.yyyy; vec4 h=1.0-abs(x)-abs(y);
  vec4 b0=vec4(x.xy,y.xy); vec4 b1=vec4(x.zw,y.zw);
  vec4 s0=floor(b0)*2.0+1.0; vec4 s1=floor(b1)*2.0+1.0; vec4 sh=-step(h,vec4(0.0));
  vec4 a0=b0.xzyw+s0.xzyw*sh.xxyy; vec4 a1=b1.xzyw+s1.xzyw*sh.zzww;
  vec3 p0=vec3(a0.xy,h.x); vec3 p1=vec3(a0.zw,h.y); vec3 p2=vec3(a1.xy,h.z); vec3 p3=vec3(a1.zw,h.w);
  vec4 norm=taylorInvSqrt(vec4(dot(p0,p0),dot(p1,p1),dot(p2,p2),dot(p3,p3)));
  p0*=norm.x; p1*=norm.y; p2*=norm.z; p3*=norm.w;
  vec4 m=max(0.5-vec4(dot(x0,x0),dot(x1,x1),dot(x2,x2),dot(x3,x3)),0.0); m=m*m;
  return 105.0*dot(m*m,vec4(dot(p0,x0),dot(p1,x1),dot(p2,x2),dot(p3,x3)));
}
float fbm3(vec3 p){ return 0.55*snoise(p) + 0.28*snoise(p*2.03+7.1) + 0.14*snoise(p*4.11+3.7); }`;

/** Exp2 fog, the same curve three uses, for the hand-written shaders. */
const GLSL_FOG = /* glsl */ `
uniform vec3 uFogColor; uniform float uFogDensity;
vec3 applyFog(vec3 c, float depth){ float f = 1.0 - exp(-uFogDensity*uFogDensity*depth*depth); return mix(c, uFogColor, f); }`;

interface Block {
  gx: number;
  gz: number;
  r: number;
  zone: number;
  park: boolean;
}

interface Bldg {
  x: number;
  z: number;
  r: number;
  /** Unit direction away from ground zero. */
  dx: number;
  dz: number;
  hw: number;
  hd: number;
  h: number;
  kind: number;
  /** How hard the front hits it (1 near ground zero). */
  sev: number;
  /** How far a tower topples, radians. */
  tilt: number;
  dur: number;
  hitTau: number;
  /** Distance from the centre to the base edge it pivots on. */
  pr: number;
  /** Its pieces in the instanced mesh. */
  p0: number;
  pn: number;
  done: boolean;
}

/** A box of a building, relative to the building's base centre. */
interface PieceSpec {
  x: number;
  y: number;
  z: number;
  w: number;
  h: number;
  d: number;
  kind: number;
  tier: number;
  lit: number;
  base: number;
}

export class VictoryCinematic extends MatchIntro {
  /** Its own prepare() compiles and uploads everything; no split warm-up. */
  protected warmOnStart = false;
  private v!: VictoryOptions;
  private stage: Stage = 'reactor';
  private vt = 0;
  /** Blast clock; runs slower once the winner is on stage. */
  private tau = -1;
  private tauRate = 1;
  /** When the film opened: it opens on white (the board's critical glow) and
   *  fades out of it. */
  private openVt = 0;
  private hitAt = -1;
  private hitTau = -1;
  private hitDh = 0;
  private hitY = 0;
  private hitAz = 0;
  private lastDh = 0;
  private winnerAt = -1;
  private camPos = new Vector3();
  private camLook = new Vector3();
  private closing: Promise<void> | null = null;
  private fired = new Set<VictoryCue>();
  /** A white blink that hides a hard cut (Skip). */
  private cutFlash = 0;

  private composer: EffectComposer | null = null;
  private bloom: UnrealBloomPass | null = null;

  private world = new Group();
  private hemi!: HemisphereLight;
  private moonLight!: DirectionalLight;
  private moonGlow!: Sprite;
  private fireLight!: PointLight;
  private fireball!: Mesh;
  private fireMat!: ShaderMaterial;
  private fireGlow!: Sprite;
  private fireHalo!: Sprite;
  private flashGlow!: Sprite;
  private flare!: Sprite;
  private bombGlow!: Sprite;
  private trail!: Points;
  private trailPos!: Float32Array;
  private trailFilled = false;
  private pulses: Mesh[] = [];
  private shell!: Mesh;
  private shellMat!: ShaderMaterial;
  private shockMat!: ShaderMaterial;
  private scorch!: Mesh;
  private scorchMat!: MeshBasicMaterial;
  private haze!: Mesh;
  private hazeMat!: MeshBasicMaterial;
  private dome!: Sprite;
  private farClouds: { s: Sprite; base: Color }[] = [];
  /** The cloud the bomb falls out of: wisps streaming past it close up (the
   *  intro's fall, continued), and the layer whose underside it drops from. */
  private wisps: { s: Sprite; ox: number; oz: number; ph: number; sz: number; op: number }[] = [];
  private deck: { s: Sprite; w: number; op: number }[] = [];

  private blocks: Block[] = [];
  private blds: Bldg[] = [];
  /** Per piece: x, y, z, w, h, d, tier. */
  private pieceData!: Float32Array;
  private town!: InstancedMesh;
  private townMat!: ShaderMaterial;
  private hitCursor = 0;
  private doneCursor = 0;
  private lightsMat!: ShaderMaterial;
  private carsMat!: ShaderMaterial;
  private mastMat!: ShaderMaterial;
  private firesMat!: ShaderMaterial;
  private debris!: InstancedMesh;
  private D!: {
    n: number;
    next: number;
    used: number;
    pos: Float32Array;
    vel: Float32Array;
    rot: Float32Array;
    spin: Float32Array;
    size: Float32Array;
    rest: Uint8Array;
  };

  private puffMat!: ShaderMaterial;
  private puffGeo!: InstancedBufferGeometry;
  private puff!: Mesh;
  private P!: {
    n: number;
    kind: Uint8Array;
    a: Float32Array;
    b: Float32Array;
    c: Float32Array;
    d: Float32Array;
    s: Float32Array;
    rot: Float32Array;
    spin: Float32Array;
    tile: Float32Array;
    tone: Float32Array;
    /** SMOKE: the column's source x, z and the time it starts. */
    src: Float32Array;
    // per-frame scratch, then the instance attributes in sorted order
    px: Float32Array;
    py: Float32Array;
    pz: Float32Array;
    size: Float32Array;
    heat: Float32Array;
    alpha: Float32Array;
    depth: Float32Array;
    order: number[];
  };
  private embers!: Points;
  private emberVel!: Float32Array;
  private emberLife!: Float32Array;
  private emberLaunched = false;
  private rnd = seededRandom(1234);

  // Scratch.
  private _q = new Quaternion();
  private _v = new Vector3();
  private _v2 = new Vector3();
  private _s = new Vector3();
  private _m = new Matrix4();
  private _axis = new Vector3();
  private _e = new Euler();

  // Stage (DOM)
  private stageEl!: HTMLDivElement;
  private heroesEl!: HTMLDivElement;
  private dustEl!: HTMLDivElement;
  private heatEl!: HTMLDivElement;

  constructor(o: VictoryOptions) {
    // The reactor's orbs all burn in the winner's colour.
    super({ colors: [o.color, o.color, o.color, o.color], detail: o.detail });
    this.v = o;
    this.layer.classList.add('victory');
    this.buildVictory();
    this.buildStage();
    this.buildPost();
    if (o.short) {
      this.vt = DET_AT - 1.2;
      this.enterExit();
      this.fired.add('fall');
      this.tauRate = 1.3;
    }
    this.openVt = this.vt;
    this.flashTo(1);
    this.syncSkip();
  }

  /** The intro's own scene is not wanted; this builds its own once the
   *  options are in (the base constructor runs before they are). */
  protected build() {}

  // ---------- Public ----------
  /**
   * Compiles every shader and uploads every texture before the first frame,
   * so the cinematic never stalls when a new part of it comes into view.
   * Optional (start() works without it), but the difference is the hitch.
   */
  async prepare(): Promise<void> {
    if (!this.glAlive) return;
    const shown: Object3D[] = [];
    this.scene.traverse((o) => {
      if (!o.visible) {
        o.visible = true;
        shown.push(o);
      }
    });
    const was = this.puffGeo.instanceCount;
    this.puffGeo.instanceCount = 1;
    try {
      await this.renderer.compileAsync(this.scene, this.camera);
      if (!this.glAlive) return;
      for (const t of this.textures()) this.renderer.initTexture(t);
    } catch {
      // Compiled on first use instead.
    } finally {
      for (const o of shown) o.visible = false;
      this.puffGeo.instanceCount = was;
    }
  }

  /** Straight to the winner, or from the winner to the card. */
  skip() {
    if (this.stage === 'reactor' || this.stage === 'exit' || this.stage === 'blast') {
      this.vcue('skip');
      this.jumpToWinner();
    } else if (this.stage === 'winner') this.toBoard();
  }

  /** Fades away and gives the WebGL context back. */
  close(): Promise<void> {
    if (this.closing) return this.closing;
    this.stage = 'closed';
    this.syncSkip();
    this.layer.classList.add('leaving');
    this.closing = wait(340).then(() => {
      this.teardownGl();
      this.layer.remove();
    });
    return this.closing;
  }

  get isClosed(): boolean {
    return this.stage === 'closed';
  }

  // ---------- Frame ----------
  protected renderFrame() {
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  protected resize() {
    super.resize();
    const w = this.layer.clientWidth;
    const h = this.layer.clientHeight;
    if (w < 2 || h < 2 || !this.glAlive || !this.composer) return;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
  }

  // ---------- Choreography ----------
  protected step(dt: number) {
    if (this.stage === 'closed') return;
    this.vt += dt;
    const time = this.vt;
    this.animateGadgets(time);

    if (this.stage === 'reactor') this.stepReactor(dt, time);
    else if (this.stage === 'exit') this.stepExit(time);
    else this.stepBlast(dt, time);

    const cam = this.camera.position;
    this.sky.position.copy(cam);
    this.stars.position.copy(cam);
    this.moonGlow.position.copy(cam).addScaledVector(MOON_DIR, 1000);
    // Smoke fills the sky after the blast; a bright moon floating behind
    // the cloud only reads as a stray ball.
    this.moonGlow.visible = this.tau < 0.3;
    const pr = this.renderer.getPixelRatio();
    const pxScale = this.renderer.domElement.height / (2 * Math.tan(MathUtils.degToRad(this.camera.fov) / 2));
    for (const m of [this.lightsMat, this.carsMat, this.mastMat, this.firesMat]) {
      m.uniforms.uTime.value = time;
      m.uniforms.uPR.value = pr;
    }
    this.firesMat.uniforms.uScale.value = pxScale;
    this.townMat.uniforms.uTime.value = time;
    (this.embers.material as ShaderMaterial).uniforms.uPR.value = pr;
    (this.trail.material as ShaderMaterial).uniforms.uPR.value = pr;
  }

  private animateGadgets(time: number) {
    const lit = Math.floor(time * 12) % (this.leds.length + 2);
    this.leds.forEach((m, i) => m.color.setHex(i === lit || i === lit - 1 ? 0xff3355 : 0x2a0a10));
    this.glassTex.rotation = time * 2.4;
    this.noseLight.material.opacity = Math.sin(time * 22) > 0 ? 1 : 0.15;
  }

  /** Fusion: the core charges and fires rings down the chamber as the camera
   *  backs away towards the porthole. */
  private stepReactor(dt: number, time: number) {
    const t = this.vt;
    this.vcue('critical');
    if (t > EXIT_AT - 0.7) this.vcue('exit');
    const back = easeIn(clamp01((t - 0.7) / (EXIT_AT - 0.7)));
    const z = 3.1 + 0.3 * Math.min(t, EXIT_AT) + 12 * back;
    this.camera.position.set(INSIDE.x, INSIDE.y, INSIDE.z + z);
    const roll = 0.9 * (1 - ease(clamp01(t / EXIT_AT)));
    this.camera.up.set(Math.sin(roll), Math.cos(roll), 0);
    this.camera.lookAt(INSIDE.x, INSIDE.y, INSIDE.z);

    const charge = clamp01(t / EXIT_AT);
    const pulse = 1.4 + 0.75 * charge + 0.16 * Math.sin(time * 31) + 0.08 * Math.sin(time * 13);
    this.core.scale.setScalar(pulse);
    this.core.rotation.y += dt * (6 + 10 * charge);
    this.core.rotation.x += dt * 2.3;
    for (const m of this.coreMats) m.emissiveIntensity = 1.6 + 1.4 * charge + 0.6 * Math.sin(time * 27);
    this.coreHalo.scale.setScalar(7 + 4 * charge + 1.5 * Math.sin(time * 19));
    this.coreHalo.material.color.set(this.v.color).lerp(new Color(0xffffff), 0.35 + 0.4 * charge);
    this.orbits.forEach((o, i) => (o.rotation.z += dt * (10 + i * 2 + 12 * charge)));
    this.cage.rotation.y -= dt * 3;
    this.cage.rotation.x += dt * 0.8;
    this.gyros.forEach((g, i) => {
      g.rotation.x += dt * (i ? -5 : 4);
      g.rotation.y += dt * 1.5;
    });
    this.motes.rotation.z += dt * 2.2;
    if (++this.arcTick % 2 === 0) this.redrawArcs();
    const alarm = Math.floor(time * 8) % 2 === 0;
    this.rings.forEach((r, i) => {
      const m = r.material as MeshBasicMaterial;
      m.color.setHex(alarm === (i % 2 === 0) ? 0xff3355 : this.v.color);
      m.opacity = 0.5 + 0.5 * Math.sin(time * 24 - i * 1.1);
    });

    // Fusion rings: born at the core, racing down the chamber past the lens.
    let pf = 0;
    this.pulses.forEach((m, i) => {
      const k = (t - (0.25 + i * 0.45)) / 0.8;
      m.visible = k >= 0 && k <= 1;
      if (!m.visible) return;
      m.position.set(0, 0, 0.4 + 19 * k * k);
      m.scale.setScalar(0.45 + 2.35 * easeOut(k));
      (m.material as MeshBasicMaterial).opacity = Math.pow(1 - k, 1.3);
      pf = Math.max(pf, Math.exp(-k * 9));
    });

    const open = this.openWhite(t);
    const white = sstep(EXIT_AT - 0.3, EXIT_AT, t);
    this.flashTo(Math.max(open, white, pf * 0.2));
    if (this.bloom) {
      this.bloom.threshold = 1.4;
      this.bloom.strength = 0.3 + 0.4 * pf;
    }
    if (t >= EXIT_AT) this.enterExit();
  }

  private enterExit() {
    this.stage = 'exit';
    this.inside.visible = false;
    this.skyGroup.visible = true;
    this.camera.up.set(0, 1, 0);
    this.camera.far = 9000;
    this.camera.updateProjectionMatrix();
    // Opening here (a short cut, or the end of the reactor) means their sounds
    // are past or never wanted.
    for (const c of ['critical', 'exit'] as VictoryCue[]) this.fired.add(c);
  }

  /** One continuous pull-back: from the porthole glass to high above the
   *  city, while the bomb falls away from the lens towards it. */
  private stepExit(time: number) {
    const t = this.vt;
    const u = clamp01((t - EXIT_AT) / (DET_AT - EXIT_AT));
    if (t > EXIT_AT + 0.3) this.vcue('fall');
    const y = BURST_H + FALL_H * (1 - (0.55 * u + 0.45 * u * u));
    const shudder = 0.006 + 0.03 * u * u;
    this.bomb.position.set(Math.sin(time * 71) * shudder, y, Math.sin(time * 63 + 1) * shudder);
    this.bomb.rotation.set(0.02 * Math.sin(time * 5), 0, -Math.PI + 0.02 * Math.sin(time * 4));

    const d = this.exitPose(t, this.camPos, this.camLook);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);
    this.camera.near = Math.min(3, Math.max(0.04, d * 0.02));
    this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();

    // Light pours out of the porthole; seen from afar the bomb is a falling
    // star with a tail.
    this.glass.color.setScalar(1.6 + 3 * u);
    const dist = this.camera.position.distanceTo(this.bomb.position);
    const g = Math.pow(u, 1.6);
    this.bombGlow.position.copy(this.bomb.position);
    this.bombGlow.scale.setScalar(Math.max(1.4, dist * 0.032) * (1 + 1.6 * g) * (1 + 0.06 * Math.sin(time * 40)));
    this.bombGlow.material.opacity = 0.4 + 0.6 * g;
    this.updateTrail(dist);

    this.updateExitClouds(u, d, time);
    this.flashTo(Math.max(0, 1 - (t - EXIT_AT) / 0.35, this.openWhite(t)));
    if (this.bloom) {
      this.bloom.threshold = 1.0;
      this.bloom.strength = 0.5;
    }
    if (t >= DET_AT) this.enterBlast();
  }

  /** The camera on its way out, as a function of time: distance grows
   *  exponentially (a steady sense of speed), the orbit swings from below the
   *  bomb to above it, and the aim hands over from the porthole to the burst
   *  point without ever losing the bomb. Returns the distance. */
  private exitPose(t: number, pos: Vector3, look: Vector3): number {
    const u = clamp01((t - EXIT_AT) / (DET_AT - EXIT_AT));
    const z = smoother(u);
    const d = 0.69 * Math.pow(CAM_END.d / 0.69, z);
    const el = -0.37 + (CAM_END.el + 0.37) * z;
    const az = CAM_END.az * z + DRIFT * (t - EXIT_AT);
    const b = this.bomb.position;
    const off = this._v.subVectors(FOCUS_END, b);
    const len = Math.max(1e-3, off.length());
    const w = sstep(0.25, 0.75, u) * Math.min(1, (0.3 * d) / len);
    const focus = this._v2.copy(b).addScaledVector(off, w);
    pos.set(focus.x + d * Math.cos(el) * Math.sin(az), focus.y + d * Math.sin(el), focus.z + d * Math.cos(el) * Math.cos(az));
    // The bomb hangs nose-down: its porthole is below its centre.
    look.set(b.x, b.y - PORTHOLE.y, b.z + PORTHOLE.z).lerp(focus, sstep(0, 0.2, u));
    return d;
  }

  /**
   * Clouds on the way out. Close up, wisps stream up past the bomb as it
   * falls, sized to the camera's distance so they read the same however far
   * back it has pulled; they thin out as the bomb leaves the cloud. Behind,
   * the layer it fell from hangs over the city, each puff fading as the lens
   * nears it rather than filling the screen with a flat sprite.
   */
  private updateExitClouds(u: number, d: number, time: number) {
    const b = this.bomb.position;
    const cam = this.camera.position;
    const S = Math.max(1.1, d * 0.9);
    const thin = 1 - sstep(0.32, 0.62, u);
    for (const w of this.wisps) {
      const k = (w.ph + time * 0.55) % 1;
      const oy = (k * 2 - 1) * 4;
      w.s.position.set(b.x + w.ox * S, b.y + oy * S, b.z + w.oz * S);
      const size = w.sz * S;
      w.s.scale.set(size, size * 0.62, 1);
      const near = sstep(size * 0.25, size * 0.8, w.s.position.distanceTo(cam));
      const ends = sstep(0, 0.15, k) * (1 - sstep(0.85, 1, k));
      w.s.material.opacity = w.op * thin * near * ends;
      w.s.visible = w.s.material.opacity > 0.004;
    }
    const show = sstep(0.05, 0.3, u);
    for (const c of this.deck) {
      const near = sstep(c.w * 0.35, c.w * 1.1, c.s.position.distanceTo(cam));
      c.s.material.opacity = c.op * show * near;
      c.s.visible = c.s.material.opacity > 0.004;
    }
  }

  /** The flash burns the cloud layer off. */
  private fadeExitClouds(tau: number) {
    const k = 1 - sstep(0.05, 0.9, tau);
    for (const w of this.wisps) w.s.visible = false;
    for (const c of this.deck) {
      c.s.material.opacity = c.op * k;
      c.s.visible = k > 0.004;
    }
  }

  private updateTrail(dist: number) {
    const p = this.trailPos;
    const b = this.bomb.position;
    if (!this.trailFilled) {
      for (let i = 0; i < p.length; i += 3) p.set([b.x, b.y, b.z], i);
      this.trailFilled = true;
    } else {
      p.copyWithin(3, 0, p.length - 3);
      p[0] = b.x;
      p[1] = b.y;
      p[2] = b.z;
    }
    const attr = this.trail.geometry.attributes.position as Float32BufferAttribute;
    attr.needsUpdate = true;
    (this.trail.material as ShaderMaterial).uniforms.uOn.value = sstep(4, 30, dist);
  }

  private enterBlast() {
    this.stage = 'blast';
    this.tau = this.vt - DET_AT;
    this.bomb.visible = false;
    this.bombGlow.visible = false;
    this.trail.visible = false;
    this.camera.near = 1;
    this.camera.far = 9000;
    this.camera.updateProjectionMatrix();
    this.layer.classList.add('vc-blast');
    this.vcue('blast');
  }

  private stepBlast(dt: number, time: number) {
    // Slow motion once the winner is up: the cloud keeps billowing behind them.
    if (this.stage !== 'blast') this.tauRate += (0.4 - this.tauRate) * Math.min(1, dt * 1.5);
    this.tau += dt * this.tauRate;
    const tau = this.tau;

    this.updateFireball(tau, time);
    this.updateFlash(tau);
    if (this.deck[0]?.s.visible || this.wisps[0]?.s.visible) this.fadeExitClouds(tau);
    this.updateCity(tau);
    this.updateDebris(dt);
    this.updateEmbers(dt, tau);
    this.blastCamera(tau);

    // The front catches the camera.
    if (this.stage === 'blast' && this.hitAt < 0 && (shockR(tau) >= this.lastDh - 10 || tau > 11)) this.onShockHit();
    if (this.stage === 'blast' && this.hitAt >= 0 && this.vt - this.hitAt >= HIT_TO_WINNER) this.toWinner();
    const hold = WINNER_HOLD * (this.v.short ? 0.8 : 1);
    if (this.stage === 'winner' && this.vt - this.winnerAt >= hold) this.toBoard();

    this.cutFlash = Math.max(0, this.cutFlash - dt * 2.2);
    this.updatePuffs(tau);
    this.updateDust();
  }

  private onShockHit() {
    if (this.hitAt >= 0) return;
    this.hitAt = this.vt;
    this.hitTau = this.tau;
    this.hitDh = this.lastDh;
    this.hitY = preY(this.tau);
    this.hitAz = preAz(this.tau);
    this.vcue('shock');
  }

  /**
   * The camera through the blast: drifting back and down as the cloud grows,
   * aimed so the top of the cloud stays near the top of the frame and ground
   * zero stays in it; shoved back when the front hits, then settling on the
   * closing frame (portrait leaves the lower part of the screen for the
   * winner). All of it smooth functions of time, so there are no jumps.
   */
  private blastCamera(tau: number) {
    const portrait = this.portrait;
    let halfV = MathUtils.degToRad(this.baseFov) / 2;
    let Dh: number;
    let y: number;
    let az: number;
    let frameK = 0.72;
    if (this.hitAt < 0) {
      Dh = preDh(tau, portrait);
      y = preY(tau);
      az = preAz(tau);
      this.lastDh = Dh;
    } else {
      const since = this.vt - this.hitAt;
      const s = ease(clamp01(since / 2.4));
      const shove = easeOut(Math.min(1, since / 0.35));
      Dh = this.hitDh + 60 * shove + 50 * s;
      y = this.hitY - 20 * s;
      az = this.hitAz + DRIFT * (tau - this.hitTau) + 0.03 * s;
      if (portrait) frameK += 0.04 * s;
    }
    this.camPos.set(Math.sin(az) * Dh, y, Math.cos(az) * Dh);
    const fireTop = capY(tau) - 0.15 * tubeR(tau) + fireR(tau);
    const top = Math.max(capY(tau) + (1.35 * tubeR(tau) + 40) * sstep(0.2, 1.6, tau), fireTop);
    const angTop = Math.atan2(top - y, Dh);
    const angGz = Math.atan2(-y, Dh);
    // On a wide screen there is little height: widen the lens as the cloud
    // grows, so its top and the wrecked city below both stay in shot.
    const need = Math.min((angTop - angGz) / (frameK + 0.8), halfV * 1.55);
    if (need > halfV) halfV = need;
    const fov = MathUtils.radToDeg(halfV * 2);
    if (Math.abs(this.camera.fov - fov) > 1e-3) {
      this.camera.fov = fov;
      this.camera.updateProjectionMatrix();
    }
    const ang = Math.min(angTop - frameK * halfV, angGz + 0.95 * halfV);
    const aimY = y + Dh * Math.tan(ang);
    this.camLook.set(0, FOCUS_END.y + (aimY - FOCUS_END.y) * sstep(0, 2.6, tau), 0);

    // Shake: slow and rolling (a heavy camera, not a buzz) — the ground
    // rumble after the flash, rising as the front closes in, and the kick of
    // the hit itself, which is sharper and dies away.
    let amp = 1.4 * sstep(0.15, 0.6, tau) * (1 - 0.7 * sstep(2, 6, tau));
    if (this.hitAt < 0) amp += 6 * Math.exp(-Math.max(0, Dh - shockR(tau)) / 120);
    const kick = this.hitAt >= 0 ? 16 * Math.exp(-(this.vt - this.hitAt) / 0.5) : 0;
    const T = this.vt * Math.PI * 2;
    const jx = Math.sin(T * 2.1) * 0.5 + Math.sin(T * 3.3 + 1.3) * 0.35 + Math.sin(T * 4.7 + 0.4) * 0.15;
    const jy = Math.sin(T * 2.6 + 0.7) * 0.5 + Math.sin(T * 3.9 + 2.0) * 0.35 + Math.sin(T * 5.3 + 1.1) * 0.15;
    const kx = Math.sin(T * 8.3) * 0.6 + Math.sin(T * 11.7 + 0.5) * 0.4;
    const ky = Math.sin(T * 9.1 + 1.7) * 0.6 + Math.sin(T * 12.9) * 0.4;
    const ox = jx * amp + kx * kick;
    const oy = (jy * amp + ky * kick) * 0.7;
    this.camera.position.set(this.camPos.x + ox * Math.cos(az), this.camPos.y + oy, this.camPos.z - ox * Math.sin(az));
    this.look.set(this.camLook.x, this.camLook.y + oy * 0.4, this.camLook.z);
    const roll = ox / 420;
    this.camera.up.set(Math.sin(roll) * Math.cos(az), Math.cos(roll), -Math.sin(roll) * Math.sin(az));
    this.camera.lookAt(this.look);
  }

  private updateFlash(tau: number) {
    const f = tau < 0 ? 0 : Math.exp(-tau / 0.12) + 0.35 * Math.exp(-tau / 0.8);
    const heat = fireHeat(tau);
    this.renderer.toneMappingExposure = 1.0 + 0.9 * f;
    this.hemi.intensity = 0.45 + 3 * f;
    this.flashGlow.material.opacity = Math.min(1, f * 0.9);
    this.flashGlow.scale.setScalar(500 + 2000 * f);
    this.flashGlow.position.set(0, BURST_H, 0);
    // The lens flare of the flash: a long horizontal streak.
    const fl = Math.exp(-tau / 0.7);
    this.flare.material.opacity = 0.85 * fl;
    this.flare.scale.set(3400 * (0.55 + 0.45 * Math.exp(-tau / 1.2)), 90 * (0.5 + 0.5 * fl), 1);
    this.flare.position.copy(this.fireball.position);
    this.flare.visible = fl > 0.01;
    this.puffMat.uniforms.uFlash.value = f * 2.5;
    const tu = this.townMat.uniforms;
    tu.uFlash.value = f * 2.5;
    tu.uTherm.value = 3 * Math.exp(-tau / 0.45);
    tu.uScorch.value = sstep(0.05, 1.4, tau);
    const out = tau < 0 ? 0 : clamp01((tau - 0.1) / 1.1);
    tu.uOut.value = out;
    this.lightsMat.uniforms.uOut.value = out;
    this.carsMat.uniforms.uOut.value = out;
    this.mastMat.uniforms.uOut.value = out;
    this.lightsMat.uniforms.uFlash.value = f;
    this.carsMat.uniforms.uFlash.value = f;
    if (this.bloom) this.bloom.strength = 0.5 + 0.35 * f + 0.25 * Math.min(1, heat);
    // The far clouds catch the flash, then the fireball's glow.
    const fc = this.fireGlow.material.color;
    for (const c of this.farClouds) {
      const k = 0.12 * heat * heat + 1.6 * f;
      c.s.material.color.setRGB(c.base.r + fc.r * k, c.base.g + fc.g * k, c.base.b + fc.b * k);
    }
    // The DOM flash: white at the detonation, gone within half a second.
    if (this.stage === 'blast' && this.hitAt < 0) this.flashTo(clamp01(Math.exp(-tau / 0.1) * 1.1));
  }

  private updateFireball(tau: number, time: number) {
    const heat = fireHeat(tau);
    const r = Math.max(0.01, fireR(tau));
    const cy = capY(tau) - 0.15 * tubeR(tau);
    this.fireball.position.set(0, cy, 0);
    this.fireball.scale.setScalar(r);
    // Once the cloud has swallowed it, the ball itself is gone; its light
    // lives on in the cap.
    this.fireball.visible = r > 1;
    const gr = Math.max(r, 60 * sstep(0, 0.4, tau));
    this.fireball.rotation.y = time * 0.25;
    this.fireMat.uniforms.uTime.value = time;
    this.fireMat.uniforms.uHeat.value = heat;

    const col = bbColor(heat);
    const norm = col.multiplyScalar(1 / Math.max(col.r, 0.001));
    this.fireGlow.position.copy(this.fireball.position);
    this.fireGlow.scale.setScalar(gr * 2.6 + 30);
    this.fireGlow.material.color.copy(norm);
    this.fireGlow.material.opacity = Math.min(1, 0.35 + heat * 0.55) * (0.35 + 0.65 * (1 - sstep(2, 5, tau)));
    this.fireHalo.position.copy(this.fireball.position);
    this.fireHalo.scale.setScalar(gr * 6 + 260);
    this.fireHalo.material.color.copy(norm);
    this.fireHalo.material.opacity = Math.min(0.8, 0.12 + heat * 0.35);

    // The fireball lights the land and the underside of its own cloud.
    this.fireLight.position.copy(this.fireball.position);
    this.fireLight.color.copy(norm);
    this.fireLight.intensity = 600 * heat * heat + 90 * heat + 3000 * Math.exp(-tau / 0.15);
    const u = this.puffMat.uniforms;
    (u.uFirePos.value as Vector3).copy(this.fireball.position);
    (u.uFireCol.value as Color).copy(norm);
    u.uFireI.value = 0.25 + 2.2 * heat * heat + 9 * Math.exp(-tau / 0.15);
    const tu = this.townMat.uniforms;
    (tu.uFirePos.value as Vector3).copy(this.fireball.position);
    (tu.uFireCol.value as Color).copy(norm);
    tu.uFireI.value = 0.3 + 1.8 * heat * heat;

    // Condensation dome (the Wilson cloud): a ghost shell racing outwards.
    const sr = Math.min(shockR(tau) * 0.85, 700);
    this.shell.scale.setScalar(Math.max(1, sr));
    this.shell.position.set(0, BURST_H * 0.5, 0);
    this.shellMat.uniforms.uA.value = 0.24 * sstep(0.06, 0.25, tau) * (1 - sstep(0.4, 1.3, tau));
    this.shell.visible = this.shellMat.uniforms.uA.value > 0.003;

    // The ground under the burst: glows, then scorches.
    this.scorch.scale.setScalar(160 + 340 * (1 - Math.exp(-tau / 1)));
    this.scorchMat.opacity = Math.min(1, 0.15 + heat * 0.7);
    this.scorchMat.color.copy(norm);
  }

  /** The front runs out across the city: lights die, buildings go. */
  private updateCity(tau: number) {
    const R = shockR(tau);
    this.townMat.uniforms.uShock.value = R;
    this.lightsMat.uniforms.uShock.value = R;
    this.carsMat.uniforms.uShock.value = R;
    this.mastMat.uniforms.uShock.value = R;
    this.firesMat.uniforms.uTau.value = tau;
    this.shockMat.uniforms.uR.value = R;
    this.hazeMat.opacity = 0.22 * (1 - 0.95 * sstep(0.1, 1.2, tau));
    this.dome.material.opacity = 0.16 * (1 - 0.95 * sstep(0.1, 1.2, tau));

    const blds = this.blds;
    while (this.hitCursor < blds.length && blds[this.hitCursor].hitTau <= tau) {
      const b = blds[this.hitCursor++];
      // After a Skip the past is not replayed as a hail of debris.
      if (tau - b.hitTau > 1.5) continue;
      if (b.kind === TOWER) this.spawnDebris(b, 0, b.h, 4, 1.2, 4.5);
      else if (b.kind === MID && this.rnd() < 0.6) this.spawnDebris(b, 0, b.h, 1, 0.8, 3);
      else if (this.rnd() < 0.15) this.spawnDebris(b, 0, b.h, 1, 0.6, 2);
    }
    let touched = false;
    for (let i = this.doneCursor; i < this.hitCursor; i++) {
      const b = blds[i];
      if (b.done) continue;
      const q = clamp01((tau - b.hitTau) / b.dur);
      this.poseBuilding(b, q);
      touched = true;
      if (q >= 1) {
        b.done = true;
        // A toppled tower lands: a burst of wreckage where its top hits.
        if (b.kind === TOWER && b.sev > 0.55 && tau - b.hitTau - b.dur < 1) {
          const reach = b.h * Math.sin(b.tilt) * 0.8;
          this.spawnDebris({ ...b, x: b.x + b.dx * reach, z: b.z + b.dz * reach, hw: 12, hd: 12 }, 0, 8, 6, 0.5, 4);
        }
      }
    }
    while (this.doneCursor < this.hitCursor && blds[this.doneCursor].done) this.doneCursor++;
    if (touched) this.town.instanceMatrix.needsUpdate = true;
  }

  /** A building at q (0 standing … 1 down): towers fall like trees, away
   *  from ground zero, their upper tiers bending off; mid-rises pancake;
   *  houses are flattened and shoved. */
  private poseBuilding(b: Bldg, q: number) {
    const e = b.kind === TOWER ? easeIn(q) : 1 - (1 - q) * (1 - q);
    let angle = 0;
    let flat = 0;
    let push = 0;
    let sink = 0;
    if (b.kind === TOWER) {
      angle = b.tilt * e;
      sink = b.h * 0.1 * b.sev * q;
      flat = 0.3 * b.sev * e;
    } else if (b.kind === MID) {
      flat = 0.8 * b.sev * e;
      push = 5 * b.sev * e;
      angle = 0.1 * b.sev * e;
    } else {
      flat = 0.85 * b.sev * e;
      push = 10 * b.sev * e;
      angle = 0.3 * b.sev * e;
    }
    const axis = this._axis.set(b.dz, 0, -b.dx);
    const px = b.dx * b.pr;
    const pz = b.dz * b.pr;
    const sy = 1 - flat;
    const pd = this.pieceData;
    for (let j = b.p0; j < b.p0 + b.pn; j++) {
      const k = j * 7;
      this._q.setFromAxisAngle(axis, angle * (1 + 0.25 * pd[k + 6] * q));
      this._v.set(pd[k] - px, pd[k + 1] * sy, pd[k + 2] - pz).applyQuaternion(this._q);
      this._v.x += b.x + px + b.dx * push;
      this._v.y -= sink;
      this._v.z += b.z + pz + b.dz * push;
      this._s.set(pd[k + 3], Math.max(0.3, pd[k + 4] * sy), pd[k + 5]);
      this._m.compose(this._v, this._q, this._s);
      this.town.setMatrixAt(j, this._m);
    }
  }

  private spawnDebris(b: Pick<Bldg, 'x' | 'z' | 'hw' | 'hd' | 'dx' | 'dz' | 'sev'>, y0: number, y1: number, count: number, power: number, sizeMax: number) {
    const D = this.D;
    const rnd = this.rnd;
    for (let k = 0; k < count; k++) {
      const i = D.next;
      D.next = (D.next + 1) % D.n;
      D.used = Math.max(D.used, i + 1);
      const sp = (40 + rnd() * 110) * power * (0.4 + 0.6 * b.sev);
      D.pos.set([b.x + (rnd() - 0.5) * 2 * b.hw, y0 + rnd() * (y1 - y0), b.z + (rnd() - 0.5) * 2 * b.hd], i * 3);
      D.vel.set([b.dx * sp + (rnd() - 0.5) * sp * 0.6, (20 + rnd() * 70) * power, b.dz * sp + (rnd() - 0.5) * sp * 0.6], i * 3);
      D.rot.set([rnd() * 6, rnd() * 6, rnd() * 6], i * 3);
      D.spin.set([(rnd() - 0.5) * 8, (rnd() - 0.5) * 8, (rnd() - 0.5) * 8], i * 3);
      D.size[i] = 0.8 + rnd() * sizeMax;
      D.rest[i] = 0;
    }
  }

  private updateDebris(dt: number) {
    const D = this.D;
    if (D.used === 0) return;
    let moved = false;
    for (let i = 0; i < D.used; i++) {
      if (D.rest[i]) continue;
      moved = true;
      const k = i * 3;
      D.vel[k + 1] -= 70 * dt;
      D.pos[k] += D.vel[k] * dt;
      D.pos[k + 1] += D.vel[k + 1] * dt;
      D.pos[k + 2] += D.vel[k + 2] * dt;
      const half = D.size[i] * 0.4;
      if (D.pos[k + 1] < half) {
        D.pos[k + 1] = half;
        D.vel[k + 1] *= -0.25;
        D.vel[k] *= 0.55;
        D.vel[k + 2] *= 0.55;
        for (let a = 0; a < 3; a++) D.spin[k + a] *= 0.5;
        if (Math.abs(D.vel[k + 1]) < 3 && Math.hypot(D.vel[k], D.vel[k + 2]) < 3) D.rest[i] = 1;
      }
      for (let a = 0; a < 3; a++) D.rot[k + a] += D.spin[k + a] * dt;
      this._e.set(D.rot[k], D.rot[k + 1], D.rot[k + 2]);
      this._q.setFromEuler(this._e);
      this._v.set(D.pos[k], D.pos[k + 1], D.pos[k + 2]);
      this._s.set(D.size[i], D.size[i] * 0.6, D.size[i] * 0.8);
      this._m.compose(this._v, this._q, this._s);
      this.debris.setMatrixAt(i, this._m);
    }
    this.debris.count = D.used;
    if (moved) this.debris.instanceMatrix.needsUpdate = true;
  }

  private updateEmbers(dt: number, tau: number) {
    const g = this.embers.geometry;
    const pos = g.attributes.position as Float32BufferAttribute;
    const heat = g.attributes.aHeat as Float32BufferAttribute;
    const n = this.emberLife.length;
    const rnd = this.rnd;
    if (!this.emberLaunched && tau >= 0) {
      this.emberLaunched = true;
      for (let i = 0; i < n; i++) {
        const a = rnd() * Math.PI * 2;
        const up = 0.55 + rnd() * 0.45;
        const sp = 100 + rnd() * 260;
        const h = Math.sqrt(1 - up * up);
        this.emberVel.set([Math.cos(a) * h * sp, up * sp, Math.sin(a) * h * sp], i * 3);
        pos.setXYZ(i, (rnd() - 0.5) * 60, BURST_H + (rnd() - 0.5) * 60, (rnd() - 0.5) * 60);
        this.emberLife[i] = 1 + rnd() * 1.8;
      }
    }
    if (!this.emberLaunched) return;
    const drag = Math.exp(-0.8 * dt);
    for (let i = 0; i < n; i++) {
      const v = this.emberVel;
      v[i * 3] *= drag;
      v[i * 3 + 1] = v[i * 3 + 1] * drag - 50 * dt;
      v[i * 3 + 2] *= drag;
      pos.setXYZ(i, pos.getX(i) + v[i * 3] * dt, Math.max(0.5, pos.getY(i) + v[i * 3 + 1] * dt), pos.getZ(i) + v[i * 3 + 2] * dt);
      heat.setX(i, clamp01(1 - tau / this.emberLife[i]) * 1.2);
    }
    pos.needsUpdate = true;
    heat.needsUpdate = true;
  }

  private updatePuffs(tau: number) {
    const P = this.P;
    const fh = fireHeat(tau);
    const H = capY(tau);
    const R = ringR(tau);
    const r = tubeR(tau);
    const Rs = shockR(tau);
    // The fireball holds the stage for the first second or so; then smoke
    // closes round it and the cap rolls up, and the stem reaches the ground.
    const capVis = sstep(0.4, 2.2, tau);
    const grow = sstep(0.5, 4.5, tau);
    // The cap and the top of the stem keep glowing from inside long after
    // the fireball itself has dimmed.
    const fhC = fh + 0.3 * Math.exp(-tau / 14) * sstep(0.3, 1.5, tau);
    const stemTop = H - 0.6 * r;
    const condEnv = sstep(1.6, 2.8, tau) * (1 - sstep(5.5, 9.5, tau));
    const condR = 100 + 340 * sstep(1.6, 7, tau);
    const wallVis = sstep(0.04, 0.3, tau) * (1 - sstep(1800, 2600, Rs));
    const TAU = Math.PI * 2;
    const cam = this.camera.position;
    const dir = this._v;
    this.camera.getWorldDirection(dir);

    for (let i = 0; i < P.n; i++) {
      const A = P.a[i];
      const B = P.b[i];
      const C = P.c[i];
      const D = P.d[i];
      const S = P.s[i];
      let x = 0;
      let y = 0;
      let z = 0;
      let size = 0;
      let heat = 0;
      let alpha = 0;
      switch (P.kind[i]) {
        case CAP: {
          const th = A * TAU + tau * 0.02;
          const ph = B * TAU - tau * 0.4 * (0.8 + 0.4 * D);
          const rho = 0.42 + 0.62 * C;
          const rr = R + r * rho * Math.cos(ph);
          x = rr * Math.cos(th);
          z = rr * Math.sin(th);
          y = H + r * rho * Math.sin(ph) * 0.78;
          size = (16 + 0.74 * r) * S * (0.35 + 0.65 * capVis);
          // Hottest in the core and along the underside, where the fireball
          // is still rolling up into it.
          const under = 0.5 - 0.5 * Math.sin(ph);
          heat = fhC * Math.pow(Math.max(0, 1.15 - rho), 1.6) * (0.15 + 0.85 * under * under) * 1.15;
          alpha = 0.88 * capVis;
          break;
        }
        case STEM: {
          const s = (A + tau * 0.08) % 1;
          // The column joins the ground to the cap from the first moment —
          // the fireball drags the dust up behind it — and thickens as it feeds.
          y = s * stemTop;
          const rs = (44 + 30 * (1 - s)) * (0.55 + 0.45 * grow) + 130 * Math.exp(-y / 50) * (0.4 + 0.6 * grow) + 95 * sstep(0.72, 1, s);
          const th = B * TAU + tau * 0.25 * (1 - s);
          const rho = Math.sqrt(C);
          x = rs * rho * Math.cos(th);
          z = rs * rho * Math.sin(th);
          size = (26 + rs * 1.0) * S * (0.6 + 0.4 * grow);
          heat = fhC * 0.75 * sstep(0.6, 1, s) + fh * 0.3 * Math.exp(-y / 30) * Math.exp(-tau / 2);
          alpha = 0.9 * sstep(0.15, 0.7, tau) * sstep(0, 0.04, s);
          break;
        }
        case SKIRT: {
          // The base surge: a broad, rolling bank of dust round the foot.
          const rb = (40 + 620 * Math.pow(C, 0.7)) * (1 - Math.exp(-tau / 2.6));
          const th = A * TAU + tau * 0.04;
          x = rb * Math.cos(th);
          z = rb * Math.sin(th);
          y = 4 + D * (40 + 70 * (1 - C)) * (1 - Math.exp(-tau / 1.8)) + rb * 0.04;
          size = (44 + 84 * S) * (0.5 + 0.5 * Math.min(1, tau));
          heat = fh * 0.4 * Math.exp(-rb / 110);
          alpha = 0.85 * sstep(0.08, 0.6, tau);
          break;
        }
        case WALL: {
          const behind = C * 70;
          const rw = Math.max(0, Rs - behind);
          const th = A * TAU;
          x = rw * Math.cos(th);
          z = rw * Math.sin(th);
          y = 2 + D * (10 + 0.03 * Rs) + behind * 0.35;
          size = 18 + 0.05 * Rs + 18 * S;
          alpha = 0.78 * wallVis * (1 - 0.6 * C);
          break;
        }
        case COND: {
          const rc = condR * (0.86 + 0.28 * C);
          const th = A * TAU + tau * 0.03;
          x = rc * Math.cos(th);
          z = rc * Math.sin(th);
          y = H * 0.55 + (D - 0.5) * 30;
          size = (44 + 36 * S) * (0.7 + 0.3 * condEnv);
          alpha = 0.09 * condEnv;
          size *= 1.6;
          break;
        }
        case SMOKE: {
          // A column off a wrecked building, leaning downwind, building up
          // from the ground once the building has gone.
          const k = i * 3;
          const age = tau - P.src[k + 2];
          const sr = age / 7 - A;
          if (sr < 0) break;
          const s = sr % 1;
          const Hc = 140 + 240 * D;
          const h = s * Hc;
          const spread = (B - 0.5) * (8 + 40 * s);
          x = P.src[k] + WIND.x * h * 0.55 + spread * WIND.z;
          z = P.src[k + 1] + WIND.z * h * 0.55 - spread * WIND.x;
          y = 6 + h + (C - 0.5) * 10 * s;
          size = (12 + 64 * s) * S;
          heat = 0.55 * (1 - sstep(0, 0.22, s));
          alpha = 0.72 * sstep(0, 0.06, s) * (1 - sstep(0.55, 1, s)) * sstep(0, 1.2, age);
          break;
        }
        case PALL: {
          // Low smoke and dust lying over everything the front has crossed.
          const r0 = 70 + 1280 * Math.sqrt(C);
          const age = tau - shockAt(r0);
          if (age <= 0) break;
          const th = A * TAU;
          const rr = r0 + 30 * Math.min(age, 4);
          x = rr * Math.cos(th);
          z = rr * Math.sin(th);
          y = 8 + 26 * D + 3 * Math.min(age, 6);
          size = (46 + 64 * S) * (0.6 + 0.4 * sstep(0, 3, age));
          heat = 0.06;
          alpha = 0.42 * sstep(0, 1.5, age);
          break;
        }
      }
      const depth = (x - cam.x) * dir.x + (y - cam.y) * dir.y + (z - cam.z) * dir.z;
      // Nothing huge and see-through right in front of the lens.
      alpha *= sstep(6, 60, depth);
      P.px[i] = x;
      P.py[i] = y;
      P.pz[i] = z;
      P.size[i] = size;
      P.heat[i] = heat;
      P.alpha[i] = alpha;
      P.depth[i] = alpha > 0.002 ? depth : -1e9;
    }
    P.order.sort((p, q) => P.depth[q] - P.depth[p]);

    const g = this.puffGeo;
    const aPos = g.attributes.iPos as InstancedBufferAttribute;
    const aSize = g.attributes.iSize as InstancedBufferAttribute;
    const aRot = g.attributes.iRot as InstancedBufferAttribute;
    const aHeat = g.attributes.iHeat as InstancedBufferAttribute;
    const aAlpha = g.attributes.iAlpha as InstancedBufferAttribute;
    const aTone = g.attributes.iTone as InstancedBufferAttribute;
    const aTile = g.attributes.iTile as InstancedBufferAttribute;
    let live = 0;
    for (const i of P.order) {
      if (P.depth[i] <= -1e8) break;
      aPos.setXYZ(live, P.px[i], P.py[i], P.pz[i]);
      aSize.setX(live, P.size[i]);
      aRot.setX(live, P.rot[i] + tau * P.spin[i]);
      aHeat.setX(live, P.heat[i]);
      aAlpha.setX(live, P.alpha[i]);
      aTone.setX(live, P.tone[i]);
      aTile.setX(live, P.tile[i]);
      live++;
    }
    g.instanceCount = live;
    for (const a of [aPos, aSize, aRot, aHeat, aAlpha, aTone, aTile]) {
      a.clearUpdateRanges();
      a.addUpdateRange(0, live * a.itemSize);
      a.needsUpdate = true;
    }
    this.puff.visible = live > 0;
  }

  /** The DOM layers over the shot: the dust that rides in on the shock, and a
   *  faint heat tint while the fireball is young. */
  private updateDust() {
    let dust = 0;
    if (this.hitAt >= 0) {
      const k = this.vt - this.hitAt;
      dust = k < 0.09 ? k / 0.09 : k < 0.32 ? 1 : 0.16 + 0.84 * Math.exp(-(k - 0.32) / 0.6);
      dust *= 0.94;
      // The white of the blow itself.
      this.flashTo(Math.max(this.cutFlash, 0.5 - k * 1.6));
    }
    this.dustEl.style.opacity = dust.toFixed(3);
    const heat = this.tau >= 0 ? fireHeat(this.tau) : 0;
    this.heatEl.style.opacity = (Math.min(1, heat * 0.45) * (this.stage === 'blast' ? 1 : 0.4)).toFixed(3);
  }

  // ---------- Stage ----------
  private toWinner() {
    if (this.stage === 'winner' || this.stage === 'board' || this.stage === 'closed') return;
    this.stage = 'winner';
    this.winnerAt = this.vt;
    this.layer.classList.add('vc-open');
    this.stageEl.classList.add('on');
    this.syncSkip();
    this.vcue('aftermath');
    // The fanfare lands with the winner.
    window.setTimeout(() => {
      if (this.stage !== 'closed') this.vcue('win');
    }, 520);
  }

  /** Skip: the cut lands on the settled frame, the cloud already grown. */
  private jumpToWinner() {
    if (this.stage === 'reactor' || this.stage === 'exit') {
      this.inside.visible = false;
      this.skyGroup.visible = true;
      this.bomb.visible = false;
      this.bombGlow.visible = false;
      this.trail.visible = false;
      this.camera.up.set(0, 1, 0);
      this.camera.near = 1;
      this.camera.far = 9000;
      this.camera.fov = this.baseFov;
      this.camera.updateProjectionMatrix();
      this.layer.classList.add('vc-blast');
      this.stage = 'blast';
      this.fired.add('blast');
    }
    this.tau = Math.max(this.tau, 10.5);
    this.emberLaunched = true;
    if (this.hitAt < 0) {
      const ht = 8.45;
      this.hitTau = ht;
      this.hitDh = preDh(ht, this.portrait);
      this.hitY = preY(ht);
      this.hitAz = preAz(ht);
      this.hitAt = this.vt - 2.4;
      this.fired.add('shock');
    }
    this.cutFlash = 0.9;
    this.toWinner();
  }

  private toBoard() {
    if (this.stage !== 'winner') return;
    this.stage = 'board';
    this.syncSkip();
    this.stageEl.classList.add('board');
    const slot = this.v.onBoard?.() ?? null;
    // The card is laid out but hidden: fly to its slot, then let it in.
    window.setTimeout(() => this.flyHero(slot), 280);
  }

  private flyHero(slot: HTMLElement | null) {
    if (this.stage === 'closed') return;
    const heroes = this.heroesEl;
    const from = heroes.getBoundingClientRect();
    const to = slot?.isConnected ? slot.getBoundingClientRect() : null;
    if (!slot || !to || from.width < 1 || to.width < 1) {
      heroes.classList.add('gone');
      slot?.classList.remove('pending');
      this.v.onCard?.();
      return;
    }
    const s = Math.min(to.width / from.width, to.height / from.height);
    const dx = to.left + to.width / 2 - (from.left + from.width / 2);
    const dy = to.top + to.height / 2 - (from.top + from.height / 2);
    heroes.style.transition = 'transform 0.62s cubic-bezier(0.3, 0.9, 0.25, 1)';
    heroes.style.transform = `translate(${dx}px, ${dy}px) scale(${s})`;
    window.setTimeout(() => {
      if (this.stage === 'closed') return;
      // The card's own copy takes over in the same spot as the card fades in.
      slot.classList.remove('pending');
      this.v.onCard?.();
      window.setTimeout(() => heroes.classList.add('gone'), 380);
    }, 640);
  }

  protected syncSkip() {
    // The base constructor calls this before the stage exists.
    if (!this.skipBtn) return;
    const s = this.stage as Stage | undefined;
    this.skipBtn.classList.toggle('hidden', !s || s === 'board' || s === 'closed');
  }

  private vcue(c: VictoryCue) {
    if (this.fired.has(c)) return;
    this.fired.add(c);
    this.v.onCue?.(c);
  }

  /** The opening white, out of the board's glow: held a beat, then eased off. */
  private openWhite(t: number) {
    return 1 - sstep(this.openVt + 0.06, this.openVt + 0.85, t);
  }

  private flashTo(o: number) {
    this.flashEl.style.opacity = String(Math.min(1, Math.max(0, o)));
  }

  private textures(): Texture[] {
    const out = new Set<Texture>();
    this.scene.traverse((o) => {
      const mat = (o as Mesh).material as unknown;
      const mats = Array.isArray(mat) ? mat : mat ? [mat] : [];
      for (const m of mats as Record<string, unknown>[]) {
        for (const key of ['map', 'emissiveMap', 'bumpMap', 'alphaMap']) {
          const t = m[key] as Texture | undefined;
          if (t?.isTexture) out.add(t);
        }
        const uniforms = m.uniforms as Record<string, { value: unknown }> | undefined;
        if (uniforms) {
          for (const u of Object.values(uniforms)) {
            if ((u.value as Texture | null)?.isTexture) out.add(u.value as Texture);
          }
        }
      }
    });
    return [...out];
  }

  private buildStage() {
    const v = this.v;
    this.dustEl = document.createElement('div');
    this.dustEl.className = 'vc-dust';
    this.heatEl = document.createElement('div');
    this.heatEl.className = 'vc-heat';
    this.stageEl = document.createElement('div');
    this.stageEl.className = 'vc-stage';
    this.stageEl.style.setProperty('--pc', v.css);
    const crown =
      '<svg viewBox="0 0 64 44" aria-hidden="true"><path d="M4 40L8 10L22 24L32 4L42 24L56 10L60 40Z" fill="#ffd23a" stroke="#0b0e13" stroke-width="3" stroke-linejoin="round"/>' +
      '<path d="M8 33H56" stroke="#e0a51c" stroke-width="4"/><circle cx="32" cy="22" r="4" fill="#ff3355" stroke="#0b0e13" stroke-width="2"/>' +
      '<circle cx="8" cy="9" r="3.4" fill="#fff4c2"/><circle cx="32" cy="4" r="3.4" fill="#fff4c2"/><circle cx="56" cy="9" r="3.4" fill="#fff4c2"/></svg>';
    const sparks = Array.from({ length: 14 }, (_, i) => {
      const a = (i / 14) * Math.PI * 2 + (i % 2) * 0.2;
      const d = 90 + (i % 3) * 34;
      return `<i style="--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d * 0.8 - 30}px;--sd:${(i % 4) * 0.05}s"></i>`;
    }).join('');
    const heroes = v.winners
      .map(
        (w, i) =>
          `<div class="vc-hero" style="--pc:${w.css};--i:${i}">` +
          '<div class="vc-shadow"></div>' +
          `<div class="vc-hop"><div class="vc-spin"><div class="vc-char">${w.svg}</div><div class="vc-crown">${crown}</div></div></div>` +
          `<div class="vc-sparks">${sparks}</div>` +
          '</div>'
      )
      .join('');
    this.stageEl.innerHTML =
      `<div class="vc-heroes${v.winners.length > 1 ? ' team' : ''}">${heroes}</div>` +
      '<div class="vc-title"><div class="vc-eyebrow"></div><div class="vc-name"></div><div class="vc-verb"></div></div>';
    this.heroesEl = this.stageEl.querySelector('.vc-heroes')!;
    (this.stageEl.querySelector('.vc-eyebrow') as HTMLElement).textContent = v.eyebrow;
    (this.stageEl.querySelector('.vc-name') as HTMLElement).textContent = v.name;
    (this.stageEl.querySelector('.vc-verb') as HTMLElement).textContent = v.verb;
    // Over the canvas, under the Skip pill and the flash.
    this.layer.insertBefore(this.heatEl, this.skipBtn);
    this.layer.insertBefore(this.dustEl, this.skipBtn);
    this.layer.insertBefore(this.stageEl, this.skipBtn);
  }

  /** Bloom, when glow is on: the fireball, the windows, the fusion rings all
   *  bleed light the way they would through a real lens. The scene renders
   *  to a half-float target, so its hot colours keep their range until the
   *  output pass tone-maps them. */
  private buildPost() {
    const d = this.opts.detail;
    if (!d.glow) return;
    const target = new WebGLRenderTarget(2, 2, { type: HalfFloatType, samples: d.antialias ? 4 : 0 });
    const composer = new EffectComposer(this.renderer, target);
    composer.addPass(new RenderPass(this.scene, this.camera));
    const bloom = new UnrealBloomPass(new Vector2(256, 256), 0.85, 0.55, 1.0);
    composer.addPass(bloom);
    const output = new OutputPass();
    composer.addPass(output);
    this.composer = composer;
    this.bloom = bloom;
    this.disposables.push(composer, bloom, output);
  }

  // ---------- Building ----------
  private buildVictory() {
    const d = this.opts.detail;
    const rich = d.orbDetail !== 'standard';
    const level = d.particles === 'high' ? 2 : d.particles === 'medium' ? 1 : 0;
    this.scene.add(this.skyGroup, this.inside);
    this.skyGroup.visible = false;
    this.inside.visible = true;
    this.scene.fog = new FogExp2(FOG_COLOR, FOG_DENSITY);
    if (rich) {
      const pmrem = new PMREMGenerator(this.renderer);
      const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = env;
      this.scene.environmentIntensity = 0.3;
      this.disposables.push(env, pmrem);
    }

    this.hemi = new HemisphereLight(0x8ea6dc, 0x0b0f16, 0.45);
    this.moonLight = new DirectionalLight(0xdfe8ff, 0.8);
    this.moonLight.position.copy(MOON_DIR).multiplyScalar(10);
    this.fireLight = new PointLight(0xffffff, 0, 0, 1);
    this.skyGroup.add(this.hemi, this.moonLight, this.fireLight, this.world);

    this.buildSky();
    // The sky's moon glow is its last child: it is moved to follow the
    // camera, so it stays a moon over a city this big.
    this.moonGlow = this.skyGroup.children[this.skyGroup.children.length - 1] as Sprite;
    this.moonGlow.scale.setScalar(95);
    this.buildBomb(rich);
    this.buildInside(rich);
    this.buildPulses();
    this.bombGlow = new Sprite(
      new SpriteMaterial({ map: this.glowTexture(), color: new Color(this.v.color).lerp(new Color(0xffffff), 0.35), transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false })
    );
    this.skyGroup.add(this.bombGlow);
    this.buildTrail();

    this.blocks = cityBlocks();
    this.buildGround(level);
    this.buildMountains();
    this.buildFarClouds();
    this.buildExitClouds(level);
    this.buildCity(level);
    this.buildCityLights(level);
    this.buildCars(level);
    this.buildMasts();
    this.buildFires(level);
    this.buildHaze();
    this.buildDebris(level);
    this.buildFireball(rich);
    this.buildShock();
    this.buildPuffs(level);
    this.buildEmbers(level);
  }

  /** The fusion rings, in the chamber's own space. */
  private buildPulses() {
    const geo = new TorusGeometry(1, 0.07, 10, 72);
    const col = new Color(this.v.color).lerp(new Color(0xffffff), 0.35).multiplyScalar(2.6);
    for (let i = 0; i < 4; i++) {
      const m = new Mesh(geo, new MeshBasicMaterial({ color: col, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, fog: false }));
      m.visible = false;
      this.pulses.push(m);
      this.inside.add(m);
    }
  }

  /** The bomb's tail of light on the way down: a screen-sized streak of its
   *  last ~40 positions. */
  private buildTrail() {
    const n = 44;
    this.trailPos = new Float32Array(n * 3);
    const age = new Float32Array(n);
    for (let i = 0; i < n; i++) age[i] = i / (n - 1);
    const g = new BufferGeometry();
    const attr = new Float32BufferAttribute(this.trailPos, 3);
    attr.setUsage(DynamicDrawUsage);
    g.setAttribute('position', attr);
    g.setAttribute('aAge', new Float32BufferAttribute(age, 1));
    const col = new Color(this.v.color).lerp(new Color(0xffffff), 0.5);
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uOn: { value: 0 }, uPR: { value: 1 }, uColor: { value: col } },
      vertexShader: /* glsl */ `
        attribute float aAge; uniform float uOn; uniform float uPR; varying float vA;
        void main(){ vA = (1.0 - aAge); vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = (2.0 + 7.0 * vA) * uPR * uOn; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor; varying float vA;
        void main(){ vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(q)) * vA * vA;
          if (a < 0.01) discard; gl_FragColor = vec4(mix(uColor, vec3(1.6), vA * vA) * a * 1.6, a); }`,
    });
    this.trail = new Points(g, mat);
    this.trail.frustumCulled = false;
    this.skyGroup.add(this.trail);
  }

  /** The land: the city's street grid and lots in the middle, dark fields
   *  out to the horizon. */
  protected buildGround(level?: number) {
    const S = level === 2 ? 2048 : level === 1 ? 1536 : 1024;
    const span = 4400;
    const c = canvas(S, S);
    const x = c.getContext('2d')!;
    const k = S / span;
    const px = (u: number) => (u / span + 0.5) * S;
    const rnd = seededRandom(7);
    x.fillStyle = '#101113';
    x.fillRect(0, 0, S, S);
    // Fields beyond the city: a patchwork.
    for (let i = 0; i < 520; i++) {
      const a = rnd() * Math.PI * 2;
      const r = CITY.radius + 120 + rnd() * (span / 2 - CITY.radius);
      const w = (60 + rnd() * 180) * k;
      const h = (60 + rnd() * 180) * k;
      const tone = rnd();
      x.fillStyle = tone < 0.4 ? 'rgba(24,28,20,0.9)' : tone < 0.75 ? 'rgba(18,20,16,0.9)' : 'rgba(30,28,22,0.85)';
      x.save();
      x.translate(px(Math.cos(a) * r), px(Math.sin(a) * r));
      x.rotate(rnd() * 0.3);
      x.fillRect(-w / 2, -h / 2, w, h);
      x.restore();
    }
    // City lots: concrete downtown, lawns and roofs out in the suburbs.
    const L = CITY.block - CITY.street;
    for (const b of this.blocks) {
      const lx = px(b.gx + CITY.street / 2);
      const lz = px(b.gz + CITY.street / 2);
      const lw = L * k;
      if (b.park) x.fillStyle = b.r < 60 ? '#1d1d1f' : '#0f1810';
      else if (b.zone === TOWER) x.fillStyle = '#1a1a1d';
      else if (b.zone === MID) x.fillStyle = '#17181a';
      else x.fillStyle = '#131711';
      x.fillRect(lx, lz, lw, lw);
      if (b.park && b.r >= 60) {
        // Trees.
        for (let t = 0; t < 26; t++) {
          x.fillStyle = 'rgba(8,16,9,0.9)';
          x.beginPath();
          x.arc(lx + rnd() * lw, lz + rnd() * lw, (2 + rnd() * 3) * k, 0, Math.PI * 2);
          x.fill();
        }
      }
    }
    // Streets every block, wider avenues every fourth.
    x.save();
    x.beginPath();
    x.arc(px(0), px(0), (CITY.radius + 30) * k, 0, Math.PI * 2);
    x.clip();
    for (let g = GRID0, i = 0; g <= CITY.radius; g += CITY.block, i++) {
      const avenue = i % 4 === 0;
      x.strokeStyle = avenue ? '#2b2e34' : '#23262b';
      x.lineWidth = Math.max(1.5, (avenue ? 14 : 10) * k);
      x.beginPath();
      x.moveTo(px(g), 0);
      x.lineTo(px(g), S);
      x.moveTo(0, px(g));
      x.lineTo(S, px(g));
      x.stroke();
      // Lane markings on the avenues.
      if (avenue) {
        x.strokeStyle = 'rgba(160,150,110,0.25)';
        x.lineWidth = Math.max(0.6, 0.8 * k);
        x.setLineDash([6 * k, 6 * k]);
        x.beginPath();
        x.moveTo(px(g), 0);
        x.lineTo(px(g), S);
        x.moveTo(0, px(g));
        x.lineTo(S, px(g));
        x.stroke();
        x.setLineDash([]);
      }
    }
    x.restore();
    // Highways out of town, and a ring road.
    x.strokeStyle = '#2e3137';
    x.lineWidth = Math.max(2, 18 * k);
    for (const a of [0.3, 1.9, 3.6, 5.0]) {
      x.beginPath();
      x.moveTo(px(Math.cos(a) * CITY.radius), px(Math.sin(a) * CITY.radius));
      x.lineTo(px(Math.cos(a) * span), px(Math.sin(a) * span));
      x.stroke();
    }
    x.beginPath();
    x.arc(px(0), px(0), (CITY.radius + 60) * k, 0, Math.PI * 2);
    x.stroke();
    // Grain.
    const img = x.getImageData(0, 0, S, S);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (rnd() - 0.5) * 10;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n;
    }
    x.putImageData(img, 0, 0);
    const tex = new CanvasTexture(c);
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 8;
    this.disposables.push(tex);
    const disc = new Mesh(new CircleGeometry(span / 2, 128), new MeshStandardMaterial({ map: tex, roughness: 0.95, metalness: 0 }));
    disc.rotation.x = -Math.PI / 2;
    this.world.add(disc);

    // Beyond: dark country to the horizon.
    const sc = canvas(256, 256);
    const sx = sc.getContext('2d')!;
    sx.fillStyle = '#121310';
    sx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 160; i++) {
      sx.fillStyle = rnd() > 0.5 ? 'rgba(26,28,20,0.8)' : 'rgba(10,11,9,0.8)';
      sx.fillRect(rnd() * 256, rnd() * 256, 10 + rnd() * 40, 10 + rnd() * 40);
    }
    const land = new CanvasTexture(sc);
    land.colorSpace = SRGBColorSpace;
    land.wrapS = land.wrapT = RepeatWrapping;
    land.repeat.set(40, 40);
    this.disposables.push(land);
    const outer = new Mesh(new RingGeometry(span / 2, 9000, 128, 4), new MeshStandardMaterial({ map: land, roughness: 1, metalness: 0 }));
    outer.rotation.x = -Math.PI / 2;
    this.world.add(outer);
  }

  /** Two ragged ridges around the horizon. */
  private buildMountains() {
    const rnd = seededRandom(11);
    const ridge = (radius: number, height: number, color: number, seed: number) => {
      const n = 360;
      const pos: number[] = [];
      const idx: number[] = [];
      const ph = [rnd() * 6, rnd() * 6, rnd() * 6];
      for (let i = 0; i <= n; i++) {
        const a = (i / n) * Math.PI * 2;
        const h =
          height *
          (0.35 +
            0.4 * Math.abs(Math.sin(a * 3 + ph[0] + seed)) +
            0.22 * Math.sin(a * 11 + ph[1]) * Math.sin(a * 5 + seed) +
            0.12 * Math.sin(a * 37 + ph[2]) +
            0.05 * (rnd() - 0.5));
        const rr = radius + 160 * Math.sin(a * 4 + seed);
        pos.push(Math.cos(a) * rr, -10, Math.sin(a) * rr, Math.cos(a) * rr, Math.max(10, h), Math.sin(a) * rr);
        if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      const g = new BufferGeometry();
      g.setAttribute('position', new Float32BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      this.world.add(new Mesh(g, new MeshLambertMaterial({ color, side: DoubleSide })));
    };
    ridge(3500, 420, 0x141a26, 0.3);
    ridge(2900, 230, 0x10151f, 2.1);
  }

  /** A few banks of high cloud far off, which catch the flash. */
  /** The cloud the bomb falls out of (see updateExitClouds). The same puff,
   *  and the same moonlit blue-grey, as the intro's clouds. */
  private buildExitClouds(level: number) {
    const tex = cloudTexture();
    this.disposables.push(tex);
    const rnd = seededRandom(53);
    const mat = (l: number, op: number) =>
      new SpriteMaterial({ map: tex, color: new Color().setHSL(0.6, 0.25, l), transparent: true, opacity: op, depthWrite: false, rotation: rnd() * Math.PI * 2 });
    const nw = [24, 36, 48][level];
    for (let i = 0; i < nw; i++) {
      // Round the bomb, never on top of it.
      const a = rnd() * Math.PI * 2;
      const r = 0.9 + rnd() * 2.6;
      const op = 0.4 + rnd() * 0.25;
      const s = new Sprite(mat(0.42 + rnd() * 0.18, op));
      s.visible = false;
      this.wisps.push({ s, ox: Math.cos(a) * r, oz: Math.sin(a) * r, ph: rnd(), sz: 1.2 + rnd() * 2.2, op });
      this.world.add(s);
    }
    const nd = [40, 60, 84][level];
    for (let i = 0; i < nd; i++) {
      const a = rnd() * Math.PI * 2;
      const r = 140 + Math.sqrt(rnd()) * 1300;
      const w = 200 + rnd() * 320;
      const op = 0.5 + rnd() * 0.3;
      const s = new Sprite(mat(0.3 + rnd() * 0.14, op));
      s.position.set(Math.cos(a) * r, 590 + rnd() * 200, Math.sin(a) * r);
      s.scale.set(w, w * (0.42 + rnd() * 0.16), 1);
      s.visible = false;
      this.deck.push({ s, w, op });
      this.world.add(s);
    }
  }

  private buildFarClouds() {
    const tex = cloudTexture();
    this.disposables.push(tex);
    const rnd = seededRandom(41);
    for (let i = 0; i < 14; i++) {
      const a = (i / 14) * Math.PI * 2 + rnd() * 0.3;
      const r = 3200 + rnd() * 1100;
      const base = new Color(0x1a2233).multiplyScalar(0.8 + rnd() * 0.4);
      const s = new Sprite(new SpriteMaterial({ map: tex, color: base.clone(), transparent: true, opacity: 0.5 + rnd() * 0.25, depthWrite: false, fog: false }));
      s.position.set(Math.cos(a) * r, 520 + rnd() * 520, Math.sin(a) * r);
      const w = 1200 + rnd() * 1000;
      s.scale.set(w, w * (0.32 + rnd() * 0.12), 1);
      this.farClouds.push({ s, base });
      this.world.add(s);
    }
  }

  /**
   * The city: towers downtown (stepped, with masts, glass walls, lit crowns),
   * mid-rise blocks around them and houses out to the edge. Every box of
   * every building is one instance of one draw; buildings are sorted by
   * distance from ground zero so the front can walk through them in order.
   */
  private buildCity(level: number) {
    const rnd = seededRandom(23);
    const specs: { b: Omit<Bldg, 'p0' | 'pn'>; pieces: PieceSpec[] }[] = [];
    const L = CITY.block - CITY.street;
    const midP = 0.75 * (0.55 + 0.45 * (level / 2));
    const houseP = [0.22, 0.38, 0.52][level];

    const add = (x: number, z: number, kind: number, pieces: PieceSpec[]) => {
      const r = Math.max(1, Math.hypot(x, z));
      const dx = x / r;
      const dz = z / r;
      let h = 0;
      let hw = 0;
      let hd = 0;
      for (const p of pieces) {
        h = Math.max(h, p.y + p.h / 2);
        if (p.tier === 0) {
          hw = Math.max(hw, p.w / 2);
          hd = Math.max(hd, p.d / 2);
        }
      }
      const sev = 1 - 0.75 * sstep(500, CITY.radius, r);
      const tilt = kind === TOWER ? (sev > 0.55 ? 1.15 + rnd() * 0.4 : 0.12 + 0.5 * sev * rnd()) : 0;
      const dur = kind === TOWER ? 2.4 + rnd() * 0.9 : kind === MID ? 0.7 + rnd() * 0.5 : 0.35 + rnd() * 0.2;
      specs.push({
        b: { x, z, r, dx, dz, hw, hd, h, kind, sev, tilt, dur, hitTau: shockAt(r) + rnd() * 0.05, pr: Math.abs(dx) * hw + Math.abs(dz) * hd, done: false },
        pieces,
      });
    };

    const tower = (x: number, z: number, w: number, d: number, landmark: boolean) => {
      const r = Math.hypot(x, z);
      let H = 55 + 215 * Math.exp(-r / 240) * (0.35 + 0.65 * Math.pow(rnd(), 0.7)) + rnd() * 30;
      if (landmark) H = Math.max(H, 210 + rnd() * 90);
      const lit = 0.18 + rnd() * 0.27;
      const pieces: PieceSpec[] = [];
      const tiers = H > 150 ? 3 : H > 90 ? 2 : 1;
      const fr = tiers === 3 ? [0.55, 0.28, 0.17] : tiers === 2 ? [0.68, 0.32] : [1];
      const shrink = [1, 0.76, 0.52];
      let y = 0;
      for (let t = 0; t < tiers; t++) {
        const th = H * fr[t];
        pieces.push({ x: 0, y: y + th / 2, z: 0, w: w * shrink[t], h: th, d: d * shrink[t], kind: TOWER, tier: t, lit, base: y });
        y += th;
      }
      const topW = w * shrink[tiers - 1];
      const topD = d * shrink[tiers - 1];
      // Plant on the roof, and a mast on the tall ones.
      if (rnd() < 0.7) pieces.push({ x: 0, y: y + 2, z: 0, w: topW * 0.45, h: 4, d: topD * 0.45, kind: ROOFTOP, tier: tiers, lit: 0, base: y });
      if (H > 120 && rnd() < 0.65) {
        const mh = 15 + rnd() * 35;
        pieces.push({ x: 0, y: y + mh / 2, z: 0, w: 1.4, h: mh, d: 1.4, kind: ROOFTOP, tier: tiers, lit: 0, base: y });
      }
      add(x, z, TOWER, pieces);
    };

    for (const bl of this.blocks) {
      if (bl.park) continue;
      const ox = bl.gx + CITY.street / 2;
      const oz = bl.gz + CITY.street / 2;
      if (bl.zone === TOWER) {
        if (bl.r < 320 && rnd() < 0.3) {
          tower(ox + L / 2, oz + L / 2, L * (0.7 + rnd() * 0.15), L * (0.7 + rnd() * 0.15), true);
        } else {
          const s = L / 2;
          for (let i = 0; i < 2; i++)
            for (let j = 0; j < 2; j++) {
              if (rnd() > 0.85) continue;
              tower(ox + (i + 0.5) * s, oz + (j + 0.5) * s, s * (0.6 + rnd() * 0.28), s * (0.6 + rnd() * 0.28), false);
            }
        }
      } else if (bl.zone === MID) {
        const n = rnd() < 0.5 ? 2 : 3;
        const s = L / n;
        for (let i = 0; i < n; i++)
          for (let j = 0; j < n; j++) {
            if (rnd() > midP) continue;
            const x = ox + (i + 0.5) * s;
            const z = oz + (j + 0.5) * s;
            const r = Math.hypot(x, z);
            const w = s * (0.62 + rnd() * 0.3);
            const d = s * (0.62 + rnd() * 0.3);
            const h = 12 + rnd() * 26 + 30 * Math.exp(-r / 520) * rnd();
            const lit = 0.15 + rnd() * 0.25;
            const pieces: PieceSpec[] = [{ x: 0, y: h / 2, z: 0, w, h, d, kind: MID, tier: 0, lit, base: 0 }];
            if (rnd() < 0.4) pieces.push({ x: (rnd() - 0.5) * w * 0.4, y: h + 1.5, z: (rnd() - 0.5) * d * 0.4, w: w * 0.3, h: 3, d: d * 0.3, kind: ROOFTOP, tier: 1, lit: 0, base: h });
            add(x, z, MID, pieces);
          }
      } else {
        const s = L / 4;
        for (let i = 0; i < 4; i++)
          for (let j = 0; j < 4; j++) {
            if (rnd() > houseP) continue;
            const w = 5.5 + rnd() * 4.5;
            const d = 5.5 + rnd() * 4.5;
            const h = 4 + rnd() * 4;
            add(ox + (i + 0.5) * s, oz + (j + 0.5) * s, HOUSE, [{ x: 0, y: h / 2, z: 0, w, h, d, kind: HOUSE, tier: 0, lit: 0.2 + rnd() * 0.3, base: 0 }]);
          }
      }
    }
    specs.sort((p, q) => p.b.r - q.b.r);

    let count = 0;
    for (const s of specs) count += s.pieces.length;
    this.pieceData = new Float32Array(count * 7);
    const info = new Float32Array(count * 4);
    const base = new Float32Array(count);
    let j = 0;
    for (const s of specs) {
      const b: Bldg = { ...s.b, p0: j, pn: s.pieces.length };
      this.blds.push(b);
      const seed = rnd();
      for (const p of s.pieces) {
        this.pieceData.set([p.x, p.y, p.z, p.w, p.h, p.d, p.tier], j * 7);
        info.set([seed + j * 0.0001, p.lit, p.kind, b.r], j * 4);
        base[j] = p.base;
        j++;
      }
    }
    const geo = new BoxGeometry(1, 1, 1);
    geo.setAttribute('aInfo', new InstancedBufferAttribute(info, 4));
    geo.setAttribute('aBase', new InstancedBufferAttribute(base, 1));

    this.townMat = new ShaderMaterial({
      uniforms: {
        uFirePos: { value: new Vector3(0, BURST_H, 0) },
        uFireCol: { value: new Color() },
        uFireI: { value: 0 },
        uFlash: { value: 0 },
        uShock: { value: 0 },
        uTime: { value: 0 },
        uTherm: { value: 0 },
        uScorch: { value: 0 },
        uOut: { value: 0 },
        uFogColor: { value: FOG_COLOR },
        uFogDensity: { value: FOG_DENSITY },
      },
      vertexShader: /* glsl */ `
        attribute vec4 aInfo; attribute float aBase;
        varying vec3 vW; varying vec3 vN; varying vec3 vNl; varying vec3 vLocal; varying vec4 vInfo; varying float vDepth; varying float vTop;
        void main(){
          vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vW = w.xyz;
          vN = normalize(mat3(modelMatrix * instanceMatrix) * normal);
          vNl = normal;
          vec3 sc = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
          vLocal = (position + 0.5) * sc;
          vLocal.y += aBase;
          vTop = (0.5 - position.y) * sc.y;
          vInfo = aInfo;
          vec4 mv = viewMatrix * w;
          vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform vec3 uFirePos; uniform vec3 uFireCol; uniform float uFireI; uniform float uFlash;
        uniform float uShock; uniform float uTime; uniform float uTherm; uniform float uScorch; uniform float uOut;
        varying vec3 vW; varying vec3 vN; varying vec3 vNl; varying vec3 vLocal; varying vec4 vInfo; varying float vDepth; varying float vTop;
        ${GLSL_FOG}
        float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main(){
          vec3 n = normalize(vN);
          float seed = vInfo.x; float litF = vInfo.y; float kind = vInfo.z; float r = vInfo.w;
          bool wall = abs(vNl.y) < 0.5;
          float hitK = uShock > 0.0 ? clamp((uShock - r) / 40.0, 0.0, 1.0) : 0.0;
          vec3 L = uFirePos - vW; float d = length(L); L /= d;
          float facing = max(dot(n, L), 0.0);
          float near = 1.0 - smoothstep(300.0, 950.0, r);
          float scorch = uScorch * near * (0.4 + 0.6 * facing);
          float burnt = max(hitK * (0.55 + 0.45 * near), scorch);

          vec3 base;
          if (kind < 0.5) base = wall ? vec3(0.15, 0.13, 0.11) : vec3(0.15, 0.08, 0.06);
          else if (kind < 1.5) base = vec3(0.12, 0.115, 0.11);
          else if (kind < 2.5) base = vec3(0.05, 0.065, 0.085);
          else base = vec3(0.07, 0.07, 0.075);
          base *= 0.8 + 0.4 * fract(seed * 7.31);
          float fire = facing * uFireI * 40000.0 / (d * d + 40000.0);
          vec3 moon = vec3(0.13, 0.16, 0.24) * (0.45 + 0.55 * max(dot(n, normalize(vec3(-0.5, 0.75, 0.6))), 0.0));
          vec3 c = base * (moon + uFireCol * fire * 2.4 + vec3(uFlash));
          // Curtain walls: the sky, and later the fireball, in the glass.
          if (kind > 1.5 && kind < 2.5 && wall) {
            vec3 V = normalize(cameraPosition - vW);
            float fres = pow(1.0 - max(dot(n, V), 0.0), 4.0);
            c += (vec3(0.05, 0.09, 0.15) + uFireCol * uFireI * 0.3 * near) * fres * 1.6;
          }
          c = mix(c, c * 0.18 + vec3(0.012, 0.01, 0.009), burnt * 0.85);

          if (wall && kind < 2.5) {
            vec2 cs = kind < 0.5 ? vec2(3.2, 3.0) : kind < 1.5 ? vec2(2.4, 3.1) : vec2(1.7, 3.4);
            vec2 f = vec2(abs(vNl.x) > 0.5 ? vLocal.z : vLocal.x, vLocal.y) / cs;
            vec2 cell = floor(f); vec2 g = fract(f);
            vec2 fw = fwidth(f);
            vec2 lo = kind < 0.5 ? vec2(0.3, 0.32) : kind < 1.5 ? vec2(0.18, 0.28) : vec2(0.12, 0.2);
            vec2 hi = vec2(1.0) - lo;
            vec2 w2 = smoothstep(lo - fw, lo + fw, g) * (1.0 - smoothstep(hi - fw, hi + fw, g));
            float far = smoothstep(0.3, 0.8, max(fw.x, fw.y));
            float win = mix(w2.x * w2.y, (hi.x - lo.x) * (hi.y - lo.y), far);
            float h1 = hash(cell + seed * 13.1);
            float lit = mix(step(1.0 - litF, h1) * step(1.2, vLocal.y), litF * 0.6, far);
            vec3 wc = mix(vec3(1.0, 0.72, 0.4), vec3(0.78, 0.9, 1.0), step(0.75, hash(cell + 3.1 + seed)));
            if (kind > 1.5) wc = mix(wc, vec3(0.85, 0.93, 1.0), 0.45);
            // The grid dies with the flash: every light out, building by building.
            float on = (1.0 - smoothstep(0.05, 0.35, burnt)) * (1.0 - step(0.05 + 0.9 * fract(seed * 5.71), uOut));
            c += wc * win * lit * on * (kind > 1.5 ? 0.9 : 1.1);
            c += vec3(0.02, 0.03, 0.05) * win * (1.0 - lit) * on;
            // Torn open, the floors burn.
            float flick = 0.6 + 0.4 * sin(uTime * (5.0 + h1 * 7.0) + h1 * 40.0);
            float ember = smoothstep(0.975, 0.995, hash(cell * 1.7 + seed)) * hitK * flick;
            c += vec3(1.0, 0.36, 0.08) * win * ember * (kind < 0.5 ? 0.0 : 1.4);
          }
          // Lit crowns on some towers.
          if (kind > 1.5 && kind < 2.5 && wall && vTop < 2.8 && fract(seed * 3.7) > 0.45) {
            float hsel = fract(seed * 11.3);
            vec3 hue = hsel < 0.3 ? vec3(1.0) : hsel < 0.55 ? vec3(0.35, 0.85, 1.0) : hsel < 0.8 ? vec3(1.0, 0.7, 0.3) : vec3(1.0, 0.35, 0.7);
            c += hue * 2.0 * (1.0 - smoothstep(0.05, 0.3, burnt)) * (1.0 - step(0.05 + 0.9 * fract(seed * 5.71), uOut)) * smoothstep(2.8, 1.6, vTop);
          }
          // The heat of the flash on every face that saw it.
          c += vec3(1.0, 0.62, 0.32) * uTherm * facing * near * 1.6;
          c = applyFog(c, vDepth);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.town = new InstancedMesh(geo, this.townMat, count);
    this.town.frustumCulled = false;
    this.world.add(this.town);
    for (const b of this.blds) this.poseBuilding(b, 0);
    this.town.instanceMatrix.needsUpdate = true;
  }

  /** Street lights along the grid: points that go out behind the front. */
  private buildCityLights(level: number) {
    const rnd = seededRandom(31);
    const want = [1400, 2400, 3600][level];
    const B = CITY.block;
    const pos: number[] = [];
    const col: number[] = [];
    const warm = new Color(0xffa64d);
    const white = new Color(0xfff2d8);
    const cool = new Color(0x9fdcff);
    for (let i = 0; i < want; i++) {
      const along = (rnd() - 0.5) * 2 * CITY.radius;
      const line = GRID0 + Math.round(rnd() * ((CITY.radius - GRID0) / B)) * B + (rnd() > 0.5 ? 5.5 : -5.5);
      const [x, z] = rnd() > 0.5 ? [along, line] : [line, along];
      if (Math.hypot(x, z) > CITY.radius) continue;
      pos.push(x, 3 + rnd() * 2, z);
      const c = rnd() < 0.62 ? warm : rnd() < 0.8 ? white : cool;
      col.push(c.r, c.g, c.b);
    }
    // Highways and the ring road: a row of lights each.
    for (const a of [0.3, 1.9, 3.6, 5.0]) {
      for (let d = CITY.radius; d < 2600; d += 18) pos.push(Math.cos(a) * d, 3, Math.sin(a) * d), col.push(warm.r, warm.g, warm.b);
    }
    for (let a = 0; a < Math.PI * 2; a += 0.012) {
      const d = CITY.radius + 60;
      pos.push(Math.cos(a) * d, 3, Math.sin(a) * d);
      col.push(warm.r, warm.g, warm.b);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    this.lightsMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexColors: true,
      uniforms: { uShock: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uPR: { value: 1 }, uOut: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uShock; uniform float uPR; uniform float uOut; varying vec3 vC; varying float vOn;
        void main(){
          vC = color;
          float r = length(position.xz);
          vOn = (uShock <= 0.0 ? 1.0 : smoothstep(uShock - 30.0, uShock, r)) * (1.0 - step(0.05 + 0.9 * fract(sin(dot(position.xz, vec2(12.9898, 78.233))) * 43758.5453), uOut));
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(1300.0 / -mv.z, 1.2, 6.0) * uPR;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uFlash; varying vec3 vC; varying float vOn;
        void main(){
          vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(q));
          a *= vOn * (1.0 - uFlash * 0.8);
          if (a < 0.01) discard;
          gl_FragColor = vec4(vC * a * 1.6, a);
        }`,
    });
    const pts = new Points(g, this.lightsMat);
    pts.frustumCulled = false;
    this.world.add(pts);
  }

  /** Traffic: head- and tail-lights moving along the streets (in the shader;
   *  nothing to update per frame). */
  private buildCars(level: number) {
    const rnd = seededRandom(37);
    const n = [360, 700, 1100][level];
    const lines = Math.round((CITY.radius - GRID0) / CITY.block);
    const car = new Float32Array(n * 4);
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const lane = rnd() < 0.5 ? -2.5 : 2.5;
      const dir = lane > 0 ? 1 : -1;
      car.set([rnd() < 0.5 ? 0 : 1, GRID0 + Math.round(rnd() * lines) * CITY.block + lane, dir * (9 + rnd() * 9), rnd() * CITY.radius * 2], i * 4);
      const head = rnd() < 0.5;
      col.set(head ? [1, 0.93, 0.8] : [1, 0.12, 0.08], i * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aCar', new Float32BufferAttribute(car, 4));
    g.setAttribute('color', new Float32BufferAttribute(col, 3));
    this.carsMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      vertexColors: true,
      uniforms: { uShock: { value: 0 }, uFlash: { value: 0 }, uTime: { value: 0 }, uPR: { value: 1 }, uR: { value: CITY.radius }, uOut: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute vec4 aCar; uniform float uShock; uniform float uTime; uniform float uPR; uniform float uR; uniform float uFlash; uniform float uOut;
        varying vec3 vC; varying float vOn;
        void main(){
          vC = color;
          float al = mod(aCar.w + aCar.z * uTime, 2.0 * uR) - uR;
          vec3 p = aCar.x < 0.5 ? vec3(al, 1.2, aCar.y) : vec3(aCar.y, 1.2, al);
          float r = length(p.xz);
          vOn = (1.0 - smoothstep(uR - 80.0, uR, r)) * (uShock <= 0.0 ? 1.0 : smoothstep(uShock - 20.0, uShock, r)) * (1.0 - uFlash) * (1.0 - step(0.05 + 0.9 * fract(aCar.w * 0.0137), uOut));
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = clamp(900.0 / -mv.z, 1.0, 4.0) * uPR;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying float vOn;
        void main(){
          vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(q)) * vOn;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vC * a * 1.8, a);
        }`,
    });
    const pts = new Points(g, this.carsMat);
    pts.frustumCulled = false;
    this.world.add(pts);
  }

  /** Red aviation lights on the towers, blinking out of step. */
  private buildMasts() {
    const pos: number[] = [];
    const seed: number[] = [];
    const pd = this.pieceData;
    const rnd = seededRandom(43);
    for (const b of this.blds) {
      if (b.kind !== TOWER) continue;
      let top = 0;
      for (let j = b.p0; j < b.p0 + b.pn; j++) top = Math.max(top, pd[j * 7 + 1] + pd[j * 7 + 4] / 2);
      pos.push(b.x, top + 0.8, b.z);
      seed.push(rnd());
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('aSeed', new Float32BufferAttribute(seed, 1));
    this.mastMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uShock: { value: 0 }, uTime: { value: 0 }, uPR: { value: 1 }, uOut: { value: 0 } },
      vertexShader: /* glsl */ `
        attribute float aSeed; uniform float uShock; uniform float uTime; uniform float uPR; uniform float uOut; varying float vOn;
        void main(){
          float r = length(position.xz);
          float blink = smoothstep(0.0, 0.08, fract(uTime * 0.7 + aSeed)) * (1.0 - smoothstep(0.35, 0.5, fract(uTime * 0.7 + aSeed)));
          vOn = blink * (uShock <= 0.0 ? 1.0 : smoothstep(uShock - 10.0, uShock, r)) * (1.0 - step(0.05 + 0.9 * aSeed, uOut));
          vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(2600.0 / -mv.z, 2.0, 7.0) * uPR;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vOn;
        void main(){
          vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(q)) * vOn;
          if (a < 0.01) discard;
          gl_FragColor = vec4(vec3(1.6, 0.12, 0.08) * a, a);
        }`,
    });
    const pts = new Points(g, this.mastMat);
    pts.frustumCulled = false;
    this.world.add(pts);
  }

  /** Fires: set by the heat near ground zero within the first second, and
   *  by the front further out; they burn on for the rest of the film. */
  private buildFires(level: number) {
    const rnd = seededRandom(47);
    const keep = [0.4, 0.65, 1][level];
    const pos: number[] = [];
    const fire: number[] = [];
    for (const b of this.blds) {
      if (b.r > 1250) continue;
      const p = (b.kind === TOWER ? 0.4 : b.kind === MID ? 0.08 : 0.015) * keep;
      if (rnd() > p) continue;
      const ign = b.r < 700 ? 0.25 + rnd() * 1.2 + b.r / 1500 : b.hitTau + 0.3 + rnd() * 1.5;
      const y = b.kind === TOWER ? 3 + rnd() * Math.min(b.h * 0.15, 25) : 2 + rnd() * b.h * 0.5;
      pos.push(b.x + (rnd() - 0.5) * b.hw, y, b.z + (rnd() - 0.5) * b.hd);
      fire.push(ign, 14 + rnd() * 20 + (b.kind === TOWER ? 14 : 0), rnd());
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    g.setAttribute('aFire', new Float32BufferAttribute(fire, 3));
    this.firesMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uTau: { value: -1 }, uTime: { value: 0 }, uPR: { value: 1 }, uScale: { value: 600 } },
      vertexShader: /* glsl */ `
        attribute vec3 aFire; uniform float uTau; uniform float uTime; uniform float uScale;
        varying float vOn; varying float vFl;
        void main(){
          float s = aFire.z;
          vOn = smoothstep(aFire.x, aFire.x + 0.8, uTau);
          vFl = 0.65 + 0.2 * sin(uTime * (6.0 + s * 4.0) + s * 40.0) + 0.15 * sin(uTime * (13.0 + s * 7.0));
          vec3 p = position + vec3(0.0, sin(uTime * 3.0 + s * 10.0) * 0.6, 0.0);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = min(140.0, aFire.y * vFl * vOn * uScale / -mv.z);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vOn; varying float vFl;
        ${GLSL_BB}
        void main(){
          vec2 q = gl_PointCoord - 0.5;
          float d = length(q * vec2(1.25, 0.9));
          float a = smoothstep(0.5, 0.0, d) * vOn;
          if (a < 0.01) discard;
          vec3 c = bb(0.36 + 0.24 * (1.0 - d * 2.0) * vFl);
          gl_FragColor = vec4(c * a * 0.75, a);
        }`,
    });
    const pts = new Points(g, this.firesMat);
    pts.frustumCulled = false;
    this.world.add(pts);
  }

  /** The orange glow a city throws up into the night air, which the blast
   *  blows out. */
  private buildHaze() {
    const tex = radial(256, [
      [0, 'rgba(255,170,95,0.6)'],
      [0.35, 'rgba(255,140,70,0.28)'],
      [0.72, 'rgba(255,120,60,0.07)'],
      [1, 'rgba(255,120,60,0)'],
    ]);
    this.disposables.push(tex);
    this.hazeMat = new MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.22, depthWrite: false, blending: AdditiveBlending });
    this.haze = new Mesh(new PlaneGeometry(3600, 3600), this.hazeMat);
    this.haze.rotation.x = -Math.PI / 2;
    this.haze.position.y = 8;
    this.haze.renderOrder = 1;
    this.world.add(this.haze);
    this.dome = new Sprite(new SpriteMaterial({ map: this.glowTexture(), color: 0xff9a50, transparent: true, opacity: 0.16, depthWrite: false, blending: AdditiveBlending }));
    this.dome.position.set(0, 60, 0);
    this.dome.scale.set(3200, 520, 1);
    this.world.add(this.dome);
  }

  private buildDebris(level: number) {
    const n = [500, 1000, 1600][level];
    this.D = {
      n,
      next: 0,
      used: 0,
      pos: new Float32Array(n * 3),
      vel: new Float32Array(n * 3),
      rot: new Float32Array(n * 3),
      spin: new Float32Array(n * 3),
      size: new Float32Array(n),
      rest: new Uint8Array(n),
    };
    const mat = new MeshStandardMaterial({ color: 0x2b2724, roughness: 1, metalness: 0, emissive: 0x3a1204, emissiveIntensity: 0.7 });
    this.debris = new InstancedMesh(new BoxGeometry(1, 1, 1), mat, n);
    this.debris.count = 0;
    this.debris.frustumCulled = false;
    this.world.add(this.debris);
  }

  private buildFireball(rich: boolean) {
    this.fireMat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uHeat: { value: 1.5 } },
      vertexShader: /* glsl */ `
        uniform float uTime; varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vD;
        ${GLSL_NOISE}
        void main(){
          vec3 p = position;
          float n = snoise(p * 1.6 + vec3(0.0, -uTime * 0.9, uTime * 0.35)) * 0.6 + snoise(p * 3.3 + uTime * 0.6) * 0.3;
          vD = n;
          vec3 q = p * (1.0 + 0.17 * n);
          vP = p;
          vec4 mv = modelViewMatrix * vec4(q, 1.0);
          vN = normalize(normalMatrix * normal); vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; uniform float uHeat;
        varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vD;
        ${GLSL_NOISE}
        ${GLSL_BB}
        void main(){
          float fres = 1.0 - abs(dot(normalize(vN), normalize(vV)));
          float boil = fbm3(vP * 2.4 + vec3(0.0, -uTime * 1.3, uTime * 0.4));
          // Hot cells and cooler, sooty lanes between them; the rim runs cooler.
          float h = uHeat * (0.82 + 0.45 * boil + 0.25 * vD) * (1.0 - 0.5 * fres * fres);
          h += 0.12 * uHeat;
          vec3 c = bb(h);
          c *= 1.0 - 0.55 * smoothstep(0.1, -0.5, boil) * smoothstep(1.2, 0.4, uHeat);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    });
    this.fireball = new Mesh(new SphereGeometry(1, rich ? 96 : 48, rich ? 64 : 32), this.fireMat);
    this.fireball.scale.setScalar(0.01);
    this.world.add(this.fireball);

    const glowTex = this.glowTexture();
    const glow = (color: number) => new Sprite(new SpriteMaterial({ map: glowTex, color, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, fog: false }));
    this.fireGlow = glow(0xffd9a0);
    this.fireHalo = glow(0xffb070);
    this.flashGlow = glow(0xffffff);
    this.flare = glow(0xcfe4ff);
    this.flare.visible = false;
    this.world.add(this.fireHalo, this.fireGlow, this.flashGlow, this.flare);

    this.scorchMat = new MeshBasicMaterial({
      map: radial(128, [
        [0, 'rgba(255,255,255,1)'],
        [0.35, 'rgba(255,255,255,0.45)'],
        [0.7, 'rgba(255,255,255,0.12)'],
        [1, 'rgba(255,255,255,0)'],
      ]),
      color: 0xffa040,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
      polygonOffset: true,
      polygonOffsetFactor: -4,
    });
    this.disposables.push(this.scorchMat.map!);
    this.scorch = new Mesh(new PlaneGeometry(2, 2), this.scorchMat);
    this.scorch.rotation.x = -Math.PI / 2;
    this.scorch.position.y = 0.6;
    this.world.add(this.scorch);
  }

  /** The condensation dome and the ring of the shock front along the ground. */
  private buildShock() {
    this.shellMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      uniforms: { uA: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vY = w.y; vec4 mv = viewMatrix * w;
          vN = normalize(normalMatrix * normal); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        uniform float uA; varying vec3 vN; varying vec3 vV; varying float vY;
        void main(){ if (vY < 0.0) discard;
          float f = 1.0 - abs(dot(normalize(vN), normalize(vV)));
          float a = uA * (0.05 + 0.95 * pow(f, 3.5));
          gl_FragColor = vec4(vec3(0.92, 0.95, 1.0), a); }`,
    });
    this.shell = new Mesh(new SphereGeometry(1, 64, 32), this.shellMat);
    this.shell.visible = false;
    this.world.add(this.shell);

    this.shockMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uR: { value: 0 } },
      vertexShader: /* glsl */ `
        uniform float uR; varying float vK;
        void main(){ vec3 p = position; vK = length(p.xy);
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p * uR, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform float uR; varying float vK;
        void main(){
          float edge = smoothstep(0.86, 0.995, vK) * smoothstep(1.0, 0.993, vK);
          float trail = smoothstep(0.6, 0.99, vK) * 0.25;
          float a = (edge + trail) * 0.45 * (1.0 - smoothstep(500.0, 1100.0, uR)) * step(1.0, uR);
          gl_FragColor = vec4(vec3(1.0, 0.82, 0.6) * a, a);
        }`,
    });
    const ring = new Mesh(new RingGeometry(0.55, 1, 192, 1), this.shockMat);
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 1.5;
    ring.frustumCulled = false;
    this.world.add(ring);
  }

  private buildPuffs(level: number) {
    const n = level === 2 ? 2600 : level === 1 ? 1500 : 800;
    const rnd = seededRandom(97);
    const P = {
      n,
      kind: new Uint8Array(n),
      a: new Float32Array(n),
      b: new Float32Array(n),
      c: new Float32Array(n),
      d: new Float32Array(n),
      s: new Float32Array(n),
      rot: new Float32Array(n),
      spin: new Float32Array(n),
      tile: new Float32Array(n),
      tone: new Float32Array(n),
      src: new Float32Array(n * 3),
      px: new Float32Array(n),
      py: new Float32Array(n),
      pz: new Float32Array(n),
      size: new Float32Array(n),
      heat: new Float32Array(n),
      alpha: new Float32Array(n),
      depth: new Float32Array(n),
      order: Array.from({ length: n }, (_, i) => i),
    };
    const share: [number, number, [number, number]][] = [
      [CAP, 0.31, [0.28, 0.5]],
      [STEM, 0.16, [0.2, 0.36]],
      [SKIRT, 0.13, [0.26, 0.42]],
      [WALL, 0.12, [0.34, 0.5]],
      [SMOKE, 0.17, [0.1, 0.26]],
      [PALL, 0.07, [0.22, 0.38]],
      [COND, 0.04, [0.95, 1]],
    ];
    // The smoke columns: off the wrecks, most of them towers and blocks.
    const cols = level === 2 ? 70 : level === 1 ? 46 : 28;
    const cand = this.blds.filter((b) => b.r > 70 && b.r < 1250 && (b.kind !== HOUSE || rnd() < 0.15));
    const srcs: number[][] = [];
    for (let k = 0; k < cols && cand.length; k++) {
      const b = cand.splice(Math.floor(rnd() * cand.length), 1)[0];
      srcs.push([b.x, b.z, b.hitTau + b.dur * 0.6 + rnd() * 0.8]);
    }
    let i = 0;
    for (const [kind, frac, [t0, t1]] of share) {
      const count = kind === COND ? n - i : Math.round(n * frac);
      for (let k = 0; k < count && i < n; k++, i++) {
        P.kind[i] = kind;
        P.a[i] = rnd();
        P.b[i] = rnd();
        P.c[i] = rnd();
        P.d[i] = rnd();
        P.s[i] = 0.7 + rnd() * 0.6;
        P.rot[i] = rnd() * Math.PI * 2;
        P.spin[i] = (rnd() - 0.5) * 0.3;
        P.tile[i] = Math.floor(rnd() * 4);
        P.tone[i] = t0 + (t1 - t0) * rnd();
        if (kind === SMOKE && srcs.length) P.src.set(srcs[k % srcs.length], i * 3);
      }
    }
    this.P = P;

    const quad = new PlaneGeometry(1, 1);
    const g = new InstancedBufferGeometry();
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('uv', quad.attributes.uv);
    const attr = (size: number) => {
      const a = new InstancedBufferAttribute(new Float32Array(n * size), size);
      a.setUsage(DynamicDrawUsage);
      return a;
    };
    g.setAttribute('iPos', attr(3));
    g.setAttribute('iSize', attr(1));
    g.setAttribute('iRot', attr(1));
    g.setAttribute('iHeat', attr(1));
    g.setAttribute('iAlpha', attr(1));
    g.setAttribute('iTone', attr(1));
    g.setAttribute('iTile', attr(1));
    g.instanceCount = 0;
    this.puffGeo = g;
    this.disposables.push(quad);

    const atlas = puffAtlas(level === 2 ? 256 : level === 1 ? 192 : 128);
    this.disposables.push(atlas);
    this.puffMat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      uniforms: {
        uMap: { value: atlas },
        uFirePos: { value: new Vector3(0, BURST_H, 0) },
        uFireCol: { value: new Color(1, 0.8, 0.6) },
        uFireI: { value: 0 },
        uFlash: { value: 0 },
        uFogColor: { value: FOG_COLOR },
        uFogDensity: { value: FOG_DENSITY },
      },
      vertexShader: /* glsl */ `
        attribute vec3 iPos; attribute float iSize; attribute float iRot; attribute float iHeat; attribute float iAlpha; attribute float iTone; attribute float iTile;
        uniform vec3 uFirePos;
        varying vec2 vUv; varying vec2 vQ; varying float vHeat; varying float vAlpha; varying float vTone; varying float vDepth;
        varying vec3 vFireDir; varying float vFireDist;
        void main(){
          vec4 mv = viewMatrix * vec4(iPos, 1.0);
          vec3 fv = (viewMatrix * vec4(uFirePos, 1.0)).xyz - mv.xyz;
          vFireDist = length(fv); vFireDir = fv / max(vFireDist, 0.001);
          float c = cos(iRot), s = sin(iRot);
          vec2 q = position.xy;
          vec2 rq = vec2(c * q.x - s * q.y, s * q.x + c * q.y);
          mv.xy += rq * iSize;
          vQ = rq * 2.0;
          vec2 tile = vec2(mod(iTile, 2.0), floor(iTile / 2.0));
          vUv = (uv + tile) * 0.5;
          vHeat = iHeat; vAlpha = iAlpha; vTone = iTone; vDepth = -mv.z;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform vec3 uFireCol; uniform float uFireI; uniform float uFlash;
        varying vec2 vUv; varying vec2 vQ; varying float vHeat; varying float vAlpha; varying float vTone; varying float vDepth;
        varying vec3 vFireDir; varying float vFireDist;
        ${GLSL_BB}
        ${GLSL_FOG}
        void main(){
          vec4 t = texture2D(uMap, vUv);
          float a = t.a * vAlpha;
          if (a < 0.004) discard;
          // A sphere's normal across the sprite, roughened by the puff's own detail.
          float r2 = min(dot(vQ, vQ), 1.0);
          vec3 n = normalize(vec3(vQ, sqrt(1.0 - r2) * 0.85 + 0.15) + vec3((t.g - 0.5) * 1.2, (t.b - 0.5) * 1.2, 0.0));
          float wrapF = clamp(dot(n, vFireDir) * 0.6 + 0.4, 0.0, 1.0);
          float att = uFireI * 150000.0 / (vFireDist * vFireDist + 150000.0);
          vec3 moonDir = normalize(vec3(-0.45, 0.7, 0.4));
          float moon = clamp(dot(n, moonDir) * 0.5 + 0.5, 0.0, 1.0);
          vec3 albedo = mix(vec3(0.17, 0.14, 0.12), vec3(0.64, 0.6, 0.57), vTone);
          float dens = mix(0.38, 1.0, t.r);
          vec3 c = albedo * dens * (vec3(0.035, 0.04, 0.055) + vec3(0.11, 0.13, 0.19) * moon + uFireCol * att * wrapF + vec3(uFlash));
          // Glowing from within while it is hot: in pockets between darker
          // rolls of smoke, and on the undersides, where the fire is below.
          // The colour stays a fiery orange as it fades rather than sinking
          // to a dull red.
          float pocket = smoothstep(0.35, 0.9, t.r);
          float hv = clamp(vHeat, 0.0, 1.6);
          float under = smoothstep(0.45, -0.7, n.y);
          c += bb(0.4 + 0.3 * min(hv, 1.0) + 0.22 * pocket * hv) * hv * (0.04 + 1.15 * pocket * pocket) * (0.3 + 0.7 * under);
          c = applyFog(c, vDepth);
          gl_FragColor = vec4(c, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          gl_FragColor.rgb *= a;
          gl_FragColor.a = a;
        }`,
    });
    this.puff = new Mesh(g, this.puffMat);
    this.puff.frustumCulled = false;
    this.puff.renderOrder = 2;
    this.world.add(this.puff);
  }

  private buildEmbers(level: number) {
    const n = [90, 160, 260][level];
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(new Float32Array(n * 3).fill(-999), 3));
    g.setAttribute('aHeat', new Float32BufferAttribute(new Float32Array(n), 1));
    this.emberVel = new Float32Array(n * 3);
    this.emberLife = new Float32Array(n);
    const mat = new ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      uniforms: { uPR: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute float aHeat; uniform float uPR; varying float vH;
        void main(){ vH = aHeat; vec4 mv = modelViewMatrix * vec4(position, 1.0);
          gl_PointSize = clamp(2400.0 / -mv.z, 1.0, 9.0) * (0.4 + aHeat) * uPR; gl_Position = projectionMatrix * mv; }`,
      fragmentShader: /* glsl */ `
        varying float vH;
        ${GLSL_BB}
        void main(){ vec2 q = gl_PointCoord - 0.5; float a = smoothstep(0.5, 0.0, length(q)) * clamp(vH, 0.0, 1.0);
          if (a < 0.01) discard; gl_FragColor = vec4(bb(0.35 + vH * 0.6) * a, a); }`,
    });
    this.embers = new Points(g, mat);
    this.embers.frustumCulled = false;
    this.world.add(this.embers);
  }
}

// ---------- Helpers ----------
function seededRandom(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The city's blocks, and what each one is: shared by the ground (which
 *  paints them) and the buildings (which stand on them). */
function cityBlocks(): Block[] {
  const rnd = seededRandom(17);
  const out: Block[] = [];
  for (let gx = GRID0; gx < CITY.radius; gx += CITY.block) {
    for (let gz = GRID0; gz < CITY.radius; gz += CITY.block) {
      const cx = gx + CITY.block / 2;
      const cz = gz + CITY.block / 2;
      const r = Math.hypot(cx, cz);
      if (r > CITY.radius - 25) continue;
      const jr = r + (rnd() - 0.5) * 140;
      const zone = jr < CITY.downtown ? TOWER : jr < CITY.suburbs ? MID : HOUSE;
      // Ground zero is a plaza; here and there a park.
      const park = r < 60 || (r > 120 && rnd() < (zone === HOUSE ? 0.04 : 0.06));
      out.push({ gx, gz, r, zone, park });
    }
  }
  return out;
}

/** The CPU twin of the shaders' bb() ramp, for lights and sprites. */
function bbColor(h: number): Color {
  const k = 0.25 + 3.2 * h * h;
  return new Color(sstep(0.02, 0.38, h) * k, sstep(0.22, 0.8, h) * 0.92 * k, sstep(0.62, 1.25, h) * 0.95 * k);
}

/**
 * Four soft cloud puffs in a 2×2 atlas. Alpha is the puff's density: fbm
 * noise inside a soft round falloff. R repeats the density (for shading), G
 * and B carry the noise's slope, which the shader uses to rough up the
 * sprite's normal so each puff reads as lumpy rather than as a disc.
 */
function puffAtlas(tile: number): CanvasTexture {
  const S = tile * 2;
  const c = canvas(S, S);
  const x = c.getContext('2d')!;
  const img = x.createImageData(S, S);
  const rnd = seededRandom(5);
  const grid = 64;
  const perm = Array.from({ length: grid * grid }, () => rnd());
  const val = (u: number, v: number) => {
    const xi = Math.floor(u);
    const yi = Math.floor(v);
    const fx = u - xi;
    const fy = v - yi;
    const at = (i: number, j: number) => perm[(((j % grid) + grid) % grid) * grid + (((i % grid) + grid) % grid)];
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = at(xi, yi) + (at(xi + 1, yi) - at(xi, yi)) * sx;
    const b = at(xi, yi + 1) + (at(xi + 1, yi + 1) - at(xi, yi + 1)) * sx;
    return a + (b - a) * sy;
  };
  const fbm = (u: number, v: number) => {
    let s = 0;
    let amp = 0.5;
    let f = 1;
    for (let o = 0; o < 5; o++) {
      s += amp * val(u * f, v * f);
      amp *= 0.5;
      f *= 2.03;
    }
    return s;
  };
  for (let t = 0; t < 4; t++) {
    const ox = (t % 2) * tile;
    const oy = Math.floor(t / 2) * tile;
    const off = t * 17.3;
    const field = new Float32Array(tile * tile);
    for (let j = 0; j < tile; j++) {
      for (let i = 0; i < tile; i++) {
        const u = (i / tile) * 2 - 1;
        const v = (j / tile) * 2 - 1;
        const r = Math.sqrt(u * u + v * v);
        const n = fbm(i * (6 / tile) + off, j * (6 / tile) + off * 0.7);
        // Lumpy edge: the noise eats into the falloff.
        const edge = 1 - sstep(0.32, 0.96, r + (n - 0.5) * 0.55);
        field[j * tile + i] = clamp01(edge * (0.5 + 1.0 * (n - 0.22)));
      }
    }
    for (let j = 0; j < tile; j++) {
      for (let i = 0; i < tile; i++) {
        const f = field[j * tile + i];
        const fx = field[j * tile + Math.min(tile - 1, i + 1)] - field[j * tile + Math.max(0, i - 1)];
        const fy = field[Math.min(tile - 1, j + 1) * tile + i] - field[Math.max(0, j - 1) * tile + i];
        const p = ((oy + j) * S + ox + i) * 4;
        img.data[p] = Math.round(clamp01(f * 1.2) * 255);
        img.data[p + 1] = Math.round(clamp01(0.5 - fx * 4) * 255);
        img.data[p + 2] = Math.round(clamp01(0.5 + fy * 4) * 255);
        img.data[p + 3] = Math.round(clamp01(f) * 255);
      }
    }
  }
  x.putImageData(img, 0, 0);
  const tex = new CanvasTexture(c);
  tex.premultiplyAlpha = false;
  return tex;
}
