/**
 * The ordnance-bay blast doors that slam shut over the screen the moment a
 * match is asked for, hold while the warhead (the 3D intro) arms behind them,
 * and part to open on the drop.
 *
 * Plain DOM and CSS (styles in style.css under "Blast doors"), built in one
 * go on the tap so something heavy visibly happens on the very next frame:
 * no WebGL, no images to fetch. Two interlocking plates with a split locking
 * hub; each half of the hub rides away on its own door.
 */

export interface BlastDoorsOptions {
  /** Line above the readout, e.g. the mode being armed. */
  label?: string;
  /** Played as the doors start to fall (the slam lands ~0.45 s later). */
  onClose?: () => void;
  /** Played as the locks release, before the plates part. */
  onOpen?: () => void;
}

/** Teeth across the seam. Each period is a trapezoid tooth and a gap. */
const TEETH = 9;
/** px: how deep the teeth interlock. Matches --bd-tooth in the CSS. */
const TOOTH = 22;

const CLOSE_MS = 560;
const UNLOCK_MS = 520;
const PART_MS = 900;

const STAGES: [number, string][] = [
  [0, 'Sealing bay'],
  [22, 'Arming warhead'],
  [52, 'Core sync'],
  [80, 'Target grid lock'],
];

const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** The hub's width as a percentage of the screen (same rule as --bd-hub). */
function hubPct(): number {
  const w = window.innerWidth || 390;
  const h = window.innerHeight || 844;
  return (Math.min(0.54 * w, 0.38 * h, 300) / w) * 100;
}

/** Seam level at a point: 1 where the top door's tooth reaches down, -1 in
 *  its gaps, 0 flat on the seam (behind the hub, where the two plates meet
 *  edge to edge so neither draws over the other's half of the hub). */
type Level = -1 | 0 | 1;

function seamPoints(hub: number): [number, Level][] {
  const P = 100 / TEETH;
  const h0 = 50 - hub / 2 - 1;
  const h1 = 50 + hub / 2 + 1;
  const pts: [number, Level][] = [[0, -1]];
  for (let k = 0; k < TEETH; k++) {
    const a = k * P;
    if (a + 0.74 * P > h0 && a < h1) continue;
    pts.push([a + 0.12 * P, -1], [a + 0.24 * P, 1], [a + 0.62 * P, 1], [a + 0.74 * P, -1]);
  }
  pts.push([100, -1]);
  // The flat run behind the hub, slotted in where it falls.
  const out: [number, Level][] = [];
  let flat = false;
  for (const p of pts) {
    if (!flat && p[0] > h0) {
      out.push([h0, -1], [h0 + 0.01, 0], [h1 - 0.01, 0], [h1, -1]);
      flat = true;
    }
    out.push(p);
  }
  return out;
}

function clipTop(pts: [number, Level][]): string {
  const y = (l: Level) => (l === 1 ? '100%' : l === 0 ? `calc(100% - ${TOOTH / 2}px)` : `calc(100% - ${TOOTH}px)`);
  const edge = [...pts].reverse().map(([x, l]) => `${x.toFixed(2)}% ${y(l)}`);
  return `polygon(0% 0%, 100% 0%, ${edge.join(', ')})`;
}

function clipBottom(pts: [number, Level][]): string {
  const y = (l: Level) => (l === 1 ? `${TOOTH}px` : l === 0 ? `${TOOTH / 2}px` : '0px');
  const edge = pts.map(([x, l]) => `${x.toFixed(2)}% ${y(l)}`);
  return `polygon(${edge.join(', ')}, 100% 100%, 0% 100%)`;
}

/** The seam drawn as a lit edge, in a 1000 x 22 box stretched to the width. */
function seamPath(pts: [number, Level][]): string {
  return pts.map(([x, l], i) => `${i ? 'L' : 'M'}${(x * 10).toFixed(1)} ${11 + l * 11}`).join(' ');
}

/** Where the locking bolts go: evenly between the side rib and the hub. */
function boltSpots(hub: number): number[] {
  const from = 9;
  const to = 50 - hub / 2 - 5;
  const left = to - from > 16 ? [from, (from + to) / 2 + 2] : [(from + to) / 2];
  return [...left, ...left.map((x) => 100 - x).reverse()];
}

/** Radiation trefoil, three 60-degree blades, pointing up. */
function trefoil(r0: number, r1: number): string {
  let d = '';
  for (let i = 0; i < 3; i++) {
    const mid = -90 + i * 120;
    const a0 = ((mid - 30) * Math.PI) / 180;
    const a1 = ((mid + 30) * Math.PI) / 180;
    const p = (r: number, a: number) => `${(r * Math.cos(a)).toFixed(2)} ${(r * Math.sin(a)).toFixed(2)}`;
    d += `M${p(r0, a0)} L${p(r1, a0)} A${r1} ${r1} 0 0 1 ${p(r1, a1)} L${p(r0, a1)} A${r0} ${r0} 0 0 0 ${p(r0, a0)} Z `;
  }
  return d;
}

function hubSvg(): string {
  const bolts = Array.from({ length: 20 }, (_, i) => {
    const a = (i / 20) * Math.PI * 2;
    return `<circle cx="${(87 * Math.cos(a)).toFixed(2)}" cy="${(87 * Math.sin(a)).toFixed(2)}" r="3.1" fill="url(#bd-bolt)"/>`;
  }).join('');
  const spokes = Array.from({ length: 6 }, (_, i) => {
    const deg = i * 60;
    return `<g transform="rotate(${deg})"><rect x="-6" y="-69" width="12" height="40" rx="3" fill="url(#bd-spoke)" stroke="#07090c" stroke-width="1.4"/><circle cx="0" cy="-69" r="8.5" fill="url(#bd-knob)" stroke="#07090c" stroke-width="1.4"/></g>`;
  }).join('');
  const ticks = Array.from({ length: 36 }, (_, i) => {
    const a = (i / 36) * Math.PI * 2;
    const r0 = i % 3 ? 76 : 73;
    return `<line x1="${(r0 * Math.cos(a)).toFixed(2)}" y1="${(r0 * Math.sin(a)).toFixed(2)}" x2="${(79 * Math.cos(a)).toFixed(2)}" y2="${(79 * Math.sin(a)).toFixed(2)}"/>`;
  }).join('');
  return `<svg viewBox="-100 -100 200 200" aria-hidden="true">
    <circle r="98" fill="#06080b"/>
    <circle r="95" fill="url(#bd-ring)" stroke="#2c343e" stroke-width="1"/>
    <circle r="81" fill="none" stroke="#06080b" stroke-width="2.4"/>
    ${bolts}
    <g class="bd-ticks" stroke="currentColor" stroke-width="1.2">${ticks}</g>
    <circle r="71" fill="url(#bd-well)"/>
    <g class="bd-wheel">
      <circle r="62" fill="none" stroke="url(#bd-rim)" stroke-width="9"/>
      <circle r="62" fill="none" stroke="#07090c" stroke-width="1" stroke-dasharray="2 7"/>
      ${spokes}
    </g>
    <circle r="31" fill="url(#bd-core)" stroke="#07090c" stroke-width="2"/>
    <circle class="bd-core-ring" r="27" fill="none" stroke="currentColor" stroke-width="1.6"/>
    <path class="bd-trefoil" d="${trefoil(7.5, 23)}" fill="currentColor"/>
    <circle class="bd-trefoil" r="4.6" fill="currentColor"/>
  </svg>`;
}

const DEFS = `<svg class="bd-defs" width="0" height="0" aria-hidden="true"><defs>
  <radialGradient id="bd-ring" cx="40%" cy="30%" r="80%"><stop offset="0" stop-color="#4a5562"/><stop offset=".55" stop-color="#252c35"/><stop offset="1" stop-color="#14181e"/></radialGradient>
  <radialGradient id="bd-well" cx="50%" cy="40%" r="60%"><stop offset="0" stop-color="#151a20"/><stop offset="1" stop-color="#090b0e"/></radialGradient>
  <linearGradient id="bd-rim" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#6c7886"/><stop offset=".5" stop-color="#2a313a"/><stop offset="1" stop-color="#525d6a"/></linearGradient>
  <linearGradient id="bd-spoke" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#2b323b"/><stop offset=".45" stop-color="#6a7684"/><stop offset="1" stop-color="#252b33"/></linearGradient>
  <radialGradient id="bd-knob" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#9aa6b4"/><stop offset=".6" stop-color="#3a434e"/><stop offset="1" stop-color="#1a1f25"/></radialGradient>
  <radialGradient id="bd-bolt" cx="35%" cy="30%" r="70%"><stop offset="0" stop-color="#8d98a6"/><stop offset="1" stop-color="#1b2027"/></radialGradient>
  <radialGradient id="bd-core" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#1d1408"/><stop offset="1" stop-color="#07090c"/></radialGradient>
</defs></svg>`;

/** A fine brushed-steel grain, drawn once and tiled. */
let grainUrl = '';
function grain(): string {
  if (grainUrl) return grainUrl;
  try {
    const c = document.createElement('canvas');
    c.width = 160;
    c.height = 160;
    const g = c.getContext('2d');
    if (!g) return '';
    const img = g.createImageData(160, 160);
    for (let y = 0; y < 160; y++) {
      // Streaks: each row shares a base level, so the grain runs sideways.
      const row = Math.random() * 40;
      for (let x = 0; x < 160; x++) {
        const i = (y * 160 + x) * 4;
        const v = 128 + row - 20 + Math.random() * 26;
        img.data[i] = img.data[i + 1] = img.data[i + 2] = v;
        img.data[i + 3] = 26;
      }
    }
    g.putImageData(img, 0, 0);
    grainUrl = c.toDataURL('image/png');
  } catch {
    grainUrl = '';
  }
  return grainUrl;
}

function bolts(n: number): string {
  return Array.from({ length: n }, () => '<i></i>').join('');
}

export class BlastDoors {
  readonly el: HTMLDivElement;
  /** Settles when the plates have slammed together. */
  readonly closed: Promise<void>;
  private pctEl: HTMLElement;
  private stageEl: HTMLElement;
  private segs: HTMLElement[];
  private pct = 0;
  private target = 88;
  private timer = 0;
  private gone = false;
  private opts: BlastDoorsOptions;

  constructor(opts: BlastDoorsOptions = {}) {
    this.opts = opts;
    const el = document.createElement('div');
    el.className = 'bd';
    el.setAttribute('aria-hidden', 'true');
    const g = grain();
    if (g) el.style.setProperty('--bd-grain', `url(${g})`);
    const hubW = hubPct();
    const seam = seamPoints(hubW);
    el.style.setProperty('--bd-clip-top', clipTop(seam));
    el.style.setProperty('--bd-clip-bot', clipBottom(seam));
    const locks = boltSpots(hubW)
      .map((x) => `<div class="bd-bolt-lock" style="left:${x.toFixed(2)}%"><i></i></div>`)
      .join('');
    const hub = hubSvg();
    el.innerHTML = `${DEFS}
      <div class="bd-glow"></div>
      <div class="bd-door bd-top">
        <div class="bd-plate">
          <div class="bd-panels"></div>
          <div class="bd-rib l"><b>${bolts(9)}</b></div>
          <div class="bd-rib r"><b>${bolts(9)}</b></div>
          <div class="bd-vent l"></div><div class="bd-vent r"></div>
          <div class="bd-sten">
            <span class="bd-sten-k">Fissile ordnance · Bay 07</span>
            <span class="bd-sten-t">BLAST DOOR</span>
            <span class="bd-sten-s"><i class="bd-warn"></i>Radiation hazard · Keep clear</span>
          </div>
          <div class="bd-hazard"></div>
          <div class="bd-teeth"></div>
          <div class="bd-beacon l"><i></i></div><div class="bd-beacon r"><i></i></div>
          <svg class="bd-seam" viewBox="0 0 1000 22" preserveAspectRatio="none"><path d="${seamPath(seam)}"/></svg>
        </div>
        ${locks}
        <div class="bd-hub"><div class="bd-hub-in">${hub}</div></div>
      </div>
      <div class="bd-door bd-bot">
        <div class="bd-plate">
          <div class="bd-panels"></div>
          <div class="bd-rib l"><b>${bolts(9)}</b></div>
          <div class="bd-rib r"><b>${bolts(9)}</b></div>
          <div class="bd-hazard"></div>
          <div class="bd-teeth"></div>
          <div class="bd-serial l">FSL-7 · MK IV</div>
          <div class="bd-serial r">PRESSURE SEAL</div>
          <svg class="bd-seam" viewBox="0 0 1000 22" preserveAspectRatio="none"><path d="${seamPath(seam)}"/></svg>
        </div>
        <div class="bd-hub"><div class="bd-hub-in">${hub}</div></div>
        <div class="bd-read">
          <div class="bd-read-k"><span class="bd-led"></span><span class="bd-read-label"></span></div>
          <div class="bd-read-t">Sealing bay</div>
          <div class="bd-segs">${'<i></i>'.repeat(24)}</div>
          <div class="bd-read-row"><span>Warhead</span><b class="bd-pct">0%</b></div>
        </div>
      </div>
      <div class="bd-steam l"></div><div class="bd-steam r"></div><div class="bd-steam c"></div>
      <div class="bd-dust"></div>`;
    this.el = el;
    (el.querySelector('.bd-read-label') as HTMLElement).textContent = opts.label ?? 'Match arming';
    this.pctEl = el.querySelector('.bd-pct')!;
    this.stageEl = el.querySelector('.bd-read-t')!;
    this.segs = [...el.querySelectorAll<HTMLElement>('.bd-segs i')];

    document.body.appendChild(el);
    void el.offsetWidth;
    el.classList.add('closing');
    opts.onClose?.();
    this.closed = wait(CLOSE_MS).then(() => {
      if (this.gone) return;
      el.classList.add('sealed');
      this.tick();
    });
  }

  /** Readout creeping toward the target; the last stretch waits for open(). */
  private tick() {
    const step = () => {
      if (this.gone) return;
      this.pct += Math.max(0.35, (this.target - this.pct) * 0.09);
      if (this.pct > this.target) this.pct = this.target;
      this.render();
      this.timer = window.setTimeout(step, 60);
    };
    step();
  }

  private render() {
    const p = Math.round(this.pct);
    this.pctEl.textContent = `${p}%`;
    const on = Math.round((p / 100) * this.segs.length);
    this.segs.forEach((s, i) => s.classList.toggle('on', i < on));
    if (p < 100) {
      let label = STAGES[0][1];
      for (const [at, text] of STAGES) if (p >= at) label = text;
      this.stageEl.textContent = label;
    }
  }

  /**
   * Arms (100%), releases the locks and parts the plates. `onPart` fires the
   * moment the plates start to move, so whatever is behind can start then.
   * Resolves when the doors are out of the way and removed.
   */
  async open(onPart?: () => void): Promise<void> {
    if (this.gone) {
      onPart?.();
      return;
    }
    await this.closed;
    window.clearTimeout(this.timer);
    this.pct = 100;
    this.render();
    this.stageEl.textContent = 'Warhead armed';
    this.el.classList.add('armed');
    await wait(260);
    if (this.gone) {
      onPart?.();
      return;
    }
    this.el.classList.add('unlocking');
    this.opts.onOpen?.();
    await wait(UNLOCK_MS);
    this.el.classList.add('parting');
    onPart?.();
    await wait(PART_MS);
    this.remove();
  }

  /** Out of the way at once (a cancelled search): a quick fade. */
  dismiss() {
    if (this.gone) return;
    this.gone = true;
    window.clearTimeout(this.timer);
    this.el.classList.add('dismiss');
    window.setTimeout(() => this.el.remove(), 260);
  }

  private remove() {
    this.gone = true;
    window.clearTimeout(this.timer);
    this.el.remove();
  }

  get isGone() {
    return this.gone;
  }
}
