// Renders the composition (comp/) frame by frame.
//   node render.js stills 0.2 3.1 6.1 ...   -> BUILD/stills/t_XX.XX.png
//   node render.js sheet [n]                -> BUILD/stills/sheet.png (n evenly spaced frames, for review)
//   node render.js video [from] [to] [file] -> BUILD/video-silent.mp4 (W x H, 60 fps, H.264)
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { puppeteer, ffmpeg, CHROME, ASSETS, BUILD, MAIN, CHAOS, FPS, DUR, W, H } = require('./lib/deps');
const serve = require('../lib/server');
const PORT = process.env.ORI === 'P' ? 8812 : 8811;

(async () => {
    const [mode = 'stills', ...args] = process.argv.slice(2);
    const server = await serve({ '/build/': BUILD, '/C/': path.join(BUILD, 'clips'), '/M/': path.join(MAIN, 'clips'), '/X/': path.join(CHAOS, 'clips'), '/assets/': ASSETS, '/tl/': __dirname, '/crew/': path.join(__dirname, '..', 'comp'), '/': path.join(__dirname, 'comp') }, PORT);
    const browser = await puppeteer.launch({
        executablePath: CHROME, headless: 'new',
        args: ['--hide-scrollbars', '--force-color-profile=srgb', '--font-render-hinting=none', '--disable-lcd-text', '--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu', `--window-size=${W},${H}`],
    });
    const page = await browser.newPage();
    await page.setViewport({ width: W, height: H, deviceScaleFactor: 4 / 3 });
    page.on('pageerror', e => console.log('PAGE ERROR', e.message));
    page.on('response', r => { if (r.status() >= 400) console.log('HTTP', r.status(), r.url()); });
    page.on('console', m => { if (m.type() === 'error') console.log('CONSOLE', m.text()); });
    await page.goto(`http://localhost:${PORT}/index.html?o=${process.env.ORI === 'P' ? 'P' : 'L'}`, { waitUntil: 'networkidle0' });
    await page.evaluate(() => window.__ready);
    const clip = { x: 0, y: 0, width: W, height: H };
    const out = path.join(BUILD, 'stills');
    fs.mkdirSync(out, { recursive: true });

    if (mode === 'stills') {
        for (const a of args) {
            const t = +a;
            await page.evaluate(t => window.__render(t), t);
            await page.screenshot({ path: path.join(out, `t_${t.toFixed(2)}.png`), clip });
            console.log('still', t);
        }
    } else if (mode === 'sheet') {
        // A contact sheet of frames (default 24), 270x480 each, with the time printed under
        const n = +(args[0] || 24), times = args.length > 1 ? args.slice(1).map(Number) : [...Array(n)].map((_, i) => +(i * DUR / n + .25).toFixed(2));
        const shots = [];
        for (const t of times) {
            await page.evaluate(t => window.__render(t), t);
            shots.push({ t, b64: Buffer.from(await page.screenshot({ type: 'jpeg', quality: 70, clip })).toString('base64') });
        }
        const sheet = await browser.newPage();
        const cols = W > H ? 4 : 6, cw = W > H ? 480 : 270, ch = W > H ? 270 : 480;
        await sheet.setViewport({ width: cols * (cw + 8) + 8, height: Math.ceil(shots.length / cols) * (ch + 30) + 8 });
        await sheet.setContent(`<body style="margin:0;background:#222;display:flex;flex-wrap:wrap;gap:8px;padding:8px;font:16px monospace;color:#fff">${shots.map(s => `<div><img src="data:image/jpeg;base64,${s.b64}" style="width:${cw}px;height:${ch}px;display:block"><div>${s.t.toFixed(2)} s</div></div>`).join('')}</body>`);
        await new Promise(r => setTimeout(r, 400)); await sheet.screenshot({ path: path.join(out, args[0] && args.length > 1 ? 'sheet-custom' + (W > H ? 'L' : 'P') + '.png' : 'sheet' + (W > H ? 'L' : 'P') + '.png'), fullPage: true });
        console.log('sheet', shots.length, 'frames');
    } else if (mode === 'video') {
        const from = +(args[0] ?? 0), to = +(args[1] ?? DUR);
        const outFile = path.join(BUILD, args[2] || (W > H ? 'L' : 'P') + '-2k-silent.mp4');
        const ff = spawn(ffmpeg, ['-y', '-hide_banner', '-loglevel', 'error',
            '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'mjpeg', '-i', '-',
            '-c:v', 'libx264', '-preset', 'slow', '-crf', '15', '-pix_fmt', 'yuv420p', '-profile:v', 'high', '-level', '5.2',
            '-movflags', '+faststart', outFile], { stdio: ['pipe', 'inherit', 'inherit'] });
        const n0 = Math.round(from * FPS), n1 = Math.round(to * FPS);
        const t0 = Date.now();
        for (let n = n0; n < n1; n++) {
            const t = n / FPS;
            await page.evaluate(t => window.__render(t), t);
            const buf = await page.screenshot({ type: 'jpeg', quality: 95, clip });
            if (!ff.stdin.write(Buffer.from(buf))) await new Promise(r => ff.stdin.once('drain', r));
            if (n % 120 === 0) console.log(`frame ${n}/${n1} (${t.toFixed(2)} s) ${((Date.now() - t0) / 1000).toFixed(0)} s elapsed`);
        }
        ff.stdin.end();
        await new Promise(r => ff.on('close', r));
        console.log('wrote', outFile, `in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
    }
    await browser.close();
    server.close();
})().catch(e => { console.error(e); process.exit(1); });
