// Exports all 8 panels from the layer editor (default layouts) to store-assets.
const path = require('path'), fs = require('fs');
const ROOT = 'J:/BHAVESH GAIKWAD/DEVLOPER/1 Year - 12 Tools/Buckyislive Vibe coding series/Chain Reaction Remaster';
const { puppeteer, CHROME } = require(ROOT + '/trailer/lib/deps');
const OUT = process.argv[2];
(async () => {
  const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', protocolTimeout: 120000, args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] });
  const p = await b.newPage(); await p.setViewport({ width: 1600, height: 1000 });
  p.on('pageerror', e => console.log('PAGEERR', e.message));
  await p.goto('http://localhost:5174/tools/shots-editor/index.html', { waitUntil: 'networkidle0' });
  await p.waitForFunction(() => window.__shots);
  const names = await p.evaluate(() => window.__shots.doc().panels.map((x, i) => x.file || `${String(i + 1).padStart(2, '0')}-${x.name}.png`));
  const only = process.argv.slice(3).map(Number);
  for (let i = 0; i < names.length; i++) {
    if (only.length && !only.includes(i + 1)) continue;
    const b64 = await p.evaluate(async (i) => {
      const blob = await window.__shots.exportPanel(i);
      const u8 = new Uint8Array(await blob.arrayBuffer()); let s = '';
      for (let k = 0; k < u8.length; k += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(k, k + 0x8000));
      return btoa(s);
    }, i);
    const f = path.join(OUT, names[i]);
    fs.writeFileSync(f, Buffer.from(b64, 'base64'));
    console.log(path.basename(f), (fs.statSync(f).size / 1e6).toFixed(2) + 'MB');
  }
  await b.close();
})().catch(e => { console.error(e); process.exit(1); });
