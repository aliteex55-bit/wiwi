const { chromium } = require('playwright');
const path = require('path');
const VENDOR = path.join(__dirname, '..', 'vendor', 'three.min.js');
const OUT = path.join(__dirname, '..', 'work');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 900, height: 620 }, deviceScaleFactor: 1 });
  await page.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ path: VENDOR, contentType: 'application/javascript' }));
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  page.on('pageerror', e => console.log('PAGEERROR', e.message));
  await page.goto('http://127.0.0.1:8765/test.html');
  await page.waitForFunction(() => window.__fp && window.__fp.R.ready, null, { timeout: 60000 });
  await page.addStyleTag({ content: '#menu .panel{visibility:hidden} .menu-grid{display:block!important;max-width:none!important;padding:0!important} #stage{width:100%!important;height:620px} #stage img{height:620px!important;width:100%!important;aspect-ratio:auto!important}' });
  for (let ch = 0; ch < 4; ch++) {
    await page.evaluate(c => { window.__fp.G.ch = c; window.dispatchEvent(new Event('resize')); }, ch);
    await sleep(3200);
    await page.screenshot({ path: path.join(OUT, 'c' + ch + 'a.png') });
    await sleep(3600);
    await page.screenshot({ path: path.join(OUT, 'c' + ch + 'b.png') });
  }
  await browser.close();
})();
