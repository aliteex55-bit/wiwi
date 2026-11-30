const { chromium } = require('playwright');
const path = require('path');
const VENDOR = path.join(__dirname, '..', 'vendor', 'three.min.js');
(async () => {
  const n = +(process.argv[2] || 8);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 500, height: 320 } });
  await page.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ path: VENDOR, contentType: 'application/javascript' }));
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  page.on('pageerror', e => console.log('PAGEERROR', e.message, (e.stack || '').split('\n').slice(0, 3).join(' | ')));
  await page.goto('http://127.0.0.1:8765/test.html');
  await page.waitForFunction(() => window.__fp && window.__fp.R.ready, null, { timeout: 60000 });
  const res = await page.evaluate(n => { const out = []; for (let i = 0; i < n; i++) out.push(window.__fp.sim(1000 + i * 7919)); return out; }, n);
  const names = ['shark', 'turtle', 'cod', 'gold'];
  const tot = [0, 0, 0, 0], died = [0, 0, 0, 0], rr = [0, 0, 0, 0], ate = [0, 0, 0, 0];
  for (const r of res) { console.log(r.out.map(o => `${names[o.ch]}:${o.score} r${o.r} d${o.died} f${o.fish} a${o.ate} c${o.combo}`).join('  '), '| fish alive', r.alive); r.out.forEach(o => { tot[o.ch] += o.score; died[o.ch] += o.died; rr[o.ch] += o.r; ate[o.ch] += o.ate; }); }
  console.log('AVG', names.map((nm, i) => `${nm}: ${Math.round(tot[i] / n)} r${Math.round(rr[i] / n)} d${(died[i] / n).toFixed(1)} a${(ate[i] / n).toFixed(1)}`).join('  '));
  console.log('track0', JSON.stringify(res[0].track));
  await browser.close();
})();
