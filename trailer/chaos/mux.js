// Loudness (-14 LUFS, -1 dBTP), then both formats in 2K and 1080p, a no-voice cut, an 11 s ad, covers.
//   node mux.js  -> ../out/chaos/
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const { ffmpeg, BUILD } = require('./lib/deps');
const OUT = path.join(__dirname, '..', 'out', 'chaos'); fs.mkdirSync(OUT, { recursive: true });
const A = path.join(BUILD, 'audio'), run = a => execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...a]);
function norm(i, o) {
    const j = t => JSON.parse(t.slice(t.lastIndexOf('{'), t.lastIndexOf('}') + 1));
    const m = j(spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-i', i, '-af', 'loudnorm=I=-14:TP=-1:LRA=11:print_format=json', '-f', 'null', '-']).stderr.toString());
    const r = j(spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-y', '-i', i, '-af', `loudnorm=I=-14:TP=-1:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true:print_format=json`, '-ar', '48000', '-c:a', 'pcm_s24le', o]).stderr.toString());
    console.log(path.basename(o), r.output_i, 'LUFS', r.output_tp, 'dBTP', r.normalization_type);
}
norm(path.join(A, 'mix.wav'), path.join(A, 'mix-n.wav')); norm(path.join(A, 'novoice.wav'), path.join(A, 'nov-n.wav'));
const enc = ['-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-movflags', '+faststart'];
const x264 = ['-c:v', 'libx264', '-preset', 'slow', '-crf', '18', '-pix_fmt', 'yuv420p', '-profile:v', 'high'];
for (const [k, tag, size] of [['L', '16x9', '1920:1080'], ['P', '9x16', '1080:1920']]) {
    const src = path.join(BUILD, k + '-2k-silent.mp4'), name = `FISSILE-chaos-powers-${tag}`;
    run(['-i', src, '-i', path.join(A, 'mix-n.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...enc, '-shortest', path.join(OUT, name + '-2K.mp4')]);
    run(['-i', src, '-i', path.join(A, 'mix-n.wav'), '-map', '0:v', '-map', '1:a', '-vf', `scale=${size}:flags=lanczos`, ...x264, ...enc, '-shortest', path.join(OUT, name + '-1080p.mp4')]);
    run(['-i', src, '-i', path.join(A, 'nov-n.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...enc, '-shortest', path.join(OUT, name + '-2K-no-voice.mp4')]);
    // the ad: the hook and the card, the bomb and the win, the end card
    const seg = [[0, 5.5], [24.6, 27.05], [33.5, 37]];
    const f = seg.map(([a, b], i) => `[0:v]trim=${a}:${b},setpts=PTS-STARTPTS[v${i}];[1:a]atrim=${a}:${b},asetpts=PTS-STARTPTS,afade=t=in:d=0.012,afade=t=out:st=${b - a - .03}:d=0.03[a${i}]`).join(';') + ';' + seg.map((_, i) => `[v${i}][a${i}]`).join('') + `concat=n=${seg.length}:v=1:a=1[v][a]`;
    run(['-i', src, '-i', path.join(A, 'mix-n.wav'), '-filter_complex', f, '-map', '[v]', '-map', '[a]', ...x264, ...enc, path.join(OUT, `FISSILE-chaos-powers-ad-11s-${tag}.mp4`)]);
    run(['-ss', '1.9', '-i', src, '-frames:v', '1', path.join(OUT, name + '-cover.png')]);
}
console.log('done ->', OUT);
