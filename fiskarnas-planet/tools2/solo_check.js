// Nothing else broke: the front page loads, and a solo round starts and runs in both games (drawing on).
const { Bridge, player, sleep, check, summary } = require('./synclib.js');
(async () => {
  const net = new Bridge({});
  const INIT = () => { window.__fbAuto = true; window.__fpAuto = true; };
  const S = await player(net, 'http://127.0.0.1:8767/skatt/?rum=solo1', 'S', INIT, () => window.__fb && window.__fb.V.ready, { width: 700, height: 420 });
  await S.page.click('#bPlay'); await sleep(9000);
  const s = await S.page.evaluate(() => { const A = window.__fb.App, G = A.G; return { state: A.state, live: A.live, waiting: A.waiting, time: G.time, freeze: G.freeze, moved: Math.hypot(A.me.body.velocity.x, A.me.body.velocity.z) }; });
  check('new game: a solo round starts and runs', s.state === 'play' && !s.live && !s.waiting && s.freeze === false && s.time < 119.5, JSON.stringify(s));
  await S.close();
  const K = await player(net, 'http://127.0.0.1:8767/klassisk/?rum=solo1', 'K', INIT, () => window.__fp && window.__fp.R.ready, { width: 700, height: 420 });
  await K.page.click('#bPlay'); await sleep(8000);
  const k = await K.page.evaluate(() => { const G = window.__fp.G; return { state: G.state, mode: G.mode, t: +G.t.toFixed(1), score: Math.round(G.me.score) }; });
  check('first game: a solo round starts and runs', k.state === 'play' && k.mode === 'solo' && k.t > 2, JSON.stringify(k));
  await K.close();
  const H = await player(net, 'http://127.0.0.1:8767/?rum=solo1', 'H', () => {}, () => document.getElementById('link') && document.getElementById('link').value.includes('rum=solo1'), { width: 700, height: 420 });
  const h = await H.page.evaluate(() => [document.getElementById('g1').getAttribute('href'), document.getElementById('g2').getAttribute('href')].join(' '));
  check('front page: both game cards carry the room code', h === 'skatt/?rum=solo1 klassisk/?rum=solo1', h);
  await H.close();
  summary();
})().catch(e => { console.error('CRASH', String(e).split('\n').slice(0, 5).join('\n')); summary(); process.exit(1); });
