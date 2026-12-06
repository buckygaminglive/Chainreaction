// Writes the game's own power icons and specs (src/ui/icons.ts, src/game/powers.ts) for the composition.
import { writeFileSync } from 'node:fs';
const SRC = new URL('../../src/', import.meta.url).href;
const { POWER_ICONS } = await import(SRC + 'ui/icons.ts');
const { POWERS } = await import(SRC + 'game/powers.ts');
writeFileSync(new URL('./comp/powers.json', import.meta.url), JSON.stringify({ icons: POWER_ICONS, specs: POWERS }, null, 1));
console.log(Object.keys(POWER_ICONS).join(' '));
