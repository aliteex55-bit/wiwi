
// ---- model viewer (local only): a_core + the renderer, with the rest stubbed ----
const world = { n: 0, nj: 0, np: 0, no: 0, fish: [], jelly: [], pups: [], orcas: [] };
const G = { state: 'play', me: null, ch: 0 };
const lunging = () => false;
let actors = [];
function allActors() { return actors; }
const Q = window.__view || {};
const yaws = Q.yaws || [0, 0.75, 1.5708, 3.1416, -1.5708, -0.75];
const list = Q.one !== undefined ? yaws.map((y, i) => ({ ch: Q.one, yaw: y, i })) : [0, 1, 2, 3].map(i => ({ ch: i, yaw: Q.yaw !== undefined ? Q.yaw : 0.7, i }));
const cols = Q.cols || list.length, gap = Q.gap || 300, rowGap = Q.rowGap || 260, r0 = Q.r || 40;
actors = list.map(o => ({ ch: o.ch, x: ((o.i % cols) - (cols - 1) / 2) * gap, y: (Q.cy || 450) - (Math.floor(o.i / cols) - (Math.ceil(list.length / cols) - 1) / 2) * rowGap, z: 0,
  yaw: o.yaw, pitch: Q.pitch || 0, roll: 0, r: r0, alive: true, invT: 0, abT: Q.fx ? 1 : 0, fx: [0, 0, 0, Q.fx ? 1 : 0], chomp: 0, stunT: 0, wag: o.i * 1.3, spd: 0 }));
const okInit = R.init(document.getElementById('sea'));
window.__ok = okInit;
let n = 0;
R.onReady(ok2 => { window.__ready = ok2; });
function loop() {
  const D = Q.dist || 1000;
  cam.x = Q.cx || 0; cam.y = (Q.cy || 450) + (Q.elev || 0); cam.z = D; cam.lx = Q.cx || 0; cam.ly = Q.cy || 450; cam.lz = 0;
  for (const a of actors) a.wag += Q.still ? 0 : 0.1;
  R.frame(0.016); n++;
  if (R.ready) window.__frames = (window.__frames || 0) + 1;
  requestAnimationFrame(loop);
}
if (okInit) loop();
})();
