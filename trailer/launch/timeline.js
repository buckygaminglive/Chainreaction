// The FISSILE 3.0 launch edit, shared by the composition, the score and the SFX render. 120 BPM: 1 beat = 0.5 s.
// Footage roots: C = this folder's captures (the match intro and the victory film), M = the main trailer's
// gameplay, X = the Chaos Powers trailer's gameplay.
(function (root) {
    const DUR = 57;
    const VO = [ // id, start, who, text (bubble)
        ['drop', .08, 'n'], ['reactor', 2.45, 'n'],
        ['overload', 4.5, 'n'], ['burst', 5.75, 'n'], ['board', 8.75, 'n'],
        ['astro1', 11.4, 'astro', 'Okay, nobody touch my big one. Nobody move!'], ['volt1', 14.65, 'volt', 'What… THIS one?'],
        ['astro2', 17.0, 'astro', 'NOOOOO! My whole board!'],
        ['earn', 21.05, 'n'], ['bomb', 23.6, 'n'], ['freeze', 25.1, 'n'], ['steal', 26.6, 'n'], ['blackhole', 28.1, 'n'],
        ['modes', 29.58, 'n'], ['ten', 32.2, 'n'],
        ['nova', 34.8, 'n'], ['talks', 36.05, 'n'], ['novaline', 37.1, 'nova', 'Did the whole board just change colour?'],
        ['online', 39.35, 'n'],
        ['win', 41.6, 'n'], ['bang', 45.55, 'n'],
        ['fissile', 53.08, 'n'], ['start', 53.8, 'n'], ['volt3', 55.6, 'volt', 'Your move!'],
    ];
    // full-bleed footage: root, clip, seconds into the clip at t0 (null: lined up on the winner's cue), t0, t1
    const SHOTS = [
        ['C', 'intro', .45, 0, 4.25],
        ['M', 'overload', .6, 4.25, 5.75], ['M', 'capture', 0, 5.75, 7.25], ['M', 'chain', 0, 7.25, 8.75], ['M', 'board', 0, 8.75, 11],
        ['M', 'friends', 4.55, 11, 21],
        ['X', 'earn', 0, 21, 23.5],
        ['X', 'bomb', .1, 23.5, 25], ['X', 'freeze', .1, 25, 26.5], ['X', 'steal', .1, 26.5, 28], ['X', 'blackhole', .05, 28, 29.5],
        ['M', 'm_classic', .3, 29.5, 29.875], ['M', 'm_blitz', .3, 29.875, 30.25], ['M', 'm_chaos', .3, 30.25, 30.625], ['M', 'm_power', .3, 30.625, 31],
        ['M', 'm_team', .3, 31, 31.375], ['M', 'm_tournament', .3, 31.375, 31.75], ['M', 'm_survival', .3, 31.75, 32.125],
        ['M', 'nova', 0, 34.75, 39.25],
        ['C', 'victory', 2.0, 41.5, 44.9], ['C', 'victory', 5.6, 44.9, 48.9], ['C', 'victory', null, 48.9, 53],
    ];
    const WINNER_LEAD = .6;       // the last victory shot starts this long before the winner lands (the 'shock' cue)
    const MONTAGE = [['bomb', 23.5, 25], ['freeze', 25, 26.5], ['steal', 26.5, 28], ['blackhole', 28, 29.5]];
    const UI = [['ten', .1, 32.125, 34.75], ['ranked', .1, 39.25, 41.5]];
    const TAPS = { astro: 12.15, volt: 16.45 };   // in the friends shot (sec 5.7 and 10.0 of the clip)
    const WORDS = { drop: 1.33, reactor: 3.14, bursts: 6.06, tap: 9.07, board: 10.18, five: 21.41, power: 22.42, ten: 32.49, phone: 33.81, nova: 35.37, ranks: 40.81, bang: 46.23, chain: 54.28, reaction: 54.59 };   // from audio/align.ps1
    const api = { DUR, VO, SHOTS, WINNER_LEAD, MONTAGE, UI, TAPS, WORDS };
    if (typeof module !== 'undefined') module.exports = api; else root.TL = api;
})(typeof window !== 'undefined' ? window : this);
