// The whole edit, shared by the composition, the score and the SFX render. 120 BPM: 1 beat = 0.5 s.
(function (root) {
    const DUR = 60;
    const VO = [ // id, start, who, text
        ['one_orb', .10, 'n'], ['one_tap', 2.55, 'n'], ['changes', 3.62, 'n'],
        ['overload', 7.05, 'n'], ['capture', 8.55, 'n'], ['setoff', 10.05, 'n'], ['and_take', 11.5, 'n'], ['board', 12.2, 'n'],
        ['fissile1', 14.24, 'n'], ['reactor', 14.98, 'n'],
        ['shade1', 17.55, 'shade', 'Watch… and learn.'], ['zorp1', 19.25, 'zorp', 'Ooh! Mine, mine, mine!'],
        ['astro1', 21.95, 'astro', 'Okay, nobody touch my big one. Nobody move!'], ['volt1', 25.2, 'volt', 'What… THIS one?'],
        ['astro2', 27.55, 'astro', 'NOOOOO! My whole board!'], ['zorp2a', 28.55, 'zorp', 'Haha! Bye bye, Astro!'],
        ['shade2', 31.5, 'shade', 'That was ONE tap?!'], ['volt2', 33.95, 'volt', 'Skill.'], ['zorp3', 34.65, 'zorp', 'REMATCH! REMATCH!'],
        ['modes', 36.62, 'n'], ['mercy', 38.55, 'n'],
        ['nova', 40.1, 'n'], ['talks', 41.0, 'n'], ['novaline', 42.05, 'nova', 'Did the whole board just change colour?'],
        ['ten', 44.25, 'n'], ['phone', 45.2, 'n'],
        ['online', 46.55, 'n'], ['ranked', 47.55, 'n'], ['rooms', 48.55, 'n'], ['tourn', 49.55, 'n'],
        ['oneboard', 51.25, 'n'], ['winner', 54.35, 'n'],
        ['fissile2', 55.78, 'n'], ['start', 56.75, 'n'], ['reaction', 57.5, 'n'], ['volt3', 58.75, 'volt', 'Your move!'],
    ];
    // full-bleed gameplay shots: clip, seconds into the clip at t0, t0, t1
    const SHOTS = [
        ['hook', 0, 0, 7], ['overload', .6, 7, 8.5], ['capture', 0, 8.5, 10], ['chain', 0, 10, 11.5], ['board', 0, 11.5, 14],
        ['friends', 0, 17, 36.5], ['m_classic', .3, 36.5, 37], ['m_blitz', .3, 37, 37.5], ['m_chaos', .3, 37.5, 38], ['m_power', .3, 38, 38.5],
        ['m_team', .3, 38.5, 39], ['m_tournament', .3, 39, 39.5], ['m_survival', .3, 39.5, 40], ['nova', 0, 40, 44],
        ['final', 0, 51, 55.5],
    ];
    const UI = [['ten', .1, 44, 46.5], ['ranked', .1, 46.5, 51], ['lobby', .25, 48.5, 51], ['champ', 1.9, 49.5, 51]];
    const TAPS = { shade: 18.4, zorp: 19.9, astro: 22.7, volt: 27.0 };
    const api = { DUR, VO, SHOTS, UI, TAPS };
    if (typeof module !== 'undefined') module.exports = api; else root.TL = api;
})(typeof window !== 'undefined' ? window : this);
