/**
 * Lucide icons for markup built at runtime. Static markup in index.html gets
 * its icons inlined at build time (see vite.config.mjs); this covers the few
 * places script swaps an icon — the sound toggle. Only the icons imported
 * here are bundled.
 */
import { Pencil, Volume2, VolumeX, X, type IconNode } from 'lucide';

function svg(node: IconNode): string {
  const body = node
    .map(([tag, attrs]) => `<${tag} ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`)
    .join('');
  return (
    '<svg class="icon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" ' +
    `stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${body}</svg>`
  );
}

export const ICON_SOUND_ON = svg(Volume2);
export const ICON_SOUND_OFF = svg(VolumeX);

/**
 * One icon per power, keyed like POWERS. Drawn for the game rather than taken
 * from the line set: solid shapes in the power's colour (currentColor) with
 * white highlights, so a card reads as a charged object you are holding.
 */
function picon(body: string): string {
  return `<svg class="icon picon" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`;
}
const HI = 'fill="#fff" fill-opacity=".6"';
const HL = 'stroke="#fff" stroke-opacity=".7" stroke-linecap="round" fill="none"';
export const POWER_ICONS: Record<string, string> = {
  bomb: picon(
    `<circle cx="10.5" cy="14" r="7.6" fill="currentColor"/>` +
      `<path d="M13.6 7.6l2.4-2.4 2.9 2.9-2.4 2.4z" fill="currentColor"/>` +
      `<path d="M17.6 5.4c.9-1.7 2.5-2.3 3.7-1.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" fill="none"/>` +
      `<path d="M21.5.6l.6 1.6 1.6.6-1.6.6-.6 1.6-.6-1.6-1.6-.6 1.6-.6z" fill="#fff"/>` +
      `<path d="M6.2 12.4a5 5 0 0 1 3.6-3.4" ${HL} stroke-width="1.8"/>`
  ),
  surge: picon(
    `<path d="M13.8 1.2L3.6 13.6h6.8L8.8 22.8 20.4 9.4h-7.1z" fill="currentColor"/>` +
      `<path d="M12.3 4.6 7.2 11.4" ${HL} stroke-width="1.6"/>`
  ),
  steal: picon(
    `<path d="M4.5 3h5v8.6a2.5 2.5 0 0 0 5 0V3h5v8.6a7.5 7.5 0 0 1-15 0z" fill="currentColor"/>` +
      `<path d="M4.5 3h5v3.2h-5zM14.5 3h5v3.2h-5z" fill="#fff" fill-opacity=".9"/>` +
      `<path d="M6.8 12.6a5.3 5.3 0 0 0 2.6 4" ${HL} stroke-width="1.5"/>`
  ),
  blackhole: picon(
    `<ellipse cx="12" cy="12" rx="11" ry="4.4" transform="rotate(-18 12 12)" fill="none" stroke="currentColor" stroke-width="2.2"/>` +
      `<circle cx="12" cy="12" r="5.6" fill="#05060a" stroke="currentColor" stroke-width="2.2"/>` +
      `<circle cx="12" cy="12" r="4.1" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width=".9"/>` +
      `<path d="M5.4 16.1c4 .9 9.3-.7 13.6-3.6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" fill="none"/>`
  ),
  freeze: picon(
    `<g stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" fill="none">` +
      [0, 60, 120]
        .map((d) => `<g transform="rotate(${d} 12 12)"><path d="M12 1.4v21.2"/><path d="M8.9 4.1 12 6.9l3.1-2.8M8.9 19.9 12 17.1l3.1 2.8"/></g>`)
        .join('') +
      `</g><path d="M12 9l2.6 1.5v3L12 15l-2.6-1.5v-3z" fill="#fff"/>`
  ),
  shield: picon(
    `<path d="M12 1.2l9.2 3.6v6.6c0 5.8-3.9 9.9-9.2 11.4-5.3-1.5-9.2-5.6-9.2-11.4V4.8z" fill="currentColor"/>` +
      `<path d="M12 4v16.3c-3.9-1.3-6.5-4.5-6.5-8.8V6.6z" ${HI}/>` +
      `<path d="M12 4l6.5 2.6v4.9" stroke="#fff" stroke-opacity=".35" stroke-width="1.2" stroke-linecap="round" fill="none"/>`
  ),
  timewarp: picon(
    `<rect x="4.4" y="1" width="15.2" height="2.4" rx="1.1" fill="currentColor"/>` +
      `<rect x="4.4" y="20.6" width="15.2" height="2.4" rx="1.1" fill="currentColor"/>` +
      `<path d="M6.3 3.2h11.4v1.6c0 3-2.3 5-4.2 7.2 1.9 2.2 4.2 4.2 4.2 7.2v1.6H6.3v-1.6c0-3 2.3-5 4.2-7.2-1.9-2.2-4.2-4.2-4.2-7.2z" fill="currentColor"/>` +
      `<path d="M8.8 19.4c0-1.7 1.6-2.9 3.2-4 1.6 1.1 3.2 2.3 3.2 4z" fill="#fff" fill-opacity=".8"/>` +
      `<path d="M9.4 6.4h5.2c-.6 1.3-1.6 2.3-2.6 3.3-1-1-2-2-2.6-3.3z" ${HI}/>`
  ),
};
export const ICON_CLOSE = svg(X);
export const ICON_EDIT = svg(Pencil);
