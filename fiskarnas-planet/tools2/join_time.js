// Where does a guest's joining time go? Logs PeerJS-level events with times, against the real server.
const { chromium } = require('playwright');
(async () => {
  const code = 't' + Math.random().toString(36).slice(2, 9);
  const browser = await chromium.launch({ proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' }, args: ['--disable-features=WebRtcHideLocalIpsWithMdns', '--disable-background-timer-throttling', '--disable-renderer-backgrounding'] });
  const ctx = await browser.newContext();
  const mk = async tag => {
    const page = await ctx.newPage(); const t0 = Date.now();
    page.on('console', m => { if (/^NET /.test(m.text())) console.log(tag, ((Date.now() - t0) / 1000).toFixed(1) + 's', m.text()); });
    await page.addInitScript(() => {
      // wrap Peer once it exists, to log what happens and when
      let P; Object.defineProperty(window, 'Peer', { configurable: true, get() { return P; }, set(v) {
        P = function (...a) { const p = new v(...a); console.log('NET new Peer', a[0] ? 'room-id' : 'own-id');
          for (const e of ['open', 'error', 'disconnected', 'close']) p.on(e, x => console.log('NET peer ' + e, x && x.type ? x.type : ''));
          const c0 = p.connect.bind(p); p.connect = (...b) => { const c = c0(...b); console.log('NET connect()'); c.on('open', () => console.log('NET conn open')); c.on('close', () => console.log('NET conn close')); c.on('error', er => console.log('NET conn error', er && er.type));
            const pc = () => c.peerConnection; const iv = setInterval(() => { const x = pc(); if (x) { console.log('NET ice', x.iceGatheringState, x.iceConnectionState); if (x.iceConnectionState === 'connected' || x.iceConnectionState === 'completed' || x.iceConnectionState === 'failed') clearInterval(iv); } }, 2000); return c; };
          return p; };
      } });
    });
    await page.goto('http://127.0.0.1:8767/net_test.html?rum=' + code);
    return page;
  };
  const A = await mk('A'); await A.waitForFunction(() => window.FiskNet && FiskNet.status === 'on', null, { timeout: 30000 });
  const B = await mk('B'); await B.waitForFunction(() => window.FiskNet && FiskNet.status === 'on', null, { timeout: 60000 }).catch(() => console.log('B never on'));
  await new Promise(r => setTimeout(r, 1500));
  console.log('A peers', await A.evaluate(() => FiskNet.peers().length), 'B peers', await B.evaluate(() => FiskNet.peers().length));
  await browser.close();
})();
