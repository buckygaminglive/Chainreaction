// UI kit, part 3: the home screen's real interface pieces cut out on transparency, the bare app background,
// and the clean store captures of each screen as layout references. Needs the dev server (:5173).
//   node scripts/ui-kit-screens.cjs  -> store-assets/ui-kit/08-interface-parts/, 09-backgrounds/, 10-screen-references/
const fs = require('fs');
const path = require('path');
const { puppeteer, CHROME } = require('../trailer/lib/deps');
const KIT = path.join(__dirname, '..', 'store-assets', 'ui-kit');
const URL = process.env.GAME_URL || 'http://localhost:5173/';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PARTS = [
  ['#tabbar', 'tab-bar'], ['.home-top', 'top-bar'], ['#profile-btn', 'profile-chip'], ['#settings-btn', 'icon-button-settings'], ['#mute-btn-menu', 'icon-button-sound'],
  ['.logo', 'logo-heading'], ['#play-online-btn', 'button-primary-play-online'], ['#play-btn', 'button-secondary-pass-and-play'],
  ['#cpu-btn', 'list-row-vs-computer'], ['#daily-btn', 'list-row-daily-blast'], ['#lesson-btn', 'text-link-learn'],
];

(async () => {
  const browser = await puppeteer.launch({ executablePath: CHROME, headless: 'new', args: ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist', '--hide-scrollbars', '--mute-audio'] });
  const p = await browser.newPage();
  await p.setViewport({ width: 412, height: 915, deviceScaleFactor: 3, isMobile: true, hasTouch: true });
  await p.evaluateOnNewDocument(() => {
    localStorage.setItem('fissile.nova.games', '9'); localStorage.setItem('fissile.nova.welcomed', '1');
    localStorage.setItem('reacton.prefs.v1', JSON.stringify({ names: ['Volt', 'Shade'], players: 2, mode: 'classic', boardSize: 'medium', motion: 'full' }));
  });
  await p.goto(URL, { waitUntil: 'load' });
  await sleep(2500);
  await p.evaluate(() => [...document.querySelectorAll('button')].filter((b) => /Maybe later|Not now/.test(b.textContent.trim())).forEach((b) => b.click()));
  await sleep(1200);

  // the bare background, before anything is made transparent
  const bg = path.join(KIT, '09-backgrounds'); fs.mkdirSync(bg, { recursive: true });
  await p.addStyleTag({ content: '#kit-hide *{visibility:hidden!important}' });
  await p.evaluate(() => { document.body.id = 'kit-hide'; });
  await sleep(300);
  await p.screenshot({ path: path.join(bg, 'app-background-1236x2745.png') });
  await p.evaluate(() => { document.body.id = ''; });

  const dir = path.join(KIT, '08-interface-parts'); fs.mkdirSync(dir, { recursive: true });
  await p.addStyleTag({ content: 'html,body{background:transparent!important}body::before,body::after{display:none!important}' });
  await sleep(300);
  for (const [sel, name] of PARTS) {
    const el = await p.$(sel);
    if (!el || !(await el.boundingBox())) { console.log('missing', sel); continue; }
    await el.screenshot({ path: path.join(dir, name + '.png'), omitBackground: true });
  }
  await p.screenshot({ path: path.join(dir, '_home-screen-transparent.png'), omitBackground: true });

  const ref = path.join(KIT, '10-screen-references'); fs.mkdirSync(ref, { recursive: true });
  const raw = path.join(__dirname, '..', 'store-assets', 'screenshots', 'raw', 'phone');
  for (const f of fs.readdirSync(raw)) if (f.endsWith('.png')) fs.copyFileSync(path.join(raw, f), path.join(ref, f));
  console.log('done');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
