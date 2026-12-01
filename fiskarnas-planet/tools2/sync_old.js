// The live flow of the first game ("eat and grow"), each player in a browser of their own with a slow, uneven
// "network" in between. Nobody is the server in this game: each screen runs its own fish and tells the others.
// Checked: the lobby and its ready button, a start that everyone joins, clocks on the devices that disagree by
// seconds, how closely each player sees the others, shared prey, final scores, jumping in, three players, leaving.
const { Bridge, player, until, sleep, compare, check, summary, at } = require('./synclib.js');
const URL = 'http://127.0.0.1:8767/klassisk/?rum=sync' + Math.random().toString(36).slice(2, 7);
const INIT = skew => {
  if (skew) { const D = Date.now.bind(Date); Date.now = () => D() + skew; }          // this device's clock is wrong by this much
  window.__fpAuto = true; window.__fpNoDraw = !window.__draw; window.__trace = []; window.__rt = {};
  (function rec() {
    requestAnimationFrame(rec);
    const f = window.__fp; if (!f) return; const G = f.G;
    if (G.mode !== 'live' || (G.state !== 'play' && G.state !== 'count') || !G.me) return;
    const now = performance.timeOrigin + performance.now();
    window.__trace.push([now, G.t, G.me.x, G.me.y, G.me.z]); if (window.__trace.length > 6000) window.__trace.splice(0, 1000);
    for (const r of f.Live.players()) { const a = window.__rt[r.peer] || (window.__rt[r.peer] = []); a.push([now, 0, r.x, r.y, r.z]); if (a.length > 6000) a.splice(0, 1000); }
  })();
};
const READY = () => window.__fp && window.__fp.R.ready;
const st = P => P.page.evaluate(() => {
  const f = window.__fp, G = f.G, q = s => document.querySelector(s);
  return { state: G.state, mode: G.mode, id: G.id, seed: G.seed, t: (Date.now() - G.t0) / 1000, ready: G.ready, me: f.Live.me, peers: FiskNet.peers().length, host: FiskNet.isHost,
    rows: [...document.querySelectorAll('#lobPeers li')].map(li => li.querySelector('.nm').textContent + ' = ' + li.querySelector('.st').textContent),
    away: q('#lobAway').hidden ? '' : q('#lobAway').textContent, note: q('#lobStatus').hidden ? '' : q('#lobStatus').textContent, btn: q('#bLobStart').textContent + (q('#bLobStart').disabled ? ' (disabled)' : ''), force: !q('#bLobForce').hidden,
    liveN: q('#liveN').textContent, players: f.Live.players().map(r => r.peer), score: G.me ? Math.round(G.me.score) : null,
    final: G.final ? { score: G.final.score, list: G.final.list.map(e => e.name + ':' + e.score) } : null, prey: f.world.fish.slice(0, f.world.n).filter(x => !x.gone).map(x => x.id), gone: f.world.eaten.size };
});
const fmt = c => `${c.med.toFixed(0)} units typical, ${c.p95.toFixed(0)} at worst 5% (fish move ${c.speed.toFixed(0)} units/s; picture ${c.lag} ms behind; ${c.medLag.toFixed(0)} units once that delay is taken out; ${c.fpsRef.toFixed(0)}/${c.fpsCopy.toFixed(0)} fps)`;
const inRound = s => s.mode === 'live' && (s.state === 'play' || s.state === 'count');
(async () => {
  const net = new Bridge({ lat: 40, jit: 10 });
  const SKEW = 7000;
  const A = await player(net, URL, 'A', INIT, READY, null, 0); await A.page.click('.char[data-ch="0"]'); await A.page.fill('#inName', 'Anna');
  const B = await player(net, URL, 'B', INIT, READY, null, SKEW); await B.page.click('.char[data-ch="2"]'); await B.page.fill('#inName', 'Bo');
  await until(async () => (await st(A)).peers === 2 && (await st(B)).peers === 2, 15000);
  let a = await st(A), b = await st(B);
  check('two browsers find each other on the link', a.peers === 2 && b.peers === 2, `B's clock is ${SKEW / 1000} s ahead of A's`);

  // ---- 1. one in the lobby and ready, the friend still in the menu
  await A.page.click('#bLive'); await sleep(500); await A.page.click('#bLobStart'); await sleep(5000);
  a = await st(A); b = await st(B);
  check('friend still in the menu: no round starts', a.state === 'lobby' && b.state === 'menu', `A: ${a.state}, list [${a.rows.join('; ')}]`);
  check('lobby lists only people in the lobby, names the others apart', a.rows.length === 1 && /BO/i.test(a.away), `"${a.away}"`);
  check('the friend in the menu sees someone is waiting', /ANNA/i.test(b.liveN), `Live button: "${b.liveN}"`);

  // ---- 2. friend comes in, not ready; then ready
  await B.page.click('#bLive'); await sleep(3600);
  a = await st(A); b = await st(B);
  check('both in the lobby, one not ready: still no start', a.state === 'lobby' && b.state === 'lobby', `A sees [${a.rows.join('; ')}], note "${a.note}"`);
  const tR = Date.now(); await B.page.click('#bLobStart');
  const both = await until(async () => inRound(await st(A)) && inRound(await st(B)), 20000);
  a = await st(A); b = await st(B);
  check('both ready: one round starts and both are in it', !!both && a.id === b.id && a.seed === b.seed && a.id, `after ${((Date.now() - tR) / 1000).toFixed(1)} s; round ${a.id}/${b.id}, same sea: ${a.seed === b.seed}`);
  await until(async () => (await st(A)).state === 'play' && (await st(B)).state === 'play', 15000);

  // ---- 3. how closely each sees the other, and whether the round clocks agree although the device clocks do not
  const measure = async (label, o, secs) => {
    net.set(o); await sleep(1500); const t0 = Date.now(); await sleep(secs * 1000); const t1 = Date.now();
    const ta = await A.page.evaluate(() => window.__trace), tb = await B.page.evaluate(() => window.__trace);
    const aOnB = await B.page.evaluate(id => window.__rt[id] || [], a.me), bOnA = await A.page.evaluate(id => window.__rt[id] || [], b.me);
    const c1 = compare(ta, aOnB, t0, t1, [2]), c2 = compare(tb, bOnA, t0, t1, [2]);
    const cl = []; for (const r of tb) if (r[0] >= t0 && r[0] <= t1) { const h = at(ta, r[0]); if (h) cl.push(Math.abs(h[1] - r[1])); }
    return { c1, c2, clock: cl.length ? Math.max(...cl) : NaN };
  };
  const m1 = await measure('good', { lat: 40, jit: 10, stallEvery: 0, stallFor: 0 }, 8);
  check('each sees the other: good connection (40 ms each way)', m1.c1.n > 20 && m1.c2.n > 20 && m1.c1.lag < 400, 'A on B\'s screen: ' + fmt(m1.c1) + ' || B on A\'s screen: ' + fmt(m1.c2));
  check('round clocks agree although the device clocks are 7 s apart', m1.clock < 0.25, `round clocks at most ${m1.clock.toFixed(3)} s apart`);
  const m2 = await measure('mobile', { lat: 120, jit: 60 }, 8);
  check('each sees the other: mobile-like (120 ms each way, uneven)', m2.c1.n > 20 && m2.c1.lag < 600, 'A on B\'s screen: ' + fmt(m2.c1) + `; round clocks ${m2.clock.toFixed(3)} s apart`);
  const m3 = await measure('bad', { lat: 250, jit: 80, stallEvery: 4000, stallFor: 400 }, 9);
  check('each sees the other: bad (250 ms each way, uneven, freezes)', m3.c1.n > 20 && m3.c1.lag < 900, 'A on B\'s screen: ' + fmt(m3.c1) + `; round clocks ${m3.clock.toFixed(3)} s apart`);
  net.set({ lat: 40, jit: 10, stallEvery: 0, stallFor: 0 }); await sleep(2500);
  // the prey still swimming must be the same fish on both screens (bar the ones eaten this instant or just crossing the rim)
  let worst = 0, seen = 0, eatenN = 0;
  for (let i = 0; i < 6; i++) {
    [a, b] = await Promise.all([st(A), st(B)]);
    const sa = new Set(a.prey), sb = new Set(b.prey), diff = a.prey.filter(x => !sb.has(x)).length + b.prey.filter(x => !sa.has(x)).length;
    worst = Math.max(worst, diff); seen = Math.max(seen, a.prey.length); eatenN = Math.max(eatenN, a.gone, b.gone); await sleep(700);
  }
  check('the same prey is left on both screens', seen > 50 && eatenN > 3 && worst <= Math.max(6, seen * 0.03), `about ${seen} prey swimming, ${eatenN} eaten so far; at most ${worst} differ between the screens at any one look`);

  // ---- 4. the end of the round and the scores each shows for the other
  const finish = async pl => {
    await Promise.all(pl.map(p => p.page.evaluate(() => { window.__fp.G.t0 -= 1000 * Math.max(0, 86 - window.__fp.G.t); })));
    const done = await until(async () => { for (const p of pl) if ((await st(p)).state !== 'results') return false; return true; }, 30000);
    if (!done) { check('round reaches the results on every screen', false, (await Promise.all(pl.map(async p => p.tag + ':' + (await st(p)).state))).join(' ')); throw new Error('stuck before the results'); }
    await sleep(2500);
  };
  await finish([A, B]);
  a = await st(A); b = await st(B);
  const has = (s, name, score) => s.final.list.some(e => e.toUpperCase() === (name + ':' + score).toUpperCase());
  check('final scores match on both screens', has(a, 'BO', b.final.score) && has(b, 'ANNA', a.final.score), `A's board ${a.final.list.join(', ')} | B's board ${b.final.list.join(', ')}`);

  // ---- 5. a hidden tab stops being ready
  await A.page.click('#bAgain'); await B.page.click('#bAgain'); await sleep(1000);
  a = await st(A); b = await st(B);
  check('"play again" leads back to the lobby, nobody ready yet', a.state === 'lobby' && b.state === 'lobby' && !a.ready && !b.ready, `[${a.rows.join('; ')}]`);
  await B.page.click('#bLobStart'); await sleep(400);
  await B.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => true }); document.dispatchEvent(new Event('visibilitychange')); });
  await A.page.click('#bLobStart'); await sleep(4500);
  a = await st(A); b = await st(B);
  check('hidden tab: it loses its ready mark and nothing starts', a.state === 'lobby' && b.state === 'lobby' && !b.ready, `A sees [${a.rows.join('; ')}]`);
  await B.page.evaluate(() => { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); document.dispatchEvent(new Event('visibilitychange')); });
  await A.page.click('#bLobStart'); await sleep(500);          // A not ready again

  // ---- 6. three players: start without the one who is not ready; that one jumps in later
  const C = await player(net, URL, 'C', INIT, READY, null, -4000); await C.page.click('.char[data-ch="1"]'); await C.page.fill('#inName', 'Cia');
  await until(async () => (await st(C)).peers === 3, 15000);
  await C.page.click('#bLive'); await sleep(800);
  await A.page.click('#bLobStart'); await B.page.click('#bLobStart'); await sleep(4500);
  a = await st(A); b = await st(B); let c = await st(C);
  check('three in the lobby, one not ready: no automatic start, a "start without" button appears', a.state === 'lobby' && b.state === 'lobby' && a.force, `A sees [${a.rows.join('; ')}], note "${a.note}"`);
  await A.page.click('#bLobForce');
  await until(async () => inRound(await st(A)) && inRound(await st(B)), 15000); await sleep(1500);
  a = await st(A); b = await st(B); c = await st(C);
  check('"start without": the two ready ones play, the third stays in the lobby', inRound(a) && inRound(b) && a.id === b.id && c.state === 'lobby', `C: ${c.state}, note "${c.note}", button "${c.btn}"`);
  await sleep(4500); await C.page.click('#bLobStart');
  const jumped = await until(async () => { const x = await st(C); return inRound(x) ? x : null; }, 10000);
  await sleep(2500); a = await st(A); c = await st(C);
  check('the third jumps into the round that is on', !!jumped && c.id === a.id && Math.abs(c.t - a.t) < 0.4 && a.players.length === 2, `C in round ${c.id} (A in ${a.id}); round clocks ${Math.abs(c.t - a.t).toFixed(2)} s apart (C's device clock is 4 s behind); A sees ${a.players.length} others`);
  await finish([A, B, C]);

  // ---- 7. all three ready: one start, everyone in it
  await A.page.click('#bAgain'); await B.page.click('#bAgain'); await C.page.click('#bAgain'); await sleep(1200);
  await A.page.click('#bLobStart'); await B.page.click('#bLobStart'); await C.page.click('#bLobStart');
  const three = await until(async () => inRound(await st(A)) && inRound(await st(B)) && inRound(await st(C)), 25000);
  await until(async () => (await st(A)).state === 'play' && (await st(C)).state === 'play', 15000); await sleep(3000);
  a = await st(A); b = await st(B); c = await st(C);
  check('three players ready: one round, all three in it', !!three && a.id === b.id && b.id === c.id && a.players.length === 2 && c.players.length === 2, `rounds ${a.id}/${b.id}/${c.id}; clocks ${Math.max(Math.abs(a.t - b.t), Math.abs(a.t - c.t)).toFixed(2)} s apart at most`);

  // ---- 8. someone leaves mid-round: the others play on
  // A also holds the room, and goes without a goodbye: the other two have to notice the silence, rebuild the room and find each other
  const tL = Date.now(); await A.close(); await sleep(1500);
  b = await st(B); c = await st(C);
  const alone = inRound(b) && inRound(c);
  const again = await until(async () => { const x = await st(B), y = await st(C); return inRound(x) && inRound(y) && x.players.length === 1 && y.players.length === 1 && x.peers === 2; }, 40000, 250);
  b = await st(B); c = await st(C);
  check('the room holder vanishes mid-round: the others play on and find each other again', alone && !!again && b.id === c.id, `both kept playing; back in touch after ${((Date.now() - tL) / 1000).toFixed(1)} s; B sees ${b.players.length} other, C sees ${c.players.length}`);
  await B.close(); await C.close();
  summary();
})().catch(e => { console.error('TEST CRASHED', String(e).split('\n')[0]); summary(); process.exit(1); });
