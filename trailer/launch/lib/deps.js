// The FISSILE 3.0 launch video: the main kit's settings with its own build folder and length.
const path = require('path');
const base = require('../../lib/deps');
module.exports = {
    ...base,
    NAME: 'fissile-launch-' + (process.env.ORI === 'P' ? 'vertical' : 'landscape'),
    BUILD: process.env.BUILD || path.join(__dirname, '..', 'build'),
    MAIN: path.join(__dirname, '..', '..', 'build'),          // the main trailer's clips and voices
    CHAOS: path.join(__dirname, '..', '..', 'chaos', 'build'), // the Chaos Powers trailer's
    DUR: require('../timeline').DUR,
};
