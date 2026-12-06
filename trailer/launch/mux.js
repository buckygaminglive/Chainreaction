// Loudness (-14 LUFS, -1 dBTP), then both formats in 2K and 1080p, a no-voice cut, covers.
//   node mux.js  -> ../out/launch/
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const { ffmpeg, BUILD } = require('./lib/deps');
const OUT = path.join(__dirname, '..', 'out', 'launch'); fs.mkdirSync(OUT, { recursive: true });
const A = path.join(BUILD, 'audio'), run = a => execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...a]);
function norm(i, o) {
    // static gain to -14 LUFS, then a 4x-oversampled brickwall limiter for the true peak (no dynamic loudnorm pumping)
    const j = t => JSON.parse(t.slice(t.lastIndexOf('{'), t.lastIndexOf('}') + 1));
    const meas = f => j(spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-i', f, '-af', 'loudnorm=I=-14:TP=-1:print_format=json', '-f', 'null', '-']).stderr.toString());
    let g = -14 - +meas(i).input_i, r;
    for (let k = 0; k < 3; k++) {
        run(['-i', i, '-af', `volume=${g.toFixed(2)}dB,aresample=192000,alimiter=limit=0.83:attack=1:release=60:level=disabled,aresample=48000`, '-c:a', 'pcm_s24le', o]);
        r = meas(o); if (Math.abs(+r.input_i + 14) < .1) break; g += -14 - +r.input_i;
    }
    console.log(path.basename(o), r.input_i, 'LUFS', r.input_tp, 'dBTP');
}
norm(path.join(A, 'mix.wav'), path.join(A, 'mix-n.wav')); norm(path.join(A, 'novoice.wav'), path.join(A, 'nov-n.wav'));
const enc = ['-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-movflags', '+faststart'];
const x264 = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-profile:v', 'high'];
const only = process.argv[2];
for (const [k, tag, size] of [['L', '16x9', '1920:1080'], ['P', '9x16', '1080:1920']]) {
    if (only && only !== k) continue;
    const src = path.join(BUILD, k + '-2k-silent.mp4'), name = `FISSILE-3.0-launch-${tag}`;
    run(['-i', src, '-i', path.join(A, 'mix-n.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...enc, '-shortest', path.join(OUT, name + '-2K.mp4')]);
    run(['-i', src, '-i', path.join(A, 'mix-n.wav'), '-map', '0:v', '-map', '1:a', '-vf', `scale=${size}:flags=lanczos`, ...x264, ...enc, '-shortest', path.join(OUT, name + '-1080p.mp4')]);
    run(['-i', src, '-i', path.join(A, 'nov-n.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...enc, '-shortest', path.join(OUT, name + '-2K-no-voice.mp4')]);
    run(['-ss', '51.6', '-i', src, '-frames:v', '1', path.join(OUT, name + '-cover.png')]);
}
fs.copyFileSync(path.join(A, 'mix-n.wav'), path.join(OUT, 'FISSILE-3.0-launch-soundtrack.wav'));
console.log('done ->', OUT);
