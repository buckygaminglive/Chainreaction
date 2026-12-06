import fs from 'node:fs';
import { crewSvg } from '../src/art/crew.ts';
import { novaFaceSvg } from '../src/guide/novaFace.ts';
const out = {};
for (const key of ['volt', 'shade', 'zorp', 'astro']) {
  const s = crewSvg(key, 128);
  const clips = [...s.matchAll(/<clipPath id="([^"]+)">(.*?)<\/clipPath>/g)].map(m => m[0]);
  const i = s.indexOf('<g transform='); let body = s.slice(i, s.lastIndexOf('</g></g></svg>'));
  body = body.slice(0, body.lastIndexOf('</g>') < 0 ? undefined : undefined);
  const INK = '#0b0e13';
  const centers = [];
  body = body.replace(/<ellipse cx="([\d.]+)" cy="([\d.]+)" rx="([\d.]+)" ry="([\d.]+)" fill="#0b0e13"\/><circle cx="[\d.]+" cy="[\d.]+" r="1.8" fill="#ffffff"\/>/g, (m, x, y, rx) => { centers.push([+x, +y, +rx]); return `<g class="eye" data-x="${x}" data-y="${y}">${m}</g>`; });
  if (key === 'shade') {
    body = body.replace(/(<path d="M45 72Q53.*?<circle cx="72\.5"[^>]*\/>)/, '<g class="eye" data-x="64" data-y="71">$1</g>');
    centers.push([54, 71, 4.5], [74, 71, 4.5]);
  }
  const mouths = { volt: /<path d="M59 84Q64 88\.6 69 84"[^>]*\/>/, astro: /<path d="M59 84Q64 88\.6 69 84"[^>]*\/>/, zorp: /<path d="M56 87Q64 93 72 87"[^>]*\/>/, shade: /<path d="M59 90H69"[^>]*\/>/ };
  const my = { volt: 86, astro: 86, zorp: 90, shade: 90 }[key];
  if (!mouths[key].test(body)) throw new Error('no mouth ' + key);
  body = body.replace(mouths[key], m => `<g class="shut">${m}</g><g class="open" data-y="${my}"><ellipse cx="64" cy="${my}" rx="7" ry="8" fill="#3b1222"/><ellipse cx="64" cy="${my + 4}" rx="4.2" ry="3.2" fill="#ff6f8f"/></g>`);
  const ko = '<g class="ko" stroke="' + INK + '" stroke-width="3.2" stroke-linecap="round">' + centers.map(([x, y]) => `<path d="M${x - 5} ${y - 5}L${x + 5} ${y + 5}M${x + 5} ${y - 5}L${x - 5} ${y + 5}"/>`).join('') + '</g>';
  const tears = '<g class="tears"><path d="M46 80Q42 88 46 92Q50 88 46 80Z" fill="#8fe6ff"/><path d="M82 80Q78 88 82 92Q86 88 82 80Z" fill="#8fe6ff"/></g>';
  out[key] = `<svg viewBox="4 4 120 112" overflow="visible" xmlns="http://www.w3.org/2000/svg"><defs>${clips.slice(1).join('')}</defs><ellipse class="shadow" cx="64" cy="112" rx="30" ry="5" fill="#000" opacity=".5"/><g class="root">${body}${ko}${tears}</g></g></svg>`;
}
out.nova = novaFaceSvg(128);
fs.writeFileSync('comp/crew.json', JSON.stringify(out));
console.log(Object.entries(out).map(([k, v]) => k + v.length + ' ' + (v.match(/<g/g).length - v.match(/<\/g>/g).length)).join(' '));
