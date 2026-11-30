// ============================================================ the game: fish, props, rules, bots (no rendering in here)
const _v = new CANNON.Vec3(), _v2 = new CANNON.Vec3(), _q = new CANNON.Quaternion(), _q2 = new CANNON.Quaternion();
const AXZ = new CANNON.Vec3(0, 0, 1);
const PITCH = 1.05;                         // steepest climb or dive, radians
const LV = [0, 12, 30, 58];                 // food needed for each size
const LSCALE = [1, 1.14, 1.3, 1.48];
const PREY = [{ r: 0.34, pts: 1, s: 2.1 }, { r: 0.42, pts: 2, s: 2.5 }, { r: 0.5, pts: 3, s: 3.0 }];
const angDiff = (a, b) => { const d = a - b; return Math.atan2(Math.sin(d), Math.cos(d)); };

function newGame(opt) {
  // opt: { seed, map, players: [{ ch, kind: 'human'|'bot', slot, name, skill }] }
  const rng = mulberry32(opt.seed || 1), P = makeWorld();
  const G = { opt, rng, P, t: 0, time: WORLD.ROUND, phase: 'play', fish: [], props: [], prey: [], pearls: [], ev: [], tick: 0, freeze: false, crown: false, overT: 0 };
  const R = G.reef = buildReef(P, opt.map || 11);
  // the anchor that swings over the clam
  const pb = new CANNON.Body({ mass: 0, type: CANNON.Body.KINEMATIC, material: P.mS }); pb.addShape(new CANNON.Sphere(R.pend.r));
  pb.collisionFilterGroup = GRP.HAZ; pb.collisionFilterMask = GRP.FISH | GRP.PROP; P.w.addBody(pb);
  G.pend = { d: R.pend, body: pb, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0 }; pendAt(R.pend, 0, G.pend); pb.position.set(G.pend.x, G.pend.y, G.pend.z);
  opt.players.forEach((pl, i) => addFish(G, pl, i, opt.players.length));
  R.props.forEach(p => addProp(G, p[0], p[1], bedY(p[1], p[2]) + 1.2 + rng() * 2, p[2]));
  const spots = R.chestSpots.map((s, i) => i).sort(() => rng() - 0.5);
  for (let i = 0; i < 3; i++) { const s = R.chestSpots[spots[i]]; const c = addProp(G, 'chest', s[0], bedY(s[0], s[1]) + 1, s[1]); c.spot = spots[i]; }
  for (const s of R.schools) for (let i = 0; i < s.n; i++) G.prey.push({ s, tier: s.tier, a: rng() * TAU, rad: 0.8 + rng() * 2.4, h: (rng() - 0.5) * 2.6, w: (0.5 + rng() * 0.6), x: s.cx, y: s.cy, z: s.cz, dx: 0, dy: 0, dz: 0, vx: 0, vy: 0, vz: 0, live: true, resp: 0, yaw: 0, ph: rng() * 9 });
  preyStep(G, 0.001);
  return G;
}

function setSize(G, f) {
  const b = f.body, c = f.c, sz = LSCALE[f.lvl - 1]; f.sz = sz;
  while (b.shapes.length) b.removeShape(b.shapes[0]);
  for (const s of c.spheres) b.addShape(new CANNON.Sphere(s[2] * sz), new CANNON.Vec3(s[0] * sz, 0, s[1] * sz));
  b.mass = c.mass * Math.pow(sz, 2.2); b.updateMassProperties(); b.updateBoundingRadius(); b.aabbNeedsUpdate = true;
}
function addFish(G, pl, i, n) {
  const c = CH[pl.ch], P = G.P, a = i / n * TAU + 0.6, d = 13;
  const b = new CANNON.Body({ mass: c.mass, material: P.mF, linearDamping: 0, angularDamping: 0 });
  b.collisionFilterGroup = GRP.FISH; b.collisionFilterMask = GRP.FISH | GRP.PROP | GRP.STATIC | GRP.HAZ;
  const x = Math.cos(a) * d, z = Math.sin(a) * d;
  b.position.set(x, bedY(x, z) + 5, z);
  const yaw = Math.atan2(x, z);              // facing out from the clam
  b.quaternion.setFromEuler(0, yaw, 0, 'YXZ');
  P.w.addBody(b);
  const f = {
    id: i, ch: pl.ch, c, pl, body: b, isFish: true, name: pl.name, kind: pl.kind, slot: pl.slot,
    yaw, yawV: 0, pitch: 0, lvl: 1, sz: 1, food: 0, score: 0, bal: 100, ko: 0, koN: 0, out: false,
    atkT: 0, atkCd: 0, hit: null, grab: null, grabCd: 0, heldBy: null, strug: 0, need: 0, immT: 0,
    thrownT: 0, hurtT: 0, sinceHit: 9, lastBy: null, lastByT: -9, spikeT: 0, slamT: 0, eatT: 0,
    inp: { sx: 0, sy: 0, thr: 1, bash: false, grab: false, tap: false },
    st: { kos: 0, throws: 0, hits: 0, banked: 0, eaten: 0, chomps: 0 },
    ai: pl.kind === 'bot' ? newBrain(pl.skill == null ? 1 : pl.skill, G.rng) : null,
    fx: Math.sin(yaw), fy: 0, fz: Math.cos(yaw),
  };
  setSize(G, f);
  G.fish.push(f);
  return f;
}
function addProp(G, type, x, y, z) {
  const d = PROPS[type], P = G.P;
  const b = new CANNON.Body({ mass: d.m, material: d.bouncy ? P.mB : P.mP, linearDamping: 0, angularDamping: 0.4 });
  if (d.shape === 's') b.addShape(new CANNON.Sphere(d.dim[0])); else b.addShape(new CANNON.Box(new CANNON.Vec3(d.dim[0], d.dim[1], d.dim[2])));
  b.collisionFilterGroup = GRP.PROP; b.collisionFilterMask = GRP.FISH | GRP.PROP | GRP.STATIC | GRP.HAZ;
  b.position.set(x, y, z);
  P.w.addBody(b);
  const p = { id: 'p' + G.props.length, type, d, body: b, isProp: true, live: true, heldBy: null, hotT: 0, hotBy: null, hotAge: 0, respT: 0, fuse: 0, home: [x, z], pv: [0, 0, 0], lastBy: null, lastByT: -9, spot: -1 };
  G.props.push(p);
  return p;
}

// ---------------------------------------------------------------- small helpers
function fwdOf(f) { f.body.quaternion.vmult(AXZ, _v); return _v; }
function sphereWorld(ent, i, out) {
  if (ent.isFish) { const s = ent.c.spheres[i], k = ent.sz; _v2.set(s[0] * k, 0, s[1] * k); ent.body.quaternion.vmult(_v2, out); out.vadd(ent.body.position, out); return s[2] * k; }
  out.copy(ent.body.position); return ent.d.r;
}
const nSph = ent => ent.isFish ? ent.c.spheres.length : 1;
function mouthWorld(f, out) { _v2.set(0, 0, f.c.mouth * f.sz); f.body.quaternion.vmult(_v2, out); out.vadd(f.body.position, out); return out; }
const speedOf = b => Math.hypot(b.velocity.x, b.velocity.y, b.velocity.z);
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
const ranked = G => G.fish.slice().sort((a, b) => b.score - a.score || b.st.banked - a.st.banked || a.id - b.id);

// ---------------------------------------------------------------- hits, knock-outs, spilled gems
function applyHit(G, t, h) {
  // h: { dx, dy, dz (velocity change), dmg, by, kind, spin }
  const b = t.body;
  b.velocity.x += h.dx; b.velocity.y += h.dy; b.velocity.z += h.dz;
  if (h.spin) b.angularVelocity.set((G.rng() - 0.5) * h.spin, (G.rng() - 0.5) * h.spin, (G.rng() - 0.5) * h.spin);
  if (h.by && h.by !== t) { t.lastBy = h.by; t.lastByT = G.t; }
  let ko = false;
  if (t.ko <= 0 && h.dmg > 0) {
    t.bal -= h.dmg; t.sinceHit = 0; t.hurtT = 0.35;
    if (h.by && h.by.st) h.by.st.hits++;
    if (t.grab && h.dmg >= 9) release(G, t);
    if (t.bal <= 0) { ko = true; knockOut(G, t, h.by); }
  }
  if (t.heldBy && h.by !== t.heldBy && h.dmg >= 8) release(G, t.heldBy);    // a hit from someone else knocks a captive loose
  G.ev.push({ k: 'hit', t, by: h.by, dmg: h.dmg, kind: h.kind, ko, x: b.position.x, y: b.position.y, z: b.position.z });
}
function knockOut(G, t, by) {
  t.bal = 0; t.ko = Math.min(5, 2.6 + 0.6 * t.koN); t.koN++;
  if (t.grab) release(G, t);
  t.atkT = 0; t.thrownT = 0;
  if (by && by !== t && by.st) by.st.kos++;
  spill(G, t, Math.min(10, Math.floor(t.score * 0.2)));
  G.ev.push({ k: 'ko', t, by });
}
function spill(G, t, n) {
  if (n <= 0) return;
  t.score -= n; const p = t.body.position;
  for (let i = 0; i < n; i++) {
    const a = G.rng() * TAU, e = (G.rng() - 0.3) * 1.4, s = 3 + G.rng() * 4;
    G.pearls.push({ x: p.x, y: p.y, z: p.z, vx: Math.cos(a) * Math.cos(e) * s, vy: Math.sin(e) * s + 1.5, vz: Math.sin(a) * Math.cos(e) * s, life: 16, from: t, age: 0 });
  }
  G.ev.push({ k: 'spill', t, n });
}
function wake(G, t) {
  t.ko = 0; t.bal = 60; t.immT = 0.6;
  const fw = fwdOf(t); t.yaw = Math.atan2(fw.x, fw.z); t.pitch = 0; t.yawV = 0;
  G.ev.push({ k: 'wake', t });
}

// ---------------------------------------------------------------- biting on, dragging, throwing
function tryGrab(G, f) {
  const M = mouthWorld(f, new CANNON.Vec3()), reach0 = 0.55 + 0.25 * f.sz;
  let best = null, bs = 1e9, bp = null;
  const c = new CANNON.Vec3();
  const consider = (ent, cx, cy, cz, r, bias) => {
    const dx = cx - M.x, dy = cy - M.y, dz = cz - M.z, d = Math.hypot(dx, dy, dz), gap = d - r;
    if (gap > (ent.isProp ? reach0 + 0.7 : reach0)) return;
    const px = cx - f.body.position.x, py = cy - f.body.position.y, pz = cz - f.body.position.z, pl = Math.hypot(px, py, pz) || 1;
    if ((px * f.fx + py * f.fy + pz * f.fz) / pl < 0.1) return;
    const sc = gap + bias;
    if (sc < bs) { bs = sc; best = ent; const k = d > 1e-4 ? r / d : 0; bp = [cx - dx * k, cy - dy * k, cz - dz * k]; }
  };
  for (const p of G.props) { if (!p.live || p.heldBy) continue; consider(p, p.body.position.x, p.body.position.y, p.body.position.z, p.d.r, p.d.worth ? -0.6 : 0.1); }
  for (const t of G.fish) {
    if (t === f || t.out || t.heldBy || t.immT > 0 || f.heldBy === t) continue;
    for (let i = 0; i < t.c.spheres.length; i++) { const r = sphereWorld(t, i, c); consider(t, c.x, c.y, c.z, r, t.ko > 0 ? -0.4 : 0); }
  }
  if (!best) { f.grabCd = 0.16; return false; }
  attach(G, f, best, bp);
  return true;
}
function attach(G, f, target, wp) {
  const pa = new CANNON.Vec3(0, 0, (f.c.mouth - 0.08) * f.sz), pb = new CANNON.Vec3();
  target.body.pointToLocalFrame(new CANNON.Vec3(wp[0], wp[1], wp[2]), pb);
  const con = new CANNON.PointToPointConstraint(f.body, pa, target.body, pb, 1200);
  G.P.w.addConstraint(con);
  f.grab = { target, con, t0: G.t };
  target.lastBy = f; target.lastByT = G.t;
  if (target.isFish) {
    if (target.grab) release(G, target);
    target.heldBy = f; target.strug = 0; target.atkT = 0;
    target.need = 70 * f.c.grip * Math.sqrt(f.body.mass / target.body.mass) * (1.3 - 0.55 * target.bal / 100);
  } else { target.heldBy = f; target.hotT = 0; }
  G.ev.push({ k: 'grab', f, target });
}
function release(G, f) {
  const g = f.grab; if (!g) return;
  G.P.w.removeConstraint(g.con);
  g.target.heldBy = null; g.target.lastBy = f; g.target.lastByT = G.t;
  f.grab = null; f.grabCd = 0.4;
  G.ev.push({ k: 'release', f, target: g.target });
}
function doThrow(G, f) {
  const t = f.grab.target;
  release(G, f);
  // the more beaten up a fish is, the farther it flies
  const weak = t.isFish ? (t.ko > 0 ? 1.15 : 0.75 + 0.45 * (1 - t.bal / 100)) : 1;
  const V = f.c.throwV * clamp(Math.sqrt(f.body.mass / t.body.mass), 0.7, 1.45) * weak;
  const fv = f.body.velocity, tb = t.body;
  tb.velocity.set(f.fx * V + fv.x * 0.5, f.fy * V + fv.y * 0.5 + 1.2, f.fz * V + fv.z * 0.5);
  tb.angularVelocity.set((G.rng() - 0.5) * 12, (G.rng() - 0.5) * 12, (G.rng() - 0.5) * 12);
  const k = 0.2 * t.body.mass / f.body.mass;
  fv.x -= f.fx * V * k; fv.y -= f.fy * V * k; fv.z -= f.fz * V * k;
  f.atkCd = 0.45; f.grabCd = 0.55; f.st.throws++;
  if (t.isFish) { t.thrownT = t.ko > 0 ? 1.1 : 0.75; t.immT = 0.3; t.slamT = 1.6; if (t.ko <= 0) { t.bal = Math.max(1, t.bal - 6); t.sinceHit = 0; } }
  else { t.hotT = 2.4; t.hotBy = f; t.hotAge = 0; }
  G.ev.push({ k: 'throw', f, target: t });
}
function breakFree(G, t) {
  const h = t.heldBy; if (!h) return;
  release(G, h);
  h.grabCd = 0.9; h.atkCd = Math.max(h.atkCd, 0.45);
  const dx = t.body.position.x - h.body.position.x, dy = t.body.position.y - h.body.position.y, dz = t.body.position.z - h.body.position.z, l = Math.hypot(dx, dy, dz) || 1;
  t.body.velocity.x += dx / l * 4.5; t.body.velocity.y += dy / l * 4.5; t.body.velocity.z += dz / l * 4.5; t.immT = 0.7;
  const fw = fwdOf(t); t.yaw = Math.atan2(fw.x, fw.z); t.pitch = Math.asin(clamp(fw.y, -1, 1)) * 0.5; t.yawV = 0;
  G.ev.push({ k: 'free', t, h });
}

// ---------------------------------------------------------------- one fish, one step
function fishStep(G, f, dt) {
  const b = f.body, c = f.c, p = b.position, v = b.velocity, m = b.mass, inp = f.inp, sz = f.sz;
  f.atkCd = Math.max(0, f.atkCd - dt); f.atkT = Math.max(0, f.atkT - dt); f.grabCd = Math.max(0, f.grabCd - dt);
  const wasThrown = f.thrownT > 0;
  f.thrownT = Math.max(0, f.thrownT - dt); f.hurtT = Math.max(0, f.hurtT - dt); f.immT = Math.max(0, f.immT - dt); f.spikeT = Math.max(0, f.spikeT - dt); f.slamT = Math.max(0, f.slamT - dt); f.eatT = Math.max(0, f.eatT - dt);
  f.sinceHit += dt;
  if (f.ko > 0) { f.ko -= dt; if (f.ko <= 0) wake(G, f); }
  const awake = f.ko <= 0, held = !!f.heldBy, free = awake && !held && f.thrownT <= 0;
  if (wasThrown && free) { const fw = fwdOf(f); f.yaw = Math.atan2(fw.x, fw.z); f.pitch = Math.asin(clamp(fw.y, -1, 1)) * 0.5; f.yawV = 0; }
  if (awake && f.sinceHit > 3) f.bal = Math.min(100, f.bal + 5 * dt);
  if (held && awake) { f.strug += (inp.tap ? 7.5 : 0) + 10 * dt; if (f.strug >= f.need) breakFree(G, f); }
  const sx = clamp(inp.sx, -1, 1), sy = clamp(inp.sy, -1, 1), thr = clamp(inp.thr == null ? 1 : inp.thr, 0, 1);

  // ---- actions
  if (free) {
    if (inp.bash) {
      if (f.grab) doThrow(G, f);
      else if (f.atkCd <= 0) {
        f.atkT = 0.34; f.atkCd = 0.9; f.hit = [];
        const along = Math.max(0, v.x * f.fx + v.y * f.fy + v.z * f.fz) * 0.5 + c.dash;
        v.x = f.fx * along; v.y = f.fy * along; v.z = f.fz * along;
        G.ev.push({ k: 'bash', f });
      }
    }
    if (inp.grab && !f.grab && f.grabCd <= 0 && f.atkT <= 0) tryGrab(G, f);
    else if (!inp.grab && f.grab) release(G, f);
  } else if (f.grab) release(G, f);
  inp.bash = inp.tap = false;

  // ---- heading: sx > 0 turns right, sy > 0 climbs
  if (free) {
    const turn = c.turn * (f.grab ? 0.8 : 1) * (f.hurtT > 0 ? 0.35 : 1);
    f.yawV += (-sx * turn - f.yawV) * (1 - Math.exp(-dt * 9));
    f.yaw += f.yawV * dt;
    f.pitch += (sy * PITCH - f.pitch) * (1 - Math.exp(-dt * 5));
    const lo = bedY(p.x, p.z) + 0.7 * sz + 0.15, hi = WORLD.SEA - 1.1 * sz - 0.4;      // level out near the sand and the surface
    if (p.y < lo + 1.3 && f.pitch < 0) f.pitch *= 1 - Math.min(1, dt * 7) * clamp(1 - (p.y - lo) / 1.3, 0, 1);
    if (p.y > hi - 2.5 && f.pitch > 0) f.pitch *= 1 - Math.min(1, dt * 7) * clamp(1 - (hi - p.y) / 2.5, 0, 1);
  }
  // ---- swimming
  if (free) {
    const cp = Math.cos(f.pitch), hx = Math.sin(f.yaw) * cp, hy = Math.sin(f.pitch), hz = Math.cos(f.yaw) * cp;
    let sp = c.speed * thr * (1 - 0.2 * Math.abs(sx)) * (1 - 0.06 * (f.lvl - 1));
    if (f.grab) sp /= 1 + 0.45 * f.grab.target.body.mass / m;
    const vf = v.x * hx + v.y * hy + v.z * hz;
    let a = clamp((sp - vf) * 5, -c.accel * 0.6, c.accel);
    if (f.atkT > 0) a = Math.max(a, 0) * 0.3;             // a lunge is not braked
    const lat = f.hurtT > 0 || f.atkT > 0 ? 0.9 : 4.2;       // fish do not slide sideways, unless they were just walloped
    b.force.x += m * (hx * a - (v.x - hx * vf) * lat); b.force.y += m * (hy * a - (v.y - hy * vf) * lat); b.force.z += m * (hz * a - (v.z - hz * vf) * lat);
    _q.setFromEuler(-f.pitch, f.yaw, clamp(-f.yawV * 0.26, -0.6, 0.6), 'YXZ');
    servo(b, _q, 12, 16);
  } else {
    const k = held ? 0.5 : 0.8;
    b.force.x -= v.x * k * m; b.force.y -= v.y * k * m; b.force.z -= v.z * k * m;
    const w = b.angularVelocity;
    if (!awake && !held) {
      b.force.y += m * 1.0;                                 // belly-up fish drift toward the surface
      const fw = fwdOf(f); _q.setFromEuler(0, Math.atan2(fw.x, fw.z), Math.PI, 'YXZ');
      b.quaternion.conjugate(_q2); _q.mult(_q2, _q2); if (_q2.w < 0) { _q2.x = -_q2.x; _q2.y = -_q2.y; _q2.z = -_q2.z; _q2.w = -_q2.w; }
      const ang = 2 * Math.acos(clamp(_q2.w, -1, 1)), s = Math.sqrt(Math.max(1e-9, 1 - _q2.w * _q2.w)), kk = Math.min(1, 2 * dt);
      w.x += (_q2.x / s * ang * 2.2 - w.x) * kk; w.y += (_q2.y / s * ang * 2.2 - w.y) * kk; w.z += (_q2.z / s * ang * 2.2 - w.z) * kk;
    } else {
      const kk = Math.exp(-(held ? 2.6 : 1.0) * dt); w.x *= kk; w.y *= kk; w.z *= kk;
      if (held && awake) {                                  // thrashing on the hook
        w.y += Math.sin(G.t * 24 + f.id) * 26 * dt;
        const fw = fwdOf(f), th = c.accel * 0.45; b.force.x += fw.x * m * th; b.force.y += fw.y * m * th; b.force.z += fw.z * m * th;
      }
    }
  }
  const fw = fwdOf(f); f.fx = fw.x; f.fy = fw.y; f.fz = fw.z;
}
function servo(b, qd, gain, maxW) {
  b.quaternion.conjugate(_q2); qd.mult(_q2, _q2);
  if (_q2.w < 0) { _q2.x = -_q2.x; _q2.y = -_q2.y; _q2.z = -_q2.z; _q2.w = -_q2.w; }
  const ang = 2 * Math.acos(clamp(_q2.w, -1, 1)), s = Math.sqrt(Math.max(1e-9, 1 - _q2.w * _q2.w));
  let k = ang * gain; if (k > maxW) k = maxW;
  b.angularVelocity.set(_q2.x / s * k, _q2.y / s * k, _q2.z / s * k);
}

// ---------------------------------------------------------------- the sand, the rim and the surface hold everything in
const _A = new CANNON.Vec3(), _B = new CANNON.Vec3();
function bounds(G, ent) {
  const b = ent.body, p = b.position, v = b.velocity, n = nSph(ent); let slam = 0;
  for (let i = 0; i < n; i++) {
    const r = ent.isFish ? sphereWorld(ent, i, _A) : (_A.copy(p), ent.d.shape === 's' ? ent.d.dim[0] : ent.d.r * 0.8);
    const gy = bedY(_A.x, _A.z), pen = gy + r - _A.y;
    if (pen > 0) {
      const e = 0.7, nx = bedY(_A.x - e, _A.z) - bedY(_A.x + e, _A.z), nz = bedY(_A.x, _A.z - e) - bedY(_A.x, _A.z + e), l = Math.hypot(nx, 2 * e, nz), ux = nx / l, uy = 2 * e / l, uz = nz / l;
      const push = pen * uy; p.x += ux * push; p.y += uy * push; p.z += uz * push;
      const vn = v.x * ux + v.y * uy + v.z * uz;
      if (vn < 0) { slam = Math.max(slam, -vn); const k = vn * (ent.isFish ? 1.15 : 1.3); v.x -= ux * k; v.y -= uy * k; v.z -= uz * k; }
      if (!ent.isFish) { v.x *= 0.96; v.z *= 0.96; b.angularVelocity.scale(0.94, b.angularVelocity); }
    }
    const top = WORLD.SEA - r; if (_A.y > top) { p.y -= _A.y - top; if (v.y > 0) v.y *= -0.2; }
  }
  const d = Math.hypot(p.x, p.z), lim = WORLD.R + 6; if (d > lim) { p.x *= lim / d; p.z *= lim / d; }
  return slam;
}

// ---------------------------------------------------------------- after the physics step: who hit whom
function contacts(G) {
  const A = _A, B = _B, pd = G.pend;
  for (const f of G.fish) {
    const fb = f.body;
    // ---- a ram: the head hits something
    if (f.atkT > 0) {
      const ra = sphereWorld(f, 0, A);
      for (const t of G.fish) {
        if (t === f || f.hit.includes(t) || t === f.heldBy) continue;
        let touch = false;
        for (let i = 0; i < t.c.spheres.length && !touch; i++) { const r = sphereWorld(t, i, B); touch = A.distanceTo(B) < ra + r + 0.18; }
        if (!touch) continue;
        f.hit.push(t);
        let dx = t.body.position.x - fb.position.x, dy = t.body.position.y - fb.position.y, dz = t.body.position.z - fb.position.z; const l = Math.hypot(dx, dy, dz) || 1;
        dx = dx / l * 0.4 + f.fx * 0.6; dy = dy / l * 0.4 + f.fy * 0.6; dz = dz / l * 0.4 + f.fz * 0.6; const l2 = Math.hypot(dx, dy, dz) || 1; dx /= l2; dy /= l2; dz /= l2;
        const rel = Math.max(0, (fb.velocity.x - t.body.velocity.x) * dx + (fb.velocity.y - t.body.velocity.y) * dy + (fb.velocity.z - t.body.velocity.z) * dz);
        const clash = t.atkT > 0 && -(t.fx * dx + t.fy * dy + t.fz * dz) > 0.4;
        const mr = Math.sqrt(fb.mass / t.body.mass);
        if (clash) {
          t.hit.push(f);
          applyHit(G, t, { dx: dx * 7 * mr, dy: dy * 7 * mr, dz: dz * 7 * mr, dmg: 10, by: f, kind: 'clash' });
          applyHit(G, f, { dx: -dx * 7 / mr, dy: -dy * 7 / mr, dz: -dz * 7 / mr, dmg: 10, by: t, kind: 'clash' });
          f.atkT = 0; t.atkT = 0;
        } else {
          const dmg = Math.min(60, (20 + 1.7 * rel) * f.c.power / t.c.tough * Math.min(1.5, mr));
          const kb = (4.5 + 0.42 * rel) * f.c.power * (1.9 - 0.9 * t.bal / 100) * mr;
          fb.velocity.x *= 0.4; fb.velocity.y *= 0.4; fb.velocity.z *= 0.4; f.atkT = Math.min(f.atkT, 0.06);
          t.slamT = 1.2;
          applyHit(G, t, { dx: dx * kb, dy: dy * kb + 0.8, dz: dz * kb, dmg, by: f, kind: 'bash', spin: t.ko > 0 ? 9 : 0 });
        }
      }
      for (const p of G.props) {
        if (!p.live || p.heldBy || f.hit.includes(p)) continue;
        if (A.distanceTo(p.body.position) > ra + p.d.r + 0.14) continue;
        f.hit.push(p);
        const k = Math.min(16, 10 * Math.sqrt(fb.mass / p.body.mass));
        p.body.velocity.x += f.fx * k; p.body.velocity.y += f.fy * k + 1; p.body.velocity.z += f.fz * k;
        p.hotT = 1.6; p.hotBy = f; p.hotAge = 0; p.lastBy = f; p.lastByT = G.t;
        fb.velocity.x *= 0.55; fb.velocity.y *= 0.55; fb.velocity.z *= 0.55;
        if (p.d.boom && !p.fuse) p.fuse = 0.9;
        G.ev.push({ k: 'bat', f, p, x: p.body.position.x, y: p.body.position.y, z: p.body.position.z });
      }
    }
    // ---- the swinging anchor
    if (f.spikeT <= 0) {
      let touch = false; B.set(pd.x, pd.y, pd.z);
      for (let i = 0; i < f.c.spheres.length && !touch; i++) { const r = sphereWorld(f, i, A); touch = A.distanceTo(B) < r + pd.d.r + 0.1; }
      const hs = Math.hypot(pd.vx, pd.vy, pd.vz);
      if (touch && hs > 2) {
        f.spikeT = 0.8; f.slamT = 1.2;
        const k = Math.min(15, hs * 1.3) / Math.sqrt(f.body.mass / 2.4);
        applyHit(G, f, { dx: pd.vx / hs * k, dy: pd.vy / hs * k + 2, dz: pd.vz / hs * k, dmg: Math.min(55, 14 + hs * 3.4) / f.c.tough, by: null, kind: 'anchor', spin: f.ko > 0 ? 10 : 0 });
      }
    }
    // ---- urchin beds
    if (f.spikeT <= 0) for (const u of G.reef.beds) {
      if (Math.abs(u.x - fb.position.x) > 4 || Math.abs(u.z - fb.position.z) > 4) continue;
      let touch = false; B.set(u.x, u.y, u.z);
      for (let i = 0; i < f.c.spheres.length && !touch; i++) { const r = sphereWorld(f, i, A); touch = A.distanceTo(B) < r + u.r; }
      if (!touch) continue;
      let dx = fb.position.x - u.x, dy = fb.position.y - u.y + 0.6, dz = fb.position.z - u.z; const l = Math.hypot(dx, dy, dz) || 1;
      f.spikeT = 0.8;
      applyHit(G, f, { dx: dx / l * 7, dy: dy / l * 7, dz: dz / l * 7, dmg: (f.thrownT > 0 || f.ko > 0 ? 26 : 14) / f.c.tough, by: f.lastBy && G.t - f.lastByT < 3 ? f.lastBy : null, kind: 'spike' });
      break;
    }
  }
  // ---- flying props, loose urchins, fuses
  for (const p of G.props) {
    if (!p.live) continue;
    const pb = p.body, sp = speedOf(pb);
    if (p.hotT > 0) { p.hotT -= DT; p.hotAge += DT; }
    const hot = p.hotT > 0 && sp > 3.2 && !p.heldBy;
    if (hot || p.d.spiky) {
      for (const t of G.fish) {
        if (t === p.heldBy) continue;
        if (hot && t === p.hotBy && p.hotAge < 0.4) continue;
        if (!hot && (t.spikeT > 0 || p.heldBy)) continue;
        let touch = false;
        for (let i = 0; i < t.c.spheres.length && !touch; i++) { const r = sphereWorld(t, i, B); touch = B.distanceTo(pb.position) < r + p.d.r + 0.08; }
        if (!touch) continue;
        if (hot) {
          const dvx = pb.velocity.x - t.body.velocity.x, dvy = pb.velocity.y - t.body.velocity.y, dvz = pb.velocity.z - t.body.velocity.z, rel = Math.hypot(dvx, dvy, dvz);
          if (rel < 3) continue;
          const kb = Math.min(13, (2.5 + 0.5 * rel) * Math.sqrt(pb.mass / t.body.mass) * (1.5 - 0.5 * t.bal / 100));
          t.slamT = 1;
          applyHit(G, t, { dx: dvx / rel * kb, dy: dvy / rel * kb, dz: dvz / rel * kb, dmg: Math.min(58, (5 + 3.0 * rel) * p.d.pow / t.c.tough), by: p.hotBy, kind: 'prop', spin: t.ko > 0 ? 8 : 0 });
          p.hotT = 0; pb.velocity.x *= 0.35; pb.velocity.y *= 0.35; pb.velocity.z *= 0.35;
          if (p.d.boom && !p.fuse) p.fuse = 0.5;
          break;
        } else {
          let dx = t.body.position.x - pb.position.x, dy = t.body.position.y - pb.position.y, dz = t.body.position.z - pb.position.z; const l = Math.hypot(dx, dy, dz) || 1;
          t.spikeT = 0.8;
          applyHit(G, t, { dx: dx / l * 6.5, dy: dy / l * 6.5, dz: dz / l * 6.5, dmg: 13 / t.c.tough, by: null, kind: 'spike' });
        }
      }
    }
    if (p.d.boom) {
      const dv = Math.hypot(pb.velocity.x - p.pv[0], pb.velocity.y - p.pv[1], pb.velocity.z - p.pv[2]);
      if (!p.fuse && p.hotT > 0 && p.hotAge > 0.15 && dv > 4.5) p.fuse = 0.6;
      if (p.fuse > 0) { p.fuse -= DT; if (p.fuse <= 0) explode(G, p); }
    }
    p.pv[0] = pb.velocity.x; p.pv[1] = pb.velocity.y; p.pv[2] = pb.velocity.z;
  }
}
function explode(G, p) {
  const o = p.body.position, RR = 7;
  for (const t of G.fish) {
    const dx = t.body.position.x - o.x, dy = t.body.position.y - o.y, dz = t.body.position.z - o.z, d = Math.hypot(dx, dy, dz);
    if (d > RR) continue;
    const k = 1 - d / RR, l = d || 1, kb = 18 * k / Math.sqrt(t.body.mass / 2.4);
    t.slamT = 1.5;
    applyHit(G, t, { dx: dx / l * kb, dy: dy / l * kb + 1, dz: dz / l * kb, dmg: 80 * k / t.c.tough, by: p.hotBy, kind: 'boom', spin: 8 });
  }
  for (const q of G.props) {
    if (!q.live || q === p) continue;
    const dx = q.body.position.x - o.x, dy = q.body.position.y - o.y, dz = q.body.position.z - o.z, d = Math.hypot(dx, dy, dz);
    if (d > RR) continue;
    const k = (1 - d / RR) * 16 / Math.sqrt(q.body.mass), l = d || 1;
    q.body.velocity.x += dx / l * k; q.body.velocity.y += dy / l * k + 2; q.body.velocity.z += dz / l * k; q.hotT = 1.2; q.hotBy = p.hotBy; q.hotAge = 0;
  }
  G.ev.push({ k: 'boom', x: o.x, y: o.y, z: o.z });
  killProp(G, p, 12);
}
function killProp(G, p, wait) {
  if (p.heldBy) release(G, p.heldBy);
  p.live = false; p.respT = wait; p.fuse = 0; p.hotT = 0; p.lastBy = null;
  G.P.w.removeBody(p.body);
}
function propStep(G, p, dt) {
  if (!p.live) {
    p.respT -= dt;
    if (p.respT <= 0 && G.phase === 'play') {
      let x = p.home[0], z = p.home[1];
      if (p.type === 'chest') {                // a new chest turns up at a spot no other chest is using
        const used = G.props.filter(q => q.live && q.type === 'chest').map(q => q.spot), free = G.reef.chestSpots.map((s, i) => i).filter(i => !used.includes(i) && i !== p.spot);
        p.spot = free[Math.floor(G.rng() * free.length)]; x = G.reef.chestSpots[p.spot][0]; z = G.reef.chestSpots[p.spot][1];
      }
      p.body.position.set(x, bedY(x, z) + (p.type === 'chest' ? 1 : 6), z); p.body.velocity.set(0, 0, 0); p.body.angularVelocity.set(0, 0, 0); p.body.quaternion.set(0, 0, 0, 1);
      G.P.w.addBody(p.body); p.live = true; G.ev.push({ k: 'cargo', p });
    }
    return;
  }
  const b = p.body, v = b.velocity, m = b.mass;
  b.force.x -= v.x * 0.8 * m; b.force.z -= v.z * 0.8 * m; b.force.y += m * (-p.d.g - 0.9 * v.y);
  const slam = bounds(G, p);
  if (slam > 6 && p.d.boom && !p.fuse && p.hotT > 0) p.fuse = 0.5;
}

// ---------------------------------------------------------------- little fish: schools that circle, scatter and get eaten
function preyStep(G, dt) {
  const t = G.t;
  for (const q of G.prey) {
    if (!q.live) { q.resp -= dt; if (q.resp <= 0) { q.live = true; q.dx = q.dy = q.dz = q.vx = q.vy = q.vz = 0; } else continue; }
    const s = q.s, tt = t * s.w + s.ph, oa = q.a + t * q.w;
    const nx = s.cx + Math.cos(tt) * s.ax + Math.cos(oa) * q.rad, ny = s.cy + Math.sin(tt * 2.3) * s.ay + q.h + Math.sin(oa * 1.7) * 0.4, nz = s.cz + Math.sin(tt) * s.az + Math.sin(oa) * q.rad;
    let ax = 0, ay = 0, az = 0;
    for (const f of G.fish) {
      const p = f.body.position, dx = nx + q.dx - p.x, dy = ny + q.dy - p.y, dz = nz + q.dz - p.z, d2 = dx * dx + dy * dy + dz * dz, RR = 3.4 + f.sz;
      if (d2 < RR * RR) { const d = Math.sqrt(d2) || 1, k = (1 - d / RR) * 15; ax += dx / d * k; ay += dy / d * k * 0.6; az += dz / d * k; }
    }
    q.vx += (ax - q.dx * 1.5 - q.vx * 2.4) * dt; q.vy += (ay - q.dy * 1.5 - q.vy * 2.4) * dt; q.vz += (az - q.dz * 1.5 - q.vz * 2.4) * dt;
    q.dx += q.vx * dt; q.dy += q.vy * dt; q.dz += q.vz * dt;
    const dl = Math.hypot(q.dx, q.dy, q.dz); if (dl > 5) { q.dx *= 5 / dl; q.dy *= 5 / dl; q.dz *= 5 / dl; }
    const px = nx + q.dx, pz = nz + q.dz, py = clamp(ny + q.dy, bedY(px, pz) + 0.7, WORLD.SEA - 0.8);
    const mx = px - q.x, mz = pz - q.z; if (mx * mx + mz * mz > 1e-7) q.yaw = Math.atan2(mx, mz);
    q.x = px; q.y = py; q.z = pz;
  }
}
function feed(G, f) {
  if (f.ko > 0 || f.heldBy || f.thrownT > 0) return;
  const M = mouthWorld(f, _A), mr = (0.66 + 0.12 * f.sz) * f.sz, p = f.body.position;
  if (!f.grab) for (const q of G.prey) {
    if (!q.live || q.tier >= f.lvl) continue;
    const dx = q.x - M.x, dy = q.y - M.y, dz = q.z - M.z, r = mr + PREY[q.tier].r;
    if (dx * dx + dy * dy + dz * dz > r * r) continue;
    q.live = false; q.resp = 9 + G.rng() * 7;
    const pts = PREY[q.tier].pts; f.score += pts; f.food += pts; f.st.eaten++; f.eatT = 0.25;
    G.ev.push({ k: 'eat', f, x: q.x, y: q.y, z: q.z, pts });
    if (f.lvl < LV.length && f.food >= LV[f.lvl]) { f.lvl++; setSize(G, f); G.ev.push({ k: 'lvl', f }); }
  }
  for (const g of G.pearls) {
    if (g.life <= 0 || (g.from === f && g.age < 2.5)) continue;
    const dx = p.x - g.x, dy = p.y - g.y, dz = p.z - g.z, d = Math.hypot(dx, dy, dz);
    if (d < 1.1 * f.sz + 0.5) { g.life = 0; f.score += 1; G.ev.push({ k: 'gem', f, x: g.x, y: g.y, z: g.z }); }
    else if (d < 3.6) { const k = 16 * DT / d; g.vx += dx * k; g.vy += dy * k; g.vz += dz * k; }
  }
}

// ---------------------------------------------------------------- the clam bank, the vents, the anchor, the crown
function worldStep(G, dt) {
  const R = G.reef, B = R.bank, pd = G.pend;
  B.cool = Math.max(0, B.cool - dt); B.snapT = Math.max(0, B.snapT - dt);
  for (const p of G.props) {
    if (!p.live || !p.d.worth || dist3(p.body.position, B) > WORLD.BANK_R) continue;
    const who = p.heldBy || (p.lastBy && G.t - p.lastByT < 7 ? p.lastBy : null);
    if (!who) continue;
    who.score += p.d.worth; who.st.banked++;
    G.ev.push({ k: 'bank', f: who, p, worth: p.d.worth, x: B.x, y: B.y, z: B.z });
    killProp(G, p, p.type === 'crown' ? 1e9 : 4 + G.rng() * 3); B.snapT = 1.3;
  }
  if (B.cool <= 0) for (const t of G.fish) {
    if (!(t.heldBy || t.thrownT > 0 || t.ko > 0) || dist3(t.body.position, B) > WORLD.BANK_R * 0.8) continue;
    const who = t.heldBy || (t.lastBy && G.t - t.lastByT < 5 ? t.lastBy : null);
    if (!who || who === t) continue;
    if (t.heldBy) release(G, t.heldBy);
    who.score += 12; who.st.chomps++;
    if (t.ko <= 0) knockOut(G, t, who); else spill(G, t, Math.min(6, Math.floor(t.score * 0.12)));
    t.ko = Math.max(t.ko, 2.6); t.thrownT = 0;
    const a = G.rng() * TAU; t.body.velocity.set(Math.cos(a) * 5, 10, Math.sin(a) * 5); t.body.position.y = Math.max(t.body.position.y, B.y + 1);
    B.cool = 3.5; B.snapT = 1.3;
    G.ev.push({ k: 'chomp', t, by: who, x: B.x, y: B.y, z: B.z });
    break;
  }
  // the anchor
  const x0 = pd.x, y0 = pd.y, z0 = pd.z;
  pendAt(pd.d, G.t + dt, pd);
  pd.vx = (pd.x - x0) / dt; pd.vy = (pd.y - y0) / dt; pd.vz = (pd.z - z0) / dt;
  pd.body.position.set(x0, y0, z0); pd.body.velocity.set(pd.vx, pd.vy, pd.vz);
  // vents
  for (const vt of R.vents) {
    const ph = (G.t + vt.off) % VENT.T, st = ph >= VENT.T - VENT.DUR ? 2 : ph >= VENT.T - VENT.DUR - VENT.WARN ? 1 : 0;
    if (st !== vt.st) { vt.st = st; if (st) G.ev.push({ k: st === 2 ? 'vent' : 'ventwarn', x: vt.x, y: vt.y, z: vt.z }); }
    if (st !== 2) continue;
    const push = b => {
      const dx = b.position.x - vt.x, dz = b.position.z - vt.z, d = Math.hypot(dx, dz), h = b.position.y - vt.y;
      if (d > VENT.R || h < -0.5 || h > VENT.H) return;
      b.force.y += b.mass * 70 * (1 - d / VENT.R * 0.5) * (1 - h / VENT.H * 0.7);
    };
    for (const f of G.fish) push(f.body);
    for (const p of G.props) if (p.live) push(p.body);
  }
  // the crown drops in for the last half minute
  if (!G.crown && G.time <= WORLD.CROWN_T && G.phase === 'play') {
    G.crown = true; const a = G.rng() * TAU, c = addProp(G, 'crown', Math.cos(a) * 16, WORLD.SEA - 2, Math.sin(a) * 16);
    G.ev.push({ k: 'crown', p: c });
  }
  // loose gems
  for (const g of G.pearls) {
    if (g.life <= 0) continue;
    g.life -= dt; g.age += dt;
    const k = Math.exp(-1.6 * dt); g.vx *= k; g.vz *= k; g.vy = g.vy * k - 1.1 * dt;
    g.x += g.vx * dt; g.y += g.vy * dt; g.z += g.vz * dt;
    const gy = bedY(g.x, g.z) + 0.4; if (g.y < gy) { g.y = gy; g.vy = Math.abs(g.vy) * 0.3; }
  }
  if (G.pearls.length > 80) G.pearls = G.pearls.filter(g => g.life > 0);
}

// ---------------------------------------------------------------- one step of everything
function gameStep(G) {
  const dt = DT;
  if (G.phase === 'done') return;
  G.tick++; G.t += dt;
  if (G.phase === 'play' && !G.freeze) { G.time -= dt; if (G.time <= 0) { G.time = 0; G.phase = 'over'; G.overT = 0; for (const f of G.fish) if (f.grab) release(G, f); G.ev.push({ k: 'end' }); } }
  const live = G.phase === 'play' && !G.freeze;
  for (const f of G.fish) {
    if (f.ai && live) botThink(G, f, dt);
    else if (!live) { f.inp.sx = f.inp.sy = 0; f.inp.thr = G.freeze ? 0.12 : 0.3; f.inp.bash = f.inp.grab = f.inp.tap = false; }
    fishStep(G, f, dt);
  }
  for (const p of G.props) propStep(G, p, dt);
  preyStep(G, dt);
  worldStep(G, dt);
  G.P.w.step(dt);
  for (const f of G.fish) {
    const slam = bounds(G, f);
    if (slam > 7.5 && f.slamT > 0 && f.spikeT <= 0) {       // thrown or walloped into the rocks
      f.spikeT = 0.5; applyHit(G, f, { dx: 0, dy: 0, dz: 0, dmg: Math.min(40, (slam - 6) * 5) / f.c.tough, by: f.lastBy && G.t - f.lastByT < 4 ? f.lastBy : null, kind: 'slam' });
    }
  }
  if (live) { contacts(G); for (const f of G.fish) feed(G, f); }
  if (G.phase === 'over') { G.overT += dt; if (G.overT > 3) G.phase = 'done'; }
}

// ---------------------------------------------------------------- bots
function newBrain(skill, rng) {
  // skill 0 gentle .. 2 mean, anything in between blends
  const s = clamp(skill, 0, 2), i = Math.min(1, Math.floor(s)), k = s - i, mix = a => a[i] + (a[i + 1] - a[i]) * k;
  return {
    skill: s, wait: 0.2 + rng() * 0.6, mash: 0, grabHold: 0, mode: 'roam', tgt: null, gx: 0, gy: 8, gz: 0, wob: rng() * 9, roamT: 0,
    react: mix([0.42, 0.24, 0.13]), aim: mix([0.14, 0.07, 0.03]), bashP: mix([0.3, 0.6, 0.9]), mashHz: mix([2, 4, 6.5]), dodge: mix([0.2, 0.6, 0.95]),
    greed: mix([0.45, 0.8, 1]), mean: mix([0.25, 0.6, 1]), thr: mix([0.66, 0.92, 1]), lazy: mix([0.4, 0.1, 0]),
  };
}
function steerTo(f, gx, gy, gz, thr) {
  const p = f.body.position, inp = f.inp, dx = gx - p.x, dy = gy - p.y, dz = gz - p.z, dh = Math.hypot(dx, dz);
  let wantPitch = Math.atan2(dy, dh || 1e-3);
  // sand or rock ahead? climb over it
  const look = Math.min(4 + f.c.speed * 0.45, dh + 0.5), ax = p.x + f.fx * look, az = p.z + f.fz * look;
  if (p.y + f.fy * look < bedY(ax, az) + 1.5 * f.sz + 0.8) wantPitch = Math.max(wantPitch, 0.55);
  const dyaw = angDiff(Math.atan2(dx, dz), f.yaw);
  inp.sx = clamp(-dyaw * 2.4, -1, 1); inp.sy = clamp(wantPitch / PITCH, -1, 1); inp.thr = thr * (Math.abs(dyaw) > 1.9 ? 0.6 : 1);
  return Math.hypot(dx, dy, dz);
}
function botThink(G, f, dt) {
  const a = f.ai, inp = f.inp, p = f.body.position, rng = G.rng, R = G.reef, B = R.bank;
  if (f.heldBy && f.ko <= 0) { a.mash += a.mashHz * dt; if (a.mash >= 1) { a.mash -= 1; inp.tap = true; } inp.sx = Math.sin(G.t * 9 + f.id); inp.sy = Math.cos(G.t * 7 + f.id) * 0.5; return; }
  if (f.ko > 0 || f.thrownT > 0) return;
  a.wait -= dt;
  const facing = (x, y, z) => { const dx = x - p.x, dy = y - p.y, dz = z - p.z, l = Math.hypot(dx, dy, dz) || 1; return (dx * f.fx + dy * f.fy + dz * f.fz) / l; };
  const reach = f.c.mouth * f.sz + 0.9;
  if (a.wait <= 0) {
    a.wait = a.react * (0.7 + rng() * 0.6);
    const was = a.tgt, wasMode = a.mode;
    a.tgt = null; a.mode = 'roam';
    if (f.grab) {
      const t = f.grab.target;
      a.mode = t.isProp ? (t.d.worth ? 'bank' : 'aim') : 'haul';
      if (a.mode === 'aim' || (a.mode === 'haul' && dist3(p, B) > 36)) { a.tgt = nearestRival(G, f, 24); if (!a.tgt && G.t - f.grab.t0 > 0.8) a.mode = 'drop'; }
    } else {
      // what is worth doing right now? (gentle fish spend a good deal of time just swimming about)
      let bs = rng() < a.lazy ? 30 : -1e9;
      const want = (mode, tgt, s) => { if (s > bs) { bs = s; a.mode = mode; a.tgt = tgt; } };
      for (const q of G.props) {
        if (!q.live || !q.d.worth) continue;
        const d = dist3(p, q.body.position);
        if (!q.heldBy) { if (a.skip !== q || G.t > a.skipT) want('fetch', q, (q.type === 'crown' ? 130 : 72) * a.greed - d * 0.6 + rng() * 8); }
        else if (q.heldBy !== f) want('hunt', q.heldBy, 64 * a.mean - d * 0.8 + rng() * 6);
      }
      for (const t of G.fish) {
        if (t === f) continue; const d = dist3(p, t.body.position);
        if (t.ko > 0 && !t.heldBy && t.immT <= 0) want('snatch', t, 40 * a.mean - d * 1.3);
        else if (!t.heldBy && d < 14) want('hunt', t, (24 + (t.score > f.score ? 12 : 0) + (f.lastBy === t && G.t - f.lastByT < 8 ? 14 : 0)) * a.mean - d * 1.0 + rng() * 8);
      }
      let pb = null, pd2 = 1e9;
      for (const q of G.prey) { if (!q.live || q.tier >= f.lvl) continue; const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2 + (q.z - p.z) ** 2; if (d < pd2) { pd2 = d; pb = q; } }
      if (pb) want('eat', pb, 24 + (f.lvl < 3 ? 9 : 0) - Math.sqrt(pd2) * 0.7 + PREY[pb.tier].pts * 2);
      for (const g of G.pearls) { if (g.life <= 1 || (g.from === f && g.age < 2.5)) continue; const d = Math.hypot(g.x - p.x, g.y - p.y, g.z - p.z); if (d < 16) want('gem', g, 26 - d * 1.4); }
      // circling one chest for too long? leave it be for a while
      if (a.mode === 'fetch' && a.tgt === was && wasMode === 'fetch') { a.stuck = (a.stuck || 0) + a.react; if (a.stuck > 7) { a.skip = a.tgt; a.skipT = G.t + 9; a.stuck = 0; } } else a.stuck = 0;
      if (a.mode === 'roam' && G.t > a.roamT) { const an = rng() * TAU, d = 10 + rng() * 30; a.gx = Math.cos(an) * d; a.gz = Math.sin(an) * d; a.gy = bedY(a.gx, a.gz) + 4 + rng() * 10; a.roamT = G.t + 4; }
    }
  }
  if (!f.grab && (a.mode === 'bank' || a.mode === 'haul' || a.mode === 'aim' || a.mode === 'drop')) { a.mode = 'roam'; a.wait = 0; }
  if (f.grab && (a.mode === 'fetch' || a.mode === 'snatch' || a.mode === 'eat' || a.mode === 'gem' || a.mode === 'hunt' || a.mode === 'roam')) { a.wait = 0; a.mode = f.grab.target.isProp ? (f.grab.target.d.worth ? 'bank' : 'aim') : 'haul'; a.tgt = null; }
  inp.grab = !!f.grab;
  let gx = a.gx, gy = a.gy, gz = a.gz, thr = a.thr;
  const t = a.tgt;
  if (a.mode === 'bank') {
    gx = B.x; gy = B.y + 0.2; gz = B.z;
    const d = dist3(p, B);
    if (d < 11 && d > 5 && facing(B.x, B.y, B.z) > 0.985 - a.aim * 0.3 && rng() < 0.08 * a.skill) inp.bash = true;       // lob it in
  } else if (a.mode === 'haul') {
    const d = dist3(p, B);
    if (d <= 36 && B.cool < 1.5) { gx = B.x; gy = B.y; gz = B.z; if (d < 8 && facing(B.x, B.y, B.z) > 0.93) inp.bash = true; }
    else if (G.t - f.grab.t0 > 0.7) inp.bash = true;
  } else if (a.mode === 'aim') {
    if (t) { const q = t.body.position, d = dist3(p, q), lead = d / 15; gx = q.x + t.body.velocity.x * lead; gy = q.y + t.body.velocity.y * lead; gz = q.z + t.body.velocity.z * lead; if (d < 15 && facing(gx, gy, gz) > 0.985 - a.aim) inp.bash = true; }
  } else if (a.mode === 'drop') { inp.grab = false; }
  else if (a.mode === 'fetch' && t && t.live) {
    const q = t.body.position; gx = q.x; gy = q.y + 0.25; gz = q.z;
    if (dist3(p, q) < reach + t.d.r + 2.2) { inp.grab = true; thr = 0.6; }
  } else if (a.mode === 'snatch' && t) {
    const q = t.body.position; gx = q.x; gy = q.y; gz = q.z;
    if (dist3(p, q) < reach + 1.6) inp.grab = true;
  } else if (a.mode === 'hunt' && t) {
    const q = t.body.position, d = dist3(p, q), lead = Math.min(0.5, d / 20); gx = q.x + t.body.velocity.x * lead; gy = q.y + t.body.velocity.y * lead; gz = q.z + t.body.velocity.z * lead;
    if (d < reach + 3.2 && facing(q.x, q.y, q.z) > 0.88 - a.aim && f.atkCd <= 0 && rng() < a.bashP * 0.3) inp.bash = true;
    else if (d < reach + 0.8 && f.grabCd <= 0 && t.bal < 45 && rng() < 0.2 * a.mean) inp.grab = true;
  } else if ((a.mode === 'eat' || a.mode === 'gem') && t) { gx = t.x; gy = t.y; gz = t.z; if (a.mode === 'eat' && !t.live) a.wait = 0; }
  // ---- staying alive: the anchor, urchins, live vents
  if (a.dodge > 0) {
    const pd = G.pend, fx2 = pd.x + pd.vx * 0.6, fy2 = pd.y + pd.vy * 0.6, fz2 = pd.z + pd.vz * 0.6, dd = Math.hypot(p.x - fx2, p.y - fy2, p.z - fz2);
    if (dd < 4.2 && rng() < a.dodge) { gy = p.y - 4; thr = 1; inp.bash = false; }
    for (const u of R.beds) { const dx = p.x - u.x, dz = p.z - u.z, d = Math.hypot(dx, dz); if (d < 3 && p.y - u.y < 2.6 && rng() < a.dodge) { gy = Math.max(gy, u.y + 3.4); } }
    for (const vt of R.vents) if (vt.st >= 1) { const dx = p.x - vt.x, dz = p.z - vt.z, d = Math.hypot(dx, dz) || 1; if (d < VENT.R + 1.5 && p.y - vt.y < VENT.H && rng() < a.dodge) { gx = p.x + dx / d * 6; gz = p.z + dz / d * 6; } }
  }
  a.wob += dt; gx += Math.sin(a.wob * 1.3) * (2 - a.skill) * 0.8; gy += Math.cos(a.wob * 1.7) * (2 - a.skill) * 0.4;
  steerTo(f, gx, gy, gz, thr);
}
function nearestRival(G, f, maxD) {
  let best = null, bd = maxD; const p = f.body.position;
  for (const t of G.fish) { if (t === f || t.heldBy === f) continue; const d = dist3(p, t.body.position); if (d < bd) { bd = d; best = t; } }
  return best;
}
