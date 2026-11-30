// A bare loop for looking at the 3D work: bots play, the camera rides behind one of them (or circles with ?orbit).
const Demo = { G: null, acc: 0, last: 0, slowT: 0 };
function fxEvents(G) {
  for (const e of G.ev) {
    if (e.k === 'hit') { V.burst(e.x, e.y, e.z, e.kind === 'spike' ? 'red' : 'star', e.ko ? 22 : 10, e.ko ? 7 : 4.5, 0.3); V.burst(e.x, e.y, e.z, 'bubble', 6, 2, 0.2); }
    else if (e.k === 'bash') V.burst(e.f.body.position.x, e.f.body.position.y, e.f.body.position.z, 'bubble', 5, 1.5, 0.16);
    else if (e.k === 'throw') V.burst(e.f.body.position.x, e.f.body.position.y, e.f.body.position.z, 'bubble', 9, 3, 0.2);
    else if (e.k === 'boom') { V.burst(e.x, e.y, e.z, 'spark', 40, 11, 0.5); V.burst(e.x, e.y, e.z, 'bubble', 40, 7, 0.4); }
    else if (e.k === 'eat') V.burst(e.x, e.y, e.z, 'bubble', 4, 1.2, 0.14);
    else if (e.k === 'bank' || e.k === 'chomp') { V.burst(e.x, e.y, e.z, 'spark', 30, 6, 0.4); V.burst(e.x, e.y, e.z, 'bubble', 20, 4, 0.3); }
    else if (e.k === 'bat') V.burst(e.x, e.y, e.z, 'wood', 8, 4, 0.22);
  }
  G.ev.length = 0;
}
function demoLoop(now) {
  requestAnimationFrame(demoLoop);
  const real = Math.min(0.1, (now - Demo.last) / 1000 || 0.016); Demo.last = now;
  const G = Demo.G;
  Demo.acc += real; let n = 0;
  while (Demo.acc >= DT && n++ < 5) { gameStep(G); fxEvents(G); Demo.acc -= DT; }
  if (n >= 5) Demo.acc = 0;
  V.frame(G, real, real, null);
  $('#dbg').textContent = 't ' + G.t.toFixed(1) + '  ' + G.fish.map(f => f.c.id + ' ' + f.score + ' L' + f.lvl + (f.ko > 0 ? ' KO' : '') + (f.grab ? ' *' : '')).join(' | ');
}
(async () => {
  window.__fb = { V, Demo, CH, get G() { return Demo.G; } };
  if (!V.init($('#sea'))) { $('#dbg').textContent = 'no WebGL'; return; }
  addEventListener('resize', () => V.resize());
  try { await V.load('models.json'); } catch (e) { $('#dbg').textContent = 'load failed ' + e.message; throw e; }
  const q = new URLSearchParams(location.search);
  const G = newGame({ seed: +(q.get('seed') || 77), players: [0, 1, 2, 3].map(i => ({ ch: (q.has('ch') ? +q.get('ch') : 0) + i, kind: 'bot', slot: i, name: '', skill: 1 })) });
  if (q.has('warm')) for (let i = 0; i < +q.get('warm') * 60; i++) { gameStep(G); G.ev.length = 0; }
  await V.buildWorld(G);
  Demo.G = G; V.cam.who = q.has('orbit') ? -1 : +(q.get('who') || 0);
  V.ready = true;
  requestAnimationFrame(demoLoop);
})();
})();
