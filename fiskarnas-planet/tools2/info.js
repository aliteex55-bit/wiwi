// Renderer load and a challenge-link check: node info.js
const { chromium } = require('playwright'); const path = require('path');
const VENDOR = path.join(__dirname, '..', 'vendor', 'three.min.js'), OUT = path.join(__dirname, '..', 'shots2');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 1280, height: 760 }, locale: 'en-US' });
  await page.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ path: VENDOR, contentType: 'application/javascript' }));
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 300)); });
  await page.addInitScript(() => { window.__fbAuto = true; });
  const code = await (async () => { const p2 = await browser.newPage(); await p2.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ path: VENDOR, contentType: 'application/javascript' })); await p2.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' })); await p2.goto('http://127.0.0.1:8766/test.html'); await p2.waitForFunction(() => window.__fb && window.__fb.V.ready, null, { timeout: 120000 }); const c = await p2.evaluate(() => { const b = 'u3-142-kalle'; let h = 2166136261; const s = b + '|skatt4'; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return b + '-' + ((h >>> 0) % 46656).toString(36).padStart(3, '0'); }); await p2.close(); return c; })();
  await page.goto('http://127.0.0.1:8766/test.html#' + code);
  await page.waitForFunction(() => window.__fb && window.__fb.V.ready, null, { timeout: 120000 });
  await sleep(1500);
  console.log('challenge', code, '->', await page.evaluate(() => [document.getElementById('chalBox').hidden, document.getElementById('chalBox').textContent, document.getElementById('bPlay').textContent]));
  console.log('menu render', JSON.stringify(await page.evaluate(() => window.__fb.V.info())));
  await page.click('#bPlay'); await page.waitForFunction(() => window.__fb.App.state === 'play' && window.__fb.App.G.t > 8, null, { timeout: 240000 });
  console.log('play render', JSON.stringify(await page.evaluate(() => window.__fb.V.info())));
  await page.screenshot({ path: path.join(OUT, 'info_play.png') });
  // a second and third round: does memory stay level?
  for (let i = 0; i < 2; i++) { await page.evaluate(() => window.__fb.Main.toMenu()); await sleep(2500); await page.evaluate(() => window.__fb.Main.start()); await page.waitForFunction(() => window.__fb.App.state === 'play' && window.__fb.App.G.t > 1, null, { timeout: 240000 }); console.log('round', i + 2, JSON.stringify(await page.evaluate(() => window.__fb.V.info()))); }
  if (errs.length) console.log('ERRORS', [...new Set(errs)].slice(0, 8).join('\n'));
  await browser.close();
})();
