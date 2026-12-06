// The edit, decided by the voice: places every take on the 128 BPM grid and writes BUILD/story.json,
// which comp/comp.js (scenes, captions) and audio/score.js (voice track, ducking, hits) both read.
//   node audio/plan.js
// Rules: the hook line starts on frame 4 (no silent intro: the first second decides retention).
// Every later line opens a scene, and every scene starts on the grid (an eighth note, 0.234 s;
// whole beats wasted up to half a second per cut); the voice comes in 40 ms after the cut.
// Gaps: at least 0.08 s between lines, 0.30 s before the turn (l04), 0.22 s before the
// sign-off (l11) in the Bucky Reserve short. Word times come from audio/align.ps1, divided by the tempo.
const fs = require('fs');
const path = require('path');
const { BUILD, BEAT, DUR } = require('../lib/deps');

const V = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'voice.json'), 'utf8'));
const takes = JSON.parse(fs.readFileSync(path.join(BUILD, 'voice', 'takes.json'), 'utf8'));
const align = JSON.parse(fs.readFileSync(path.join(BUILD, 'voice', 'align.json'), 'utf8').replace(/^﻿/, ''));
const tempo = V.settings.tempo || 1;

// Per-line gap before it (s) and caption colours per word come from voice.json:
//   "gaps": { "l04": 0.30 }, "tones": { "money": "gold", "dies": "red", "fixed": "green" }
const GAP = V.gaps || {};
const GRID = BEAT / 2;
const LEAD = .04;
// Caption colour per word: gold = money, red = damage, green = the fix
const TONE = V.tones || {};
const syllables = w => Math.max(1, (w.toLowerCase().replace(/e$/, '').match(/[aeiouy]+/g) || []).length);

let t = .066;                                   // frame 4
const lines = [];
V.lines.forEach((l, i) => {
    const dur = takes[l.id].dur;
    let start = t, scene = t;
    if (i > 0) {
        const earliest = t + (GAP[l.id] ?? .08);
        scene = Math.ceil((earliest - LEAD) / GRID - 1e-6) * GRID;
        start = scene + LEAD;
    } else scene = 0;
    // word times
    const A = align[l.id];
    const words = A.words.map(w => ({ w, t: null, e: null }));
    if (A.tokens && A.tokens.length) {
        for (const tk of A.tokens) {
            const wd = words[tk.word];
            const a = start + tk.t / tempo, b = start + (tk.t + tk.d) / tempo;
            wd.t = wd.t === null ? a : Math.min(wd.t, a);
            wd.e = wd.e === null ? b : Math.max(wd.e, b);
        }
    } else {                                     // fallback: spread by syllables
        const total = words.reduce((s, w) => s + syllables(w.w), 0);
        let acc = 0;
        for (const w of words) { w.t = start + dur * acc / total; acc += syllables(w.w); w.e = start + dur * acc / total; }
    }
    // the visible text keeps the script's punctuation; split it the same way align.ps1 did
    const shown = l.text.split(/\s+/);
    words.forEach((w, k) => { w.show = shown[k] || w.w; w.tone = TONE[w.w.toLowerCase()] || null; w.t = +w.t.toFixed(3); w.e = +w.e.toFixed(3); });
    lines.push({ id: l.id, text: l.text, chip: l.chip || null, chipN: l.chipN || null, scene: +scene.toFixed(4), beat: +(scene / BEAT).toFixed(2), start: +start.toFixed(3), end: +(start + dur).toFixed(3), dur, words });
    t = start + dur;
});

// Caption groups: up to 3 words / 15 characters, broken after punctuation
const groups = [];
for (const L of lines) {
    let g = null;
    L.words.forEach((w, k) => {
        if (!g) { g = { line: L.id, words: [] }; groups.push(g); }
        g.words.push(w);
        const chars = g.words.map(x => x.show).join(' ').length;
        const next = L.words[k + 1];
        if (/[,.?!]$/.test(w.show) || g.words.length >= 3 || (next && chars + next.show.length + 1 > 15)) g = null;
    });
}
// A lone short word ("it,") flashes by too fast to read: join it to the group before (same line)
for (let i = groups.length - 1; i > 0; i--) {
    const g = groups[i], p = groups[i - 1];
    const chars = [...p.words, ...g.words].map(x => x.show).join(' ').length;
    if (g.words.length === 1 && g.words[0].show.replace(/\W/g, '').length <= 3 && p.line === g.line && chars <= 18) {
        p.words.push(...g.words); groups.splice(i, 1);
    }
}
groups.forEach((g, i) => {
    g.t = +(g.words[0].t - .06).toFixed(3);
    const next = groups[i + 1];
    const sameLine = next && next.line === g.line;
    g.e = +(sameLine ? next.words[0].t - .06 : g.words[g.words.length - 1].e + .25).toFixed(3);
    if (next && g.e > next.words[0].t - .06) g.e = +(next.words[0].t - .06).toFixed(3);
});

const end = lines[lines.length - 1].end;
const story = { tempo, beat: BEAT, dur: DUR, voiceEnd: +end.toFixed(3), lines, groups };
fs.writeFileSync(path.join(BUILD, 'story.json'), JSON.stringify(story, null, 1));
for (const L of lines) console.log(L.id, 'scene', L.scene.toFixed(2).padStart(6), '(beat', String(L.beat).padStart(5) + ')', 'voice', L.start.toFixed(2), '-', L.end.toFixed(2), ' ', L.text);
console.log('voice ends at', end.toFixed(2), 's of', DUR, '·', groups.length, 'caption groups');
if (end > DUR - .2) { console.error('TOO LONG: the voice must end by', (DUR - .2).toFixed(2), 's'); process.exit(1); }
