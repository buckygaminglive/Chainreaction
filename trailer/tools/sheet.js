// Contact sheet of images, for picking assets at a glance.
//   node tools/sheet.js <out.png> <img> <img> ...
const path = require('path');
const { puppeteer, CHROME } = require('../lib/deps');
(async () => {
    const [out, ...files] = process.argv.slice(2);
    const b = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--allow-file-access-from-files'] });
    const p = await b.newPage();
    await p.setViewport({ width: 1800, height: 1000 });
    const url = f => 'file:///' + path.resolve(f).split(path.sep).join('/');
    const html = '<body style="margin:0;background:#333;display:flex;flex-wrap:wrap;gap:8px;padding:8px;font:14px sans-serif;color:#fff">' +
        files.map(f => `<div style="width:430px"><img src="${url(f)}" style="width:430px;max-height:330px;object-fit:contain;background:#000;display:block"><div>${path.basename(f)}</div></div>`).join('') + '</body>';
    await p.goto('file:///' + path.resolve(__dirname).split(path.sep).join('/') + '/');
    await p.setContent(html, { waitUntil: 'load' });
    const h = await p.evaluate(() => document.body.scrollHeight);
    await p.setViewport({ width: 1800, height: h });
    await p.screenshot({ path: out });
    await b.close();
})();
