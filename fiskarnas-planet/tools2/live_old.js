// Two players in the hosted copy of the first game, connected through the room layer (net.js) with a stand-in
// for PeerJS. Checks: both see each other, a live round starts for both, positions flow both ways, and when the
// browser holding the room leaves, the other one takes the room over and a newcomer can still join.
const { chromium } = require('playwright');
const path = require('path'), fs = require('fs');
const OUT = path.join(__dirname, '..', 'shots2');
const MOCK = fs.readFileSync(path.join(__dirname, 'mockpeer.js'), 'utf8');
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-backgrounding-occluded-windows', '--disable-renderer-backgrounding'] });
  const ctx = await browser.newContext({ viewport: { width: 640, height: 400 }, locale: 'sv-SE' });
  const errs = [];
  async function open(tag, ch, name) {
    const page = await ctx.newPage();
    await page.route('**/peerjs.min.js', r => r.fulfill({ body: MOCK, contentType: 'application/javascript' }));
    await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    page.on('console', m => { const t = m.text(); if (m.type() === 'error') errs.push(tag + ' ' + t.slice(0, 300)); });
    page.on('pageerror', e => errs.push(tag + ' PAGEERROR: ' + e.message + ' | ' + (e.stack || '').split('\n').slice(1, 4).join(' | ')));
    await page.addInitScript(() => { window.__fpAuto = true; });
    await page.goto('http://127.0.0.1:8767/klassisk/?rum=test42');
    await page.waitForFunction(() => window.__fp && window.__fp.R.ready, null, { timeout: 90000 });
    await page.click(`.char[data-ch="${ch}"]`); await page.fill('#inName', name);
    return page;
  }
  const net = p => p.evaluate(() => ({ status: FiskNet.status, host: FiskNet.isHost, peers: FiskNet.peers().length, link: FiskNet.link() }));
  const st = p => p.evaluate(() => { const f = window.__fp, G = f.G, P = G.me; return { state: G.state, mode: G.mode, t: +G.t.toFixed(1), me: P && { x: P.x | 0, z: P.z | 0, sc: P.score | 0 }, others: f.Live.players().map(r => ({ n: r.name, x: r.x | 0, z: r.z | 0, sc: r.score | 0 })), live: document.getElementById('bLive').textContent.trim(), liveHidden: document.getElementById('bLive').hidden }; });
  const A = await open('A', 0, 'Anna'); await sleep(600);
  const B = await open('B', 2, 'Bo'); await sleep(1500);
  console.log('A net', JSON.stringify(await net(A))); console.log('B net', JSON.stringify(await net(B)));
  await A.bringToFront(); await sleep(700); console.log('A menu', JSON.stringify(await st(A)));
  await A.screenshot({ path: path.join(OUT, 'lo_menuA.png') });
  await A.click('#bLive'); await B.bringToFront(); await B.click('#bLive'); await sleep(1200);
  await A.bringToFront(); await sleep(500); await A.screenshot({ path: path.join(OUT, 'lo_lobbyA.png') });
  console.log('invite field', await A.evaluate(() => document.querySelector('[data-invite-link]').value));
  await A.click('#bLobStart'); await sleep(2500);
  for (let i = 0; i < 8; i++) { await (i % 2 ? A : B).bringToFront(); await sleep(1300); }
  const a1 = await st(A), b1 = await st(B);
  console.log('A', JSON.stringify(a1)); console.log('B', JSON.stringify(b1));
  const ok = a1.state === 'play' && b1.state === 'play' && a1.mode === 'live' && b1.mode === 'live' && a1.others.length === 1 && b1.others.length === 1 && a1.others[0].n === 'Bo' && b1.others[0].n === 'Anna';
  const near = (p, q) => Math.hypot(p.x - q.x, p.z - q.z);
  console.log('LIVE ROUND', ok ? 'OK' : 'FAILED', '| A sees Bo', a1.others[0] && near(a1.others[0], b1.me) | 0, 'units from where Bo is | B sees Anna', b1.others[0] && near(b1.others[0], a1.me) | 0, 'units off');
  await B.bringToFront(); await sleep(400); await B.screenshot({ path: path.join(OUT, 'lo_playB.png') });
  // the browser holding the room leaves: does the other take over, and can a third still join?
  const hostIsA = (await net(A)).host;
  const stay = hostIsA ? B : A; await (hostIsA ? A : B).close();
  await stay.bringToFront(); await sleep(4500);
  console.log('after the room holder left:', JSON.stringify(await net(stay)));
  const C = await open('C', 1, 'Cia'); await sleep(2500);
  console.log('newcomer', JSON.stringify(await net(C)), '| stayer', JSON.stringify(await net(stay)));
  console.log(errs.length ? 'ERRORS:\n' + [...new Set(errs)].slice(0, 10).join('\n') : 'no errors');
  await browser.close();
})();
