// The Chaos Powers edit, shared by the composition, the score and the SFX render. 120 BPM: 1 beat = 0.5 s.
(function (root) {
    const DUR = 37;
    const VO = [ // id, start, who, text (bubble)
        ['powers', .08, 'n'], ['chain5', 2.55, 'n'], ['earn', 4.3, 'n'],
        ['bomb', 5.6, 'n'], ['surge', 7.1, 'n'], ['steal', 8.6, 'n'], ['blackhole', 10.1, 'n'], ['freeze', 11.6, 'n'], ['shield', 13.1, 'n'], ['timewarp', 15.1, 'n'],
        ['zorp1', 16.1, 'zorp', 'Hey! Where did my turn go?!'],
        ['hold2', 18.05, 'n'], ['costs', 19.4, 'n'], ['moment', 21.55, 'n'],
        ['shade1', 22.6, 'shade', 'Watch… and learn.'],
        ['astro2', 27.1, 'astro', 'NOOOOO! My whole board!'],
        ['play', 30.9, 'n'], ['fissile', 33.62, 'n'], ['chaosmode', 34.3, 'n'], ['volt3', 35.55, 'volt', 'Your move!'],
    ];
    // gameplay shots: clip, seconds into the clip at t0, t0, t1
    const SHOTS = [
        ['hook', .35, 0, 2.5], ['earn', 0, 2.5, 5.5],
        ['bomb', .1, 5.5, 7], ['surge', .1, 7, 8.5], ['steal', .1, 8.5, 10], ['blackhole', .05, 10, 11.5], ['freeze', .1, 11.5, 13], ['shield', .05, 13, 15], ['timewarp', .1, 15, 18],
        ['finale', 0, 21.5, 30.9],
    ];
    // the seven powers, in the order they are named: key, slot start, slot end
    const MONTAGE = [['bomb', 5.5, 7], ['surge', 7, 8.5], ['steal', 8.5, 10], ['blackhole', 10, 11.5], ['freeze', 11.5, 13], ['shield', 13, 15], ['timewarp', 15, 16.5]];
    const UI = [['bar', 0, 18, 21.5]];
    const WORDS = { five: 3.46, power: 4.68, costs: 20.12, turn: 20.68, friends: 31.24, computer: 31.91, online: 32.73, mode: 34.69 };
    const api = { DUR, VO, SHOTS, MONTAGE, UI, WORDS };
    if (typeof module !== 'undefined') module.exports = api; else root.TL = api;
})(typeof window !== 'undefined' ? window : this);
