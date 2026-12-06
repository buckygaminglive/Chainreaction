// Plays every setup on the real engine and reports what happens (no rendering).  node verify.mjs
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const SET = require('./setups.js');
const SRC = new URL('../../src/', import.meta.url).href;
const { GameEngine } = await import(SRC + 'game/GameEngine.ts');
const { PLAYER_THEMES } = await import(SRC + 'render/theme.ts');
export function make(name, turnNo) {
    const b = SET.build(name, PLAYER_THEMES);
    if (turnNo !== undefined) b.powers.turnNo = turnNo;
    const e = new GameEngine({ rows: b.rows, cols: b.cols, players: b.players, powers: { seed: b.powers.seed } });
    for (const [r, c, o, n] of b.cells) { const x = e.getCell(r, c); x.owner = o; x.orbs = n; }
    e.powers = b.powers; b.players.forEach(p => e.hasMoved.add(p.id)); e.currentPlayerIndex = 0;
    return e;
}
if ((process.argv[1] || '').endsWith('verify.mjs')) for (const name of Object.keys(SET.S)) {
    const s = SET.S[name], e = make(name); const out = [];
    for (const a of s.acts) {
        if (a[1] === 'tap' && a[4] !== undefined) e.currentPlayerIndex = a[4];
        const who = e.currentPlayer().id;
        const res = a[1] === 'tap' ? e.applyMove(a[2], a[3]) : a.length > 3 ? e.usePower(a[2], a[3], a[4]) : e.usePower(a[2]);
        const kinds = {}; for (const ev of res.events) kinds[ev.type] = (kinds[ev.type] || 0) + 1;
        out.push(`${a[1]} ${a[2]}${a[3] !== undefined && a[1] === 'power' ? ' ' + a[3] + ',' + a[4] : ''} by ${who}: events ${res.events.length} chain ${res.chain} ${JSON.stringify(kinds)}${res.events.filter(x => x.type === 'power').map(x => ' EARNED ' + x.power).join('')}${res.gameOver ? ' WIN ' + res.winner : ''} next=${e.currentPlayer().id}`);
    }
    console.log(name.padEnd(10), out.join(' | '));
}
