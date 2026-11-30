// usage: node play.js <scenario> [w] [h] [mobile]   (env: AUTO=1 lets the bot brain steer the player, HASH, LOCALE)
const { chromium } = require('playwright');
const path = require('path');
const VENDOR = path.join(__dirname, '..', 'vendor', 'three.min.js');
const OUT = path.join(__dirname, '..', 'work');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const [scenario = 'menu', w = '1280', h = '760', mobile = ''] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, hasTouch: !!mobile, isMobile: !!mobile, locale: process.env.LOCALE || 'sv-SE' });
  const page = await ctx.newPage();
  await page.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ path: VENDOR, contentType: 'application/javascript' }));
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const errs = [];
  page.on('console', m => { const t = m.text(); if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver/.test(t))) { errs.push(m.type() + ': ' + t.slice(0, 400)); } });
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 4).join('\n')));
  if (process.env.AUTO) await page.addInitScript(() => { window.__fpAuto = true; });
  if (process.env.PAD) await page.addInitScript(() => {
    // a pretend controller the test can push around
    const pad = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: () => { window.__rumbles = (window.__rumbles || 0) + 1; return Promise.resolve(); } } };
    window.__pad = pad; navigator.getGamepads = () => [pad, null, null, null];
  });
  await page.goto('http://127.0.0.1:8765/test.html' + (process.env.HASH || ''));
  await page.waitForFunction(() => window.__fp && window.__fp.R.ready, null, { timeout: 60000 }).catch(() => errs.push('3D never became ready'));
  await sleep(1500);
  const shot = n => page.screenshot({ path: path.join(OUT, n + '.png') });
  const state = () => page.evaluate(() => { const G = window.__fp.G, P = G.me; return { state: G.state, mode: G.mode, t: +G.t.toFixed(1), me: P && { x: P.x | 0, y: P.y | 0, z: P.z | 0, yaw: +P.yaw.toFixed(2), r: +P.r.toFixed(1), score: P.score, alive: P.alive, died: P.stats.died, fish: P.stats.fish }, bots: G.bots.map(b => [b.ch, b.score | 0, +b.r.toFixed(0), b.stats.died]), n: window.__fp.world.n }; });
  if (scenario === 'menu') { await shot('menu_' + w + (mobile ? 'm' : '')); }
  if (scenario === 'play') {
    await page.click('#bPlay');
    await sleep(1500); await shot('p1_count');
    await sleep(2600);
    for (let i = 0; i < 5; i++) {
      if (!process.env.AUTO) for (let k = 0; k < 20; k++) { await page.mouse.move(+w / 2 + Math.cos(k / 3 + i) * 260, +h / 2 + Math.sin(k / 2 + i) * 120); await sleep(140); } else await sleep(2800);
      console.log(JSON.stringify(await state()));
      await shot('p' + (i + 2) + '_play');
    }
  }
  if (scenario === 'full') {
    await page.click('#bPlay');
    await sleep(3600);
    await page.evaluate(() => { window.__fp.G.t0 -= 80000; });
    await sleep(5000); console.log(JSON.stringify(await state())); await shot('f1_late');
    await sleep(7000); console.log(JSON.stringify(await state())); await shot('f2_results');
    await page.click('#bShare'); await sleep(400);
    console.log('share:', await page.evaluate(() => document.getElementById('shareText').value));
  }
  if (scenario === 'pad') {
    const press = async i => { await page.evaluate(i => { window.__pad.buttons[i] = { pressed: true, value: 1 }; }, i); await sleep(120); await page.evaluate(i => { window.__pad.buttons[i] = { pressed: false, value: 0 }; }, i); await sleep(160); };
    await press(13); await sleep(200);
    console.log('pad seen:', await page.evaluate(() => [document.getElementById('padLine').hidden === false, document.activeElement && document.activeElement.id]));
    await shot('g0_menu');
    await press(9);                         // Start = play
    await sleep(4200);
    const s0 = await state();
    await page.evaluate(() => { window.__pad.axes[0] = 1; });            // hold right
    await sleep(1500);
    const s1 = await state();
    await page.evaluate(() => { window.__pad.axes[0] = 0; window.__pad.axes[1] = -1; });   // hold up
    await sleep(1500);
    const s2 = await state();
    console.log('turned by stick (yaw):', s0.me.yaw, '->', s1.me.yaw, '| climbed (y):', s1.me.y, '->', s2.me.y);
    await page.evaluate(() => { window.__pad.axes[1] = 0; });
    await press(0);
    console.log('special fired:', await page.evaluate(() => window.__fp.G.me.abCd > 0), 'rumbles:', await page.evaluate(() => window.__rumbles || 0));
    await page.evaluate(() => { window.__pad.buttons[3] = { pressed: true, value: 1 }; }); await sleep(1300); await shot('g1_selfie');
    await page.evaluate(() => { window.__pad.buttons[3] = { pressed: false, value: 0 }; }); await sleep(900); await shot('g2_chase');
    await press(9); await sleep(300);
    console.log('paused by Start:', await page.evaluate(() => window.__fp.G.paused));
    await press(0); await sleep(300);
    console.log('resumed by A:', await page.evaluate(() => !window.__fp.G.paused));
  }
  if (scenario === 'mobile') {
    await page.tap('#bPlay');
    await sleep(4300);
    const cdp = await ctx.newCDPSession(page);
    const touch = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y], i) => ({ x, y, id: i + 1 })) });
    const s0 = await state();
    await touch('touchStart', [[110, 600]]);
    for (let k = 1; k <= 8; k++) { await touch('touchMove', [[110 + k * 7, 600]]); await sleep(60); }
    await sleep(1400);
    const s1 = await state();
    console.log('thumb right turns right (yaw up):', s0.me.yaw, '->', s1.me.yaw);
    await shot('m1_play');
    await touch('touchStart', [[166, 600], [300, 420]]); await sleep(300);
    console.log('second finger fires special:', await page.evaluate(() => window.__fp.G.me.abCd > 0 || !window.__fp.G.me.alive));
    await touch('touchEnd', []);
  }
  console.log(errs.length ? 'ERRORS:\n' + errs.slice(0, 12).join('\n') : 'no errors');
  await browser.close();
})();
