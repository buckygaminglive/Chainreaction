// The 8 Play Store panels as editable layer data (canvas is 1080x1920, exported at 1440x2560).
// Every layer is placed by its centre (x, y) and rotated about it.

export const W = 1080, H = 1920;
export const CREW = ['volt', 'doc', 'bit', 'astro', 'neko', 'kit', 'zorp', 'shade', 'beat', 'pan', 'hoot', 'cap'];
export const RANKS = ['unranked', 'bronze', 'silver', 'gold', 'platinum', 'diamond', 'master'];
export const CAPTURES = ['hook-08', 'hook-12', 'hook-16', 'hook-20', 'board-06', 'board-12', 'chaos2-cards', 'chaos2-aim', 'chaos2-preview',
  'chaos2-fire-02', 'chaos2-fire-05', 'chaos2-fire-09', 'intro-01', 'intro-03', 'intro-05', 'intro-09', 'intro-11',
  'victory-11', 'victory-17', 'victory-20', 'victory-25', 'victory-34', 'victory-44', 'home', 'ranks', 'daily', 'profile', 'online'];
export const POWERS = [['blackhole', 'Black Hole', '#8d7bff'], ['freeze', 'Freeze', '#9ff0ff'], ['steal', 'Steal', '#c46bff'], ['bomb', 'Bomb', '#ff6a2b'],
  ['surge', 'Surge', '#ffd23a'], ['shield', 'Shield', '#5df08a'], ['timewarp', 'Time Warp', '#3ad9ff']];
export const IMAGES = [...CREW.flatMap((c) => [`${c}-bare.svg`, `${c}.svg`]), 'nova.svg', ...RANKS.map((r) => `rank-${r}.svg`), 'icon.png'];
export const FONTS = ['Segoe UI', 'Segoe UI Black', 'Segoe UI Semibold', 'Segoe UI Light', 'Arial Black', 'Impact', 'Georgia'];

let uid = 1;
export const newId = () => `L${Date.now().toString(36)}${(uid++).toString(36)}`;

// Layer factories, with the same look as the original compositions.
export function imageLayer(src, x, y, w, rot = 0, extra = {}) {
  const isRank = src.startsWith('rank-');
  return {
    id: newId(), type: 'image', name: src.replace(/\.(svg|png)$/, ''), src, x, y, w, rot, opacity: 1, flip: false, radius: 0,
    shadowY: isRank ? 18 : 26, shadowBlur: isRank ? 24 : 30, shadowAlpha: 0.73,
    glowBlur: isRank ? 22 : 30, glowAlpha: isRank ? 0.13 : 0.25, glowColor: isRank ? '#ffffff' : '', ...extra,
  };
}
export function phoneLayer(screen, x, y, size, rx, ry, rz) {
  return {
    id: newId(), type: 'phone', name: 'Phone', screen, x, y, size, rot: 0, rx, ry, rz, opacity: 1,
    frame: '#7d8794', statusBar: false, camera: false, sheen: true,
    shadowY: 50, shadowBlur: 60, shadowAlpha: 0.87, glowBlur: 70, glowAlpha: 0.33, glowColor: '',
  };
}
export function textLayer(name, text, x, y, o = {}) {
  return {
    id: newId(), type: 'text', name, text, x, y, rot: 0, opacity: 1,
    size: 116, weight: 900, font: 'Segoe UI Black', color: '#e8edf4', accentColor: '', accentFont: '', accentWeight: 0,
    align: 'center', letterSpacing: 0, lineHeight: 1, maxWidth: 0, accentGlow: 38,
    box: false, boxFill: '#f4f7fb', boxRadius: 34, boxPadX: 34, boxPadY: 24, boxTail: true, boxShadow: true, ...o,
  };
}
export function chipLayer(icon, label, color, x, y, scale = 1) {
  return { id: newId(), type: 'chip', name: `Chip ${label}`, icon, label, color, x, y, scale, rot: 0, opacity: 1 };
}

const HEAD = { size: 116, weight: 900, font: 'Segoe UI Black', letterSpacing: -3, lineHeight: 1 };
const SUB = { size: 38, weight: 500, font: 'Segoe UI', color: '#a3afbf', lineHeight: 1.3, maxWidth: 860, accentGlow: 0 };

// measure(text, font, letterSpacing) -> width in px (from the editor's canvas).
function brand(measure) {
  const tw = measure('FISSILE', '300 30px "Segoe UI"', 13.8) - 13.8;
  const total = 54 + 16 + tw, left = 540 - total / 2;
  return [
    imageLayer('icon.png', left + 27, 85, 54, 0, { name: 'Brand icon', radius: 0.24, shadowAlpha: 0, glowAlpha: 0 }),
    textLayer('Brand name', 'FISSILE', left + 70 + tw / 2, 85, { size: 30, weight: 300, font: 'Segoe UI', color: '#dfe7f1', letterSpacing: 13.8, accentGlow: 0 }),
  ];
}
const head = (measure, h1, sub) => [...brand(measure), textLayer('Headline', h1, 540, 258, HEAD), textLayer('Subtitle', sub, 540, 441, SUB)];
const m = (f, left, top, w, rot) => imageLayer(f, left + w / 2, top + w / 2, w, rot);

export function buildDefaults(measure) {
  const P = [];

  P.push({ name: 'chain-reaction', accent: '#3ad9ff', accent2: '', grid: 0.55, orbs: 14, seed: 1 * 7919, layers: [
    imageLayer('icon.png', 540, 145, 150, 0, { name: 'Logo', radius: 0.227, shadowAlpha: 0, glowAlpha: 0 }),
    textLayer('Wordmark', 'FISSILE', 540, 300, { size: 92, weight: 200, font: 'Segoe UI', color: '#f2f6fb', letterSpacing: 38.6, accentGlow: 0 }),
    textLayer('Headline', 'Start the {chain reaction.}', 540, 414, { ...HEAD, size: 84, letterSpacing: -2 }),
    textLayer('Subtitle', 'Overload a cell. Watch it cascade.\nTake the whole board.', 540, 525, { ...SUB, size: 36, maxWidth: 960 }),
    phoneLayer('hook-16', 540, 1297, 1334, 8, -28, -5),
    m('volt-bare.svg', -20, 1380, 330, -8), m('shade-bare.svg', 780, 1460, 310, 8), m('zorp-bare.svg', 40, 980, 210, -12), m('neko-bare.svg', 850, 880, 200, 10),
  ] });

  const bubbleText = 'Fill it up…\n{then boom!}';
  const bw = Math.max(measure('Fill it up…', '600 40px "Segoe UI"', 0), measure('then boom!', '900 40px "Segoe UI Black"', 0)) + 68;
  P.push({ name: 'takeover', accent: '#3ad9ff', accent2: '#ff3355', grid: 0.55, orbs: 14, seed: 2 * 7919, layers: [
    ...head(measure, 'One tap.\n{Total takeover.}', 'Fill a cell past critical mass and it bursts, capturing every cell it hits.'),
    phoneLayer('hook-20', 600, 1240, 1380, 6, 26, 5),
    m('nova.svg', 10, 1450, 330, -6),
    textLayer('Speech bubble', bubbleText, 60 + bw / 2, 1250 + 70, {
      size: 40, weight: 600, font: 'Segoe UI', color: '#0b0e13', accentColor: '#e0203f', accentFont: 'Segoe UI Black', accentWeight: 900,
      lineHeight: 1.15, align: 'left', accentGlow: 0, box: true,
    }),
  ] });

  const chipW = (label) => 2 + 18 + 70 + 20 + measure(label, '700 36px "Segoe UI"', 0) + 30 + 2;
  P.push({ name: 'chaos-powers', accent: '#8d7bff', accent2: '', grid: 0.55, orbs: 14, seed: 3 * 7919, layers: [
    ...head(measure, '{Chaos}\npowers.', 'Chain 5 to earn a power. Wipe, freeze, steal, shield and more.'),
    phoneLayer('chaos2-fire-05', 690, 1217, 1334, 6, 28, 4),
    ...POWERS.map(([k, label, c], i) => chipLayer(k, label, c, 52 + (i % 2 ? 34 : 0) + chipW(label) / 2, 600 + i * 132 + 55)),
    m('beat-bare.svg', 800, 1560, 290, 10),
  ] });

  P.push({ name: 'drop-in', accent: '#9ff0ff', accent2: '', grid: 0.55, orbs: 14, seed: 4 * 7919, layers: [
    ...head(measure, 'Every match\n{drops in.}', 'A bomber drops the bomb, and you dive straight into the reactor.'),
    phoneLayer('intro-05', 540, 1240, 1380, 8, -26, -4),
    m('astro-bare.svg', -10, 1450, 320, -10), m('kit-bare.svg', 800, 1500, 290, 9),
  ] });

  P.push({ name: 'win-big', accent: '#ffb020', accent2: '#ff6a2b', grid: 0.55, orbs: 14, seed: 5 * 7919, layers: [
    ...head(measure, 'Win with\n{a bang.}', 'Your winning chain sets off a full nuclear finale over the city.'),
    phoneLayer('victory-34', 540, 1240, 1380, 6, 26, 4),
    m('hoot-bare.svg', -10, 1480, 300, -9), m('bit-bare.svg', 800, 1420, 290, 8),
  ] });

  P.push({ name: 'ranks', accent: '#6fe3c8', accent2: '', grid: 0.55, orbs: 14, seed: 6 * 7919, layers: [
    ...head(measure, 'Climb\n{the ranks.}', 'Ranked online matches take you from Bronze all the way to Master.'),
    phoneLayer('ranks', 420, 1217, 1334, 6, -28, -4),
    ...['bronze', 'silver', 'gold', 'platinum', 'diamond', 'master'].map((k, i) => {
      const w = 150 + i * 26;
      return imageLayer(`rank-${k}.svg`, 740 + 170 + Math.sin(i * 32 * Math.PI / 180) * 50, 560 + i * 200 + w / 2, w);
    }),
    m('cap-bare.svg', -20, 1560, 280, -8),
  ] });

  P.push({ name: 'play-your-way', accent: '#5df08a', accent2: '', grid: 0.55, orbs: 14, seed: 7 * 7919, layers: [
    ...head(measure, 'Play\n{your way.}', 'Online with friends, pass and play for up to 10, or take on the computer.'),
    phoneLayer('home', 540, 1240, 1380, 12, 0, 0),
    m('volt-bare.svg', -40, 760, 250, -10), m('neko-bare.svg', 20, 1040, 230, 6), m('zorp-bare.svg', -30, 1320, 240, -6), m('doc-bare.svg', 30, 1600, 240, 8),
    m('shade-bare.svg', 830, 740, 250, 10), m('pan-bare.svg', 800, 1020, 240, -6), m('astro-bare.svg', 840, 1300, 230, 8), m('beat-bare.svg', 800, 1590, 250, -8),
  ] });

  P.push({ name: 'daily-blast', accent: '#ffd23a', accent2: '', grid: 0.55, orbs: 14, seed: 8 * 7919, layers: [
    ...head(measure, 'A new puzzle\n{every day.}', 'Daily Blast: one board for everyone. Can you find the deepest chain?'),
    phoneLayer('daily', 540, 1240, 1380, 6, -26, -4),
    m('doc-bare.svg', 790, 1480, 300, 9), m('kit-bare.svg', -20, 1520, 280, -9),
  ] });

  // Play feature graphic: 1024x500, exported 1:1.
  const sm = { shadowY: 13, shadowBlur: 16, glowBlur: 16 };
  const ph = (scr, x, y, size, rx, ry, rz) => ({ ...phoneLayer(scr, x, y, size, rx, ry, rz), shadowY: 26, shadowBlur: 32, glowBlur: 36 });
  P.push({ name: 'feature-graphic', label: 'FG', file: 'feature-graphic.png', w: 1024, h: 500, exportW: 1024, exportH: 500,
    accent: '#3ad9ff', accent2: '#ff3355', grid: 0.5, orbs: 10, seed: 9 * 7919, layers: [
      imageLayer('icon.png', 270, 86, 84, 0, { name: 'Logo', radius: 0.227, shadowAlpha: 0, glowAlpha: 0 }),
      textLayer('Wordmark', 'FISSILE', 270, 166, { size: 46, weight: 200, font: 'Segoe UI', color: '#f2f6fb', letterSpacing: 19, accentGlow: 0 }),
      textLayer('Headline', 'Start the\n{chain reaction.}', 270, 262, { ...HEAD, size: 56, letterSpacing: -1.5, accentGlow: 20 }),
      textLayer('Subtitle', 'Overload a cell. Watch it cascade.\nTake the whole board.', 270, 370, { ...SUB, size: 21, maxWidth: 0 }),
      ph('chaos2-fire-05', 880, 318, 520, 6, 26, 5),
      ph('hook-16', 690, 312, 560, 8, -26, -5),
      imageLayer('zorp-bare.svg', 562, 112, 80, -12, sm),
      imageLayer('volt-bare.svg', 572, 428, 150, -10, sm),
      imageLayer('shade-bare.svg', 946, 432, 130, 10, sm),
    ] });

  return P;
}
