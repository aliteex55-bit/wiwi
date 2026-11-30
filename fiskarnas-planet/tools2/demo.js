// Screenshots of the bare demo loop: node demo.js [w] [h] [query] [times...]   e.g. node demo.js 1280 720 "stage=0" 2 6 12
const { chromium } = require('playwright');
const path = require('path');
const VENDOR = path.join(__dirname, '..', 'vendor', 'three.min.js');
const OUT = path.join(__dirname, '..', 'shots2');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const [w = '1280', h = '720', query = '', ...times] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1 });
  await page.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ path: VENDOR, contentType: 'application/javascript' }));
  const errs = [];
  page.on('console', m => { const t = m.text(); if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver/.test(t))) errs.push(m.type() + ': ' + t.slice(0, 600)); });
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')));
  await page.goto('http://127.0.0.1:8766/test_demo.html' + (query ? '?' + query : ''));
  await page.waitForFunction(() => window.__fb && window.__fb.V.ready, null, { timeout: 90000 }).catch(() => errs.push('never ready'));
  const tag = process.env.TAG || 'demo';
  let last = 0;
  for (const t of (times.length ? times : ['1.5'])) {
    // the software renderer is slow: advance game time rather than wall time
    await page.waitForFunction(tt => window.__fb.G && window.__fb.G.t >= tt, +t, { timeout: 180000 }).catch(() => errs.push('timeout waiting for t=' + t));
    await page.screenshot({ path: path.join(OUT, tag + '_' + t + '.png') });
    console.log('shot', t, await page.evaluate(() => { const G = window.__fb.G; return G ? G.t.toFixed(1) + ' ' + G.fish.map(f => f.c.id + ':' + (f.out ? 'out' : Math.round(f.bal))).join(' ') : 'no game'; }));
  }
  if (errs.length) console.log('ERRORS\n' + [...new Set(errs)].slice(0, 12).join('\n'));
  await browser.close();
})();
