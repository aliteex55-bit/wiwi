// usage: node shot.js <out.png> '<json view options>' [page] [w] [h]
const { chromium } = require('playwright');
const path = require('path');
const VENDOR = path.join(__dirname, '..', 'vendor', 'three.min.js');
(async () => {
  const [out, view = '{}', pageName = 'viewer.html', w = '1200', h = '740'] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  await page.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ path: VENDOR, contentType: 'application/javascript' }));
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  page.on('console', m => { if (m.type() !== 'log') console.log('[console]', m.type(), m.text().slice(0, 400)); });
  page.on('pageerror', e => console.log('[pageerror]', e.message));
  await page.addInitScript(v => { window.__view = v; }, JSON.parse(view));
  await page.goto('http://127.0.0.1:8765/' + pageName);
  try { await page.waitForFunction(() => window.__frames > 30, null, { timeout: 40000 }); }
  catch (e) { console.log('no frames:', await page.evaluate(() => [window.__ok, window.__frames, typeof THREE])); }
  await page.screenshot({ path: out });
  await browser.close();
})();
