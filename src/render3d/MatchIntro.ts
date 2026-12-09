/**
 * The match intro: a bomber crosses a moonlit sky, opens its bay and lets a
 * FISSILE bomb go; the camera rides the bomb down through the clouds, then
 * dives through its porthole into the reactor inside, where the core goes
 * critical in a white flash — and the board is underneath the flash.
 *
 * Three phases. `drop` plays once. `fall` loops for as long as it is held
 * (an online search keeps it there until an opponent turns up) and otherwise
 * runs a beat before moving on. `dive` always plays to the end, so whatever
 * happens before it, the hand-off to the board looks the same.
 *
 * Everything is built here from primitives and canvas textures: no models, no
 * image files. It owns its own full-screen layer and WebGL context, and gives
 * both back on reveal() or cancel(). The board's renderer is only mounted
 * once this one has let go of its context, behind the white flash.
 */
import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  Color,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  Float32BufferAttribute,
  FogExp2,
  Group,
  HemisphereLight,
  LatheGeometry,
  Material,
  MathUtils,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  PointLight,
  Points,
  PointsMaterial,
  RepeatWrapping,
  Scene,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  SRGBColorSpace,
  TorusGeometry,
  Vector2,
  Vector3,
  WebGLRenderer,
  ACESFilmicToneMapping,
  CircleGeometry,
  EdgesGeometry,
  ExtrudeGeometry,
  IcosahedronGeometry,
  Line,
  LineBasicMaterial,
  LineSegments,
  Shape,
  type Side,
} from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { pixelRatioFor, type GraphicsDetail } from './quality';

export type IntroCue = 'plane' | 'release' | 'whistle' | 'wind' | 'dive' | 'boom';
export type IntroPhase = 'drop' | 'fall' | 'dive' | 'flash' | 'gone';

export interface IntroOptions {
  /** Player colours, for the orbs in the reactor core. */
  colors: number[];
  detail: GraphicsDetail;
  /** Called at each sound cue; the caller decides what plays. */
  onCue?: (cue: IntroCue) => void;
  /** Start held in the fall (an online search). */
  hold?: boolean;
  /** Skip the bomber: open already falling (a room whose match has begun). */
  startInFall?: boolean;
  /** The film's clock waits for this as well as for its shaders: the blast
   *  doors over it settle when they have parted. */
  gate?: Promise<unknown>;
}

// ---------- Timing (seconds) ----------
const DROP_LEN = 2.4;
const RELEASE_AT = 1.15;
/** How long the fall runs when nothing is holding it. */
const FALL_BEAT = 0.75;
const DIVE_LEN = 1.55;
/** When, inside the dive, the camera passes through the porthole. */
const DIVE_CUT = 0.8;

// ---------- Scale ----------
const PLANE_SPEED = 15;
const GRAVITY = 14;
/** Speed of the fall once it is steady — the speed the bomb has reached when
 *  the drop hands over, so the hand-over has no jump. */
const FALL_SPEED = GRAVITY * (DROP_LEN - RELEASE_AT);
const CHASE = new Vector3(1.9, 2.3, 4.6);
const CHASE_LOOK = new Vector3(0, -1.2, 0);
export const PORTHOLE = new Vector3(0, 0.25, 0.565);
/** The reactor chamber is built far from the sky, so the two never overlap. */
export const INSIDE = new Vector3(0, 3000, 0);

const ease = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);
const easeIn = (k: number) => k * k * k;
/** Smootherstep: no jerk at either end, for anything the camera hands over. */
const smoother = (k: number) => k * k * k * (k * (k * 6 - 15) + 10);
const easeOut2 = (k: number) => 1 - (1 - k) * (1 - k);
/** Saved resolution scale for the cutscene on this device (adaptive, see loop). */
const PX_KEY = 'fissile.intro.px';
/** Never render the cutscene above this pixel ratio: it is fog, cloud and
 *  motion, and past 2× nobody sees the difference but the GPU does. */
const INTRO_MAX_PR = 2;
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));

export class MatchIntro {
  readonly layer: HTMLDivElement;
  /** Free space for the caller's own controls (the search status, Cancel). */
  readonly hud: HTMLDivElement;
  protected canvasHost: HTMLDivElement;
  protected flashEl: HTMLDivElement;
  protected skipBtn: HTMLButtonElement;
  protected titleEl: HTMLDivElement;
  protected subEl: HTMLDivElement;

  protected renderer: WebGLRenderer;
  protected scene = new Scene();
  protected camera = new PerspectiveCamera(50, 1, 0.04, 2400);
  protected disposables: { dispose(): void }[] = [];

  protected sky!: Mesh;
  protected stars!: Points;
  protected ground!: Mesh;
  protected deckMat: ShaderMaterial | null = null;
  protected plane = new Group();
  protected props: Object3D[] = [];
  protected exhausts: Sprite[] = [];
  protected leds: MeshBasicMaterial[] = [];
  protected glassTex!: CanvasTexture;
  protected doors: Object3D[] = [];
  protected navLights: { sprite: Sprite; rate: number; phase: number }[] = [];
  protected bomb = new Group();
  protected glass!: MeshBasicMaterial;
  protected noseLight!: Sprite;
  protected clouds: { s: Sprite; base: number }[] = [];
  protected streaks: Mesh[] = [];
  protected streakMat!: MeshBasicMaterial;
  protected skyGroup = new Group();
  protected inside = new Group();
  protected core = new Group();
  protected coreHalo!: Sprite;
  protected coreMats: MeshPhysicalMaterial[] = [];
  protected rings: Mesh[] = [];
  protected orbits: Group[] = [];
  protected cage!: Group;
  protected cageNodes: Vector3[] = [];
  protected gyros: Mesh[] = [];
  protected motes!: Points;
  protected arcs: Line[] = [];
  protected arcTick = 0;

  protected _phase: IntroPhase = 'drop';
  protected t = 0;
  protected holding: boolean;
  protected speedUp = 1;
  protected last = 0;
  protected raf = 0;
  protected started = false;
  protected bombVel = new Vector3();
  protected fallStart = new Vector3();
  protected camFrom = new Vector3();
  protected lookFrom = new Vector3();
  protected look = new Vector3();
  protected finishedResolve: (() => void) | null = null;
  readonly finished: Promise<void>;
  /** Settles when the scene has compiled and could show its first frame. */
  readonly ready: Promise<void>;
  protected readyResolve!: () => void;
  /** Settles when the film's clock actually starts. */
  readonly running: Promise<void>;
  protected runningResolve!: () => void;
  protected ro: ResizeObserver;
  protected cues = new Set<IntroCue>();

  protected opts: IntroOptions;
  /** Compile and upload both halves of the film before the first frame. The
   *  victory film builds its own scene and does this in prepare(). */
  protected warmOnStart = true;
  protected basePr = 1;
  protected pxScale = 1;
  protected frameMs = 16.7;
  protected frames = 0;
  protected lastPxChange = 0;
  protected dtSmooth = 1 / 60;
  /** Fall time when the dive began, so the bomb's wobble carries on unbroken. */
  protected diveF0 = 0;
  /** Sideways drift the bomb still had when the drop handed over. */
  protected driftX = 0;
  protected tmpA = new Vector3();
  protected tmpB = new Vector3();
  protected tmpC = new Vector3();
  protected tmpD = new Vector3();
  protected glAlive = true;
  protected portrait = false;
  protected baseFov = 50;

  constructor(opts: IntroOptions) {
    this.opts = opts;
    this.holding = opts.hold === true;
    this.finished = new Promise((r) => (this.finishedResolve = r));
    this.ready = new Promise((r) => (this.readyResolve = r));
    this.running = new Promise((r) => (this.runningResolve = r));

    this.layer = document.createElement('div');
    this.layer.className = 'match-intro';
    this.layer.innerHTML = `
      <div class="mi-canvas"></div>
      <div class="mi-vignette"></div>
      <div class="mi-bar mi-bar-top"></div>
      <div class="mi-bar mi-bar-bottom"></div>
      <div class="mi-caption"><div class="mi-title"></div><div class="mi-sub"></div></div>
      <div class="mi-hud"></div>
      <button class="mi-skip" type="button">Skip</button>
      <div class="mi-flash"></div>`;
    this.canvasHost = this.layer.querySelector('.mi-canvas')!;
    this.flashEl = this.layer.querySelector('.mi-flash')!;
    this.hud = this.layer.querySelector('.mi-hud')!;
    this.skipBtn = this.layer.querySelector('.mi-skip')!;
    this.titleEl = this.layer.querySelector('.mi-title')!;
    this.subEl = this.layer.querySelector('.mi-sub')!;
    this.skipBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.skip();
    });
    this.syncSkip();

    const d = opts.detail;
    this.renderer = new WebGLRenderer({ antialias: d.antialias, alpha: false, powerPreference: 'high-performance' });
    this.basePr = Math.min(INTRO_MAX_PR, pixelRatioFor(d, window.devicePixelRatio || 1));
    try {
      const saved = Number(localStorage.getItem(PX_KEY));
      if (saved >= 0.5 && saved <= 1) this.pxScale = saved;
    } catch {
      /* storage unavailable */
    }
    this.renderer.setPixelRatio(this.basePr * this.pxScale);
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.toneMapping = ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.setClearColor(0x05070c, 1);
    this.renderer.domElement.style.cssText = 'width:100%;height:100%;display:block';
    this.canvasHost.appendChild(this.renderer.domElement);
    this.ro = new ResizeObserver(() => this.resize());

    this.build();
  }

  get phase(): IntroPhase {
    return this._phase;
  }

  /** Mounts the layer and starts the drop. */
  start(parent: HTMLElement = document.body) {
    if (this.started) return;
    this.started = true;
    parent.appendChild(this.layer);
    this.ro.observe(this.layer);
    this.resize();
    if (this.opts.startInFall) this.openInFall();
    requestAnimationFrame(() => this.layer.classList.add('in'));
    if (this.warmOnStart) {
      // Compiled before the first frame, so the drop does not open on a hitch,
      // but off the main thread where the driver allows it: compiling both
      // halves in one blocking call froze the screen for a beat (seconds on a
      // phone) between the tap and the film. Meanwhile the layer shows a
      // painted night sky matching the opening shot, and the canvas fades in
      // over it once it has something to show.
      this.layer.classList.add('warming');
      void this.warmUpAsync()
        .then(() => {
          this.readyResolve();
          return this.opts.gate;
        })
        .then(() => this.run());
    } else {
      this.renderer.compile(this.scene, this.camera);
      this.readyResolve();
      void Promise.resolve(this.opts.gate).then(() => this.run());
    }
  }

  /** Starts the film's clock and frame loop. */
  protected run() {
    if (this._phase === 'gone' || !this.glAlive) return;
    this.layer.classList.remove('warming');
    this.runningResolve();
    this.last = performance.now();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const raw = Math.max(0, now - this.last);
      this.last = now;
      this.adapt(raw);
      // Clamped, so a long frame (a tab switch) cannot throw the film forward
      // in one leap; and smoothed, because phones often deliver frames at an
      // uneven 16/33 ms beat, and stepping by the raw gaps is what reads as
      // judder even when the average rate is fine.
      const dtRaw = Math.min(0.05, raw / 1000);
      this.dtSmooth += (dtRaw - this.dtSmooth) * 0.3;
      this.step(this.dtSmooth * this.speedUp);
      this.renderFrame();
    };
    this.raf = requestAnimationFrame(loop);
  }

  /**
   * The sky half and the reactor half each have their own lights, and the
   * set of lights is part of every shader. Switching halves at the porthole
   * used to recompile every material and upload the chamber's textures right
   * at the cut: the stall people felt there. Both halves are drawn once here,
   * before the layer fades in, so each has its shaders and textures ready.
   */
  protected async warmUpAsync() {
    if (!this.glAlive) return;
    const pos = this.camera.position.clone();
    const quat = this.camera.quaternion.clone();
    const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
    try {
      // Let the sky curtain reach the screen before any GPU work starts.
      await frame();
      if (!this.glAlive) return;
      this.skyGroup.visible = false;
      this.inside.visible = true;
      this.camera.position.set(INSIDE.x, INSIDE.y, INSIDE.z + 15);
      this.camera.lookAt(INSIDE);
      await this.renderer.compileAsync(this.scene, this.camera);
      if (!this.glAlive) return;
      // Drawn once so its textures are uploaded too (the canvas is hidden).
      this.renderer.render(this.scene, this.camera);
      await frame();
      if (!this.glAlive) return;
      this.inside.visible = false;
      this.skyGroup.visible = true;
      this.camera.position.copy(pos);
      this.camera.quaternion.copy(quat);
      await this.renderer.compileAsync(this.scene, this.camera);
      if (!this.glAlive) return;
      this.renderer.render(this.scene, this.camera);
    } catch {
      // No async compile here: the blocking warm-up, as before.
      if (!this.glAlive) return;
      this.camera.position.copy(pos);
      this.camera.quaternion.copy(quat);
      this.warmUp();
    }
    this.inside.visible = this._phase === 'dive' && this.t >= DIVE_CUT;
    this.skyGroup.visible = !this.inside.visible;
  }

  protected warmUp() {
    if (!this.glAlive) return;
    const pos = this.camera.position.clone();
    const quat = this.camera.quaternion.clone();
    try {
      this.skyGroup.visible = false;
      this.inside.visible = true;
      this.camera.position.set(INSIDE.x, INSIDE.y, INSIDE.z + 15);
      this.camera.lookAt(INSIDE);
      this.renderer.compile(this.scene, this.camera);
      this.renderer.render(this.scene, this.camera);
    } catch {
      /* compiled on first use instead */
    }
    this.inside.visible = false;
    this.skyGroup.visible = true;
    this.camera.position.copy(pos);
    this.camera.quaternion.copy(quat);
    this.renderer.compile(this.scene, this.camera);
    this.renderer.render(this.scene, this.camera);
  }

  /**
   * Adaptive resolution. A phone that cannot hold the frame rate steps the
   * drawing buffer down (and thins the cloud layer, the main overdraw) until
   * it can; one that runs comfortably steps back up. The scale is remembered,
   * so the next intro starts where this one settled.
   */
  protected adapt(rawMs: number) {
    if (rawMs <= 0 || rawMs > 250) return;
    this.frames++;
    this.frameMs += (rawMs - this.frameMs) * 0.08;
    if (this.frames < 20 || this.frames - this.lastPxChange < 24) return;
    let next = this.pxScale;
    if (this.frameMs > 22 && this.pxScale > 0.5) next = Math.max(0.5, this.pxScale * 0.8);
    else if (this.frameMs < 14 && this.pxScale < 1 && this.frames > 90) next = Math.min(1, this.pxScale * 1.12);
    if (next === this.pxScale) return;
    this.pxScale = next;
    this.lastPxChange = this.frames;
    this.renderer.setPixelRatio(this.basePr * next);
    this.resize();
    this.thinClouds(next < 0.7);
    try {
      localStorage.setItem(PX_KEY, next.toFixed(2));
    } catch {
      /* storage unavailable */
    }
  }

  protected thinClouds(on: boolean) {
    this.clouds.forEach((c, i) => {
      if (c.base > 9) c.s.visible = !on || i % 2 === 0;
    });
  }

  /** One frame to the screen; a subclass may run it through effects. */
  protected renderFrame() {
    this.renderer.render(this.scene, this.camera);
  }

  /** Lower-third text, shown during the fall. */
  setCaption(title: string, sub = '') {
    this.titleEl.textContent = title;
    this.subEl.textContent = sub;
    this.layer.classList.toggle('has-caption', title !== '');
  }

  /** Keep falling (true) until finish() is called. */
  hold(on: boolean) {
    this.holding = on;
    this.syncSkip();
  }

  /** Lets the fall end and the dive play. Resolves at the white flash.
   *  `now` dives at once instead of letting the drop and fall run their
   *  course — a match that already exists should not wait on the scenery. */
  finish(now = false): Promise<void> {
    this.holding = false;
    this.syncSkip();
    if (now && (this._phase === 'drop' || this._phase === 'fall')) this.enterDive();
    return this.finished;
  }

  /** Straight to the dive (a tap). A held intro cannot be skipped — there is
   *  nothing to skip to until the match exists. */
  skip() {
    if (this.holding) return;
    if (this._phase === 'drop' || this._phase === 'fall') this.enterDive();
    else if (this._phase === 'dive') this.speedUp = 2.2;
  }

  /** After the flash: drops the 3D scene and fades the flash off whatever
   *  is now underneath. */
  async reveal(): Promise<void> {
    this.teardownGl();
    this.layer.classList.add('revealing');
    // The layer lets touches through from here, so the match need not wait
    // for the whole fade: it goes on easing off the board for a while longer.
    this._phase = 'gone';
    window.setTimeout(() => this.layer.remove(), 1200);
    await wait(560);
  }

  /** Abandons the intro (a search was cancelled): fades it away. */
  async cancel(): Promise<void> {
    if (this._phase === 'gone') return;
    this._phase = 'gone';
    this.layer.classList.add('leaving');
    this.finishedResolve = null;
    await wait(320);
    this.teardownGl();
    this.layer.remove();
  }

  // ---------- Choreography ----------
  protected step(dt: number) {
    this.t += dt;
    const time = performance.now() / 1000;
    for (const p of this.props) p.rotation.x += dt * 24;
    for (const e of this.exhausts) e.material.opacity = 0.45 + 0.3 * Math.random();
    const lit = Math.floor(time * 7) % (this.leds.length + 2);
    this.leds.forEach((m, i) => m.color.setHex(i === lit || i === lit - 1 ? 0xff3355 : 0x2a0a10));
    this.glassTex.rotation = time * 0.9;
    for (const n of this.navLights) n.sprite.material.opacity = Math.sin(time * n.rate + n.phase) > 0.55 ? 1 : 0.12;
    this.noseLight.material.opacity = Math.sin(time * 9) > 0 ? 1 : 0.2;

    if (this._phase === 'drop') this.stepDrop(dt);
    else if (this._phase === 'fall') this.stepFall(dt);
    else if (this._phase === 'dive') this.stepDive(dt);

    if (this.deckMat) this.deckMat.uniforms.uTime.value = time;
    // The sky travels with the camera: it is infinitely far away.
    this.sky.position.copy(this.camera.position);
    this.stars.position.copy(this.camera.position);
  }

  protected cue(c: IntroCue) {
    if (this.cues.has(c)) return;
    this.cues.add(c);
    this.opts.onCue?.(c);
  }

  protected stepDrop(dt: number) {
    const t = this.t;
    if (t >= 0) this.cue('plane');
    this.plane.position.set(-24 + PLANE_SPEED * t, 5, -5);
    // Bay doors swing open just before the release.
    const open = ease(clamp01((t - 0.62) / 0.35));
    this.doors[0].rotation.x = open * 1.25;
    this.doors[1].rotation.x = -open * 1.25;
    if (t > 0.18) this.cue('release');

    const planeLook = this.tmpA.set(this.plane.position.x + 1.5, 4.3, -5);
    if (t < RELEASE_AT) {
      this.bomb.position.set(this.plane.position.x, 5 - 1.05, -5);
      this.bomb.rotation.set(0, 0, -Math.PI / 2);
      this.bombVel.set(PLANE_SPEED, 0, 0);
    } else {
      this.cue('whistle');
      if (t > RELEASE_AT + 0.25) this.cue('wind');
      // Forward speed bleeds off while gravity takes over; the bomb noses down
      // over the whole rest of the drop, landing exactly in the fall's pose
      // (wobble included) so the hand-over has no snap.
      this.bombVel.x *= Math.exp(-1.2 * dt);
      this.bombVel.y -= GRAVITY * dt;
      this.bomb.position.addScaledVector(this.bombVel, dt);
      const k = smoother(clamp01((t - RELEASE_AT) / (DROP_LEN - RELEASE_AT)));
      const f = t - DROP_LEN;
      const rx = 0.04 * Math.sin(t * 2) * (1 - k) + 0.05 * Math.sin(f * 1.7 + 1) * k;
      const rz = -Math.PI / 2 - (Math.PI / 2) * k + 0.06 * Math.sin(f * 2.1) * k;
      this.bomb.rotation.set(rx, 0, rz);
    }

    // Camera: holds low, watching the bomber come in; then swings onto the
    // bomb. The swing is a smootherstep, and the aim turns by direction (not
    // by sliding the look point from the far plane to the near bomb, which
    // spun the view fastest just as it settled).
    const hold = this.tmpB.set(-3, 1.4, this.portrait ? 15.5 : 10.5);
    const k = smoother(clamp01((t - 0.85) / (DROP_LEN - 0.85)));
    const chasePos = this.tmpC.copy(this.bomb.position).add(this.chase());
    this.camera.position.lerpVectors(hold, chasePos, k);
    const chaseLook = this.tmpD.copy(this.bomb.position).add(this.chaseLook());
    const cam = this.camera.position;
    const da = planeLook.sub(cam);
    const db = chaseLook.sub(cam);
    const dist = da.length() * (1 - k) + db.length() * k;
    da.normalize().lerp(db.normalize(), k).normalize();
    this.look.copy(cam).addScaledVector(da, dist);
    this.camera.lookAt(this.look);

    if (t >= DROP_LEN) {
      this._phase = 'fall';
      this.t = 0;
      this.fallStart.copy(this.bomb.position);
      this.driftX = this.bombVel.x;
      this.layer.classList.add('falling');
    }
  }

  protected stepFall(dt: number) {
    const f = this.t;
    this.cue('wind');
    if (!this.streaksPlaced) this.placeStreaks();
    this.wobble(f, 1);
    this.scrollClouds(dt, 1);
    this.drift(dt);
    this.streakMat.opacity = Math.min(0.55, f * 0.9);
    // The bomber carries on, out of the shot.
    this.plane.position.x += PLANE_SPEED * dt;
    this.plane.position.y += FALL_SPEED * dt;
    this.placeChaseCamera(f);
    if (!this.holding && f >= FALL_BEAT) this.enterDive();
  }

  /** The sideways speed the bomb kept from the plane fades out, carried by
   *  the clouds now that the bomb is the fixed point. */
  protected drift(dt: number) {
    if (Math.abs(this.driftX) < 0.01) return;
    this.driftX *= Math.exp(-1.2 * dt);
    const dx = -this.driftX * dt;
    for (const c of this.clouds) c.s.position.x += dx;
  }

  protected streaksPlaced = false;
  /** Speed lines, scattered round wherever the fall begins. */
  protected placeStreaks() {
    this.streaksPlaced = true;
    for (const s of this.streaks) {
      const o = s.userData.offset as Vector2;
      s.position.set(this.fallStart.x + o.x, this.fallStart.y - 8 + Math.random() * 16, this.fallStart.z + o.y);
    }
  }

  protected wobble(f: number, amount: number) {
    this.bomb.position.copy(this.fallStart);
    this.bomb.position.x += 0.035 * Math.sin(f * 13.1) * amount;
    this.bomb.position.z += 0.03 * Math.sin(f * 11.3 + 1) * amount;
    this.bomb.rotation.set(0.05 * Math.sin(f * 1.7 + 1) * amount, 0, -Math.PI + 0.06 * Math.sin(f * 2.1) * amount);
  }

  /** The chase offset; closer on a tall screen, whose wider lens shrinks things. */
  protected chase(): Vector3 {
    return CHASE.clone().multiplyScalar(this.portrait ? 0.72 : 1);
  }

  /** Where the chase camera aims: below the bomb on a tall screen (room for
   *  the sky ahead of it), nearly at it on a wide one, which is short. */
  protected chaseLook(): Vector3 {
    return CHASE_LOOK.clone().multiplyScalar(this.portrait ? 1 : 0.4);
  }

  /** The chase pose at fall time f, into pos and look. The handheld shake
   *  eases in over the first half second instead of starting mid-shake. */
  protected chasePose(f: number, pos: Vector3, look: Vector3) {
    const swing = 0.22 * Math.sin(f * 0.45);
    pos.copy(this.chase()).applyAxisAngle(this.tmpA.set(0, 1, 0), swing);
    pos.y += 0.15 * Math.sin(f * 0.8);
    pos.add(this.fallStart);
    const shake = Math.min(1, Math.max(0, f) / 0.6);
    pos.x += 0.02 * Math.sin(f * 23) * shake;
    pos.y += 0.02 * Math.sin(f * 19 + 2) * shake;
    look.copy(this.fallStart).add(this.chaseLook());
  }

  protected placeChaseCamera(f: number) {
    this.chasePose(f, this.camera.position, this.look);
    this.camera.lookAt(this.look);
  }

  protected openInFall() {
    this.plane.visible = false;
    for (const c of ['plane', 'release', 'whistle'] as IntroCue[]) this.cues.add(c);
    this.fallStart.set(0, -6, 0);
    this._phase = 'fall';
    this.t = 0;
    this.layer.classList.add('falling');
    this.wobble(0, 1);
    this.placeChaseCamera(0);
  }

  protected enterDive() {
    if (this._phase === 'dive' || this._phase === 'flash') return;
    if (this._phase === 'drop') {
      // A skip from the drop: put the bomb in its falling pose first, so the
      // dive starts from the same framing every time.
      this.fallStart.copy(this.bomb.position);
      this.plane.visible = false;
      this.placeChaseCamera(0);
      this.diveF0 = 0;
    } else {
      this.diveF0 = this.t;
    }
    this._phase = 'dive';
    this.t = 0;
    this.camFrom.copy(this.camera.position);
    this.lookFrom.copy(this.look);
    this.syncSkip();
    this.cue('wind');
    this.cue('dive');
  }

  protected stepDive(dt: number) {
    const d = this.t;
    if (d < DIVE_CUT) {
      // The fall carries straight on (same wobble, same handheld camera) and
      // the rush to the porthole eases out of it, so a match turning up never
      // stops the shot dead.
      const f = this.diveF0 + d;
      this.wobble(f, Math.max(0, 1 - d / 0.45));
      this.scrollClouds(dt, 1 + d * 1.5);
      this.drift(dt);
      this.bomb.updateMatrixWorld(true);
      const win = this.bomb.localToWorld(this.tmpC.copy(PORTHOLE));
      const normal = this.tmpD.set(0, 0, 1).transformDirection(this.bomb.matrixWorld);
      const end = normal.multiplyScalar(0.07).add(win);
      this.chasePose(f, this.camFrom, this.lookFrom);
      const u = easeIn(clamp01(d / DIVE_CUT));
      this.camera.position.lerpVectors(this.camFrom, end, u);
      this.look.lerpVectors(this.lookFrom, win, smoother(clamp01(d / (DIVE_CUT * 0.7))));
      this.camera.lookAt(this.look);
      this.camera.fov = this.baseFov - (this.baseFov - 30) * u;
      this.camera.updateProjectionMatrix();
      this.glass.color.setScalar(0.6 + 1.8 * u);
      // The glass fills the view with light: a full white the cut hides in.
      this.flash(smoother(clamp01((d - (DIVE_CUT - 0.16)) / 0.16)));
    } else {
      if (this.skyGroup.visible) {
        this.skyGroup.visible = false;
        this.inside.visible = true;
      }
      const e = clamp01((d - DIVE_CUT) / (DIVE_LEN - DIVE_CUT));
      // Out of the glass still rushing forward, settling on the core: fast
      // first, slowing, and the lens opens from the porthole's narrow view
      // instead of jumping wide on the cut.
      const z = 15 - 12.5 * easeOut2(e);
      this.camera.position.set(INSIDE.x, INSIDE.y, INSIDE.z + z);
      this.camera.up.set(Math.sin(e * 0.9), Math.cos(e * 0.9), 0);
      this.camera.lookAt(INSIDE.x, INSIDE.y, INSIDE.z);
      const wide = Math.max(62, this.baseFov);
      this.camera.fov = 34 + (wide - 34) * smoother(clamp01(e / 0.6));
      this.camera.updateProjectionMatrix();
      const time = performance.now() / 1000;
      this.core.rotation.y += dt * (1.2 + e * 6);
      this.core.rotation.x += dt * 0.7;
      this.orbits.forEach((o, i) => (o.rotation.z += dt * (2.4 + i * 0.8 + e * 8)));
      this.cage.rotation.y -= dt * (0.6 + e * 2);
      this.cage.rotation.x += dt * 0.25;
      this.gyros.forEach((g, i) => { g.rotation.x += dt * (i ? -1.3 : 0.9) * (1 + e * 3); g.rotation.y += dt * 0.5; });
      this.motes.rotation.z += dt * (0.3 + e * 1.5);
      if (++this.arcTick % 3 === 0) this.redrawArcs();
      const crit = clamp01((d - 1.2) / (DIVE_LEN - 1.2));
      const pulse = 1 + 0.06 * Math.sin(time * 22) + crit * 1.4;
      this.core.scale.setScalar(pulse);
      for (const m of this.coreMats) m.emissiveIntensity = 0.5 + crit * 4;
      this.coreHalo.scale.setScalar(5 + crit * 26);
      this.rings.forEach((r, i) => {
        const wave = Math.sin(time * 14 - i * 0.9) * 0.5 + 0.5;
        (r.material as MeshBasicMaterial).opacity = 0.35 + 0.65 * wave;
      });
      // The white holds a moment past the cut, fades, then the core going
      // critical whites out.
      const since = d - DIVE_CUT;
      const blink = since < 0.04 ? 1 : Math.max(0, 1 - smoother(clamp01((since - 0.04) / 0.24)));
      this.flash(Math.max(blink, Math.pow(crit, 1.6)));
      if (crit > 0.15) this.cue('boom');
      if (d >= DIVE_LEN) {
        this._phase = 'flash';
        this.flash(1);
        cancelAnimationFrame(this.raf);
        this.finishedResolve?.();
        this.finishedResolve = null;
      }
    }
  }

  protected flash(o: number) {
    this.flashEl.style.opacity = String(Math.min(1, o));
  }

  protected scrollClouds(dt: number, mult: number) {
    const dy = FALL_SPEED * mult * dt;
    const base = this.fallStart.y;
    for (const c of this.clouds) {
      c.s.position.y += dy;
      if (c.s.position.y > base + 16) {
        c.s.position.y -= 110;
        c.s.position.x = this.fallStart.x + (Math.random() - 0.5) * 70;
        c.s.position.z = this.fallStart.z + (Math.random() - 0.5) * 60 - 6;
      }
    }
    for (const s of this.streaks) {
      s.position.y += dy * 2.4;
      if (s.position.y > base + 8) s.position.y -= 18;
    }
  }

  protected syncSkip() {
    this.skipBtn.classList.toggle('hidden', this.holding || this._phase === 'dive' || this._phase === 'flash');
  }

  protected resize() {
    const w = this.layer.clientWidth;
    const h = this.layer.clientHeight;
    if (w < 2 || h < 2 || !this.glAlive) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.portrait = w < h;
    // A tall phone sees less sideways: the lens is set by its width there, so
    // the bomber still fits across it.
    this.baseFov = this.portrait ? Math.min(82, (2 * Math.atan(Math.tan(MathUtils.degToRad(44) / 2) / this.camera.aspect) * 180) / Math.PI) : 50;
    if (this._phase !== 'dive') this.camera.fov = this.baseFov;
    this.camera.updateProjectionMatrix();
  }

  protected teardownGl() {
    cancelAnimationFrame(this.raf);
    this.ro.disconnect();
    if (!this.glAlive) return;
    this.glAlive = false;
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as Material | Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    });
    for (const d of this.disposables) d.dispose();
    this.disposables = [];
    this.renderer.dispose();
    this.renderer.forceContextLoss();
    this.renderer.domElement.remove();
  }

  // ---------- Building ----------
  protected build() {
    const d = this.opts.detail;
    const rich = d.orbDetail !== 'standard';
    this.scene.add(this.skyGroup, this.inside);
    this.inside.visible = false;
    this.scene.fog = new FogExp2(0x0b1424, 0.0085);

    if (rich) {
      const pmrem = new PMREMGenerator(this.renderer);
      const env = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
      this.scene.environment = env;
      this.scene.environmentIntensity = 0.35;
      this.disposables.push(env, pmrem);
    }

    this.skyGroup.add(new HemisphereLight(0x9cb8ff, 0x0b0f16, 0.9));
    const moon = new DirectionalLight(0xe4ecff, 2.1);
    moon.position.set(-6, 9, 7);
    const rim = new DirectionalLight(0x3ad9ff, 0.5);
    rim.position.set(5, -2, -8);
    this.skyGroup.add(moon, rim);

    this.buildSky();
    this.buildGround();
    this.buildClouds(d.particles === 'high' ? 150 : d.particles === 'medium' ? 100 : 60);
    this.buildPlane(rich);
    this.buildBomb(rich);
    this.buildStreaks();
    this.buildInside(rich);
  }

  protected buildSky() {
    const mat = new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        top: { value: new Color(0x03050c) },
        mid: { value: new Color(0x0d1a33) },
        horizon: { value: new Color(0x244a6e) },
        bottom: { value: new Color(0x070b14) },
      },
      vertexShader: `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
      fragmentShader: `uniform vec3 top; uniform vec3 mid; uniform vec3 horizon; uniform vec3 bottom; varying vec3 vDir;
        void main(){ float y = vDir.y; vec3 c = y > 0.0 ? mix(horizon, mix(mid, top, smoothstep(0.25, 0.9, y)), smoothstep(0.0, 0.25, y)) : mix(horizon, bottom, smoothstep(0.0, 0.35, -y));
        gl_FragColor = vec4(c, 1.0); }`,
    });
    this.sky = new Mesh(new SphereGeometry(1200, 32, 16), mat);
    this.sky.renderOrder = -10;
    this.skyGroup.add(this.sky);

    const n = 700;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const u = Math.random() * Math.PI * 2;
      const y = 0.08 + Math.random() * 0.92;
      const r = Math.sqrt(1 - y * y);
      pos.set([Math.cos(u) * r * 1100, y * 1100, Math.sin(u) * r * 1100], i * 3);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new Float32BufferAttribute(pos, 3));
    this.stars = new Points(g, new PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0.85, fog: false, depthWrite: false }));
    this.skyGroup.add(this.stars);

    const moonGlow = new Sprite(new SpriteMaterial({ map: this.glowTexture(), color: 0xcfe0ff, transparent: true, opacity: 0.9, fog: false, depthWrite: false, blending: AdditiveBlending }));
    moonGlow.position.set(-380, 420, -700);
    moonGlow.scale.setScalar(150);
    this.skyGroup.add(moonGlow);
  }

  /** Far below: an endless sea of moonlit cloud, so the fall never shows
   *  anything but sky and cloud under the bomb. */
  protected buildGround() {
    this.deckMat = new ShaderMaterial({
      fog: false,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uHorizon: { value: new Color(0x1d3a5a) } },
      vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: `uniform float uTime; uniform vec3 uHorizon; varying vec3 vW;
        float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
          return mix(mix(h(i), h(i + vec2(1, 0)), f.x), mix(h(i + vec2(0, 1)), h(i + vec2(1, 1)), f.x), f.y); }
        float fbm(vec2 p){ float s = 0.0, a = 0.5; for (int k = 0; k < 5; k++){ s += a * n(p); p = p * 2.03 + 17.1; a *= 0.5; } return s; }
        void main(){
          vec2 p = vW.xz * 0.012 + vec2(uTime * 0.02, uTime * 0.008);
          float d = fbm(p);
          float d2 = fbm(p + vec2(0.35, 0.22));
          // Billow tops catch the moon (from the upper left); the dips between stay in shade.
          float lit = clamp((d - d2) * 3.0 + 0.5, 0.0, 1.0);
          float body = smoothstep(0.3, 0.75, d);
          vec3 c = mix(vec3(0.05, 0.07, 0.12), vec3(0.22, 0.27, 0.38), body);
          c += vec3(0.16, 0.19, 0.26) * lit * body;
          // Into the haze towards the horizon.
          float dist = length(vW.xz - cameraPosition.xz);
          c = mix(c, uHorizon, smoothstep(250.0, 1500.0, dist));
          gl_FragColor = vec4(c, 1.0);
          #include <colorspace_fragment>
        }`,
    });
    this.ground = new Mesh(new PlaneGeometry(6000, 6000), this.deckMat);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.position.set(0, -170, 0);
    this.ground.renderOrder = -5;
    this.skyGroup.add(this.ground);
  }

  protected buildClouds(n: number) {
    const tex = cloudTexture();
    this.disposables.push(tex);
    for (let i = 0; i < n; i++) {
      const near = i < n * 0.3;
      const mat = new SpriteMaterial({
        map: tex,
        color: new Color().setHSL(0.6, 0.25, 0.42 + Math.random() * 0.18),
        transparent: true,
        opacity: near ? 0.55 : 0.75,
        depthWrite: false,
        rotation: Math.random() * Math.PI * 2,
      });
      const s = new Sprite(mat);
      const size = near ? 3 + Math.random() * 5 : 10 + Math.random() * 22;
      s.scale.set(size, size * 0.62, 1);
      // A layer under the bomber, deep enough to fall through.
      s.position.set((Math.random() - 0.5) * 80, -3 - Math.random() * 100, (Math.random() - 0.5) * 60 - 6);
      if (near) s.position.set((Math.random() - 0.5) * 16, -Math.random() * 100, (Math.random() - 0.5) * 14);
      this.clouds.push({ s, base: size });
      this.skyGroup.add(s);
    }
  }

  protected buildPlane(rich: boolean) {
    const hullTex = hullTextures(rich ? 1024 : 512, rich ? 2048 : 1024);
    const wingTex = wingTextures(rich ? 512 : 256, rich ? 2048 : 1024);
    const finTex = finTextures(rich ? 512 : 256);
    const nacTex = nacelleTextures(rich ? 512 : 256);
    this.disposables.push(...hullTex, ...wingTex, ...finTex, ...nacTex);
    const skin = (t: CanvasTexture[], side: Side | undefined, emissive = false): Material => {
      const base = {
        map: t[0],
        bumpMap: t[1],
        bumpScale: 1.4,
        metalness: 0.5,
        roughness: 0.48,
        ...(side !== undefined ? { side } : {}),
        ...(emissive ? { emissiveMap: t[2], emissive: 0xffffff, emissiveIntensity: 1 } : {}),
      };
      return rich ? new MeshPhysicalMaterial({ ...base, clearcoat: 0.35, clearcoatRoughness: 0.4 }) : new MeshStandardMaterial(base);
    };
    const hull = skin(hullTex, undefined, true);
    const wingMat = skin(wingTex, DoubleSide);
    const finMat = skin(finTex, DoubleSide, true);
    const nacMat = skin(nacTex, undefined);
    const dark = new MeshStandardMaterial({ color: 0x1b222c, metalness: 0.5, roughness: 0.55 });
    const metal = new MeshStandardMaterial({ color: 0xb8c4d2, metalness: 0.95, roughness: 0.22 });
    const glassFrame = framedGlassTexture();
    this.disposables.push(glassFrame);
    const glazing = new MeshPhysicalMaterial({ color: 0x8fb4cc, map: glassFrame, metalness: 0.1, roughness: 0.06, clearcoat: 1, emissive: 0x0b3346, emissiveIntensity: 0.7 });

    // Fuselage, its texture laid out by length so panel lines sit where they say.
    const fuseGeo = new LatheGeometry(smooth([[0, -4.6], [0.2, -4.55], [0.55, -3.4], [0.84, -1.6], [0.86, 2.2], [0.72, 3.3], [0.45, 4.1], [0.14, 4.52], [0, 4.56]]), rich ? 56 : 36);
    remapLatheV(fuseGeo);
    const fuselage = new Mesh(fuseGeo, hull);
    fuselage.rotation.z = -Math.PI / 2;
    this.plane.add(fuselage);

    // Glass: the cockpit, the bomb-aimer's nose, and a dorsal turret.
    const canopy = new Mesh(new SphereGeometry(0.42, 28, 16), glazing);
    canopy.scale.set(1.6, 0.62, 0.9);
    canopy.position.set(3.2, 0.5, 0);
    this.plane.add(canopy);
    const noseGlass = new Mesh(new SphereGeometry(0.36, 24, 16), glazing);
    noseGlass.scale.set(1.15, 0.85, 0.85);
    noseGlass.position.set(4.2, -0.06, 0);
    this.plane.add(noseGlass);
    const turret = new Group();
    turret.position.set(0.7, 0.8, 0);
    const dome = new Mesh(new SphereGeometry(0.3, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), glazing);
    const turretRing = new Mesh(new TorusGeometry(0.3, 0.035, 8, 32), metal);
    turretRing.rotation.x = Math.PI / 2;
    turret.add(dome, turretRing);
    for (const z of [0.07, -0.07]) {
      const barrel = new Mesh(new CylinderGeometry(0.018, 0.022, 0.95, 8), dark);
      barrel.rotation.z = Math.PI / 2 - 0.12;
      barrel.position.set(-0.55, 0.16, z);
      turret.add(barrel);
    }
    this.plane.add(turret);

    // Wings: a real section, tapered, swept and lifted at the tips.
    const WING_LE = 1.8, WING_SPAN = 7, WING_SWEEP = 0.9, WING_Y = -0.12, DIHEDRAL = 0.045;
    const wingGeo = airfoilWing(2.6, 1.0, WING_SPAN, WING_SWEEP, 0.15, DIHEDRAL, rich ? 10 : 6);
    const bladeGeo = propBlade();
    const blurTex = this.propTexture();
    const trailTex = trailTexture();
    this.disposables.push(trailTex);
    for (const side of [1, -1]) {
      const wing = new Mesh(wingGeo, wingMat);
      wing.position.set(WING_LE, WING_Y, side * 0.3);
      wing.scale.z = side;
      this.plane.add(wing);

      for (const span of [2.2, 4.4]) {
        const k = span / WING_SPAN;
        const le = WING_LE - WING_SWEEP * k;
        const nac = new Group();
        nac.position.set(le - 0.15, WING_Y + DIHEDRAL * span - 0.04, side * (0.3 + span));
        const body = new Mesh(nacelleGeometry(), nacMat);
        nac.add(body);
        const intake = new Mesh(new CircleGeometry(0.22, 20), dark);
        intake.rotation.y = Math.PI / 2;
        intake.position.x = 0.92;
        nac.add(intake);
        const spinnerGeo = new LatheGeometry(smooth([[0.17, 0], [0.15, 0.18], [0.09, 0.3], [0, 0.37]]), 20);
        const spinner = new Mesh(spinnerGeo, metal);
        spinner.rotation.z = -Math.PI / 2;
        spinner.position.x = 1.0;
        nac.add(spinner);
        // Four blades and the blur they make; the whole hub turns.
        const prop = new Group();
        prop.position.x = 1.08;
        for (let b = 0; b < 4; b++) {
          const blade = new Mesh(bladeGeo, dark);
          blade.rotation.x = (b * Math.PI) / 2;
          prop.add(blade);
        }
        const blur = new Mesh(new CircleGeometry(1.0, 32), new MeshBasicMaterial({ map: blurTex, transparent: true, opacity: 0.45, depthWrite: false, side: DoubleSide }));
        blur.rotation.y = Math.PI / 2;
        prop.add(blur);
        this.props.push(prop);
        nac.add(prop);
        // Exhaust glow, and a faint trail left in the cold air behind it.
        const glow = new Sprite(new SpriteMaterial({ map: this.glowTexture(), color: 0xff9a3a, transparent: true, opacity: 0.6, depthWrite: false, blending: AdditiveBlending }));
        glow.scale.setScalar(0.55);
        glow.position.x = -1.2;
        this.exhausts.push(glow);
        nac.add(glow);
        const trail = new Mesh(new PlaneGeometry(22, 0.32), new MeshBasicMaterial({ map: trailTex, transparent: true, opacity: 0.22, depthWrite: false, blending: AdditiveBlending, side: DoubleSide }));
        trail.position.x = -1.2 - 11;
        nac.add(trail);
        this.plane.add(nac);
      }

      const tipK = 1;
      const tip = new Sprite(new SpriteMaterial({ map: this.glowTexture(), color: side > 0 ? 0x4dff8a : 0xff3355, transparent: true, depthWrite: false, blending: AdditiveBlending }));
      tip.scale.setScalar(1.1);
      tip.position.set(WING_LE - WING_SWEEP * tipK - 0.25, WING_Y + DIHEDRAL * WING_SPAN, side * (0.3 + WING_SPAN));
      this.navLights.push({ sprite: tip, rate: 3, phase: side > 0 ? 0 : 1.5 });
      this.plane.add(tip);
    }

    // Tail: fin and tailplanes, the same section as the wings.
    const fin = new Mesh(airfoilWing(1.9, 0.85, 2.1, 0.95, 0.12, 0, 5), finMat);
    fin.rotation.x = -Math.PI / 2;
    fin.position.set(-2.75, 0.35, 0);
    this.plane.add(fin);
    const stabGeo = airfoilWing(1.3, 0.6, 2.4, 0.55, 0.1, 0.02, 5);
    for (const side of [1, -1]) {
      const stab = new Mesh(stabGeo, wingMat);
      stab.position.set(-3.35, 0.18, side * 0.15);
      stab.scale.z = side;
      this.plane.add(stab);
    }
    const strobe = new Sprite(new SpriteMaterial({ map: this.glowTexture(), color: 0xffffff, transparent: true, depthWrite: false, blending: AdditiveBlending }));
    strobe.scale.setScalar(1.2);
    strobe.position.set(-4.75, 2.5, 0);
    this.navLights.push({ sprite: strobe, rate: 7, phase: 0 });
    this.plane.add(strobe);

    // Antennas: a mast with a wire back to the fin, and a blade under the belly.
    const mast = new Mesh(new BoxGeometry(0.05, 0.42, 0.02), dark);
    mast.position.set(2.1, 0.98, 0);
    mast.rotation.z = 0.35;
    this.plane.add(mast);
    const wireFrom = new Vector3(2.03, 1.17, 0), wireTo = new Vector3(-4.0, 2.2, 0);
    const wire = new Mesh(new CylinderGeometry(0.007, 0.007, wireFrom.distanceTo(wireTo), 4), dark);
    wire.position.copy(wireFrom).lerp(wireTo, 0.5);
    wire.rotation.z = Math.atan2(wireTo.y - wireFrom.y, wireTo.x - wireFrom.x) - Math.PI / 2;
    this.plane.add(wire);
    const blade = new Mesh(new BoxGeometry(0.3, 0.2, 0.02), dark);
    blade.position.set(-1.9, -0.88, 0);
    this.plane.add(blade);

    // Bay doors, hinged along the outer edges of the belly; the bay behind
    // them is painted into the hull, dark with a warm light.
    for (const side of [1, -1]) {
      const hinge = new Object3D();
      hinge.position.set(0.1, -0.74, side * 0.42);
      const door = new Mesh(new BoxGeometry(2.6, 0.04, 0.42), dark);
      door.position.z = -side * 0.21;
      hinge.add(door);
      for (const x of [-0.9, 0, 0.9]) {
        const rib = new Mesh(new BoxGeometry(0.05, 0.05, 0.4), metal);
        rib.position.set(x, side * 0.03, -side * 0.21);
        hinge.add(rib);
      }
      this.doors.push(hinge);
      this.plane.add(hinge);
    }
    const bayGlow = new Sprite(new SpriteMaterial({ map: this.glowTexture(), color: 0xffb020, transparent: true, opacity: 0.5, depthWrite: false, blending: AdditiveBlending }));
    bayGlow.scale.set(3, 1, 1);
    bayGlow.position.set(0.1, -0.6, 0);
    this.plane.add(bayGlow);

    this.plane.scale.setScalar(1.25);
    this.skyGroup.add(this.plane);
  }

  protected buildBomb(rich: boolean) {
    const tex = bombTextures(rich ? 1024 : 512, rich ? 640 : 320);
    this.disposables.push(...tex);
    const shellBase = { map: tex[0], bumpMap: tex[1], bumpScale: 1.6, metalness: 0.6, roughness: 0.34 };
    const shell = rich
      ? new MeshPhysicalMaterial({ ...shellBase, clearcoat: 1, clearcoatRoughness: 0.2 })
      : new MeshStandardMaterial(shellBase);
    const metal = new MeshStandardMaterial({ color: 0xc3ccd8, metalness: 0.95, roughness: 0.2 });
    const steel = new MeshStandardMaterial({ color: 0x5d6876, metalness: 0.85, roughness: 0.35 });
    const finMat = new MeshStandardMaterial({ color: 0x2c3542, metalness: 0.6, roughness: 0.38, side: DoubleSide });

    const profile = smooth([[0, -1.02], [0.3, -1.0], [0.47, -0.8], [0.555, -0.45], [0.56, 0.35], [0.5, 0.75], [0.36, 1.02], [0.2, 1.13], [0.13, 1.16]]);
    const r = (y: number) => radiusAt(profile, y);
    const bodyGeo = new LatheGeometry(profile, rich ? 64 : 40);
    remapLatheV(bodyGeo);
    this.bomb.add(new Mesh(bodyGeo, shell));

    const bandTex = bombBandTexture();
    this.disposables.push(bandTex);
    const band = new Mesh(
      new CylinderGeometry(0.566, 0.566, 0.5, 64, 1, true),
      new MeshStandardMaterial({ map: bandTex, emissiveMap: bandTex, emissive: 0xffffff, emissiveIntensity: 0.55, metalness: 0.4, roughness: 0.4 })
    );
    band.position.y = -0.22;
    // Rotated so the lettering faces the camera side, clear of the porthole.
    band.rotation.y = Math.PI * 0.27;
    this.bomb.add(band);
    for (const y of [0.05, -0.5]) {
      const stripe = new Mesh(new CylinderGeometry(0.569, 0.569, 0.035, 64, 1, true), new MeshBasicMaterial({ color: 0x3ad9ff }));
      stripe.position.y = y;
      this.bomb.add(stripe);
    }
    // Weld rings where the casing sections join.
    for (const y of [0.62, -0.72]) {
      const weld = new Mesh(new TorusGeometry(r(y) + 0.002, 0.012, 6, 64), steel);
      weld.rotation.x = Math.PI / 2;
      weld.position.y = y;
      this.bomb.add(weld);
    }

    // The fuze: a machined cap, threaded on.
    const fuze = new Mesh(new LatheGeometry(smooth([[0.135, 1.12], [0.14, 1.18], [0.115, 1.23], [0.075, 1.28], [0.035, 1.31], [0, 1.32]]), 32), metal);
    this.bomb.add(fuze);
    for (const y of [1.15, 1.175, 1.2]) {
      const thread = new Mesh(new TorusGeometry(0.139, 0.006, 6, 40), steel);
      thread.rotation.x = Math.PI / 2;
      thread.position.y = y;
      this.bomb.add(thread);
    }

    // Lifting lugs on the side that faced the bay.
    for (const y of [0.55, -0.62]) {
      const lug = new Group();
      lug.position.set(-r(y) - 0.01, y, 0);
      const plate = new Mesh(new BoxGeometry(0.03, 0.12, 0.1), steel);
      const ring = new Mesh(new TorusGeometry(0.05, 0.014, 8, 20), metal);
      ring.position.x = -0.06;
      lug.add(plate, ring);
      this.bomb.add(lug);
    }

    // The porthole: a bolted bezel, recessed glass with the reactor turning
    // behind it, and a cover glass catching the moon.
    const port = new Group();
    port.position.set(PORTHOLE.x, PORTHOLE.y, PORTHOLE.z + 0.01);
    const bezel = new Mesh(new LatheGeometry([new Vector2(0.21, -0.085), new Vector2(0.21, 0.02), new Vector2(0.197, 0.045), new Vector2(0.17, 0.05), new Vector2(0.152, 0.035), new Vector2(0.15, -0.01)], 40), metal);
    bezel.rotation.x = Math.PI / 2;
    port.add(bezel);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const bolt = new Mesh(new CylinderGeometry(0.011, 0.011, 0.014, 6), steel);
      bolt.rotation.x = Math.PI / 2;
      bolt.position.set(Math.cos(a) * 0.183, Math.sin(a) * 0.183, 0.05);
      port.add(bolt);
    }
    this.glassTex = portholeTexture();
    this.glassTex.center.set(0.5, 0.5);
    this.disposables.push(this.glassTex);
    this.glass = new MeshBasicMaterial({ map: this.glassTex, color: new Color(0.6, 0.6, 0.6), toneMapped: false });
    const glass = new Mesh(new CircleGeometry(0.152, 40), this.glass);
    glass.position.z = -0.01;
    port.add(glass);
    if (rich) {
      const cover = new Mesh(new CircleGeometry(0.152, 40), new MeshPhysicalMaterial({ color: 0xffffff, metalness: 0, roughness: 0.04, clearcoat: 1, transparent: true, opacity: 0.16, depthWrite: false }));
      cover.position.z = -0.004;
      port.add(cover);
    }
    const halo = new Sprite(new SpriteMaterial({ map: this.glowTexture(), color: 0x3ad9ff, transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending }));
    halo.scale.setScalar(0.75);
    halo.position.z = 0.03;
    port.add(halo);
    this.bomb.add(port);

    // Status lights on the access hatch, chasing.
    const ledGeo = new BoxGeometry(0.032, 0.026, 0.012);
    const phi = 0.885 * Math.PI * 2;
    for (let i = 0; i < 5; i++) {
      const y = 0.5 + i * 0.045;
      const mat = new MeshBasicMaterial({ color: 0x330a10, toneMapped: false });
      const led = new Mesh(ledGeo, mat);
      const rr = r(y) + 0.004;
      led.position.set(Math.sin(phi) * rr, y, Math.cos(phi) * rr);
      led.rotation.y = phi;
      this.leds.push(mat);
      this.bomb.add(led);
    }

    // Tail: four shaped fins boxed in by a ring, and the tail plug.
    const finShape = new Shape();
    finShape.moveTo(0.36, -0.72);
    finShape.lineTo(0.53, -1.08);
    finShape.lineTo(0.53, -1.42);
    finShape.lineTo(0.1, -1.42);
    finShape.lineTo(0.1, -1.05);
    finShape.lineTo(0.25, -0.97);
    finShape.closePath();
    const finGeo = new ExtrudeGeometry(finShape, { depth: 0.026, bevelEnabled: true, bevelThickness: 0.006, bevelSize: 0.006, bevelSegments: 2, curveSegments: 1 });
    finGeo.translate(0, 0, -0.013);
    for (let i = 0; i < 4; i++) {
      const fin = new Mesh(finGeo, finMat);
      fin.rotation.y = (i / 4) * Math.PI * 2 + Math.PI / 4;
      this.bomb.add(fin);
    }
    const shroud = new Mesh(new CylinderGeometry(0.545, 0.545, 0.3, 48, 1, true), finMat);
    shroud.position.y = -1.27;
    this.bomb.add(shroud);
    for (const y of [-1.12, -1.42]) {
      const lip = new Mesh(new TorusGeometry(0.545, 0.012, 6, 48), steel);
      lip.rotation.x = Math.PI / 2;
      lip.position.y = y;
      this.bomb.add(lip);
    }
    const shroudGlow = new Mesh(new CylinderGeometry(0.549, 0.549, 0.035, 48, 1, true), new MeshBasicMaterial({ color: 0xffb020 }));
    shroudGlow.position.y = -1.16;
    this.bomb.add(shroudGlow);
    const plug = new Mesh(new CylinderGeometry(0.1, 0.075, 0.42, 20), steel);
    plug.position.y = -1.22;
    this.bomb.add(plug);
    const plugLight = new Mesh(new TorusGeometry(0.06, 0.012, 6, 24), new MeshBasicMaterial({ color: 0x3ad9ff, toneMapped: false }));
    plugLight.rotation.x = Math.PI / 2;
    plugLight.position.y = -1.435;
    this.bomb.add(plugLight);

    this.noseLight = new Sprite(new SpriteMaterial({ map: this.glowTexture(), color: 0xff3355, transparent: true, depthWrite: false, blending: AdditiveBlending }));
    this.noseLight.scale.setScalar(0.45);
    this.noseLight.position.set(0, 1.34, 0);
    this.bomb.add(this.noseLight);

    this.skyGroup.add(this.bomb);
  }

  protected buildStreaks() {
    this.streakMat = new MeshBasicMaterial({ color: 0xbfe9ff, transparent: true, opacity: 0, depthWrite: false, blending: AdditiveBlending, side: DoubleSide });
    const geo = new PlaneGeometry(0.018, 2.6);
    for (let i = 0; i < 46; i++) {
      const s = new Mesh(geo, this.streakMat);
      const a = Math.random() * Math.PI * 2;
      const r = 1.1 + Math.random() * 5;
      s.userData.offset = new Vector2(Math.cos(a) * r, Math.sin(a) * r);
      this.streaks.push(s);
      this.skyGroup.add(s);
    }
  }

  protected buildInside(rich: boolean) {
    const g = this.inside;
    g.position.copy(INSIDE);
    const [panel, panelGlow] = chamberTextures(rich ? 512 : 256);
    for (const t of [panel, panelGlow]) {
      t.wrapS = t.wrapT = RepeatWrapping;
      t.repeat.set(10, 6);
    }
    this.disposables.push(panel, panelGlow);
    const tunnel = new Mesh(
      new CylinderGeometry(3.2, 3.2, 44, 48, 1, true),
      new MeshStandardMaterial({ map: panel, emissiveMap: panelGlow, emissive: 0xffffff, emissiveIntensity: 1.4, color: 0x8a97a8, metalness: 0.6, roughness: 0.45, side: BackSide, fog: false })
    );
    tunnel.rotation.x = Math.PI / 2;
    tunnel.position.z = 12;
    g.add(tunnel);

    // Heavy ribs, each with a light strip on its inner face.
    const ribMat = new MeshStandardMaterial({ color: 0x2a3340, metalness: 0.8, roughness: 0.35, fog: false });
    const ribGeo = new TorusGeometry(3.08, 0.13, 10, 72);
    const stripGeo = new TorusGeometry(2.93, 0.028, 6, 72);
    for (let i = 0; i < 14; i++) {
      const z = 2 + i * 2.6;
      const rib = new Mesh(ribGeo, ribMat);
      rib.position.z = z;
      g.add(rib);
      const strip = new Mesh(stripGeo, new MeshBasicMaterial({ color: i % 3 === 0 ? 0xffb020 : 0x3ad9ff, transparent: true, opacity: 0.8, fog: false, toneMapped: false }));
      strip.position.z = z;
      this.rings.push(strip);
      g.add(strip);
    }

    // Pipes and conduits running the length of the chamber.
    const pipeMats = [
      new MeshStandardMaterial({ color: 0x8a5a3a, metalness: 0.9, roughness: 0.3, fog: false }),
      new MeshStandardMaterial({ color: 0x7d8896, metalness: 0.9, roughness: 0.28, fog: false }),
    ];
    const pipes: [number, number, number][] = [[0.3, 0.12, 0], [0.55, 0.07, 1], [1.4, 0.1, 1], [2.2, 0.14, 0], [2.5, 0.06, 1], [3.6, 0.11, 1], [4.4, 0.08, 0], [5.3, 0.13, 1]];
    for (const [a, rad, m] of pipes) {
      const pipe = new Mesh(new CylinderGeometry(rad, rad, 44, 10, 1, true), pipeMats[m]);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(Math.cos(a) * (3.12 - rad), Math.sin(a) * (3.12 - rad), 12);
      g.add(pipe);
    }
    for (const a of [1.0, 3.0, 4.9]) {
      const conduit = new Mesh(new CylinderGeometry(0.02, 0.02, 44, 4, 1, true), new MeshBasicMaterial({ color: 0x9ff0ff, fog: false, toneMapped: false }));
      conduit.rotation.x = Math.PI / 2;
      conduit.position.set(Math.cos(a) * 3.1, Math.sin(a) * 3.1, 12);
      g.add(conduit);
    }

    // Motes of light drifting in the chamber.
    const n = rich ? 500 : 220;
    const mp = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2, rr = 0.3 + Math.random() * 2.5;
      mp.set([Math.cos(a) * rr, Math.sin(a) * rr, -2 + Math.random() * 30], i * 3);
    }
    const mg = new BufferGeometry();
    mg.setAttribute('position', new Float32BufferAttribute(mp, 3));
    this.motes = new Points(mg, new PointsMaterial({ map: this.glowTexture(), color: 0x9fe8ff, size: 0.09, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }));
    g.add(this.motes);

    // The nucleus: one orb per player colour, packed with white neutrons.
    const palette = [...this.opts.colors, 0xe8f4ff];
    const orbGeo = new SphereGeometry(0.4, rich ? 32 : 18, rich ? 20 : 12);
    const count = 13;
    for (let i = 0; i < count; i++) {
      const y = 1 - ((i + 0.5) / count) * 2;
      const rr = Math.sqrt(1 - y * y);
      const a = i * 2.39996;
      const color = palette[i % palette.length];
      const mat = new MeshPhysicalMaterial({ color, emissive: color, emissiveIntensity: 0.5, roughness: 0.25, metalness: 0.1, clearcoat: 1, fog: false });
      this.coreMats.push(mat);
      const orb = new Mesh(orbGeo, mat);
      orb.position.set(Math.cos(a) * rr * 0.55, y * 0.55, Math.sin(a) * rr * 0.55);
      this.core.add(orb);
    }
    g.add(this.core);

    // An energy shell round the nucleus, brightest at its rim.
    const shell = new Mesh(
      new SphereGeometry(1.05, 40, 24),
      new ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        fog: false,
        uniforms: { tint: { value: new Color(0x3ad9ff) } },
        vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vec4 mv = modelViewMatrix * vec4(position,1.0); vN = normalize(normalMatrix * normal); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }`,
        fragmentShader: `uniform vec3 tint; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(vN, vV)), 2.5); gl_FragColor = vec4(tint * f * 1.6, f); }`,
      })
    );
    g.add(shell);

    // Containment: a lattice cage with lit nodes, and two gyroscope rings.
    this.cage = new Group();
    const ico = new IcosahedronGeometry(1.35, 1);
    const edges = new LineSegments(new EdgesGeometry(ico), new LineBasicMaterial({ color: 0x6fe6ff, transparent: true, opacity: 0.75, blending: AdditiveBlending, fog: false, toneMapped: false }));
    this.cage.add(edges);
    const nodeGeo = new SphereGeometry(0.045, 8, 6);
    const nodeMat = new MeshBasicMaterial({ color: 0xbff6ff, fog: false, toneMapped: false });
    const seen = new Set<string>();
    const ip = ico.attributes.position;
    for (let i = 0; i < ip.count; i++) {
      const v = new Vector3(ip.getX(i), ip.getY(i), ip.getZ(i));
      const key = v.toArray().map((c) => c.toFixed(3)).join(',');
      if (seen.has(key)) continue;
      seen.add(key);
      const node = new Mesh(nodeGeo, nodeMat);
      node.position.copy(v);
      this.cage.add(node);
      this.cageNodes.push(v);
    }
    ico.dispose();
    g.add(this.cage);
    const gyroMat = new MeshStandardMaterial({ color: 0x8a96a6, metalness: 0.95, roughness: 0.25, emissive: 0x0d4a5c, fog: false });
    for (let i = 0; i < 2; i++) {
      const gyro = new Mesh(new TorusGeometry(2.0 + i * 0.25, 0.05, 10, 96), gyroMat);
      gyro.rotation.set(i ? 1.1 : 0.3, i ? 0.4 : 1.2, 0);
      this.gyros.push(gyro);
      g.add(gyro);
    }

    // Arcs between the nucleus and the cage, redrawn every few frames.
    const arcMat = new LineBasicMaterial({ color: 0xdffaff, transparent: true, opacity: 0.9, blending: AdditiveBlending, fog: false, toneMapped: false });
    for (let i = 0; i < (rich ? 6 : 3); i++) {
      const ag = new BufferGeometry();
      ag.setAttribute('position', new Float32BufferAttribute(new Float32Array(ARC_POINTS * 3), 3));
      const arc = new Line(ag, arcMat);
      this.arcs.push(arc);
      g.add(arc);
    }

    this.coreHalo = new Sprite(new SpriteMaterial({ map: this.glowTexture(), color: 0x9fe8ff, transparent: true, opacity: 0.9, depthWrite: false, blending: AdditiveBlending, fog: false }));
    this.coreHalo.scale.setScalar(5);
    g.add(this.coreHalo);

    for (let i = 0; i < 3; i++) {
      const orbit = new Group();
      orbit.rotation.set((i * Math.PI) / 3, (i * Math.PI) / 5, 0);
      const holder = new Group();
      holder.add(orbit);
      const ring = new Mesh(new TorusGeometry(1.7, 0.018, 8, 96), new MeshBasicMaterial({ color: 0x3ad9ff, transparent: true, opacity: 0.85, fog: false, toneMapped: false, blending: AdditiveBlending }));
      orbit.add(ring);
      const electron = new Sprite(new SpriteMaterial({ map: this.glowTexture(), color: 0xffffff, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false }));
      electron.scale.setScalar(0.55);
      electron.position.set(1.7, 0, 0);
      orbit.add(electron);
      holder.rotation.set((i * Math.PI) / 3, (i * Math.PI) / 4, 0);
      this.orbits.push(orbit);
      g.add(holder);
    }

    const light = new PointLight(0xbfefff, 40, 30, 1.6);
    g.add(light);
  }

  /** Lightning from the nucleus out to random cage nodes. */
  protected redrawArcs() {
    for (const arc of this.arcs) {
      const node = this.cageNodes[Math.floor(Math.random() * this.cageNodes.length)];
      // Cage nodes are in the cage's frame, which turns.
      const end = node.clone().applyEuler(this.cage.rotation);
      const start = end.clone().normalize().multiplyScalar(0.55);
      const p = arc.geometry.attributes.position as Float32BufferAttribute;
      for (let i = 0; i < ARC_POINTS; i++) {
        const k = i / (ARC_POINTS - 1);
        const v = start.clone().lerp(end, k);
        const jit = Math.sin(k * Math.PI) * 0.16;
        v.x += (Math.random() - 0.5) * jit;
        v.y += (Math.random() - 0.5) * jit;
        v.z += (Math.random() - 0.5) * jit;
        p.setXYZ(i, v.x, v.y, v.z);
      }
      p.needsUpdate = true;
      arc.visible = Math.random() > 0.25;
    }
  }

  // ---------- Shared textures ----------
  protected glowTex: CanvasTexture | null = null;
  protected glowTexture(): CanvasTexture {
    if (this.glowTex) return this.glowTex;
    this.glowTex = radial(128, [[0, 'rgba(255,255,255,1)'], [0.2, 'rgba(255,255,255,0.6)'], [0.5, 'rgba(255,255,255,0.15)'], [1, 'rgba(255,255,255,0)']]);
    this.disposables.push(this.glowTex);
    return this.glowTex;
  }

  protected propTex: CanvasTexture | null = null;
  protected propTexture(): CanvasTexture {
    if (this.propTex) return this.propTex;
    const c = canvas(128, 128);
    const x = c.getContext('2d')!;
    const g = x.createRadialGradient(64, 64, 6, 64, 64, 64);
    g.addColorStop(0, 'rgba(200,215,235,0.05)');
    g.addColorStop(0.8, 'rgba(200,215,235,0.35)');
    g.addColorStop(1, 'rgba(200,215,235,0)');
    x.fillStyle = g;
    x.beginPath();
    x.arc(64, 64, 64, 0, Math.PI * 2);
    x.fill();
    x.strokeStyle = 'rgba(230,240,255,0.25)';
    x.lineWidth = 6;
    for (let i = 0; i < 3; i++) {
      x.beginPath();
      x.arc(64, 64, 52, (i * Math.PI * 2) / 3, (i * Math.PI * 2) / 3 + 0.5);
      x.stroke();
    }
    this.propTex = new CanvasTexture(c);
    this.disposables.push(this.propTex);
    return this.propTex;
  }
}

// ---------- Geometry helpers ----------
/** A lathe profile with its corners rounded off (Catmull-Rom through the points). */
function smooth(pts: [number, number][]): Vector2[] {
  const out: Vector2[] = [];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = 0; s < 6; s++) {
      const t = s / 6, t2 = t * t, t3 = t2 * t;
      const f = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3);
      out.push(new Vector2(Math.max(0, f(p0[0], p1[0], p2[0], p3[0])), f(p0[1], p1[1], p2[1], p3[1])));
    }
  }
  const last = pts[pts.length - 1];
  out.push(new Vector2(last[0], last[1]));
  return out;
}

// ---------- Canvas textures ----------
export function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export function radial(size: number, stops: [number, string][]): CanvasTexture {
  const c = canvas(size, size);
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  for (const [o, col] of stops) g.addColorStop(o, col);
  x.fillStyle = g;
  x.fillRect(0, 0, size, size);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export function cloudTexture(): CanvasTexture {
  const c = canvas(256, 160);
  const x = c.getContext('2d')!;
  // A puff is a heap of soft discs, brighter on top where the moon catches it.
  let s = 7;
  const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 26; i++) {
    const px = 40 + rnd() * 176, py = 60 + rnd() * 50, r = 22 + rnd() * 34;
    const g = x.createRadialGradient(px, py - r * 0.3, 0, px, py, r);
    g.addColorStop(0, 'rgba(255,255,255,0.55)');
    g.addColorStop(0.6, 'rgba(225,232,245,0.22)');
    g.addColorStop(1, 'rgba(200,210,230,0)');
    x.fillStyle = g;
    x.beginPath();
    x.arc(px, py, r, 0, Math.PI * 2);
    x.fill();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function bombBandTexture(): CanvasTexture {
  const c = canvas(1024, 256);
  const x = c.getContext('2d')!;
  x.fillStyle = '#1a2029';
  x.fillRect(0, 0, 1024, 256);
  // Hazard chevrons along both edges.
  for (const y0 of [0, 226]) {
    x.save();
    x.beginPath();
    x.rect(0, y0, 1024, 30);
    x.clip();
    x.fillStyle = '#ffb020';
    x.fillRect(0, y0, 1024, 30);
    x.fillStyle = '#111';
    for (let i = -2; i < 70; i++) {
      x.beginPath();
      x.moveTo(i * 32, y0 + 30);
      x.lineTo(i * 32 + 16, y0 + 30);
      x.lineTo(i * 32 + 46, y0);
      x.lineTo(i * 32 + 30, y0);
      x.fill();
    }
    x.restore();
  }
  // FISSILE, with the atom mark, twice round.
  for (const cx of [256, 768]) {
    x.save();
    x.translate(cx, 128);
    // Upside down: it is read while the bomb falls nose first.
    x.rotate(Math.PI);
    x.strokeStyle = '#3ad9ff';
    x.fillStyle = '#3ad9ff';
    x.shadowColor = '#3ad9ff';
    x.shadowBlur = 14;
    x.lineWidth = 4;
    for (let k = 0; k < 3; k++) {
      x.save();
      x.translate(-150, 0);
      x.rotate((k * Math.PI) / 3);
      x.beginPath();
      x.ellipse(0, 0, 42, 15, 0, 0, Math.PI * 2);
      x.stroke();
      x.restore();
    }
    x.beginPath();
    x.arc(-150, 0, 8, 0, Math.PI * 2);
    x.fill();
    x.font = '700 64px system-ui, -apple-system, Segoe UI, Roboto, sans-serif';
    x.textAlign = 'left';
    x.textBaseline = 'middle';
    x.fillText('FISSILE', -92, 4);
    x.restore();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function portholeTexture(): CanvasTexture {
  const c = canvas(256, 256);
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(128, 128, 0, 128, 128, 128);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.25, '#c8f6ff');
  g.addColorStop(0.6, '#3ad9ff');
  g.addColorStop(1, '#0a3a52');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 256);
  // A hint of the orbits inside.
  x.strokeStyle = 'rgba(255,255,255,0.6)';
  x.lineWidth = 3;
  for (let k = 0; k < 3; k++) {
    x.save();
    x.translate(128, 128);
    x.rotate((k * Math.PI) / 3);
    x.beginPath();
    x.ellipse(0, 0, 80, 26, 0, 0, Math.PI * 2);
    x.stroke();
    x.restore();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

export function wait(ms: number) {
  return new Promise<void>((r) => setTimeout(r, ms));
}

// ---------- Detail geometry ----------
const ARC_POINTS = 12;

/** Lathe UVs run by point index; re-lay V by height so a texture's rows match
 *  real distances along the body. */
function remapLatheV(g: BufferGeometry) {
  const p = g.attributes.position, uv = g.attributes.uv;
  let lo = Infinity, hi = -Infinity;
  for (let i = 0; i < p.count; i++) {
    lo = Math.min(lo, p.getY(i));
    hi = Math.max(hi, p.getY(i));
  }
  for (let i = 0; i < p.count; i++) uv.setY(i, (p.getY(i) - lo) / (hi - lo));
  uv.needsUpdate = true;
}

/** The radius of a lathe profile at height y. */
function radiusAt(profile: Vector2[], y: number): number {
  for (let i = 0; i < profile.length - 1; i++) {
    const a = profile[i], b = profile[i + 1];
    if ((y >= a.y && y <= b.y) || (y <= a.y && y >= b.y)) return MathUtils.lerp(a.x, b.x, (y - a.y) / (b.y - a.y || 1));
  }
  return 0;
}

/** A wing with a real (NACA 00xx) section: leading edge at x = 0, chord back
 *  along -X, span along +Z, tapering, swept and lifted by `dihedral` per unit
 *  of span. UVs: u along the chord (0 at the leading edge), v along the span. */
function airfoilWing(root: number, tip: number, span: number, sweep: number, thick: number, dihedral: number, segs: number): BufferGeometry {
  const N = 14;
  const half = (x: number) => 5 * thick * (0.2969 * Math.sqrt(x) - 0.126 * x - 0.3516 * x * x + 0.2843 * x ** 3 - 0.1036 * x ** 4);
  const xs: number[] = [];
  for (let i = 0; i <= N; i++) xs.push((1 - Math.cos((i / N) * Math.PI)) / 2);
  const ring: [number, number][] = [];
  for (let i = N; i >= 0; i--) ring.push([xs[i], half(xs[i])]);
  for (let i = 1; i <= N; i++) ring.push([xs[i], -half(xs[i])]);
  const R = ring.length;
  const pos: number[] = [], uv: number[] = [], idx: number[] = [];
  for (let s = 0; s <= segs; s++) {
    const k = s / segs;
    const chord = MathUtils.lerp(root, tip, k);
    // The tip is rounded off a little in plan.
    const z = span * k;
    for (const [x, y] of ring) {
      pos.push(-sweep * k - x * chord, y * chord + dihedral * z, z);
      uv.push(x, k);
    }
  }
  for (let s = 0; s < segs; s++) {
    for (let i = 0; i < R - 1; i++) {
      const a = s * R + i, b = a + 1, c = a + R, d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  }
  // Close the tip with a fan.
  const base = segs * R, centre = pos.length / 3;
  pos.push(-sweep - tip * 0.4, dihedral * span, span);
  uv.push(0.4, 1);
  for (let i = 0; i < R - 1; i++) idx.push(centre, base + i, base + i + 1);
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** An engine nacelle along +X: intake lip at the front, tapering to the exhaust. */
function nacelleGeometry(): BufferGeometry {
  const g = new LatheGeometry(smooth([[0.06, -1.2], [0.18, -1.08], [0.29, -0.5], [0.33, 0.2], [0.32, 0.65], [0.28, 0.9], [0.25, 0.96], [0.22, 0.93]]), 24);
  remapLatheV(g);
  g.rotateZ(-Math.PI / 2);
  return g;
}

/** One propeller blade, root at the hub, tapered, with some pitch. */
function propBlade(): BufferGeometry {
  const g = new BoxGeometry(0.035, 0.95, 0.14, 1, 6, 1);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const k = (p.getY(i) + 0.475) / 0.95;
    // Wide just out from the root, narrowing to a rounded tip.
    const w = k < 0.15 ? 0.5 + k * 3.3 : 1 - Math.pow((k - 0.15) / 0.85, 2) * 0.55;
    p.setZ(i, p.getZ(i) * w);
  }
  g.translate(0, 0.5, 0);
  g.rotateY(0.45);
  g.computeVertexNormals();
  return g;
}

// ---------- Detail textures ----------
/** Fine grain, to break up flat paint. */
function grain(x: CanvasRenderingContext2D, w: number, h: number, alpha: number) {
  const n = canvas(96, 96);
  const nx = n.getContext('2d')!;
  const img = nx.createImageData(96, 96);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = Math.random() * 255;
    img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
    img.data[i + 3] = 255 * alpha;
  }
  nx.putImageData(img, 0, 0);
  x.save();
  x.fillStyle = x.createPattern(n, 'repeat')!;
  x.fillRect(0, 0, w, h);
  x.restore();
}

function seeded(seed: number) {
  let s = seed;
  return () => ((s = (s * 16807) % 2147483647) / 2147483647);
}

/** Paint, bump and glow canvases of one size. */
function layers(w: number, h: number) {
  const make = () => {
    const c = canvas(w, h);
    return { c, x: c.getContext('2d')! };
  };
  const paint = make(), bump = make(), glow = make();
  bump.x.fillStyle = '#808080';
  bump.x.fillRect(0, 0, w, h);
  glow.x.fillStyle = '#000';
  glow.x.fillRect(0, 0, w, h);
  return { paint, bump, glow };
}

function toTextures(...cs: HTMLCanvasElement[]): CanvasTexture[] {
  return cs.map((c, i) => {
    const t = new CanvasTexture(c);
    // The bump layer is data, not colour.
    if (i !== 1) t.colorSpace = SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  });
}

/** A line of panel seam on both the paint (dark) and the bump (recessed). */
function seam(L: ReturnType<typeof layers>, x0: number, y0: number, x1: number, y1: number, width: number) {
  L.paint.x.strokeStyle = 'rgba(0,0,0,0.5)';
  L.paint.x.lineWidth = width;
  L.bump.x.strokeStyle = '#3a3a3a';
  L.bump.x.lineWidth = width * 1.2;
  for (const x of [L.paint.x, L.bump.x]) {
    x.beginPath();
    x.moveTo(x0, y0);
    x.lineTo(x1, y1);
    x.stroke();
  }
}

/** Rivets along a line, every `step` pixels. */
function rivets(L: ReturnType<typeof layers>, x0: number, y0: number, x1: number, y1: number, step: number, size: number) {
  const len = Math.hypot(x1 - x0, y1 - y0);
  for (let d = step / 2; d < len; d += step) {
    const px = x0 + ((x1 - x0) * d) / len, py = y0 + ((y1 - y0) * d) / len;
    L.paint.x.fillStyle = 'rgba(210,222,236,0.22)';
    L.paint.x.beginPath();
    L.paint.x.arc(px, py, size, 0, Math.PI * 2);
    L.paint.x.fill();
    L.bump.x.fillStyle = '#c8c8c8';
    L.bump.x.beginPath();
    L.bump.x.arc(px, py, size, 0, Math.PI * 2);
    L.bump.x.fill();
  }
}

/** Streaks of grime and worn paint. */
function weather(x: CanvasRenderingContext2D, w: number, h: number, rnd: () => number, n: number, vertical: boolean) {
  for (let i = 0; i < n; i++) {
    const dark = rnd() < 0.7;
    x.strokeStyle = dark ? `rgba(0,0,0,${0.04 + rnd() * 0.08})` : `rgba(255,255,255,${0.02 + rnd() * 0.04})`;
    x.lineWidth = 1 + rnd() * (w / 180);
    const px = rnd() * w, py = rnd() * h, len = (vertical ? h : w) * (0.03 + rnd() * 0.12);
    x.beginPath();
    x.moveTo(px, py);
    if (vertical) x.lineTo(px + (rnd() - 0.5) * 4, py + len);
    else x.lineTo(px + len, py + (rnd() - 0.5) * 4);
    x.stroke();
  }
}

/** The FISSILE atom mark: three orbits round a nucleus. */
function atomMark(x: CanvasRenderingContext2D, r: number, color: string, glow = 0) {
  x.save();
  x.strokeStyle = color;
  x.fillStyle = color;
  x.shadowColor = color;
  x.shadowBlur = glow;
  x.lineWidth = Math.max(1.5, r * 0.09);
  for (let k = 0; k < 3; k++) {
    x.save();
    x.rotate((k * Math.PI) / 3);
    x.beginPath();
    x.ellipse(0, 0, r, r * 0.36, 0, 0, Math.PI * 2);
    x.stroke();
    x.restore();
  }
  x.beginPath();
  x.arc(0, 0, r * 0.2, 0, Math.PI * 2);
  x.fill();
  x.restore();
}

const FONT = 'system-ui, -apple-system, Segoe UI, Roboto, sans-serif';

/** The bomber's hull. u runs round the body (0 = the camera side, 0.25 the
 *  belly, 0.75 the spine); v runs tail (0) to nose (1). */
function hullTextures(W: number, H: number): CanvasTexture[] {
  const L = layers(W, H);
  const p = L.paint.x;
  const rnd = seeded(21);
  const X0 = -4.6, X1 = 4.56;
  const Y = (x: number) => (1 - (x - X0) / (X1 - X0)) * H;
  const U = (u: number) => u * W;
  const pu = W / 5.4, pv = H / (X1 - X0);
  const s = W / 1024;

  // Paint: darker along the spine, lighter on the belly.
  const g = p.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#5f6c7c');
  g.addColorStop(0.25, '#6e7a89');
  g.addColorStop(0.5, '#5f6c7c');
  g.addColorStop(0.75, '#3c4652');
  g.addColorStop(1, '#5f6c7c');
  p.fillStyle = g;
  p.fillRect(0, 0, W, H);
  // Slightly different panels, as if replaced at different times.
  for (let i = 0; i < 40; i++) {
    p.fillStyle = `rgba(${rnd() < 0.5 ? '0,0,0' : '255,255,255'},${0.02 + rnd() * 0.04})`;
    p.fillRect(U(rnd()), Y(X0 + rnd() * 9), 40 * s + rnd() * 120 * s, 30 * s + rnd() * 140 * s);
  }
  grain(p, W, H, 0.05);

  // Bomb bay: dark, lit warm from inside (seen when the doors open).
  const bx0 = U(0.17), bx1 = U(0.33), by0 = Y(1.4), by1 = Y(-1.2);
  p.fillStyle = '#07090c';
  p.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
  const bg = p.createRadialGradient((bx0 + bx1) / 2, (by0 + by1) / 2, 0, (bx0 + bx1) / 2, (by0 + by1) / 2, (by1 - by0) / 2);
  bg.addColorStop(0, 'rgba(255,170,60,0.3)');
  bg.addColorStop(1, 'rgba(255,170,60,0)');
  p.fillStyle = bg;
  p.fillRect(bx0, by0, bx1 - bx0, by1 - by0);
  L.glow.x.fillStyle = 'rgba(255,150,40,0.12)';
  L.glow.x.fillRect(bx0, by0, bx1 - bx0, by1 - by0);

  // Anti-glare panel ahead of the cockpit.
  p.fillStyle = '#1d232b';
  p.fillRect(U(0.69), Y(4.3), U(0.12), Y(3.45) - Y(4.3));

  // Panel lines: frames round the body, stringers along it.
  const frames = [-4.0, -3.4, -2.7, -2.0, -1.2, -0.4, 0.5, 1.4, 2.2, 2.9, 3.5, 4.0];
  for (const fx of frames) {
    seam(L, 0, Y(fx), W, Y(fx), 2 * s);
    rivets(L, 0, Y(fx) - 5 * s, W, Y(fx) - 5 * s, 9 * s, 1.4 * s);
  }
  for (const u of [0.06, 0.16, 0.34, 0.44, 0.56, 0.66, 0.84, 0.94]) {
    seam(L, U(u), 0, U(u), H, 1.6 * s);
    rivets(L, U(u) + 4 * s, 0, U(u) + 4 * s, H, 10 * s, 1.2 * s);
  }
  // Bay outline.
  for (const [a, b, c, d] of [[bx0, by0, bx1, by0], [bx0, by1, bx1, by1], [bx0, by0, bx0, by1], [bx1, by0, bx1, by1]]) seam(L, a, b, c, d, 2.5 * s);

  // Cheat line: a cyan stripe along each side, just above the windows.
  for (const u of [0.955, 0.545]) {
    p.fillStyle = '#2fb8d9';
    p.fillRect(U(u) - 4 * s, Y(4.0), 8 * s, Y(-4.2) - Y(4.0));
    L.glow.x.fillStyle = 'rgba(58,217,255,0.25)';
    L.glow.x.fillRect(U(u) - 4 * s, Y(4.0), 8 * s, Y(-4.2) - Y(4.0));
  }
  // Windows, lit warm from inside.
  for (const u of [0.975, 0.525]) {
    for (let wx = 2.0; wx <= 3.0; wx += 0.22) {
      for (const [x, fill] of [[p, '#0b1622'], [L.glow.x, '#ffcf7a']] as const) {
        x.fillStyle = fill;
        x.beginPath();
        x.ellipse(U(u), Y(wx), 0.055 * pu, 0.055 * pv, 0, 0, Math.PI * 2);
        x.fill();
      }
    }
  }

  // Lettering, both sides, reading tail to nose.
  const word = (u: number, x: number, text: string, size: number, rot: number, color: string, glow: string | null) => {
    for (const c of glow ? [p, L.glow.x] : [p]) {
      c.save();
      c.translate(U(u), Y(x));
      c.rotate(rot);
      c.scale(pv / pu, 1);
      c.font = `800 ${size * pu}px ${FONT}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = c === p ? color : (glow as string);
      c.fillText(text, 0, 0);
      c.restore();
    }
  };
  word(0.92, -2.2, 'FISSILE', 0.3, -Math.PI / 2, '#d9e6f2', 'rgba(58,217,255,0.18)');
  word(0.58, -2.2, 'FISSILE', 0.3, Math.PI / 2, '#d9e6f2', 'rgba(58,217,255,0.18)');
  word(0.985, -3.75, 'FX-01', 0.12, -Math.PI / 2, '#ffb020', null);
  word(0.515, -3.75, 'FX-01', 0.12, Math.PI / 2, '#ffb020', null);
  word(0.04, 1.3, 'NO STEP', 0.05, -Math.PI / 2, 'rgba(255,255,255,0.5)', null);

  // Nose emblem, on the seam at the camera side: drawn at both edges.
  for (const ex of [0, W]) {
    for (const [c, col, b] of [[p, '#3ad9ff', 0], [L.glow.x, '#3ad9ff', 8 * s]] as const) {
      c.save();
      c.translate(ex, Y(3.75));
      c.scale(1, pv / (W / (2 * Math.PI * 0.62)));
      atomMark(c, 0.13 * (W / (2 * Math.PI * 0.62)), col, b);
      c.restore();
    }
  }

  weather(p, W, H, rnd, 260, true);
  return toTextures(L.paint.c, L.bump.c, L.glow.c);
}

/** Wings and tailplanes. u (x) along the chord, leading edge at 0; v (y)
 *  along the span, tip at the top. */
function wingTextures(W: number, H: number): CanvasTexture[] {
  const L = layers(W, H);
  const p = L.paint.x;
  const rnd = seeded(5);
  const s = W / 512;
  const g = p.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#7f8b9a');
  g.addColorStop(0.08, '#606d7d');
  g.addColorStop(1, '#4f5b69');
  p.fillStyle = g;
  p.fillRect(0, 0, W, H);
  grain(p, W, H, 0.05);
  // Leading-edge de-icer boot.
  p.fillStyle = '#2b323b';
  p.fillRect(0, 0, W * 0.05, H);
  seam(L, W * 0.05, 0, W * 0.05, H, 2 * s);
  // Spars and ribs.
  for (const u of [0.2, 0.62]) {
    seam(L, W * u, 0, W * u, H, 2 * s);
    rivets(L, W * u + 5 * s, 0, W * u + 5 * s, H, 12 * s, 1.5 * s);
  }
  for (let i = 1; i < 14; i++) {
    const y = (H * i) / 14;
    seam(L, W * 0.05, y, W, y, 1.5 * s);
    rivets(L, W * 0.05, y - 5 * s, W, y - 5 * s, 10 * s, 1.3 * s);
  }
  // Flaps inboard, ailerons outboard.
  for (const [v0, v1] of [[0.05, 0.48], [0.52, 0.9]]) {
    const y0 = (1 - v1) * H, y1 = (1 - v0) * H, x0 = W * 0.74;
    p.fillStyle = 'rgba(0,0,0,0.12)';
    p.fillRect(x0, y0, W - x0, y1 - y0);
    for (const [a, b, c, d] of [[x0, y0, W, y0], [x0, y1, W, y1], [x0, y0, x0, y1]]) seam(L, a, b, c, d, 3 * s);
  }
  // Exhaust soot behind each engine.
  for (const v of [2.2 / 7, 4.4 / 7]) {
    const y = (1 - v) * H;
    const sg = p.createLinearGradient(W * 0.25, 0, W, 0);
    sg.addColorStop(0, 'rgba(10,10,12,0.5)');
    sg.addColorStop(1, 'rgba(10,10,12,0)');
    p.fillStyle = sg;
    p.fillRect(W * 0.25, y - H * 0.035, W * 0.75, H * 0.07);
  }
  // Roundel near the tip.
  p.save();
  p.translate(W * 0.42, H * 0.17);
  p.scale(1, 0.55);
  p.fillStyle = 'rgba(10,14,20,0.85)';
  p.beginPath();
  p.arc(0, 0, W * 0.2, 0, Math.PI * 2);
  p.fill();
  atomMark(p, W * 0.15, '#3ad9ff');
  p.restore();
  weather(p, W, H, rnd, 120, false);
  return toTextures(L.paint.c, L.bump.c);
}

/** The tail fin: rudder, tail code and the mark. Seen from the camera side the
 *  chord runs right to left, so the lettering is mirrored here. */
function finTextures(S: number): CanvasTexture[] {
  const L = layers(S, S);
  const p = L.paint.x;
  const s = S / 512;
  p.fillStyle = '#56626f';
  p.fillRect(0, 0, S, S);
  grain(p, S, S, 0.05);
  seam(L, S * 0.68, 0, S * 0.68, S, 3 * s);
  seam(L, S * 0.25, 0, S * 0.25, S, 2 * s);
  for (let i = 1; i < 6; i++) seam(L, 0, (S * i) / 6, S, (S * i) / 6, 1.5 * s);
  rivets(L, S * 0.25 + 5 * s, 0, S * 0.25 + 5 * s, S, 10 * s, 1.4 * s);
  // A cyan flash across the top, then the code and the mark.
  p.fillStyle = '#2fb8d9';
  p.fillRect(0, S * 0.08, S, S * 0.07);
  L.glow.x.fillStyle = 'rgba(58,217,255,0.3)';
  L.glow.x.fillRect(0, S * 0.08, S, S * 0.07);
  p.save();
  p.translate(S * 0.45, S * 0.42);
  p.scale(-1, 1);
  atomMark(p, S * 0.12, '#3ad9ff');
  p.font = `800 ${S * 0.12}px ${FONT}`;
  p.textAlign = 'center';
  p.fillStyle = '#e4eef8';
  p.fillText('FX-01', 0, S * 0.3);
  p.restore();
  return toTextures(L.paint.c, L.bump.c, L.glow.c);
}

/** Engine cowlings: u round, v front (1) to exhaust (0). */
function nacelleTextures(S: number): CanvasTexture[] {
  const L = layers(S, S);
  const p = L.paint.x;
  const s = S / 512;
  p.fillStyle = '#4a5562';
  p.fillRect(0, 0, S, S);
  grain(p, S, S, 0.06);
  // Polished intake ring at the front.
  p.fillStyle = '#9aa6b4';
  p.fillRect(0, 0, S, S * 0.08);
  for (const v of [0.1, 0.42, 0.7]) seam(L, 0, S * v, S, S * v, 2 * s);
  for (let i = 0; i < 8; i++) seam(L, (S * i) / 8, S * 0.42, (S * i) / 8, S * 0.7, 1.5 * s);
  // Cowl flaps and soot towards the exhaust.
  const sg = p.createLinearGradient(0, S * 0.6, 0, S);
  sg.addColorStop(0, 'rgba(8,8,10,0)');
  sg.addColorStop(1, 'rgba(8,8,10,0.75)');
  p.fillStyle = sg;
  p.fillRect(0, S * 0.6, S, S * 0.4);
  for (let i = 0; i < 16; i++) seam(L, (S * i) / 16, S * 0.72, (S * i) / 16, S * 0.86, 1.2 * s);
  return toTextures(L.paint.c, L.bump.c);
}

/** The bomb's casing. u round (0 = the porthole side, 0.75 = the side that
 *  faced the bay), v tail (0) to nose (1). The bomb falls nose down, so the
 *  stencils are painted upside down to read the right way up. */
function bombTextures(W: number, H: number): CanvasTexture[] {
  const L = layers(W, H);
  const p = L.paint.x;
  const rnd = seeded(77);
  const Y0 = -1.02, Y1 = 1.16;
  const Y = (y: number) => (1 - (y - Y0) / (Y1 - Y0)) * H;
  const U = (u: number) => u * W;
  const pu = W / 3.52;
  const s = W / 1024;

  const g = p.createLinearGradient(0, 0, W, 0);
  g.addColorStop(0, '#2a323d');
  g.addColorStop(0.5, '#222932');
  g.addColorStop(1, '#2a323d');
  p.fillStyle = g;
  p.fillRect(0, 0, W, H);
  grain(p, W, H, 0.06);

  // Live-munition ring near the nose.
  p.fillStyle = '#e8a91c';
  p.fillRect(0, Y(0.9), W, Y(0.82) - Y(0.9));
  // Seams, rivets and an access hatch with its screws.
  for (const y of [0.62, -0.72]) rivets(L, 0, Y(y) - 7 * s, W, Y(y) - 7 * s, 11 * s, 1.6 * s);
  for (const u of [0.375, 0.625]) {
    seam(L, U(u), Y(0.8), U(u), Y(-0.9), 2 * s);
    rivets(L, U(u) + 6 * s, Y(0.8), U(u) + 6 * s, Y(-0.9), 12 * s, 1.5 * s);
  }
  const hx0 = U(0.86), hx1 = U(0.92), hy0 = Y(0.74), hy1 = Y(0.46);
  p.fillStyle = 'rgba(255,255,255,0.04)';
  p.fillRect(hx0, hy0, hx1 - hx0, hy1 - hy0);
  for (const [a, b, c, d] of [[hx0, hy0, hx1, hy0], [hx0, hy1, hx1, hy1], [hx0, hy0, hx0, hy1], [hx1, hy0, hx1, hy1]]) seam(L, a, b, c, d, 2.5 * s);
  for (const [a, b] of [[hx0, hy0], [hx1, hy0], [hx0, hy1], [hx1, hy1]]) rivets(L, a, b, a + 0.1, b, 1, 3 * s);

  // Stencils, upside down (the bomb falls nose first).
  const stencil = (u: number, y: number, lines: string[], size: number, color: string) => {
    p.save();
    p.translate(U(u), Y(y));
    p.rotate(Math.PI);
    p.font = `700 ${size * pu}px ${FONT}`;
    p.textAlign = 'center';
    p.textBaseline = 'middle';
    p.fillStyle = color;
    lines.forEach((t, i) => p.fillText(t, 0, (i - (lines.length - 1) / 2) * size * pu * 1.35));
    p.restore();
  };
  stencil(0.87, -0.6, ['MK-7  FISSILE CORE', 'LIVE · HANDLE WITH CARE'], 0.045, 'rgba(230,236,244,0.8)');
  stencil(0.87, -0.86, ['SN 0X-2047 · LOT 339'], 0.035, 'rgba(255,176,32,0.85)');
  // Radiation warning: a yellow triangle with the trefoil.
  p.save();
  p.translate(U(0.8), Y(0.24));
  p.rotate(Math.PI);
  const t = 0.09 * pu;
  p.fillStyle = '#ffc21a';
  p.strokeStyle = '#111';
  p.lineWidth = 2 * s;
  p.beginPath();
  p.moveTo(0, -t);
  p.lineTo(t * 0.95, t * 0.7);
  p.lineTo(-t * 0.95, t * 0.7);
  p.closePath();
  p.fill();
  p.stroke();
  p.fillStyle = '#111';
  p.translate(0, t * 0.15);
  for (let k = 0; k < 3; k++) {
    p.beginPath();
    p.moveTo(0, 0);
    p.arc(0, 0, t * 0.48, (k * 2 * Math.PI) / 3 - Math.PI / 2 - 0.5, (k * 2 * Math.PI) / 3 - Math.PI / 2 + 0.5);
    p.closePath();
    p.fill();
  }
  p.fillStyle = '#ffc21a';
  p.beginPath();
  p.arc(0, 0, t * 0.12, 0, Math.PI * 2);
  p.fill();
  p.fillStyle = '#111';
  p.beginPath();
  p.arc(0, 0, t * 0.08, 0, Math.PI * 2);
  p.fill();
  p.restore();

  // Scratches and wear.
  for (let i = 0; i < 90; i++) {
    p.strokeStyle = `rgba(200,210,225,${0.04 + rnd() * 0.08})`;
    p.lineWidth = 0.8 * s;
    const x = rnd() * W, y = rnd() * H, a = rnd() * Math.PI, l = (6 + rnd() * 30) * s;
    p.beginPath();
    p.moveTo(x, y);
    p.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    p.stroke();
  }
  weather(p, W, H, rnd, 120, true);
  return toTextures(L.paint.c, L.bump.c);
}

/** Glazing with its frames. */
function framedGlassTexture(): CanvasTexture {
  const c = canvas(256, 128);
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 0, 128);
  g.addColorStop(0, '#9fc6de');
  g.addColorStop(1, '#2a4a60');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 128);
  x.strokeStyle = '#1a222c';
  x.lineWidth = 5;
  for (let i = 0; i <= 12; i++) {
    x.beginPath();
    x.moveTo((i * 256) / 12, 0);
    x.lineTo((i * 256) / 12, 128);
    x.stroke();
  }
  for (const y of [22, 48, 76]) {
    x.beginPath();
    x.moveTo(0, y);
    x.lineTo(256, y);
    x.stroke();
  }
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** A contrail: bright at the engine, thinning and fading behind it. */
function trailTexture(): CanvasTexture {
  const c = canvas(256, 32);
  const x = c.getContext('2d')!;
  const g = x.createLinearGradient(0, 0, 256, 0);
  g.addColorStop(0, 'rgba(220,235,255,0)');
  g.addColorStop(0.6, 'rgba(220,235,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0.9)');
  x.fillStyle = g;
  x.fillRect(0, 0, 256, 32);
  // Soft top and bottom edges.
  const e = x.createLinearGradient(0, 0, 0, 32);
  e.addColorStop(0, 'rgba(0,0,0,1)');
  e.addColorStop(0.5, 'rgba(0,0,0,0)');
  e.addColorStop(1, 'rgba(0,0,0,1)');
  x.globalCompositeOperation = 'destination-out';
  x.fillStyle = e;
  x.fillRect(0, 0, 256, 32);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** Reactor wall panels: paint, and a glow layer with only the lights in it. */
function chamberTextures(S: number): CanvasTexture[] {
  const c = canvas(S, S), gc = canvas(S, S);
  const x = c.getContext('2d')!, gx = gc.getContext('2d')!;
  const k = S / 256;
  x.fillStyle = '#121922';
  x.fillRect(0, 0, S, S);
  gx.fillStyle = '#000';
  gx.fillRect(0, 0, S, S);
  grain(x, S, S, 0.06);
  x.strokeStyle = '#2c4a60';
  x.lineWidth = 3 * k;
  x.strokeRect(5 * k, 5 * k, 246 * k, 246 * k);
  x.strokeStyle = '#1c2a38';
  x.lineWidth = 2 * k;
  x.strokeRect(22 * k, 22 * k, 92 * k, 92 * k);
  x.strokeRect(142 * k, 22 * k, 92 * k, 92 * k);
  x.strokeRect(22 * k, 142 * k, 212 * k, 92 * k);
  // Vents.
  x.fillStyle = '#0a0f15';
  for (let i = 0; i < 7; i++) x.fillRect(32 * k, (34 + i * 11) * k, 72 * k, 5 * k);
  // A hazard strip.
  x.save();
  x.beginPath();
  x.rect(152 * k, 92 * k, 72 * k, 12 * k);
  x.clip();
  x.fillStyle = '#ffb020';
  x.fillRect(152 * k, 92 * k, 72 * k, 12 * k);
  x.fillStyle = '#111';
  for (let i = 0; i < 12; i++) {
    x.beginPath();
    x.moveTo((152 + i * 12) * k, 104 * k);
    x.lineTo((158 + i * 12) * k, 104 * k);
    x.lineTo((170 + i * 12) * k, 92 * k);
    x.lineTo((164 + i * 12) * k, 92 * k);
    x.fill();
  }
  x.restore();
  x.font = `700 ${11 * k}px ${FONT}`;
  x.fillStyle = '#5b7a90';
  // Seen from inside the tube, so painted mirrored.
  x.save();
  x.translate(232 * k, 0);
  x.scale(-1, 1);
  x.fillText('CORE ACCESS', 0, 50 * k);
  x.fillText('R-07', 0, 68 * k);
  x.restore();
  // Lights: corner studs, a strip, and a row of indicators.
  const light = (px: number, py: number, w: number, h: number, col: string) => {
    for (const cx of [x, gx]) {
      cx.fillStyle = col;
      cx.fillRect(px * k, py * k, w * k, h * k);
    }
  };
  for (const [px, py] of [[14, 14], [242, 14], [14, 242], [242, 242]]) light(px - 3, py - 3, 6, 6, '#3ad9ff');
  light(40, 184, 176, 6, 'rgba(58,217,255,0.8)');
  for (let i = 0; i < 6; i++) light(40 + i * 14, 206, 8, 8, i === 2 ? '#ffb020' : i === 4 ? '#ff3355' : '#3ad9ff');
  const t = new CanvasTexture(c), tg = new CanvasTexture(gc);
  t.colorSpace = tg.colorSpace = SRGBColorSpace;
  return [t, tg];
}
