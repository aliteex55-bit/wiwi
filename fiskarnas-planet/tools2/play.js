// Drive the real page: node play.js <scenario> [w] [h] [mobile]   (env: AUTO=1 bot steers the player, WARP=n extra sim steps per frame, HASH, LOCALE, PAD=1)
const { chromium } = require('playwright');
const path = require('path');
const VENDOR = path.join(__dirname, '..', 'vendor', 'three.min.js');
const OUT = path.join(__dirname, '..', 'shots2');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const [scenario = 'menu', w = '1280', h = '760', mobile = ''] = process.argv.slice(2);
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: +w, height: +h }, deviceScaleFactor: 1, hasTouch: !!mobile, isMobile: !!mobile, locale: process.env.LOCALE || 'sv-SE' });
  const page = await ctx.newPage();
  await page.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ path: VENDOR, contentType: 'application/javascript' }));
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  const errs = [];
  page.on('console', m => { const t = m.text(); if (m.type() === 'error' || (m.type() === 'warning' && !/GPU stall|GL Driver/.test(t))) errs.push(m.type() + ': ' + t.slice(0, 500)); });
  page.on('pageerror', e => errs.push('PAGEERROR: ' + e.message + '\n' + (e.stack || '').split('\n').slice(0, 5).join('\n')));
  if (process.env.AUTO) await page.addInitScript(() => { window.__fbAuto = true; });
  if (process.env.WARP) await page.addInitScript(n => { window.__fbWarp = n; }, +process.env.WARP);
  if (process.env.PAD) await page.addInitScript(() => {
    const pad = { id: 'Xbox Wireless Controller (STANDARD GAMEPAD)', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })), vibrationActuator: { playEffect: () => { window.__rumbles = (window.__rumbles || 0) + 1; return Promise.resolve(); } } };
    window.__pad = pad; navigator.getGamepads = () => [pad, null, null, null];
  });
  const t0 = Date.now();
  await page.goto('http://127.0.0.1:8766/test.html' + (process.env.HASH || ''));
  await page.waitForFunction(() => window.__fb && window.__fb.V.ready, null, { timeout: 120000 }).catch(() => errs.push('never ready'));
  console.log('ready after', ((Date.now() - t0) / 1000).toFixed(1), 's');
  const tag = process.env.TAG || scenario;
  const shot = n => page.screenshot({ path: path.join(OUT, tag + '_' + n + '.png') });
  const state = () => page.evaluate(() => { const A = window.__fb.App, G = A.G, me = A.me; return { state: A.state, t: G && +G.t.toFixed(1), time: G && +G.time.toFixed(0), phase: G && G.phase, me: me && { score: me.score, lvl: me.lvl, bal: Math.round(me.bal), y: +me.body.position.y.toFixed(1), sp: +Math.hypot(me.body.velocity.x, me.body.velocity.y, me.body.velocity.z).toFixed(1), yaw: +me.yaw.toFixed(2), grab: me.grab ? (me.grab.target.isFish ? 'fish' : me.grab.target.type) : null }, scores: G && G.fish.map(f => f.c.id + ':' + f.score) }; });
  const until = (fn, arg, ms = 240000) => page.waitForFunction(fn, arg, { timeout: ms }).catch(() => errs.push('timeout: ' + String(fn).slice(0, 80)));
  await sleep(800);
  if (scenario === 'menu') { await shot(w + (mobile ? 'm' : '')); }
  if (scenario === 'play') {
    await page.click('#bPlay');
    await until(() => window.__fb.App.state === 'play');
    await sleep(1200); await shot('count');
    for (const tt of (process.env.TIMES || '6,14,24').split(',')) { await until(x => window.__fb.App.G.t >= x, +tt); console.log(JSON.stringify(await state())); await shot('t' + tt); }
  }
  if (scenario === 'full') {
    await page.click('#bPlay');
    await until(() => window.__fb.App.state === 'results', null, 600000);
    console.log(JSON.stringify(await state())); await sleep(600); await shot('results');
    await page.click('#bShare'); await sleep(300); console.log('share:', await page.evaluate(() => document.getElementById('shareText').value));
    await page.click('#bAgain'); await until(() => window.__fb.App.state === 'play'); await sleep(500); console.log('again ok', JSON.stringify(await state()));
  }
  if (scenario === 'pad') {
    const press = async i => { await page.evaluate(i => { window.__pad.buttons[i] = { pressed: true, value: 1 }; }, i); await sleep(150); await page.evaluate(i => { window.__pad.buttons[i] = { pressed: false, value: 0 }; }, i); await sleep(200); };
    await press(13); await sleep(200); console.log('focus after dpad:', await page.evaluate(() => [document.activeElement && (document.activeElement.id || document.activeElement.className), document.getElementById('padLine').hidden]));
    await press(9); await until(() => window.__fb.App.state === 'play'); await until(() => window.__fb.App.G.t > 4.2);
    const s0 = await state();
    await page.evaluate(() => { window.__pad.axes[0] = 1; }); await until(x => window.__fb.App.G.t > x, s0.t + 1.2); const s1 = await state();
    await page.evaluate(() => { window.__pad.axes[0] = 0; window.__pad.axes[1] = -1; }); await until(x => window.__fb.App.G.t > x, s1.t + 1.5); const s2 = await state();
    await page.evaluate(() => { window.__pad.axes[1] = 0; }); await press(0); const s3 = await state();
    console.log('stick right: yaw', s0.me.yaw, '->', s1.me.yaw, '(should go down = turning right)'); console.log('stick up: y', s1.me.y, '->', s2.me.y, '(should rise)'); console.log('A pressed: speed', s2.me.sp, '->', s3.me.sp, 'rumbles', await page.evaluate(() => window.__rumbles || 0));
    await shot('pad');
  }
  if (errs.length) console.log('ERRORS\n' + [...new Set(errs)].slice(0, 12).join('\n'));
  await browser.close();
})();
