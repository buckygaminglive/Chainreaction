// A quick contact sheet of a captured clip: node tools-sheet.js <L|P> <clip> [n]
const path = require('path'), fs = require('fs');
const { execFileSync } = require('child_process');
const { ffmpeg, BUILD } = require('./lib/deps');
const [ori, clip, n = 8] = process.argv.slice(2);
const dir = path.join(BUILD, 'clips', ori, clip), frames = fs.readdirSync(dir).filter(f => f.endsWith('.jpg')).length;
const step = Math.max(1, Math.floor(frames / n)), out = path.join(BUILD, 'sheets'); fs.mkdirSync(out, { recursive: true });
const w = ori === 'L' ? 480 : 270, h = ori === 'L' ? 270 : 480, cols = ori === 'L' ? 4 : 8;
execFileSync(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error', '-framerate', '60', '-i', path.join(dir, '%04d.jpg'), '-vf', `select='not(mod(n\,${step}))',scale=${w}:${h},drawtext=text='%{n}':x=8:y=8:fontsize=22:fontcolor=white:box=1:boxcolor=black@0.6,tile=${cols}x${Math.ceil(n / cols)}`, '-frames:v', '1', path.join(out, `${ori}-${clip}.jpg`)]);
console.log(path.join(out, `${ori}-${clip}.jpg`), frames, 'frames, every', step);
