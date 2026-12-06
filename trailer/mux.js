// Loudness (-14 LUFS, -1 dBTP), mux both formats, a short vertical ad, covers.  node mux.js
const { execFileSync, spawnSync } = require('child_process');
const fs = require('fs'), path = require('path');
const { ffmpeg, BUILD } = require('./lib/deps');
const OUT = path.join(__dirname, 'out'); fs.mkdirSync(OUT, { recursive: true });
const A = path.join(BUILD, 'audio'), run = a => execFileSync(ffmpeg, ['-hide_banner', '-loglevel', 'error', '-y', ...a]);
function norm(i, o) {
    const j = t => JSON.parse(t.slice(t.lastIndexOf('{'), t.lastIndexOf('}') + 1));
    const m = j(spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-i', i, '-af', 'loudnorm=I=-14:TP=-1:LRA=11:print_format=json', '-f', 'null', '-']).stderr.toString());
    const r = j(spawnSync(ffmpeg, ['-hide_banner', '-nostats', '-y', '-i', i, '-af', `loudnorm=I=-14:TP=-1:LRA=11:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true:print_format=json`, '-ar', '48000', '-c:a', 'pcm_s24le', o]).stderr.toString());
    console.log(path.basename(o), r.output_i, 'LUFS', r.output_tp, 'dBTP', r.normalization_type);
}
norm(path.join(A, 'mix.wav'), path.join(A, 'mix-n.wav')); norm(path.join(A, 'novoice.wav'), path.join(A, 'nov-n.wav'));
const enc = ['-c:a', 'aac', '-b:a', '320k', '-ar', '48000', '-movflags', '+faststart'];
for (const [k, name] of [['L', 'FISSILE-trailer-16x9'], ['P', 'FISSILE-trailer-9x16']]) {
    run(['-i', path.join(BUILD, k + '-silent.mp4'), '-i', path.join(A, 'mix-n.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...enc, '-shortest', path.join(OUT, name + '.mp4')]);
    run(['-i', path.join(OUT, name + '.mp4'), '-c:v', 'libx264', '-preset', 'slow', '-crf', '21', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-c:a', 'copy', '-movflags', '+faststart', path.join(OUT, name + '-small.mp4')]);
    const seg = [[0, 6.75], [25, 31.25], [55.5, 60]];
    const f = seg.map(([a, b], i) => `[0:v]trim=${a}:${b},setpts=PTS-STARTPTS[v${i}];[1:a]atrim=${a}:${b},asetpts=PTS-STARTPTS,afade=t=in:d=0.012,afade=t=out:st=${b - a - .03}:d=0.03[a${i}]`).join(';') + ';' + seg.map((_, i) => `[v${i}][a${i}]`).join('') + `concat=n=${seg.length}:v=1:a=1[v][a]`;
    run(['-i', path.join(BUILD, k + '-silent.mp4'), '-i', path.join(A, 'mix-n.wav'), '-filter_complex', f, '-map', '[v]', '-map', '[a]', '-c:v', 'libx264', '-preset', 'slow', '-crf', '20', '-pix_fmt', 'yuv420p', '-profile:v', 'high', ...enc, path.join(OUT, name.replace('trailer', 'short-ad') + '.mp4')]);
    run(['-ss', '5.5', '-i', path.join(BUILD, k + '-silent.mp4'), '-frames:v', '1', path.join(OUT, name + '-cover.png')]);
}
run(['-i', path.join(BUILD, 'L-silent.mp4'), '-i', path.join(A, 'nov-n.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', ...enc, '-shortest', path.join(OUT, 'FISSILE-trailer-16x9-no-voice.mp4')]);
console.log('done');
