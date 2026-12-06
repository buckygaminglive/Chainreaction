// Project settings + shared modules. Edit the block below for each video.
// puppeteer-core and ffmpeg-static: `npm i puppeteer-core ffmpeg-static` in this folder, or point
// NODE_DEPS at an existing node_modules (the Bucky kits use bucky-fuel-marketing/video/node_modules).
const path = require('path');
const fs = require('fs');
const local = path.join(__dirname, '..', 'node_modules');
const DEPS = process.env.NODE_DEPS || (fs.existsSync(local) ? local
    : 'S:/Radiant World Enhanced/BUCKY-SCRIPTS-UI-UX-DEPARTMENT/bucky-fuel-marketing/video/node_modules');
module.exports = {
    puppeteer: require(path.join(DEPS, 'puppeteer-core')),
    ffmpeg: require(path.join(DEPS, 'ffmpeg-static')),
    CHROME: process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe',
    // ---- per video ----
    NAME: 'fissile-trailer-' + (process.env.ORI === 'P' ? 'vertical' : 'landscape'),                                        // output file names
    W: process.env.ORI === 'P' ? 1080 : 1920, H: process.env.ORI === 'P' ? 1920 : 1080, ORI: process.env.ORI === 'P' ? 'P' : 'L',                                        // 1920x1080 for landscape
    ASSETS: path.join(__dirname, '..', 'assets'),            // UI renders, logos (served at /assets/)
    BUILD: process.env.BUILD || path.join(__dirname, '..', 'build'),
    FPS: 60, BPM: 120, BEAT: .5, DUR: 60,             // 128 BPM: 64 beats = 30.0 s, 32 = 15.0 s
};
