// Two players in the hosted new game through the room layer (stand-in PeerJS): lobby, start, the guest's copy of
// the sea follows the host, the guest's steering reaches the host, the round ends on both screens.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const OUT = path.join(__dirname, '..', 'shots2');
const MOCK = fs.readFileSync(path.join(__dirname, 'mockpeer.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
  const ctx = await browser.newContext({ viewport: { width: 760, height: 460 }, locale: 'sv-SE' });
  const errs = [];
  async function open(tag, ch, name) {
    const page = await ctx.newPage();
    await page.route('**/peerjs.min.js', r => r.fulfill({ body: MOCK, contentType: 'application/javascript' }));
    await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    page.on('console', m => { const t = m.text(); if (m.type() === 'error') errs.push(tag + ' ' + t.slice(0, 300)); });
    page.on('pageerror', e => errs.push(tag + ' PAGEERROR: ' + e.message + ' | ' + (e.stack || '').split('\n').slice(1, 4).join(' | ')));
    await page.addInitScript(() => { window.__fbAuto = true; });
    await page.goto('http://127.0.0.1:8767/skatt/?rum=test77');
    await page.waitForFunction(() => window.__fb && window.__fb.V.ready, null, { timeout: 120000 });
    await page.click(`.char[data-ch="${ch}"]`); await page.fill('#inName', name);
    return page;
  }
  const st = p => p.evaluate(() => { const A = window.__fb.App, G = A.G, me = A.me; return { state: A.state, live: A.live, host: FiskNet.isHost, t: G && +G.t.toFixed(1), time: G && Math.round(G.time), phase: G && G.phase, me: me && { id: me.id, x: +me.body.position.x.toFixed(1), y: +me.body.position.y.toFixed(1), z: +me.body.position.z.toFixed(1), sc: me.score }, fish: G && G.fish.map(f => f.c.id + ':' + f.score + '@' + f.body.position.x.toFixed(0) + ',' + f.body.position.z.toFixed(0)), liveBtn: document.getElementById('tLive').textContent, go: document.getElementById('bLiveGo').textContent + (document.getElementById('bLiveGo').disabled ? ' (disabled)' : '') }; });
  const A = await open('A', 0, 'Anna'); await sleep(700);
  const B = await open('B', 3, 'Bo'); await sleep(1500);
  await A.bringToFront(); await sleep(600); console.log('A menu', JSON.stringify(await st(A)));
  await A.click('#bLive'); await B.bringToFront(); await sleep(300); await B.click('#bLive'); await sleep(1200);
  console.log('B lobby', JSON.stringify(await st(B)));
  await A.bringToFront(); await sleep(700); await A.screenshot({ path: path.join(OUT, 'ln_lobbyA.png') });
  console.log('A lobby', JSON.stringify(await st(A)));
  await A.click('#bLiveGo');
  for (let i = 0; i < 16; i++) { await (i % 2 ? A : B).bringToFront(); await sleep(1500); }
  const a1 = await st(A), b1 = await st(B);
  console.log('A', JSON.stringify(a1)); console.log('B', JSON.stringify(b1));
  await B.bringToFront(); await sleep(1200); await B.screenshot({ path: path.join(OUT, 'ln_playB.png') });
  const b2 = await st(B); await A.bringToFront(); await sleep(1200); const a2 = await st(A); await A.screenshot({ path: path.join(OUT, 'ln_playA.png') });
  const bOnA = a2.fish[b2.me.id], bOnB = b2.fish[b2.me.id];
  console.log('guest fish as the host has it:', bOnA, '| as the guest draws it:', bOnB, '| guest moved since first look:', (Math.hypot(b2.me.x - b1.me.x, b2.me.z - b1.me.z) > 0.5));
  console.log('LIVE', a2.state === 'play' && b2.state === 'play' && a2.live === 'host' && b2.live === 'guest' && a2.fish.length === 4 && b2.fish.length === 4 ? 'OK' : 'FAILED');
  // jump to the last seconds on the host and see both screens reach the results
  await A.evaluate(() => { window.__fb.App.G.time = 3; window.__fbWarp = 6; });
  for (let i = 0; i < 60; i++) { await (i % 2 ? B : A).bringToFront(); await sleep(1000); const x = await st(A), y = await st(B); if (x.state === 'results' && y.state === 'results') break; }
  const a3 = await st(A), b3 = await st(B);
  console.log('end A', a3.state, a3.fish.join(' '), '| end B', b3.state, b3.fish.join(' '));
  await B.bringToFront(); await sleep(500); await B.screenshot({ path: path.join(OUT, 'ln_resultsB.png') });
  console.log('B results title:', await B.evaluate(() => document.getElementById('resTitle').textContent + ' / ' + document.getElementById('bAgain').textContent));
  console.log(errs.length ? 'ERRORS:\n' + [...new Set(errs)].slice(0, 10).join('\n') : 'no errors');
  await browser.close();
})();
