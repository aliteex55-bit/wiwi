const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const VENDOR = path.join(__dirname, '..', 'vendor', 'three.min.js');
const OUT = path.join(__dirname, '..', 'work');
const MOCK = fs.readFileSync(path.join(__dirname, 'mockroom.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 400 }, locale: 'sv-SE' });
  const errs = [];
  async function open(tag, skew, ch, name) {
    const page = await ctx.newPage();
    await page.route('https://cdnjs.cloudflare.com/**', r => r.fulfill({ path: VENDOR, contentType: 'application/javascript' }));
    await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    page.on('console', m => { const t = m.text(); if (m.type() === 'error') errs.push(tag + ' ' + t.slice(0, 300)); });
    page.on('pageerror', e => errs.push(tag + ' PAGEERROR: ' + e.message + ' | ' + (e.stack || '').split('\n').slice(1, 4).join(' | ')));
    await page.addInitScript(([skew]) => { window.__skew = skew; window.__fpAuto = true; }, [skew]);
    await page.addInitScript(MOCK);
    await page.goto('http://127.0.0.1:8765/test.html');
    await page.waitForFunction(() => window.__fp && window.__fp.R.ready, null, { timeout: 60000 });
    await page.click(`.char[data-ch="${ch}"]`);
    await page.fill('#inName', name);
    return page;
  }
  const A = await open('A', 0, 0, 'Anna'), B = await open('B', 4200, 2, 'Bo');
  await sleep(1200);
  const st = p => p.evaluate(() => { const f = window.__fp, G = f.G, P = G.me; return { state: G.state, mode: G.mode, id: G.id, t: +G.t.toFixed(2), wall: Date.now(), seed: G.seed,
    me: P && { x: P.x | 0, y: P.y | 0, z: P.z | 0, r: +P.r.toFixed(1), sc: P.score | 0, alive: P.alive, d: P.d, ate: P.stats.ate },
    others: f.Live.players().map(r => ({ n: r.name, x: r.x | 0, y: r.y | 0, z: r.z | 0, r: +r.r.toFixed(1), sc: r.score | 0, alive: r.alive, off: r.off })), eaten: f.world.eaten.size, liveOn: f.Live.on, others0: f.Live.others }; });
  console.log('A menu', JSON.stringify(await st(A)));
  await A.bringToFront(); await A.screenshot({ path: path.join(OUT, 'l0_menuA.png') });
  await A.click('#bLive'); await B.bringToFront(); await B.click('#bLive');
  await sleep(1500);
  await A.bringToFront(); await A.screenshot({ path: path.join(OUT, 'l1_lobbyA.png') });
  await A.click('#bLobStart');
  await sleep(2500);
  console.log('A', JSON.stringify(await st(A))); console.log('B', JSON.stringify(await st(B)));
  // alternate focus so both pages keep animating
  for (let i = 0; i < 10; i++) { await (i % 2 ? A : B).bringToFront(); await sleep(1500); }
  const a1 = await st(A), b1 = await st(B);
  console.log('A', JSON.stringify(a1)); console.log('B', JSON.stringify(b1));
  console.log('round clock difference (s):', (a1.t - (a1.wall - (b1.wall - 4200)) / 1000 - b1.t).toFixed(3), '(B clock is 4.2 s ahead)');
  await B.bringToFront(); await B.screenshot({ path: path.join(OUT, 'l2_playB.png') });
  // a bite: make A big and park it on top of B (both alive, nobody shielded, no fish around to interfere)
  const bpos = await B.evaluate(() => { const f = window.__fp, P = f.G.me; P.ai = null; P.alive = true; P.respawnT = 0; P.invT = 0; P.fx[3] = 0; P.abT = 0; P.x = 0; P.y = 860; P.z = 0; P.spd = 0; P.pitch = 0; window.__fpHold = true; return [P.x, P.y, P.z]; });
  await A.evaluate(([x, y, z]) => { const P = window.__fp.G.me; P.ai = null; P.alive = true; P.respawnT = 0; P.invT = 0; P.g = 3000; P.r = 62; P.x = x + 30; P.y = y - 20; P.z = z; P.spd = 0; P.pitch = 0; window.__fpHold = true; }, bpos);
  const a0 = await st(A);
  for (let i = 0; i < 6; i++) { await (i % 2 ? A : B).bringToFront(); await sleep(450); }
  const a2 = await st(A), b2 = await st(B);
  console.log('before bite A', JSON.stringify(a0.me));
  console.log('after bite A', JSON.stringify(a2.me), JSON.stringify(a2.others)); console.log('after bite B', JSON.stringify(b2.me));
  console.log('BITE', b2.me.d > 0 && a2.me.ate === 1 ? 'OK: B died once, A was credited, +' + (a2.me.sc - a0.me.sc) + ' points' : 'FAILED');
  await A.bringToFront(); await A.screenshot({ path: path.join(OUT, 'l3_biteA.png') });
  // jump both to the end of the round
  await A.evaluate(() => { window.__fp.G.t0 -= 75000; }); await B.evaluate(() => { window.__fp.G.t0 -= 75000; });
  for (let i = 0; i < 8; i++) { await (i % 2 ? A : B).bringToFront(); await sleep(900); }
  console.log('end A', JSON.stringify(await st(A))); console.log('end B', JSON.stringify(await st(B)));
  await A.bringToFront(); await sleep(600); await A.screenshot({ path: path.join(OUT, 'l4_resultsA.png') });
  console.log('presence stats A', JSON.stringify(await A.evaluate(() => window.__mock.stats())), 'B', JSON.stringify(await B.evaluate(() => window.__mock.stats())));
  // rematch: A goes back to the lobby and starts; B is still reading results, then taps play again
  await A.click('#bAgain'); await sleep(600); await A.click('#bLobStart'); await sleep(1200);
  await B.bringToFront(); await B.click('#bAgain'); await sleep(2500);
  console.log('rematch A', JSON.stringify(await st(A))); console.log('rematch B', JSON.stringify(await st(B)));
  console.log(errs.length ? 'ERRORS:\n' + errs.join('\n') : 'no errors');
  await browser.close();
})();
