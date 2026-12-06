// The Chaos Powers trailer: the main kit's settings with its own build folder and length.
const path = require('path');
const base = require('../../lib/deps');
module.exports = {
    ...base,
    NAME: 'fissile-chaos-' + (process.env.ORI === 'P' ? 'vertical' : 'landscape'),
    BUILD: process.env.BUILD || path.join(__dirname, '..', 'build'),
    DUR: 37,
};
