// The live flow of the new game, end to end, with each player in a browser of their own and a slow, uneven
// "network" in between: the lobby and its ready button, the start handshake, how closely the guest's picture of
// the sea follows the host's, the end of a round, a slow device, three players, and people leaving.
const { Bridge, player, until, sleep, compare, check, summary } = require('./synclib.js');
const URL = 'http://127.0.0.1:8767/skatt/?rum=sync' + Math.random().toString(36).slice(2, 7);
const INIT = () => {
  window.__fbAuto = true; window.__fbNoDraw = !window.__draw; window.__trace = []; window.__marks = [];
  let cur = null;
  (function rec() {
    requestAnimationFrame(rec);
    const fb = window.__fb; if (!fb || !fb.App) return; const A = fb.App, G = A.G, now = performance.timeOrigin + performance.now();
    if (A.state !== 'play' || !A.live || !G) { cur = null; return; }
    if (!cur) { cur = { enter: now }; window.__marks.push(cur); }
    if (!A.waiting && !cur.go) cur.go = now;
    if (!G.freeze && !cur.free) cur.free = now;
    const row = [now, G.time, G.freeze ? 1 : 0]; for (const f of G.fish) { const p = f.body.position; row.push(p.x, p.y, p.z); }
    window.__trace.push(row); if (window.__trace.length > 5000) window.__trace.splice(0, 1000);
  })();
};
const READY = () => window.__fb && window.__fb.V.ready;
const st = P => P.page.evaluate(() => {
  const fb = window.__fb, A = fb.App, G = A.G, N = fb.Net.N, q = s => document.querySelector(s);
  return { state: A.state, live: A.live, waiting: A.waiting, host: FiskNet.isHost, peers: FiskNet.peers().length, ready: N.ready, role: N.role,
    rows: [...document.querySelectorAll('#lbPeers li')].map(li => li.querySelector('.nm').textContent + ' = ' + li.querySelector('.st').textContent),
    away: q('#lbAway').hidden ? '' : q('#lbAway').textContent, note: q('#lbNote').textContent, btn: q('#bLiveGo').textContent + (q('#bLiveGo').disabled ? ' (disabled)' : ''), force: !q('#bLiveForce').hidden,
    tLive: q('#tLive').textContent, count: q('#count').hidden ? '' : q('#count').textContent, feed: q('#hFeed') ? q('#hFeed').textContent : '',
    time: G ? G.time : null, freeze: G ? G.freeze : null, phase: G ? G.phase : null,
    fish: G ? G.fish.map(f => ({ ch: f.c.id, kind: f.pl.kind, net: f.pl.net || '', auto: !!f.auto, score: f.score })) : null, stats: N.stats, id: FiskNet.id };
});
const trace = P => P.page.evaluate(() => window.__trace);
const marks = P => P.page.evaluate(() => window.__marks[window.__marks.length - 1] || {});
const fmt = c => `${c.med.toFixed(2)} m typical, ${c.p95.toFixed(2)} m at worst 5% (things move ${c.speed.toFixed(1)} m/s; picture ${c.lag} ms behind; ${c.medLag.toFixed(2)} m once that delay is taken out; host ${c.fpsRef.toFixed(0)} fps, guest ${c.fpsCopy.toFixed(0)} fps)`;
const ALL = [3, 6, 9, 12];
(async () => {
  const net = new Bridge({ lat: 40, jit: 10 });
  const A = await player(net, URL, 'A', INIT, READY); await A.page.click('.char[data-ch="0"]'); await A.page.fill('#inName', 'Anna');
  const B = await player(net, URL, 'B', INIT, READY); await B.page.click('.char[data-ch="3"]'); await B.page.fill('#inName', 'Bo');
  await until(async () => (await st(A)).peers === 2 && (await st(B)).peers === 2, 15000);
  let a = await st(A), b = await st(B);
  check('two browsers find each other on the link', a.peers === 2 && b.peers === 2 && a.host && !b.host, `A holds the room: ${a.host}`);

  // ---- 1. the reported bug: one in the lobby, the friend still in the menu
  await A.page.click('#bLive'); await sleep(600); await A.page.click('#bLiveGo'); await sleep(5000);
  a = await st(A); b = await st(B);
  check('friend still in the menu: no round starts', a.state === 'lobby' && b.state === 'menu', `A: ${a.state}, list [${a.rows.join('; ')}], note "${a.note}"`);
  check('lobby lists only people in the lobby, names the others apart', a.rows.length === 1 && /Bo/.test(a.away), `"${a.away}"`);
  check('the friend in the menu sees someone is waiting', /Anna/.test(b.tLive), `Live button: "${b.tLive}"`);

  // ---- 2. friend comes in but is not ready; then ready
  await B.page.click('#bLive'); await sleep(3600);
  a = await st(A); b = await st(B);
  check('both in the lobby, one not ready: still no start', a.state === 'lobby' && b.state === 'lobby', `A sees [${a.rows.join('; ')}], note "${a.note}"`);
  const tReady = Date.now(); await B.page.click('#bLiveGo');
  const inPlay = await until(async () => (await st(A)).state === 'play' && (await st(B)).state === 'play', 20000);
  a = await st(A); b = await st(B);
  check('both ready: the round starts on both screens', !!inPlay && a.live === 'host' && b.live === 'guest', `after ${((Date.now() - tReady) / 1000).toFixed(1)} s; A ${a.live}, B ${b.live}`);
  check('both players are in the same round as humans', a.fish && a.fish.filter(f => f.kind === 'human').length === 2 && a.fish.filter(f => f.kind === 'bot').length === 2, a.fish ? a.fish.map(f => f.kind).join(',') : '');
  await until(async () => (await st(A)).freeze === false && (await st(B)).freeze === false, 20000);
  let ma = await marks(A), mb = await marks(B);
  check('countdown starts together and the sea is let go together', ma.go && mb.go && Math.abs(ma.go - mb.go) < 400 && Math.abs(ma.free - mb.free) < 400,
    `countdown began ${Math.round(mb.go - ma.go)} ms apart, swimming began ${Math.round(mb.free - ma.free)} ms apart (network set to ${net.o.lat}+0..${net.o.jit} ms each way)`);

  // ---- 3. how closely the guest's sea follows the host's, at three kinds of network
  const measure = async (label, o, secs) => {
    net.set(o); await sleep(1500); const t0 = Date.now(); await sleep(secs * 1000); const t1 = Date.now();
    const ta = await trace(A), tb = await trace(B), c = compare(ta, tb, t0, t1, ALL);
    const clock = []; for (const r of tb) if (r[0] >= t0 && r[0] <= t1) { const h = require('./synclib.js').at(ta, r[0]); if (h) clock.push(Math.abs(h[1] - r[1])); }
    const cl = clock.length ? Math.max(...clock) : NaN;
    return { c, cl, label };
  };
  const m1 = await measure('good connection (40 ms each way)', { lat: 40, jit: 10, stallEvery: 0, stallFor: 0 }, 9);
  check('positions agree: ' + m1.label, m1.c.n > 20 && m1.c.p95 < 4 && m1.c.medLag < 0.8, fmt(m1.c) + `; round clock at most ${m1.cl.toFixed(2)} s apart`);
  const m2 = await measure('mobile-like (120 ms each way, uneven, messages overtaking)', { lat: 120, jit: 60 }, 9);
  check('positions agree: ' + m2.label, m2.c.n > 20 && m2.c.p95 < 7 && m2.c.medLag < 1.2, fmt(m2.c) + `; round clock at most ${m2.cl.toFixed(2)} s apart`);
  const m3 = await measure('bad (250 ms each way, uneven, a 400 ms freeze every 4 s)', { lat: 250, jit: 80, stallEvery: 4000, stallFor: 400 }, 10);
  check('positions agree: ' + m3.label, m3.c.n > 20 && m3.c.p95 < 12 && m3.c.medLag < 2, fmt(m3.c) + `; round clock at most ${m3.cl.toFixed(2)} s apart`);
  net.set({ lat: 40, jit: 10, stallEvery: 0, stallFor: 0 });
  a = await st(A); b = await st(B);
  const gf = a.fish.find(f => f.net === b.id), gi = a.fish.indexOf(gf), tr = await trace(A);
  let path = 0; for (let i = 1; i < tr.length; i++) path += Math.hypot(tr[i][3 + gi * 3] - tr[i - 1][3 + gi * 3], tr[i][4 + gi * 3] - tr[i - 1][4 + gi * 3], tr[i][5 + gi * 3] - tr[i - 1][5 + gi * 3]);
  check('the guest steers their own fish on the host (no computer took it over)', gf && !gf.auto && a.state === 'play' && path > 30, `the guest's fish swam ${path.toFixed(0)} m on the host's screen; taken over: ${gf && gf.auto}`);
  check('pictures arrive in order and fit the channel', b.stats.snaps > 100 && a.stats.bytes < 15000, `guest drew ${b.stats.snaps} pictures, set ${b.stats.late} late ones aside, longest gap ${Math.round(b.stats.gap)} ms; biggest picture ${a.stats.bytes} bytes; largest message through the bridge ${net.stats.big} bytes`);

  // ---- 4. the end of the round
  const finish = async (pl) => {
    await A.page.evaluate(() => { window.__fb.App.G.time = 4; });
    const done = await until(async () => { for (const p of pl) if ((await st(p)).state !== 'results') return false; return true; }, 30000);
    if (!done) { const x = []; for (const p of pl) { const y = await st(p); x.push(p.tag + ':' + y.state + '/' + y.phase); } check('round reaches the results on every screen', false, x.join(' ')); throw new Error('stuck before the results'); }
    return done;
  };
  let sc = await until(async () => { const x = await st(A); return x.time < 5 && x.time > 0.5 ? x : null; }, 100).catch(() => null);
  const done1 = await finish([A, B]);
  a = await st(A); b = await st(B);
  const sa = a.fish.map(f => f.score).join(','), sb = b.fish.map(f => f.score).join(',');
  check('the round ends on both screens with the same scores', !!done1 && sa === sb, `host ${sa} | guest ${sb}`);
  const titles = [await A.page.evaluate(() => document.getElementById('resTitle').textContent), await B.page.evaluate(() => document.getElementById('resTitle').textContent)];
  console.log('      results titles:', titles.join(' / '));

  // ---- 5. again, with a slow device as the guest: the host has to wait for it
  await A.page.click('#bAgain'); await B.page.click('#bAgain'); await sleep(1200);
  a = await st(A); b = await st(B);
  check('"play again" leads back to the lobby, nobody ready yet', a.state === 'lobby' && b.state === 'lobby' && !a.ready && !b.ready, `[${a.rows.join('; ')}]`);
  await B.page.evaluate(() => { window.__fbSlow = 6000; });
  await A.page.click('#bLiveGo'); await B.page.click('#bLiveGo');
  await until(async () => (await st(A)).state === 'play', 15000); await sleep(2500);
  a = await st(A); b = await st(B);
  check('slow device: the host waits instead of starting alone', a.state === 'play' && a.waiting === true && a.freeze === true, `host shows "${a.count}", guest state ${b.state}`);
  await until(async () => (await st(A)).freeze === false && (await st(B)).freeze === false, 30000);
  ma = await marks(A); mb = await marks(B); await sleep(9500);
  a = await st(A); b = await st(B);
  const gf2 = a.fish.find(f => f.net === b.id);
  check('slow device: both start together once it is ready, guest keeps their fish', ma.go && mb.go && Math.abs(ma.go - mb.go) < 500 && gf2 && !gf2.auto && b.state === 'play',
    `host waited ${((ma.go - ma.enter) / 1000).toFixed(1)} s; countdown ${Math.round(mb.go - ma.go)} ms apart; guest fish taken over: ${gf2 && gf2.auto}`);
  await B.page.evaluate(() => { window.__fbSlow = 0; });
  await finish([A, B]);

  // ---- 6. a tab that is hidden stops being ready
  await A.page.click('#bAgain'); await B.page.click('#bAgain'); await sleep(1000);
  await B.page.click('#bLiveGo'); await sleep(500);
  await B.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await A.page.click('#bLiveGo'); await sleep(4500);
  a = await st(A); b = await st(B);
  check('hidden tab: it loses its ready mark and nothing starts', a.state === 'lobby' && b.state === 'lobby' && !b.ready, `A sees [${a.rows.join('; ')}]`);
  await B.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await A.page.click('#bLiveGo'); await sleep(600);      // A not ready again, for the next part

  // ---- 7. three players: start without the one who is not ready, then all three
  const C = await player(net, URL, 'C', INIT, READY); await C.page.click('.char[data-ch="1"]'); await C.page.fill('#inName', 'Cia');
  await until(async () => (await st(C)).peers === 3, 15000);
  await C.page.click('#bLive'); await sleep(800);
  await A.page.click('#bLiveGo'); await B.page.click('#bLiveGo'); await sleep(4500);
  a = await st(A); let c = await st(C);
  check('three in the lobby, one not ready: no automatic start, the holder gets a "start without" button', a.state === 'lobby' && a.force, `A sees [${a.rows.join('; ')}], note "${a.note}"`);
  await A.page.click('#bLiveForce');
  await until(async () => (await st(A)).state === 'play' && (await st(B)).state === 'play', 20000); await sleep(1500);
  a = await st(A); b = await st(B); c = await st(C);
  check('"start without": the two ready ones play, the third stays in the lobby', a.state === 'play' && b.state === 'play' && c.state === 'lobby' && a.fish.filter(f => f.kind === 'human').length === 2, `C: ${c.state}, note "${c.note}", button "${c.btn}"`);
  await until(async () => (await st(A)).freeze === false, 20000); await sleep(1000);
  await finish([A, B]);
  await A.page.click('#bAgain'); await B.page.click('#bAgain'); await sleep(1200);
  await A.page.click('#bLiveGo'); await B.page.click('#bLiveGo'); await C.page.click('#bLiveGo');
  const three = await until(async () => (await st(A)).state === 'play' && (await st(B)).state === 'play' && (await st(C)).state === 'play', 25000);
  await until(async () => (await st(A)).freeze === false && (await st(C)).freeze === false, 25000);
  const t0 = Date.now(); await sleep(7000); const t1 = Date.now();
  a = await st(A); c = await st(C);
  const c3 = compare(await trace(A), await trace(C), t0, t1, ALL);
  check('three players in one round', !!three && a.fish.filter(f => f.kind === 'human').length === 3 && a.fish.every(f => !f.auto), a.fish.map(f => f.kind + (f.auto ? '(auto)' : '')).join(','));
  check('third player\'s picture agrees with the host too', c3.n > 15 && c3.p95 < 6, fmt(c3));

  // ---- 8. a guest leaves mid-round: a computer fish takes over, the others play on
  const snapsB = (await st(B)).stats.snaps;
  await C.close(); await sleep(7000);          // gone without a goodbye (the bridge passes none on): only the silence gives it away
  a = await st(A); b = await st(B);
  const cf = a.fish.find(f => f.net === c.id);
  check('guest leaves: a computer fish takes over, the round goes on', cf && cf.auto && a.state === 'play' && b.state === 'play' && b.stats.snaps > snapsB + 40, `left fish auto: ${cf && cf.auto}; feed on the host: "${a.feed.slice(-60)}"`);

  // ---- 9. the room holder leaves mid-round: the guest is told and takes the room over
  await A.close();
  const back = await until(async () => { const x = await st(B); return x.state === 'menu' ? x : null; }, 15000);
  const took = await until(async () => { const x = await st(B); return x.host ? x : null; }, 30000);
  check('room holder leaves: the guest returns to the menu and takes the room over', !!back && !!took, `back in menu: ${!!back}; holds the room: ${!!took}`);
  await B.close();
  summary();
})().catch(e => { console.error('TEST CRASHED', e); summary(); process.exit(1); });
