
// ============================================================ who is swimming
const G = {
  state: 'menu',        // menu | lobby | count | play | results
  ready: false,         // in the live lobby: "count me in"
  mode: 'solo',         // solo | live
  seed: 1, id: '', origin: null,
  t0: 0, t: -5,         // round clock: t = (Date.now() - t0) / 1000
  me: null, bots: [], locals: [],   // locals = actors simulated on this device
  paused: false, pauseAt: 0, lastSec: 99, warned: -1, passed: 0,
  ch: clamp(store.get('ch', 3) | 0, 0, 3), name: String(store.get('name', '') || '').slice(0, 10),
  inv: !!store.get('inv', false),       // up/down inverted on the stick
  challenge: null,      // {seed, board:[{c, n, s, me?}]}
  best: +store.get('best', 0) || 0,
  final: null,
};
function newActor(kind, ch, name) {
  return { kind, ch, name, x: 0, y: SEA / 2, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, yawV: 0, spd: 0,
    fwx: 0, fwy: 0, fwz: 1, mx: 0, my: SEA / 2, mz: 0,
    g: 0, r: 20, score: 0, alive: true, respawnT: 0, invT: 0, stunT: 0, jellyT: 0, wag: Math.random() * 9, chain: 0, comboT: 0, abT: 0, abCd: 0, chomp: 0, calm: 0,
    fx: [0, 0, 0, 0], stats: { fish: 0, best: 0, ate: 0, died: 0 }, ai: null, peer: null, d: 0, k: '', killer: null };
}
const isInv = a => a.invT > 0 || a.fx[3] > 0 || (a.abT > 0 && a.ch < 2);
const lunging = a => a.ch === 0 && a.abT > 0;
const eatK = a => (lunging(a) ? 1.06 : EAT_K);
const canEatActor = (A, B) => A.alive && B.alive && !isInv(B) && B.r <= A.r * (lunging(A) ? 1.05 : EAT_K);
const displayName = a => (a.name || t('c' + a.ch)).toUpperCase();
const dist3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** which way a fish points, and where its mouth is */
function aim(a) {
  const cp = Math.cos(a.pitch);
  a.fwx = Math.sin(a.yaw) * cp; a.fwy = Math.sin(a.pitch); a.fwz = Math.cos(a.yaw) * cp;
  a.mx = a.x + a.fwx * a.r * 0.6; a.my = a.y + a.fwy * a.r * 0.6; a.mz = a.z + a.fwz * a.r * 0.6;
}

function tickActor(a, dt) {
  if (a.invT > 0) a.invT -= dt;
  if (a.stunT > 0) a.stunT -= dt;
  if (a.jellyT > 0) a.jellyT -= dt;
  if (a.abT > 0) a.abT -= dt;
  if (a.abCd > 0) a.abCd -= dt;
  if (a.chomp > 0) a.chomp -= dt;
  if (a.calm > 0) a.calm -= dt;
  if (a.comboT > 0) { a.comboT -= dt; if (a.comboT <= 0) a.chain = 0; }
  for (let i = 0; i < 4; i++) if (a.fx[i] > 0) a.fx[i] -= dt;
  if (!a.alive) { a.respawnT -= dt; if (a.respawnT <= 0) respawn(a); }
}
/** every fish swims the way it points. sx turns it (-1 left .. 1 right), sy tilts it (-1 down .. 1 up), thr is how hard it swims. */
function steer(a, dt, sx, sy, thr) {
  const vmax = speedOf(a.r) * (a.fx[0] > 0 ? 1.45 : 1);
  if (a.stunT > 0) { sx = 0; sy = 0; thr = 0.12; }
  a.yawV += (sx * TURN - a.yawV) * (1 - Math.exp(-dt * 9));
  a.yaw += a.yawV * dt;
  a.pitch += (sy * PITCH - a.pitch) * (1 - Math.exp(-dt * 5));
  // keep off the sand and out of the air: level out as either gets close
  if (a.y < YMIN + a.r + 40 && a.pitch < 0) a.pitch *= 1 - Math.min(1, dt * 6) * clamp(1 - (a.y - YMIN - a.r) / 40, 0, 1);
  if (a.y > YMAX - a.r - 40 && a.pitch > 0) a.pitch *= 1 - Math.min(1, dt * 6) * clamp(1 - (YMAX - a.r - a.y) / 40, 0, 1);
  const want = lunging(a) ? vmax * 2.6 : vmax * thr * (1 - 0.22 * Math.abs(sx));
  a.spd += (want - a.spd) * (1 - Math.exp(-dt * (lunging(a) ? 30 : 4.5)));
  aim(a);
  a.vx = a.fwx * a.spd; a.vy = a.fwy * a.spd; a.vz = a.fwz * a.spd;
  a.x += a.vx * dt; a.y += a.vy * dt; a.z += a.vz * dt;
  const d = Math.hypot(a.x, a.z), lim = RAD - a.r - 26;
  if (d > lim) { a.x *= lim / d; a.z *= lim / d; }
  a.y = clamp(a.y, YMIN + a.r, YMAX - a.r);
  a.roll += (-a.yawV * 0.3 - a.roll) * (1 - Math.exp(-dt * 6));
  a.wag += dt * (4.5 + a.spd / vmax * 10);
  aim(a);
}
function safeSpot(a) {
  let best = [0, SEA / 2, 0], bd = -1;
  for (let i = 0; i < 16; i++) {
    const an = Math.random() * TAU, rr = Math.sqrt(Math.random()) * (RAD - 280), p = { x: Math.cos(an) * rr, y: 170 + Math.random() * (SEA - 380), z: Math.sin(an) * rr };
    let d = 1e9;
    for (let j = 0; j < world.n; j++) { const f = world.fish[j]; if (f.r >= a.r * 1.1) d = Math.min(d, dist3(f, p) - f.r); }
    for (let j = 0; j < world.no; j++) d = Math.min(d, dist3(world.orcas[j], p) - 260);
    for (const o of allActors()) if (o !== a && o.alive && o.r > a.r) d = Math.min(d, dist3(o, p) - o.r);
    if (d > bd) { bd = d; best = [p.x, p.y, p.z]; }
    if (d > 360) break;
  }
  return best;
}
function respawn(a) {
  const [x, y, z] = safeSpot(a);
  a.x = x; a.y = y; a.z = z; a.vx = a.vy = a.vz = 0; a.spd = 0; a.pitch = 0; a.yawV = 0; a.yaw = Math.atan2(-x, -z);
  a.alive = true; a.invT = 2.4; a.stunT = 0; a.calm = 7; a.killer = null;
  aim(a);
  if (a === G.me) cam.snap = true;
  R.burst(x, y, z, 'ring', 14, CH[a.ch].col);
}
function gain(a, pts, food, x, y, z) {
  a.chain++; a.comboT = COMBO_T;
  if (a.chain > a.stats.best) a.stats.best = a.chain;
  const mult = Math.min(a.ai ? 3 : 5, multOf(a.chain)) * (a.fx[2] > 0 ? 2 : 1) * (a.ch === 3 && a.abT > 0 ? 3 : 1);   // bots never ride a full combo
  const p = pts * mult, lv0 = levelOf(a.g);
  a.score += p; a.g += food; a.r = radiusOf(a.g); a.chomp = 0.18;
  if (a === G.me) {
    UI.floater(x, y, z, '+' + fmt(p), mult > 1 ? (mult >= 4 ? 'gold' : 'good') : '');
    const lv1 = levelOf(a.g);
    if (lv1 > lv0) { UI.banner(lv1 >= 6 ? t('lvl_max') : t('lvl_up', { s: t('s' + lv1) }), 'good'); sfx.level(); R.burst(a.x, a.y, a.z, 'ring', 26, '#a8cf45'); UI.rumble(0.5, 220); }
  }
}
function eatFish(a, f) {
  f.gone = true;
  world.eaten.set(f.id, f.end + 1);
  if (a === G.me) { Live.ate(f.id, f.end + 1); sfx.eat(a.chain); UI.rumble(f.sp > 2 ? 0.55 : 0.22, 60); }
  a.stats.fish++;
  gain(a, SP[f.sp].pts, SP[f.sp].pts, f.x, f.y, f.z);
  R.burst(f.x, f.y, f.z, 'pop', f.sp < 2 ? 3 : 7, SP[f.sp].mid || '#ffb3a1');
}
/** by: the actor that did it, or null when the sea did */
function killActor(v, by) {
  if (!v.alive) return;
  const before = v.g;
  v.alive = false; v.respawnT = 1.9; v.g = Math.floor(v.g * 0.62); v.r = radiusOf(v.g); v.killer = by || null;
  v.chain = 0; v.comboT = 0; v.abT = 0; v.stunT = 0; v.fx[0] = v.fx[1] = v.fx[2] = v.fx[3] = 0; v.stats.died++;
  R.burst(v.x, v.y, v.z, 'pop', 26, CH[v.ch].col); R.burst(v.x, v.y, v.z, 'bubble', 16);
  if (by) {
    by.stats.ate++;
    gain(by, 100 + 50 * levelOf(before), 60 + before * 0.25, v.x, v.y, v.z);
    UI.feed(t('feed_ate', { a: displayName(by), b: displayName(v) }));
    if (by === G.me) { UI.banner(t('you_ate', { b: displayName(v) }), 'gold'); sfx.big(); cam.shake = 0.25; UI.rumble(1, 260); }
  } else if (v !== G.me) UI.feed(t('feed_died', { b: displayName(v) }));
  if (v === G.me) {
    v.d++; v.k = by ? (by.peer || 'b') : 'n';
    UI.banner(by ? t('ate_you', { a: displayName(by) }) : t('npc_ate_you'), 'bad');
    sfx.die(); cam.shake = 0.45; UI.flash(); UI.rumble(1, 420);
    Live.push(true);
  }
}
function useAbility(a) {
  if (!a.alive || a.abCd > 0 || a.stunT > 0 || G.state !== 'play') return false;
  const C = CH[a.ch];
  a.abT = C.dur; a.abCd = C.cd;
  R.burst(a.x, a.y, a.z, a.ch === 3 ? 'spark' : 'ring', 18, C.col);
  if (a === G.me) { sfx.ability(a.ch); UI.rumble(0.7, 160); Live.push(true); }
  return true;
}
function applyPup(a, p) {
  p.gone = true;
  world.eaten.set(p.id, p.end + 1);
  a.fx[p.type] = [5, 7, 8, 6][p.type];
  R.burst(p.x, p.y, p.z, 'spark', 16, '#7fe3df');
  if (a === G.me) { Live.ate(p.id, p.end + 1); sfx.power(); UI.banner(t('p' + p.type), 'good'); UI.rumble(0.5, 140); }
}
function allActors() { return G.mode === 'live' ? [G.me, ...Live.players()] : G.locals; }

// ============================================================ the other three, when nobody else is around
const BOT = [
  { skill: 0.80, caution: 0.85, blood: 1.3 },
  { skill: 0.80, caution: 1.1, blood: 0.7 },
  { skill: 0.78, caution: 1.0, blood: 1.0 },
  { skill: 0.76, caution: 1.05, blood: 0.8 },
];
function botThink(b) {
  const ai = b.ai;
  let fx = 0, fy = 0, fz = 0, danger = 0;
  const flee = (x, y, z, reach) => {
    const dx = b.x - x, dy = b.y - y, dz = b.z - z, d = Math.hypot(dx, dy, dz) || 1;
    if (d < reach) { const w = (reach - d) / reach; fx += dx / d * w; fy += dy / d * w; fz += dz / d * w; if (w > danger) danger = w; }
  };
  if (!isInv(b)) {
    for (let i = 0; i < world.n; i++) { const f = world.fish[i]; if (f.r >= b.r * 1.15) flee(f.x + f.hx * f.v * 0.3, f.y, f.z + f.hz * f.v * 0.3, f.r + b.r + 160 * ai.caution); }
    for (let i = 0; i < world.no; i++) { const o = world.orcas[i]; flee(o.x + o.hx * 120, o.y, o.z + o.hz * 120, ORCA.r + b.r + 300); }
    for (const a of G.locals) if (a !== b && canEatActor(a, b)) flee(a.x, a.y, a.z, a.r + b.r + 210 * ai.caution);
    if (b.jellyT <= 0) for (let i = 0; i < world.nj; i++) { const j = world.jelly[i]; flee(j.x, j.y, j.z, JELLY_R + b.r + 50); }
  }
  if (danger > 0.06) {
    const d0 = Math.hypot(b.x, b.z);
    if (d0 > RAD - 300) { fx -= b.x / d0 * 0.7; fz -= b.z / d0 * 0.7; }
    if (b.y < 200) fy += 0.6; if (b.y > SEA - 200) fy -= 0.6;
    const d = Math.hypot(fx, fy, fz) || 1;
    ai.tx = b.x + fx / d * 300; ai.ty = b.y + fy / d * 300; ai.tz = b.z + fz / d * 300; ai.mode = 1;
    if (danger > 0.45 && b.abCd <= 0 && (b.ch === 1 || b.ch === 0) && Math.random() < 0.6) useAbility(b);
    return;
  }
  let best = null, bs = 0, edible = 0;
  for (let i = 0; i < world.n; i++) {
    const f = world.fish[i];
    if (f.gone || f.r > b.r * EAT_K) continue;
    const d = dist3(f, b);
    if (d > 700) continue;
    if (d < 300) edible++;
    const s = SP[f.sp].pts / (d + 110);
    if (s > bs) { bs = s; best = f; ai.tx = f.x + f.hx * f.v * 0.25; ai.ty = f.y; ai.tz = f.z + f.hz * f.v * 0.25; }
  }
  for (const a of G.locals) {
    if (a === b || a.calm > 0 || !canEatActor(b, a)) continue;
    const d = dist3(a, b);
    if (d > 600) continue;
    const s = (130 + 40 * levelOf(a.g)) / (d + 110) * ai.blood;
    if (s > bs) { bs = s; best = a; ai.tx = a.x + a.vx * 0.2; ai.ty = a.y + a.vy * 0.2; ai.tz = a.z + a.vz * 0.2; if (b.ch === 0 && d < 240 && b.abCd <= 0) useAbility(b); }
  }
  for (let i = 0; i < world.np; i++) {
    const p = world.pups[i]; if (p.gone) continue;
    const d = dist3(p, b), s = 60 / (d + 110);
    if (d < 520 && s > bs) { bs = s; best = p; ai.tx = p.x; ai.ty = p.y; ai.tz = p.z; }
  }
  ai.mode = 2;
  if (best) {
    if ((b.ch === 2 || b.ch === 3) && edible >= 4 && b.abCd <= 0 && Math.random() < 0.5) useAbility(b);
  } else {
    if (!ai.wt || Math.hypot(ai.wx - b.x, ai.wy - b.y, ai.wz - b.z) < 90) { const an = Math.random() * TAU, rr = Math.sqrt(Math.random()) * (RAD - 320); ai.wx = Math.cos(an) * rr; ai.wz = Math.sin(an) * rr; ai.wy = 180 + Math.random() * (SEA - 400); ai.wt = 1; }
    ai.tx = ai.wx; ai.ty = ai.wy; ai.tz = ai.wz;
  }
}
function botUpdate(b, dt) {
  const ai = b.ai;
  tickActor(b, dt);
  if (!b.alive) return;
  ai.think -= dt;
  if (ai.think <= 0) { ai.think = 0.2 + Math.random() * 0.24; if (Math.random() > 0.16) botThink(b); }
  const dx = ai.tx - b.x, dy = ai.ty - b.y, dz = ai.tz - b.z, h = Math.hypot(dx, dz);
  const sx = clamp(angDiff(Math.atan2(dx, dz), b.yaw) * 2.6, -1, 1), sy = clamp(Math.atan2(dy, h || 1) / PITCH, -1, 1);
  const lead = G.me ? clamp((G.me.score - b.score) / 6000, -0.1, 0.1) : 0;   // they try harder when you are ahead, ease off when you trail
  steer(b, dt, sx, sy, clamp(ai.skill + lead, 0.6, 0.98));
}

// ============================================================ everything touching everything
function collide() {
  const L = G.locals;
  for (let i = 0; i < world.n; i++) {
    const f = world.fish[i];
    if (f.gone) continue;
    for (let n = 0; n < L.length; n++) {
      const a = L[n];
      if (!a.alive) continue;
      if (f.r <= a.r * eatK(a)) {
        let R0 = a.r * 0.95 + f.r * 0.5;
        if (a.ai) { if (a.ch === 2 && a.abT > 0) R0 += 70; else if (a.fx[1] > 0) R0 += 40; }
        const dx = f.x - a.mx, dy = f.y - a.my, dz = f.z - a.mz;
        if (dx * dx + dy * dy + dz * dz < R0 * R0) { eatFish(a, f); break; }
      } else if (f.r >= a.r * 1.15 && !isInv(a)) {
        const R0 = f.r * 0.8 + a.r * 0.42, dx = f.x - a.x, dy = f.y - a.y, dz = f.z - a.z;
        if (dx * dx + dy * dy + dz * dz < R0 * R0) killActor(a, null);
      }
    }
  }
  for (let i = 0; i < world.nj; i++) {
    const j = world.jelly[i];
    for (const a of L) {
      if (!a.alive || a.jellyT > 0 || isInv(a)) continue;
      if (dist3(j, a) < JELLY_R + a.r * 0.7) {
        a.stunT = 1.1; a.jellyT = 3; a.chain = 0; a.comboT = 0;
        R.burst(a.x, a.y, a.z, 'spark', 14, '#fff27a');
        if (a === G.me) { sfx.stun(); UI.banner(t('jelly'), 'bad'); cam.shake = 0.2; UI.rumble(0.8, 300); }
      }
    }
  }
  for (let i = 0; i < world.np; i++) {
    const p = world.pups[i];
    if (p.gone) continue;
    for (const a of L) if (a.alive && dist3(p, a) < PUP_R + a.r * 1.1) { applyPup(a, p); break; }
  }
  for (let i = 0; i < world.no; i++) {
    const o = world.orcas[i];
    for (const a of L) if (a.alive && !isInv(a) && dist3(o, a) < ORCA.r * 0.8 + a.r * 0.4) killActor(a, null);
  }
  for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) {
    const a = L[i], b = L[j];
    if (!a.alive || !b.alive) continue;
    const big = a.r >= b.r ? a : b, small = big === a ? b : a;
    if (dist3(a, b) > big.r * 0.9 + small.r * 0.5) continue;
    if (canEatActor(big, small)) killActor(small, big);
    else if (canEatActor(small, big)) killActor(big, small);
  }
}
