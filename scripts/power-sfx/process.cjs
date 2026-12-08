// Turns the Higgsfield (Mirelo) power takes in raw/ into the clips the game ships:
// trimmed, faded, kept soft (powers should be felt, not blare), mono.
//   node scripts/power-sfx/process.cjs  ->  public/audio/powers/<power>.mp3
const { execFileSync } = require('child_process');
const fs = require('fs');
const path = require('path');
const FF = require(path.join(__dirname, '../../trailer/lib/deps.js')).ffmpeg;
const RAW = path.join(__dirname, 'raw'), OUT = path.join(__dirname, '../../public/audio/powers'), SR = 44100;
fs.mkdirSync(OUT, { recursive: true });
const load = (f) => { const b = execFileSync(FF, ['-v', 'error', '-i', path.join(RAW, f), '-ac', '1', '-ar', String(SR), '-f', 'f32le', '-'], { maxBuffer: 1 << 28 }); return Float32Array.from(new Float32Array(b.buffer, b.byteOffset, b.length / 4)); };
const seg = (x, a, b) => x.slice(Math.round(a * SR), Math.round(b * SR));
const fade = (x, fi, fo) => { const ni = Math.round(fi * SR), no = Math.round(fo * SR); for (let i = 0; i < ni; i++) x[i] *= i / ni; for (let i = 0; i < no; i++) x[x.length - 1 - i] *= Math.pow(i / no, 1.6); return x; };
// RMS-match the loudest 300 ms to a target dBFS, peaks kept under -3 dBFS.
const level = (x, target) => { const W = Math.round(0.3 * SR); let best = 0; for (let i = 0; i + W <= x.length; i += W / 4) { let s = 0; for (let j = i; j < i + W; j++) s += x[j] * x[j]; best = Math.max(best, s / W); }
  let g = Math.pow(10, target / 20) / Math.sqrt(best || 1e-9); let pk = 0; for (const v of x) pk = Math.max(pk, Math.abs(v) * g); if (pk > 0.7) g *= 0.7 / pk; for (let i = 0; i < x.length; i++) x[i] *= g; return x; };
const write = (name, x) => { const tmp = path.join(OUT, name + '.f32'); fs.writeFileSync(tmp, Buffer.from(x.buffer));
  execFileSync(FF, ['-y', '-v', 'error', '-f', 'f32le', '-ar', String(SR), '-ac', '1', '-i', tmp, '-ar', '44100', '-c:a', 'libmp3lame', '-b:a', '80k', path.join(OUT, name + '.mp3')]); fs.unlinkSync(tmp);
  console.log(name, (x.length / SR).toFixed(2) + 's', fs.statSync(path.join(OUT, name + '.mp3')).size + ' B'); };

//          take            from  to    in     out   dBFS
const CUTS = {
  bomb:      ['bomb.mp3',      0,    0.6,  0.002, 0.3,  -16],
  surge:     ['surge.mp3',     0.05, 0.7,  0.005, 0.25, -18],
  steal:     ['steal.mp3',     0.05, 1.1,  0.01,  0.4,  -20],
  freeze:    ['freeze2.mp3',   0.45, 1.7,  0.003, 0.5,  -18],
  shield:    ['shield.mp3',    0,    1.0,  0.01,  0.4,  -19],
  timewarp:  ['timewarp.mp3',  0,    1.2,  0.02,  0.3,  -20],
  blackhole: ['blackhole.mp3', 0,    1.4,  0.02,  0.5,  -19],
};
for (const [name, [take, a, b, fi, fo, db]] of Object.entries(CUTS)) write(name, level(fade(seg(load(take), a, b), fi, fo), db));
