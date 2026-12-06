// Board setups for the Chaos Powers trailer: a plain Chaos lattice (no special cells), powers on.
// Every clip is a real position played by the game's own engine and renderer; only the camera is ours.
//   cells: [row, col, player, orbs] on top of a scattered mid-game background
//   acts:  [ms, 'tap', row, col, seat?] | [ms, 'power', key, row?, col?]
//   cam:   [ms, zoom, row, col] (row null = board centre)
(function (root) {
    const ROWS = 9, COLS = 6;
    const crit = (r, c) => { const e = (r === 0 || r === ROWS - 1) + (c === 0 || c === COLS - 1); return 4 - e; };
    const rng = s => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
    /** A mid-game spread that cannot set anything off by itself: every cell at least two short. */
    function scatter(seed, players, density = .62) {
        const R = rng(seed), out = [];
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
            if (R() > density) continue;
            const room = crit(r, c) - 2; if (room < 1) continue;
            out.push([r, c, Math.floor(R() * players), 1 + Math.floor(R() * room)]);
        }
        return out;
    }
    function full(seed) {   // the finale: a packed board, every cell one orb short
        const R = rng(seed), out = [];
        for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) out.push([r, c, R() < .42 ? 0 : 1, crit(r, c) - 1]);
        return out;
    }
    const S = {
        hook: { themes: [0, 1, 2, 3], bg: [11, .7], held: { 0: ['blackhole'] }, dur: 3000,
            cells: [[3, 1, 1, 2], [3, 2, 2, 3], [3, 3, 0, 2], [4, 1, 3, 3], [4, 2, 1, 2], [4, 3, 2, 3], [5, 1, 0, 2], [5, 2, 3, 3], [5, 3, 1, 2], [2, 2, 0, 1], [6, 2, 2, 1]],
            acts: [[700, 'power', 'blackhole', 4, 2]],
            cam: [[0, 3.3, 4, 2], [690, 3.8, 4, 2], [1700, 3.2, 4, 2], [3000, 1.8, 4, 2]] },
        earn: { themes: [0, 1], bg: [23, .55], dur: 3400, turnNo: 20,
            cells: [[4, 0, 0, 2], [4, 1, 0, 3], [4, 2, 1, 3], [4, 3, 0, 3], [4, 4, 1, 3], [4, 5, 0, 2]],
            acts: [[300, 'tap', 4, 0, 0]],
            cam: [[0, 2.7, 4, 0], [300, 2.7, 4, 0], [2300, 1.55, 4, 3], [3400, 1.3, null, null]] },
        bomb: { themes: [0, 1], bg: [31, .55], held: { 0: ['bomb'] }, dur: 2600,
            cells: [[5, 2, 0, 1], [5, 1, 0, 3], [5, 3, 0, 3], [6, 2, 0, 3], [4, 2, 0, 3], [4, 1, 1, 2], [4, 3, 1, 2], [6, 1, 1, 2], [6, 3, 1, 1], [5, 0, 1, 2], [5, 4, 1, 2]],
            acts: [[300, 'power', 'bomb', 5, 2]],
            cam: [[0, 3.1, 5, 2], [300, 3.1, 5, 2], [900, 2.7, 5, 2], [2600, 1.75, 5, 2]] },
        surge: { themes: [0, 1], bg: [37, .5], held: { 0: ['surge'] }, dur: 2400,
            cells: [[2, 2, 0, 3], [2, 4, 0, 3], [3, 3, 0, 3], [4, 2, 0, 3], [4, 4, 0, 3], [2, 3, 1, 2], [3, 2, 1, 2], [3, 4, 1, 2], [4, 3, 1, 2]],
            acts: [[300, 'power', 'surge', 3, 3]],
            cam: [[0, 3.0, 3, 3], [300, 3.0, 3, 3], [2400, 2.0, 3, 3]] },
        steal: { themes: [0, 1], bg: [41, .6], held: { 0: ['steal'] }, dur: 1800,
            cells: [[4, 3, 1, 2], [4, 2, 0, 2], [3, 3, 0, 1], [5, 3, 1, 1]],
            acts: [[300, 'power', 'steal', 4, 3]],
            cam: [[0, 3.6, 4, 3], [1800, 4.3, 4, 3]] },
        blackhole: { themes: [0, 1, 2], bg: [43, .7], held: { 0: ['blackhole'] }, dur: 2000,
            cells: [[4, 2, 1, 2], [4, 3, 2, 3], [4, 4, 0, 2], [5, 2, 2, 3], [5, 3, 1, 3], [5, 4, 2, 1], [6, 2, 0, 2], [6, 3, 1, 2], [6, 4, 2, 2]],
            acts: [[250, 'power', 'blackhole', 5, 3]],
            cam: [[0, 4.2, 5, 3], [2000, 3.3, 5, 3]] },
        freeze: { themes: [0, 1], bg: [47, .6], held: { 0: ['freeze'] }, dur: 1800,
            cells: [[4, 2, 1, 3], [4, 3, 0, 2], [3, 2, 1, 1]],
            acts: [[300, 'power', 'freeze', 4, 2]],
            cam: [[0, 3.8, 4, 2], [1800, 4.4, 4, 2]] },
        shield: { themes: [0, 1], bg: [53, .5], held: { 0: ['shield'] }, dur: 2600,
            cells: [[4, 3, 0, 2], [4, 4, 1, 3], [3, 4, 1, 1], [5, 4, 0, 1], [3, 3, 0, 1]],
            acts: [[250, 'power', 'shield', 4, 3], [1150, 'tap', 4, 4, 1]],
            cam: [[0, 3.4, 4, 3], [1100, 3.0, 4, 3], [2600, 2.8, 4, 3]] },
        timewarp: { themes: [0, 2], bg: [59, .55], held: { 0: ['timewarp'] }, dur: 3300,
            cells: [[3, 2, 0, 1], [6, 3, 0, 1]],
            acts: [[300, 'power', 'timewarp'], [1500, 'tap', 3, 2]],
            cam: [[0, 1.3, null, null], [3300, 1.12, null, null]] },
        finale: { themes: [1, 3], full: 71, held: { 0: ['bomb'] }, dur: 9000, afterglow: true,
            cells: [[4, 2, 0, 1]],
            acts: [[3100, 'power', 'bomb', 4, 2]],
            cam: [[0, 2.9, 4, 2], [3050, 3.7, 4, 2], [4500, 1.0, null, null], [9000, 1.06, null, null]] },
    };
    /** Players, cells and powers for one setup, ready for the engine. */
    function build(name, themes) {
        const s = S[name], n = s.themes.length;
        const map = new Map();
        const base = s.full ? full(s.full) : scatter(s.bg[0], n, s.bg[1]);
        for (const x of base) map.set(x[0] * COLS + x[1], x);
        for (const x of s.cells) map.set(x[0] * COLS + x[1], x);
        const players = s.themes.map((ti, i) => ({ id: i, name: 'P' + (i + 1), color: themes[ti].base, colorLight: themes[ti].light, isAlive: true }));
        const held = Object.entries(s.held || {}).map(([id, p]) => [+id, p]);
        return { rows: ROWS, cols: COLS, players, cells: [...map.values()], powers: { seed: 20261205, turnNo: s.turnNo || 0, held, effects: [], skips: [] } };
    }
    const api = { ROWS, COLS, S, build, crit };
    if (typeof module !== 'undefined') module.exports = api; else root.SETUPS = api;
})(typeof window !== 'undefined' ? window : this);
