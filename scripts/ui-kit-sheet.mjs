import sharp from 'sharp'; import { readdirSync, statSync } from 'node:fs'; import { join } from 'node:path';
const [root, out, cell = 160, cols = 12] = process.argv.slice(2);
const files = []; const walk = d => { for (const f of readdirSync(d)) { const p = join(d, f); if (statSync(p).isDirectory()) walk(p); else if (p.endsWith('.png')) files.push(p); } }; walk(root);
const C = +cell, N = +cols, rows = Math.ceil(files.length / N);
const comp = await Promise.all(files.map(async (f, i) => ({ input: await sharp(f).resize(C - 10, C - 10, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), left: (i % N) * C + 5, top: Math.floor(i / N) * C + 5 })));
await sharp({ create: { width: N * C, height: rows * C, channels: 4, background: '#3a3f47' } }).composite(comp).png().toFile(out);
console.log(files.length);
