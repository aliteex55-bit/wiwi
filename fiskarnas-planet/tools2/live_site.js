// The same two-player check, but with the real PeerJS library and its real meeting-point server (0.peerjs.com).
// Both pages run in one browser here, so the link between them is local; what this proves is the sign-in to the
// server, the room name being claimed and found, the connection opening and game data flowing through net.js.
const { chromium } = require('playwright');
const path = require('path');
const OUT = path.join(__dirname, '..', 'shots2');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const game = process.argv[2] || 'skatt', code = 't' + Math.random().toString(36).slice(2, 9);
  const browser = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' },
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding', '--disable-features=WebRtcHideLocalIpsWithMdns'] });
  const ctx = await browser.newContext({ viewport: { width: 760, height: 460 }, locale: 'sv-SE' });
  const errs = [];
  async function open(tag, ch, name) {
    const page = await ctx.newPage();
    await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    page.on('console', m => { const t = m.text(); if (m.type() === 'error') errs.push(tag + ' ' + t.slice(0, 300)); });
    page.on('pageerror', e => errs.push(tag + ' PAGEERROR: ' + e.message));
    page.on('websocket', ws => console.log(tag, 'websocket', ws.url().replace(/token=[^&]+/, 'token=…').slice(0, 90)));
    await page.addInitScript(() => { window.__fbAuto = true; window.__fpAuto = true; });
    const t0 = Date.now();
    await page.goto((process.env.BASE || 'http://127.0.0.1:8767/') + game + '/?rum=' + code);
    await page.waitForFunction(() => (window.__fb && window.__fb.V.ready) || (window.__fp && window.__fp.R.ready), null, { timeout: 120000 });
    await page.waitForFunction(() => window.FiskNet && window.FiskNet.status !== 'connecting', null, { timeout: 40000 }).catch(() => errs.push(tag + ' never left "connecting"'));
    console.log(tag, 'net after', ((Date.now() - t0) / 1000).toFixed(1), 's:', JSON.stringify(await page.evaluate(() => ({ status: FiskNet.status, host: FiskNet.isHost, peers: FiskNet.peers().length, realPeerJS: !window.__mockPeer && typeof Peer === 'function' }))));
    await page.click(`.char[data-ch="${ch}"]`); await page.fill('#inName', name);
    return page;
  }
  const net = p => p.evaluate(() => ({ status: FiskNet.status, host: FiskNet.isHost, peers: FiskNet.peers().length }));
  const A = await open('A', 0, 'Anna');
  const B = await open('B', 3, 'Bo');
  await sleep(2500);
  console.log('A', JSON.stringify(await net(A)), '| B', JSON.stringify(await net(B)));
  if (game === 'skatt') {
    const st = p => p.evaluate(() => { const A = window.__fb.App, G = A.G; return { state: A.state, live: A.live, t: G && +G.t.toFixed(1), fish: G && G.fish.map(f => f.c.id + '@' + f.body.position.x.toFixed(0) + ',' + f.body.position.z.toFixed(0)) }; });
    await A.bringToFront(); await A.click('#bLive'); await B.bringToFront(); await sleep(300); await B.click('#bLive'); await sleep(1500);
    await A.bringToFront(); await sleep(500); console.log('A start button:', await A.evaluate(() => document.getElementById('bLiveGo').textContent + (document.getElementById('bLiveGo').disabled ? ' (disabled)' : '')));
    await A.click('#bLiveGo');
    for (let i = 0; i < 14; i++) { await (i % 2 ? A : B).bringToFront(); await sleep(1400); }
    const a = await st(A), b = await st(B);
    console.log('A', JSON.stringify(a)); console.log('B', JSON.stringify(b));
    console.log('REAL LIVE', a.state === 'play' && b.state === 'play' && a.live === 'host' && b.live === 'guest' && b.t > 1 ? 'OK' : 'FAILED');
    await B.bringToFront(); await sleep(800); await B.screenshot({ path: path.join(OUT, 'real_playB.png') });
  }
  // the room holder leaves: how long until the other one holds the room?
  const hostIsA = (await net(A)).host, stay = hostIsA ? B : A; await (hostIsA ? A : B).close();
  const t1 = Date.now(); await stay.bringToFront();
  await stay.waitForFunction(() => FiskNet.status === 'on' && FiskNet.isHost, null, { timeout: 60000 }).then(() => console.log('took the room over after', ((Date.now() - t1) / 1000).toFixed(1), 's')).catch(() => console.log('did NOT take the room over within 60 s:', 'status unknown'));
  console.log(errs.length ? 'ERRORS:\n' + [...new Set(errs)].slice(0, 10).join('\n') : 'no errors');
  await browser.close();
})();
