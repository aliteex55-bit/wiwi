
// ============================================================ the sea
// Everything that swims here is a pure function of (seed, time), so every player in a live
// round sees the same fish in the same place without anyone having to send them around.
// Schools cross the basin on straight chords at their own depth, weaving a little as they go.
const world = {
  seed: 1, frame: 0,
  groups: new Map(),
  fish: [], n: 0,
  jelly: [], nj: 0,
  pups: [], np: 0,
  orcas: [], no: 0,
  eaten: new Map(),   // id -> time after which it can be forgotten
  offs: new Map(),    // id -> this player's local swerve {x, y, z, yaw, seen}
};
const angDiff = (a, b) => { let d = (a - b) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; };
function resetWorld(seed) {
  world.seed = seed | 0; world.groups.clear(); world.eaten.clear(); world.offs.clear();
  world.n = world.nj = world.np = world.no = 0;
}
function getGroup(k) {
  let g = world.groups.get(k);
  if (g) return g;
  const r = mulberry32(hash2(world.seed, k));
  const t0 = k * SPAWN_DT, tau = clamp(t0 / ROUND, 0, 1);
  let tot = 0; const w = [];
  for (let i = 0; i < SP.length; i++) { w[i] = lerp(W0[i], W1[i], tau); tot += w[i]; }
  let pick = r() * tot, sp = 0;
  for (; sp < SP.length - 1; sp++) { pick -= w[sp]; if (pick <= 0) break; }
  const S = SP[sp];
  const v = lerp(S.v[0], S.v[1], r());
  const n = S.n[0] + Math.floor(r() * (S.n[1] - S.n[0] + 1));
  const yaw = r() * TAU, b = (r() * 2 - 1) * RAD * 0.9, L = Math.sqrt((RAD + MARGIN) ** 2 - b * b), along = n * S.gap * 0.55;
  const m = [];
  for (let j = 0; j < n; j++) m.push({ ox: r() * along, oy: (r() - 0.5) * S.spread * 0.7, oz: (r() - 0.5) * S.spread, ph: r() * TAU });
  g = { t0, sp, dx: Math.sin(yaw), dz: Math.cos(yaw), yaw, b, L, v, y0: 90 + r() * (SEA - 210), amp: 8 + r() * 30, om: 0.6 + r() * 1.3, ph: r() * TAU,
    lat: r() * 46, om2: 0.3 + r() * 0.5, ph2: r() * TAU, n, m, life: (2 * L + along) / v };
  world.groups.set(k, g);
  return g;
}
function fishId(k, j) { return (k + KOFF) * 16 + j; }

function collect(t) {
  world.frame++;
  let n = 0;
  const kHi = Math.floor(t / SPAWN_DT), kLo = Math.ceil((t - LIFE_MAX) / SPAWN_DT);
  for (let k = kLo; k <= kHi; k++) {
    const g = getGroup(k), age = t - g.t0;
    if (age < 0 || age > g.life) continue;
    const S = SP[g.sp];
    for (let j = 0; j < g.n; j++) {
      const id = fishId(k, j);
      if (world.eaten.has(id)) continue;
      const m = g.m[j], s = -g.L + g.v * age - m.ox;
      if (s < -g.L || s > g.L) continue;
      const a = g.om * age + g.ph + m.ph, l = g.b + m.oz + g.lat * Math.sin(g.om2 * age + g.ph2 + m.ph * 0.3);
      const f = world.fish[n] || (world.fish[n] = {}); n++;
      f.id = id; f.sp = g.sp; f.r = S.r; f.v = g.v; f.end = g.t0 + g.life;
      f.lx = g.dx * s + g.dz * l; f.lz = g.dz * s - g.dx * l; f.ly = clamp(g.y0 + m.oy + g.amp * Math.sin(a), 46, SEA - 30);
      f.hx = g.dx; f.hz = g.dz; f.yaw0 = g.yaw; f.vy = g.amp * g.om * Math.cos(a);
      f.ph = age * S.wag + m.ph * 3; f.gone = false; f.danger = false;
      const o = world.offs.get(id);
      if (o) { f.x = f.lx + o.x; f.y = clamp(f.ly + o.y, 40, SEA - 26); f.z = f.lz + o.z; f.o = o; f.yaw = o.yaw; o.seen = world.frame; }
      else { f.x = f.lx; f.y = f.ly; f.z = f.lz; f.o = null; f.yaw = g.yaw; }
    }
  }
  world.n = n;

  // jellyfish drift up from the sand
  let nj = 0;
  const JD = 1.2, jHi = Math.floor(t / JD), jLo = Math.ceil((t - 40) / JD);
  for (let j = jLo; j <= jHi; j++) {
    const r = mulberry32(hash2(world.seed ^ 0x51ED27, j));
    const v = 26 + r() * 14, age = t - j * JD, y = -40 + v * age;
    if (y > SEA + 40) continue;
    const a = r() * TAU, d = RAD * 0.9 * Math.sqrt(r()), ph = r() * TAU;
    const e = world.jelly[nj] || (world.jelly[nj] = {}); nj++;
    e.x = Math.cos(a) * d + 40 * Math.sin(0.5 * age + ph); e.z = Math.sin(a) * d + 40 * Math.cos(0.4 * age + ph); e.y = y; e.ph = ph + age * 2.4;
  }
  world.nj = nj;

  // power-up bubbles
  let np = 0;
  const PD = 4, pHi = Math.floor((t - 3) / PD), pLo = Math.max(0, Math.ceil((t - 3 - 31) / PD));
  for (let p = pLo; p <= pHi; p++) {
    const id = 900000 + p;
    if (world.eaten.has(id)) continue;
    const r = mulberry32(hash2(world.seed ^ 0x0B0B1E, p));
    const age = t - 3 - p * PD, y = 30 + 28 * age;
    if (y > SEA) continue;
    const a = r() * TAU, d = RAD * 0.82 * Math.sqrt(r()), type = Math.floor(r() * 4), ph = r() * TAU;
    const e = world.pups[np] || (world.pups[np] = {}); np++;
    e.id = id; e.type = type; e.x = Math.cos(a) * d + 30 * Math.sin(0.8 * age + ph); e.z = Math.sin(a) * d + 30 * Math.cos(0.7 * age + ph); e.y = y; e.end = 3 + p * PD + 31; e.gone = false;
  }
  world.np = np;

  // the killer whale crosses three times a round
  let no = 0;
  for (let i = 0; i < 3; i++) {
    const t0 = 15 + i * 25, age = t - t0;
    if (age < 0) continue;
    const r = mulberry32(hash2(world.seed ^ 0x0CA0CA, i));
    const yaw = r() * TAU, b = (r() * 2 - 1) * 420, L = Math.sqrt((RAD + 460) ** 2 - b * b), y0 = 260 + r() * (SEA - 520), s = -L + ORCA.v * age;
    if (s > L) continue;
    const dx = Math.sin(yaw), dz = Math.cos(yaw);
    const e = world.orcas[no] || (world.orcas[no] = {}); no++;
    e.i = i; e.id = 950000 + i; e.r = ORCA.r; e.hx = dx; e.hz = dz; e.yaw0 = yaw;
    e.lx = dx * s + dz * b; e.lz = dz * s - dx * b; e.ly = y0 + 60 * Math.sin(age * 0.5);
    e.ph = age * 5; e.vy = 30 * Math.cos(age * 0.5);
    const o = world.offs.get(e.id);
    if (o) { e.x = e.lx + o.x; e.y = clamp(e.ly + o.y, 130, SEA - 130); e.z = e.lz + o.z; e.o = o; e.yaw = o.yaw; o.seen = world.frame; }
    else { e.x = e.lx; e.y = e.ly; e.z = e.lz; e.o = null; e.yaw = yaw; }
  }
  world.no = no;

  if ((world.frame & 127) === 0) {   // housekeeping
    for (const k of world.groups.keys()) if (k < kLo - 2) world.groups.delete(k);
    for (const [id, end] of world.eaten) if (end < t) world.eaten.delete(id);
    for (const [id, o] of world.offs) if (o.seen < world.frame - 90) world.offs.delete(id);
  }
}
/** when does the next killer whale arrive (for the warning)? */
function orcaEta(t) { for (let i = 0; i < 3; i++) { const d = 15 + i * 25 - t; if (d > 0) return { i, d }; } return null; }

/** nudge one fish off its lane for this player only: (mx, my, mz) is the extra velocity, laneV its cruising speed */
function swerve(f, mx, my, mz, dt, leash, laneV) {
  let o = f.o;
  if (!o) { o = { x: 0, y: 0, z: 0, yaw: f.yaw0, seen: world.frame }; world.offs.set(f.id, o); f.o = o; }
  o.x += mx * dt; o.y += my * dt; o.z += mz * dt; o.seen = world.frame;
  const d = Math.hypot(o.x, o.y, o.z);
  if (d > leash) { const k = leash / d; o.x *= k; o.y *= k; o.z *= k; }
  const vx = f.hx * laneV + mx, vz = f.hz * laneV + mz;
  if (vx * vx + vz * vz > 400) o.yaw += angDiff(Math.atan2(vx, vz), o.yaw) * Math.min(1, dt * 7);
  f.x = f.lx + o.x; f.y = f.ly + o.y; f.z = f.lz + o.z; f.yaw = o.yaw;
}
function relax(f, dt, speed) {
  const o = f.o, d = Math.hypot(o.x, o.y, o.z), step = (speed || 70) * dt;
  o.yaw += angDiff(f.yaw0, o.yaw) * Math.min(1, dt * 5);
  if (d <= step) { o.x = o.y = o.z = 0; if (Math.abs(angDiff(o.yaw, f.yaw0)) < 0.05 && f.id < 950000) { world.offs.delete(f.id); f.o = null; } }
  else { const k = 1 - step / d; o.x *= k; o.y *= k; o.z *= k; }
}
/** fish notice the local player: prey shy away, predators give chase, anything small right in front of your mouth is drawn in,
 *  and a slurp or a magnet reels in the small ones from further off */
function react(dt, P) {
  const alive = P && P.alive, vuln = alive && !isInv(P);
  const pull = alive ? (P.ch === 2 && P.abT > 0 ? 2 : P.fx[1] > 0 ? 1 : 0) : 0;
  const pullR = pull === 2 ? 300 : 240, pullV = pull === 2 ? 560 : 300;
  const keen = clamp(0.45 + G.t / 45, 0.45, 1);   // hunters warm up over the first half-minute
  for (let i = 0; i < world.n; i++) {
    const f = world.fish[i];
    if (!alive) { if (f.o) relax(f, dt); continue; }
    const dx = P.x - f.x, dy = P.y - f.y, dz = P.z - f.z, d2 = dx * dx + dy * dy + dz * dz;
    if (d2 > 200000) { if (f.o) relax(f, dt); continue; }
    const S = SP[f.sp], d = Math.sqrt(d2) || 1;
    f.danger = f.r >= P.r * 1.15;
    if (f.r <= P.r * eatK(P)) {
      const mx = P.mx - f.x, my = P.my - f.y, mz = P.mz - f.z, md = Math.hypot(mx, my, mz) || 1;
      if (pull && d < pullR + P.r) swerve(f, mx / md * pullV, my / md * pullV, mz / md * pullV, dt, 420, f.v);
      else if (md < P.r * 1.9 + 50 && -(dx * P.fwx + dy * P.fwy + dz * P.fwz) > 0.15 * d) swerve(f, mx / md * 190, my / md * 190, mz / md * 190, dt, 150, f.v);
      else if (S.flee && d < 120 + P.r) swerve(f, -dx / d * S.flee, -dy / d * S.flee, -dz / d * S.flee, dt, 110, f.v);
      else if (f.o) relax(f, dt);
    } else if (vuln && f.danger && S.chase && d < S.vis * keen + f.r) {
      swerve(f, dx / d * S.chase * keen, dy / d * S.chase * keen, dz / d * S.chase * keen, dt, S.leash, f.v);
    } else if (f.o) relax(f, dt);
  }
  for (let i = 0; i < world.no; i++) {
    const f = world.orcas[i];
    if (!vuln) { if (f.o) relax(f, dt, 60); continue; }
    const dx = P.x - f.x, dy = P.y - f.y, dz = P.z - f.z, d = Math.hypot(dx, dy, dz) || 1;
    if (d < ORCA.vis) swerve(f, dx / d * ORCA.chase, dy / d * ORCA.chase, dz / d * ORCA.chase, dt, ORCA.leash, ORCA.v);
    else if (f.o) relax(f, dt, 60);
  }
}
