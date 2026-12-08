// The UI/UX design kit: every piece of the game's own vector art as large transparent PNGs, for designing
// screens in Photoshop. Everything is drawn from the same source the game draws from (src/art, src/guide,
// src/ui/icons, brand-kit), so a mockup made from it matches what players see.
//   node scripts/make-ui-kit.mjs  -> store-assets/ui-kit/
import sharp from 'sharp';
import * as lucide from 'lucide';
import { mkdirSync, writeFileSync, copyFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { crewSvg, CREW, NOVA } from '../src/art/crew.ts';
import { novaFaceSvg } from '../src/guide/novaFace.ts';
import { rankEmblemSvg, RANK_KEYS } from '../src/art/rankEmblem.ts';
import { modeArtSvg, MODE_ART_KEYS, MODE_ACCENTS } from '../src/art/modeArt.ts';
import { POWER_ICONS } from '../src/ui/icons.ts';
import { POWERS, POWER_KEYS } from '../src/game/powers.ts';
import { PLAYER_THEMES } from '../src/render/theme.ts';
import { GAME_MODES } from '../src/game/modes.ts';
import { ACCENT, TEXT, drawMark, drawWordmark, wordmarkWidth, rgbaLayer } from './brand-kit.mjs';

const OUT = 'store-assets/ui-kit';
const dir = (d) => { const p = join(OUT, d); mkdirSync(p, { recursive: true }); return p; };
const png = async (svg, file, w, h) => { await sharp(Buffer.from(svg), { density: 72 }).resize(w, h).png().toFile(file); };
// vectors are rasterised at their final size (librsvg scales the viewBox), never upscaled bitmaps
const sized = (svg, w, h = w) => svg.replace(/<svg([^>]*?)\swidth="[^"]*"\s+height="[^"]*"/, `<svg$1 width="${w}" height="${h}"`);
let count = 0;
const done = (f) => { count++; if (count % 20 === 0) console.log(count, 'files'); return f; };

// ---------- 01 brand ----------
{
  const d = dir('01-brand');
  for (const [name, plate] of [['fissile-mark-tile', true], ['fissile-mark', false]]) {
    const S = 1024, buf = rgbaLayer(S, S, (s) => drawMark(s, S / 2, S / 2, plate ? 1024 : 1180, { plate }));
    await sharp(buf, { raw: { width: S, height: S, channels: 4 } }).png().toFile(done(join(d, name + '.png')));
  }
  for (const [name, colour] of [['fissile-wordmark-white', TEXT], ['fissile-wordmark-cyan', ACCENT]]) {
    const cap = 200, tr = 70, w = Math.ceil(wordmarkWidth('FISSILE', cap, tr)) + 80, h = cap + 80;
    const buf = rgbaLayer(w, h, (s) => drawWordmark(s, 'FISSILE', 40, 40, cap, 22, tr, colour));
    await sharp(buf, { raw: { width: w, height: h, channels: 4 } }).png().toFile(done(join(d, name + '.png')));
  }
  {
    // the lock-up: mark beside the wordmark
    const cap = 200, tr = 70, ww = wordmarkWidth('FISSILE', cap, tr), m = 360, w = Math.ceil(m + 60 + ww) + 80, h = m + 80;
    const buf = rgbaLayer(w, h, (s) => { drawMark(s, 40 + m / 2, h / 2, m * 1.15, { plate: false }); drawWordmark(s, 'FISSILE', 40 + m + 60, h / 2 - cap / 2, cap, 22, tr, TEXT); });
    await sharp(buf, { raw: { width: w, height: h, channels: 4 } }).png().toFile(done(join(d, 'fissile-lockup.png')));
  }
  for (const [src, name] of [['store-assets/play-icon-512.png', 'app-icon-512.png'], ['public/feature-graphic.png', 'feature-graphic-1024x500.png'], ['public/og-card.png', 'share-card-og.png']])
    if (existsSync(src)) copyFileSync(src, done(join(d, name)));
}

// ---------- 02 characters ----------
{
  const d = dir('02-characters'), p = dir('02-characters/portrait-round'), f = dir('02-characters/figure-transparent');
  for (const m of [...CREW, NOVA]) {
    await png(crewSvg(m.key, 1024), done(join(p, `${m.key}.png`)), 1024, 1024);
    await png(crewSvg(m.key, 1024, true), done(join(f, `${m.key}.png`)), 1024, 1024);
  }
  // Nova's faces: the expression is a CSS class in the game (style.css .nova-face.ex-*); here each part is
  // shown or hidden directly so the PNG matches what the class shows
  const n = dir('02-characters/nova-expressions');
  const HIDE = { happy: ['laugh', 'lids', 'brows', 'smirk', 'o', 'open'] };
  const show = { happy: [], laugh: ['laugh'], smug: ['lids', 'smirk'], nervous: ['brows'], surprised: ['o'], talking: ['open'] };
  const off = { happy: [], laugh: ['eyes'], smug: ['smile'], nervous: [], surprised: ['smile'], talking: ['smile', 'smirk', 'o'] };
  for (const ex of Object.keys(show)) {
    let s = sized(novaFaceSvg(1024), 1024);
    const hidden = new Set([...HIDE.happy.filter((k) => !show[ex].includes(k)), ...off[ex]]);
    for (const k of hidden) s = s.replace(new RegExp(`class="nv-${k}"`, 'g'), `class="nv-${k}" display="none"`);
    await png(s, done(join(n, `nova-${ex}.png`)), 1024, 1024);
  }
  void d;
}

// ---------- 03 ranks ----------
{
  const d = dir('03-rank-emblems');
  for (const k of RANK_KEYS) await png(rankEmblemSvg(k, 1024), done(join(d, `${k}.png`)), 1024, 1024);
}

// ---------- 04 mode art ----------
{
  const d = dir('04-mode-art');
  for (const k of MODE_ART_KEYS) {
    const s = modeArtSvg(k, 1600), m = /height="([\d.]+)"/.exec(s);
    await png(s, done(join(d, `${k}.png`)), 1600, Math.round(+m[1]));
  }
}

// ---------- 05 icons ----------
const icon = (body, colour, px, stroke = 2) =>
  body.replace(/class="icon"\s*/, '').replace('viewBox="0 0 24 24"', 'viewBox="-2 -2 28 28"').replace('<svg ', `<svg width="${px}" height="${px}" `).replace('stroke="currentColor"', `stroke="${colour}"`).replace('stroke-width="2"', `stroke-width="${stroke}"`);
const lucideSvg = (name) => {
  const node = lucide[name.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase())];
  const body = node.map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`).join('');
  return `<svg class="icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
};
{
  const d = dir('05-icons/powers');
  for (const k of POWER_KEYS) {
    const c = POWERS[k].color;
    await png(icon(POWER_ICONS[k], c, 512), done(join(d, `${k}-colour.png`)), 512, 512);
    await png(icon(POWER_ICONS[k], '#ffffff', 512), done(join(d, `${k}-white.png`)), 512, 512);
    // the badge the game shows on a held power: icon on a tinted disc
    const disc = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 64 64"><defs><radialGradient id="g" cx="35%" cy="30%" r="75%"><stop offset="0" stop-color="${c}" stop-opacity=".45"/><stop offset="1" stop-color="#0b0e13" stop-opacity=".95"/></radialGradient></defs><circle cx="32" cy="32" r="30" fill="url(#g)" stroke="${c}" stroke-width="2"/><g transform="translate(16 16) scale(1.333)">${POWER_ICONS[k].replace(/^<svg[^>]*>/, '').replace('</svg>', '').replace(/<(path|circle|line|rect|polyline|polygon|ellipse)/g, `<$1 fill="none" stroke="${c}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"`)}</g></svg>`;
    await png(disc, done(join(d, `${k}-badge.png`)), 512, 512);
  }
  // every icon the interface uses (index.html data-icon + runtime icons), white and accent
  const ui = dir('05-icons/interface');
  const html = readFileSync('index.html', 'utf8');
  const names = [...new Set([...html.matchAll(/data-icon="([a-z0-9-]+)"/g)].map((m) => m[1]).concat(['volume-x', 'x']))].sort();
  for (const k of names) {
    if (!lucide[k.replace(/(^|-)([a-z0-9])/g, (_, __, c) => c.toUpperCase())]) { console.log('no icon', k); continue; }
    await png(icon(lucideSvg(k), '#e8edf4', 256), done(join(ui, `${k}-white.png`)), 256, 256);
    await png(icon(lucideSvg(k), '#3ad9ff', 256), done(join(ui, `${k}-cyan.png`)), 256, 256);
  }
}

// ---------- 06 colours ----------
{
  const d = dir('06-colours');
  const css = readFileSync('src/style.css', 'utf8');
  const v = (name) => (new RegExp(`--${name}:\\s*([^;]+);`).exec(css) || [])[1]?.trim();
  const UI = [['Background', v('bg')], ['Elevated', v('bg-elev')], ['Text', v('text')], ['Text dim', v('text-dim')], ['Text faint', v('text-faint')], ['Accent cyan', v('accent')], ['Danger', v('danger')], ['Board cell', '#161b23'], ['Grid line', '#2b3542'], ['Ink', '#0b0e13']];
  const PLAYERS = PLAYER_THEMES.map((t) => [t.name, t.css]);
  const POW = POWER_KEYS.map((k) => [POWERS[k].name, POWERS[k].color]);
  const CR = [...CREW, NOVA].map((m) => [m.name, m.hue]);
  const MODES = Object.entries(MODE_ACCENTS).map(([k, c]) => [GAME_MODES[k]?.name ?? k, c]);
  const groups = [['Interface', UI], ['Players (orb colours)', PLAYERS], ['Powers', POW], ['Crew', CR], ['Modes', MODES]];
  // a sheet to look at
  let y = 120, body = '';
  for (const [title, list] of groups) {
    body += `<text x="60" y="${y}" font-family="Segoe UI, Arial" font-size="34" font-weight="600" fill="#e8edf4">${title}</text>`; y += 30;
    list.forEach(([n, c], i) => { const x = 60 + (i % 6) * 300, yy = y + Math.floor(i / 6) * 200;
      body += `<rect x="${x}" y="${yy}" width="270" height="120" rx="16" fill="${c}" stroke="#ffffff22"/><text x="${x}" y="${yy + 152}" font-family="Segoe UI, Arial" font-size="24" fill="#e8edf4">${n}</text><text x="${x}" y="${yy + 180}" font-family="Consolas, monospace" font-size="22" fill="#7d8899">${c}</text>`; });
    y += Math.ceil(list.length / 6) * 200 + 60;
  }
  await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="1900" height="${y}"><rect width="100%" height="100%" fill="#07090c"/><text x="60" y="64" font-family="Segoe UI, Arial" font-size="44" font-weight="700" fill="#3ad9ff">FISSILE colours</text>${body}</svg>`)).png().toFile(done(join(d, 'palette.png')));
  writeFileSync(join(d, 'colours.txt'), groups.map(([t, l]) => `${t}\n${l.map(([n, c]) => `  ${n.padEnd(22)} ${c}`).join('\n')}`).join('\n\n') + '\n\nFonts: the interface uses the system UI font (Roboto on Android, Segoe UI on Windows, SF Pro on iOS); numbers and codes use the system monospace.\n');
  // Photoshop swatches (.aco, versions 1 + 2): Window > Swatches > Import Swatches
  const all = groups.flatMap(([t, l]) => l.map(([n, c]) => [`${n}`, c])).filter(([, c]) => /^#[0-9a-f]{6}$/i.test(c));
  const rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) * 257);
  const parts = [];
  const u16 = (n) => { const b = Buffer.alloc(2); b.writeUInt16BE(n); return b; };
  parts.push(u16(1), u16(all.length)); for (const [, c] of all) parts.push(u16(0), ...rgb(c).map(u16), u16(0));
  parts.push(u16(2), u16(all.length));
  for (const [n, c] of all) { parts.push(u16(0), ...rgb(c).map(u16), u16(0)); const nm = Buffer.from(n + '\0', 'utf16le').swap16(); parts.push(Buffer.from([0, 0]), u16(n.length + 1), nm); }
  writeFileSync(done(join(d, 'FISSILE-swatches.aco')), Buffer.concat(parts));
}
console.log('done', count, 'files ->', OUT);
