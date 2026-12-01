// The ready-and-start flow with the REAL PeerJS library and its real meeting-point server (0.peerjs.com), each
// player in a browser of their own.   node tools2/real_sync.js skatt|klassisk     (BASE=https://… for the hosted site)
// The two browsers sit on one machine, so the link between them is short; what this proves is the real sign-in,
// the room being claimed and found, the real data channel (messages may overtake each other on it), and the flow.
const { player, until, sleep, compare, check, summary, at } = require('./synclib.js');
const game = process.argv[2] || 'skatt', BASE = process.env.BASE || 'http://127.0.0.1:8767/';
const URL = BASE + game + '/?rum=t' + Math.random().toString(36).slice(2, 9);
const NEW = game === 'skatt';
const INIT = () => {
  window.__fbAuto = true; window.__fpAuto = true; window.__fbNoDraw = true; window.__fpNoDraw = true; window.__trace = []; window.__rt = {};
  (function rec() {
    requestAnimationFrame(rec); const now = performance.timeOrigin + performance.now();
    const fb = window.__fb, fp = window.__fp;
    if (fb && fb.App && fb.App.state === 'play' && fb.App.live && fb.App.G) { const G = fb.App.G, row = [now, G.time, G.freeze ? 1 : 0]; for (const f of G.fish) { const p = f.body.position; row.push(p.x, p.y, p.z); } window.__trace.push(row); }
    if (fp && fp.G.mode === 'live' && (fp.G.state === 'play' || fp.G.state === 'count') && fp.G.me) { const G = fp.G; window.__trace.push([now, (Date.now() - G.t0) / 1000, G.me.x, G.me.y, G.me.z]); for (const r of fp.Live.players()) (window.__rt[r.peer] = window.__rt[r.peer] || []).push([now, 0, r.x, r.y, r.z]); }
    if (window.__trace.length > 6000) window.__trace.splice(0, 1000);
  })();
};
const READY = () => ((window.__fb && window.__fb.V.ready) || (window.__fp && window.__fp.R.ready)) && window.FiskNet && window.FiskNet.status === 'on';
const st = P => P.page.evaluate(() => {
  const fb = window.__fb, fp = window.__fp, o = { host: FiskNet.isHost, peers: FiskNet.peers().length, status: FiskNet.status, real: !window.__mockPeer && typeof Peer === 'function', me: FiskNet.id };
  if (fb) { const A = fb.App, G = A.G; Object.assign(o, { state: A.state, live: A.live, waiting: A.waiting, freeze: G ? G.freeze : null, scores: G ? G.fish.map(f => f.score).join(',') : '', humans: G ? G.fish.filter(f => f.pl.kind === 'human').length : 0, auto: G ? G.fish.filter(f => f.auto).length : 0, stats: fb.Net.N.stats }); }
  else { const G = fp.G; Object.assign(o, { state: G.state, mode: G.mode, id: G.id, players: fp.Live.players().length, final: G.final ? G.final.list.map(e => e.name + ':' + e.score).join(', ') : '' }); }
  return o;
});
const B1 = NEW ? '#bLive' : '#bLive', RD = NEW ? '#bLiveGo' : '#bLobStart';
(async () => {
  const t0 = Date.now();
  const A = await player(null, URL, 'A', INIT, READY); await A.page.click('.char[data-ch="0"]'); await A.page.fill('#inName', 'Anna');
  const tA = Date.now();
  const B = await player(null, URL, 'B', INIT, READY); await B.page.click(`.char[data-ch="${NEW ? 3 : 2}"]`); await B.page.fill('#inName', 'Bo');
  const met = await until(async () => (await st(A)).peers === 2 && (await st(B)).peers === 2, 30000);
  let a = await st(A), b = await st(B);
  check('real server: two browsers meet on the link', !!met && a.real && b.real && a.host !== b.host, `${URL.split('?')[0]} | A online after ${((tA - t0) / 1000).toFixed(1)} s; real PeerJS: ${a.real}; A holds the room: ${a.host}`);
  await A.page.click(B1); await sleep(400); await A.page.click(RD); await sleep(4000);
  a = await st(A);
  check('one ready, friend in the menu: nothing starts', a.state === 'lobby', `A: ${a.state}`);
  await B.page.click(B1); await sleep(500); await B.page.click(RD);
  const inR = s => NEW ? s.state === 'play' : s.mode === 'live' && (s.state === 'play' || s.state === 'count');
  const both = await until(async () => inR(await st(A)) && inR(await st(B)), 30000);
  a = await st(A); b = await st(B);
  check('both ready: the round starts for both', !!both && (NEW ? a.humans === 2 && ((a.live === 'host' && b.live === 'guest') || (a.live === 'guest' && b.live === 'host')) : a.id === b.id), NEW ? `A ${a.live}, B ${b.live}, ${a.humans} humans` : `round ${a.id}/${b.id}`);
  if (NEW) await until(async () => (await st(A)).freeze === false && (await st(B)).freeze === false, 30000); else await until(async () => (await st(A)).state === 'play' && (await st(B)).state === 'play', 20000);
  await sleep(1500); const m0 = Date.now(); await sleep(9000); const m1 = Date.now();
  a = await st(A); b = await st(B);
  if (NEW) {
    const H = a.live === 'host' ? A : B, Gs = a.live === 'host' ? B : A, hs = a.live === 'host' ? a : b, gs = a.live === 'host' ? b : a;
    const c = compare(await H.page.evaluate(() => window.__trace), await Gs.page.evaluate(() => window.__trace), m0, m1, [3, 6, 9, 12]);
    check('real data channel: the guest\'s sea follows the host\'s', c.n > 50 && c.p95 < 3 && gs.stats.snaps > 100 && hs.auto === 0, `${c.med.toFixed(2)} m typical, ${c.p95.toFixed(2)} m at worst 5%, picture ${c.lag} ms behind (things move ${c.speed.toFixed(1)} m/s); ${gs.stats.snaps} pictures, ${gs.stats.late} arrived out of order and were set aside, longest gap ${Math.round(gs.stats.gap)} ms; biggest picture ${hs.stats.bytes} bytes`);
    await H.page.evaluate(() => { window.__fb.App.G.time = 4; });
  } else {
    const ta = await A.page.evaluate(() => window.__trace), tb = await B.page.evaluate(() => window.__trace), aOnB = await B.page.evaluate(id => window.__rt[id] || [], a.me);
    const c = compare(ta, aOnB, m0, m1, [2]); const cl = []; for (const r of tb) if (r[0] >= m0 && r[0] <= m1) { const h = at(ta, r[0]); if (h) cl.push(Math.abs(h[1] - r[1])); }
    check('real data channel: each sees the other, round clocks agree', c.n > 50 && c.lag < 300 && Math.max(...cl) < 0.2 && a.players === 1 && b.players === 1, `A on B's screen ${c.med.toFixed(0)} units typical (fish move ${c.speed.toFixed(0)} units/s), picture ${c.lag} ms behind; round clocks at most ${Math.max(...cl).toFixed(3)} s apart`);
    await Promise.all([A, B].map(p => p.page.evaluate(() => { window.__fp.G.t0 -= 1000 * Math.max(0, 86 - (Date.now() - window.__fp.G.t0) / 1000); })));
  }
  const done = await until(async () => (await st(A)).state === 'results' && (await st(B)).state === 'results', 40000); await sleep(2500);
  a = await st(A); b = await st(B);
  check('the round ends on both screens with the same scores', !!done && (NEW ? a.scores === b.scores : a.final.split(', ').sort().join() === b.final.split(', ').sort().join()), NEW ? `${a.scores} | ${b.scores}` : `${a.final} | ${b.final}`);
  await A.page.click('#bAgain'); await B.page.click('#bAgain'); await sleep(1500);
  await A.page.click(RD); await B.page.click(RD);
  const again = await until(async () => inR(await st(A)) && inR(await st(B)), 30000);
  check('a second round through the lobby works too', !!again, '');
  // the room holder leaves: how long until the other one holds the room?
  a = await st(A); const stay = a.host ? B : A; await (a.host ? A : B).close(); const t1 = Date.now();
  const took = await until(async () => { const x = await st(stay); return x.host && x.status === 'on'; }, 60000, 250);
  check('room holder leaves: the other takes the room over', !!took, `after ${((Date.now() - t1) / 1000).toFixed(1)} s`);
  await stay.close();
  summary();
})().catch(e => { console.error('TEST CRASHED', String(e).split('\n').slice(0, 5).join('\n')); summary(); process.exit(1); });
