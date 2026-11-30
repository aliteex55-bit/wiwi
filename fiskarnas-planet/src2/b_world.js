// ============================================================ the reef: seabed, landmarks, physics world (no rendering in here)
const DT = 1 / 60;
const GRP = { FISH: 1, PROP: 2, STATIC: 4, HAZ: 8 };
const WORLD = { R: 62, SEA: 30, ROUND: 120, BANK_R: 3.6, CROWN_T: 32 };

function hash2(a, b) {
  let h = Math.imul((a | 0) ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul((b | 0) + 0x7F4A7C15, 0xC2B2AE35);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}
function vnoise(x, y, s) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const h = (a, b) => hash2(a + s * 131, b) / 4294967296;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v);
}
/** the seabed: dunes inside the bowl, a low rise in the middle for the clam, rock slopes climbing to the surface all round */
function bedY(x, z) {
  const d = Math.hypot(x, z);
  let y = (vnoise(x / 17, z / 17, 1) - 0.5) * 3.4 + (vnoise(x / 6.5, z / 6.5, 2) - 0.5) * 0.9;
  y += 1.5 * Math.exp(-(d * d) / 60);
  let rim = clamp((d - (WORLD.R - 12)) / 26, 0, 1); rim = rim * rim * (3 - 2 * rim);
  return y + rim * 36 + rim * (vnoise(x / 11, z / 11, 3) - 0.5) * 8;
}

function makeWorld() {
  const w = new CANNON.World();
  w.gravity.set(0, 0, 0);
  w.broadphase = new CANNON.NaiveBroadphase();
  w.solver.iterations = 7;
  w.allowSleep = false;
  const mF = new CANNON.Material('fish'), mP = new CANNON.Material('prop'), mS = new CANNON.Material('static'), mB = new CANNON.Material('bouncy');
  const cm = (a, b, friction, restitution) => w.addContactMaterial(new CANNON.ContactMaterial(a, b, { friction, restitution }));
  cm(mF, mS, 0.02, 0.15); cm(mF, mF, 0.02, 0.35); cm(mF, mP, 0.06, 0.3); cm(mF, mB, 0.05, 0.7);
  cm(mP, mS, 0.4, 0.2); cm(mP, mP, 0.3, 0.25); cm(mB, mS, 0.25, 0.8); cm(mB, mP, 0.2, 0.7); cm(mB, mB, 0.2, 0.8);
  return { w, mF, mP, mS, mB };
}

// Things to bite, drag and throw. shape 's' sphere [r] or 'b' box [hx,hy,hz]; r: reach for hit tests; s: model scale; g: how fast it sinks
const PROPS = {
  chest: { m: 2.6, shape: 'b', dim: [0.62, 0.36, 0.44], r: 0.72, pow: 1.3, model: 'chest', s: 1.4, g: 2.4, worth: 25 },
  crown: { m: 1.2, shape: 's', dim: [0.5], r: 0.6, pow: 0.6, model: 'crown', s: 3.6, g: 0.9, worth: 60 },
  barrel: { m: 1.5, shape: 'b', dim: [0.38, 0.52, 0.38], r: 0.6, pow: 1.0, model: 'barrel', s: 1.15, g: 0.7 },
  crate: { m: 1.8, shape: 'b', dim: [0.46, 0.46, 0.46], r: 0.65, pow: 1.1, model: 'crate', s: 1.15, g: 1.0 },
  ball: { m: 2.6, shape: 's', dim: [0.38], r: 0.38, pow: 1.5, model: 'ball', s: 4.8, g: 5 },
  beach: { m: 0.35, shape: 's', dim: [0.55], r: 0.55, pow: 0.15, model: 'beach', s: 3.2, g: -1.2, bouncy: true },
  amphora: { m: 0.9, shape: 's', dim: [0.38], r: 0.45, pow: 0.9, model: 'amphora', s: 1.2, g: 1.0 },
  urchin: { m: 1.0, shape: 's', dim: [0.45], r: 0.62, pow: 1.6, model: 'urchin', s: 0.5, g: 1.6, spiky: true },
  drum: { m: 1.6, shape: 'b', dim: [0.42, 0.54, 0.42], r: 0.65, pow: 0.6, model: 'drum', s: 1.0, g: 0.25, boom: true },
};
// rough size of the rocks that are solid: [radius, height] of the model at scale 1
const SOLID = { stack: [0.8, 4.5], boulder: [1.0, 1.5], bommie: [1.2, 3.0], pinnacle: [0.5, 4.0], eboulder: [1.25, 1.6], column: [0.75, 2.5], statue: [0.5, 2.3], hull: [1.6, 2.5], boat: [1.1, 2.2], stern: [1.8, 4.0], sub: [1.0, 1.9] };
const VENT = { R: 2.4, WARN: 1.3, DUR: 1.6, H: 14, T: 9 };

/** Lays the whole reef out from one seed: what is solid, where things start, and the scenery list the view draws. */
function buildReef(P, seed) {
  const rr = mulberry32(seed || 11), w = P.w;
  const R = { decor: [], solids: [], chestSpots: [], props: [], vents: [], beds: [], schools: [], pend: null, bank: null, seed };
  const ring = (r0, r1, a) => { const d = lerp(r0, r1, rr()); return [Math.cos(a) * d, Math.sin(a) * d]; };
  const put = (m, x, z, yaw, s, sink = 0.1, pitch = 0, roll = 0, y) => { R.decor.push([m, x, (y == null ? bedY(x, z) : y) - sink * s, z, yaw, s, pitch, roll]); };
  const solid = (m, x, z, s, sink = 0.1) => {
    const d = SOLID[m]; if (!d) return;
    const r = d[0] * s, h = d[1] * s, n = Math.max(1, Math.round(h / (r * 1.5))), y0 = bedY(x, z) - sink * s;
    for (let i = 0; i < n; i++) R.solids.push({ x, y: y0 + r * 0.8 + (h - r * 1.6) * (n === 1 ? 0 : i / (n - 1)), z, r });
  };
  const rock = (m, x, z, s, sink) => { put(m, x, z, rr() * TAU, s, sink); solid(m, x, z, s, sink); };
  const CORAL = ['staghorn', 'table', 'brain', 'pillar', 'lettuce', 'softtree', 'tube', 'sponge', 'fan', 'whip', 'mushroom'];
  const garden = (x, z, n, spread, big = 1) => {
    for (let i = 0; i < n; i++) {
      const a = rr() * TAU, d = Math.sqrt(rr()) * spread, k = CORAL[Math.floor(rr() * CORAL.length)];
      put(k, x + Math.cos(a) * d, z + Math.sin(a) * d, rr() * TAU, (1.5 + rr() * 1.5) * big, 0.04);
    }
    for (let i = 0; i < n * 0.7; i++) { const a = rr() * TAU, d = Math.sqrt(rr()) * spread * 1.2; put(rr() < 0.6 ? 'grass' : 'frond', x + Math.cos(a) * d, z + Math.sin(a) * d, rr() * TAU, 2.2 + rr() * 2, 0.02); }
  };

  // ---- the clam bank in the middle, sitting on its hoard
  const by = bedY(0, 0);
  R.bank = { x: 0, y: by + 3.4, z: 0, by, cool: 0, snapT: 0 };
  put('hoard', 0, 0, 0.4, 1.7, 0.12);
  R.solids.push({ x: 0, y: by + 0.6, z: 0, r: 2.6 });
  R.pend = { px: 0, py: WORLD.SEA + 1.5, pz: 0, len: WORLD.SEA + 1.5 - (by + 9.2), amp: 0.5, w: 0.62, prec: 0.11, r: 1.25 };

  // ---- the galleon, keeled over on the sand
  const gx = -25, gz = -15, gyaw = 0.62;
  put('galleon', gx, gz, gyaw, 1.25, 1.6, 0.05, 0.26);
  for (let i = -2; i <= 2; i++) R.solids.push({ x: gx + Math.sin(gyaw) * i * 6.2, y: bedY(gx, gz) + 2.2, z: gz + Math.cos(gyaw) * i * 6.2, r: 3.7 });
  put('cannon', gx + 7, gz + 6, 1.9, 1.5, 0.05, 0, 0.3); put('wheel', gx + 9.5, gz - 2, 0.4, 1.6, 0.1, 0.5); put('anchor', gx - 4, gz + 9, 2.2, 1.5, 0.2, 1.2);
  garden(gx + 6, gz + 8, 7, 6);

  // ---- landmarks round the bowl
  const A0 = 0.35;
  // stone forest
  { const [cx, cz] = [31, 26]; for (let i = 0; i < 6; i++) { const a = rr() * TAU, d = 2 + rr() * 8; rock('stack', cx + Math.cos(a) * d, cz + Math.sin(a) * d, 2.5 + rr() * 1.3, 0.25); } garden(cx, cz, 10, 10); R.chestSpots.push([cx + 2, cz - 3]); }
  // coral towers
  { const [cx, cz] = [42, -8]; for (let i = 0; i < 4; i++) { const a = i * 1.7 + rr(), d = 3 + rr() * 6; rock('bommie', cx + Math.cos(a) * d, cz + Math.sin(a) * d, 2.1 + rr() * 0.9, 0.1); } garden(cx, cz, 14, 11, 1.1); R.chestSpots.push([cx - 3, cz + 2]); }
  // the drowned ruins and the old bones
  { const [cx, cz] = [9, -41]; for (let i = 0; i < 7; i++) { const a = i / 7 * TAU, d = 6.5 + rr() * 1.5; rock('column', cx + Math.cos(a) * d, cz + Math.sin(a) * d, 2.0 + rr() * 0.7, 0.08); } rock('statue', cx, cz, 2.6, 0.03); garden(cx, cz, 6, 9); R.chestSpots.push([cx + 3, cz + 3]);
    put('dragon', -14, -44, 2.4, 2.7, 0.06); R.solids.push({ x: -14, y: bedY(-14, -44) + 1.5, z: -44, r: 3.2 }); R.chestSpots.push([-17, -39]); }
  // the research station
  { const [cx, cz] = [-44, 13]; put('habitat', cx, cz, 0.9, 1.25, 0.1); R.solids.push({ x: cx, y: bedY(cx, cz) + 5, z: cz, r: 5.6 }); put('sub', cx + 9, cz - 7, 2.2, 1.7, 0.02); solid('sub', cx + 9, cz - 7, 1.7); put('buoy', cx + 4, cz + 8, 0, 4, 0.02); garden(cx + 7, cz + 5, 6, 6); R.chestSpots.push([cx + 8, cz + 2]); }
  // the iron wreck
  { const [cx, cz] = [33, -33]; put('hull', cx, cz, 1.1, 2.3, 0.12, 0.1, 0.2); solid('hull', cx, cz, 2.3); put('boat', cx - 9, cz + 4, 2.6, 2.0, 0.14, 0.2, 0.35); solid('boat', cx - 9, cz + 4, 2.0); put('trap', cx - 4, cz - 5, 0.3, 1.8, 0.04); garden(cx - 4, cz, 7, 8); R.chestSpots.push([cx - 5, cz + 1]); }
  // the great arch
  { const [cx, cz] = [-4, 42]; put('arch', cx, cz, 0.15, 3.6, 0.06); R.solids.push({ x: cx - 6.4, y: bedY(cx - 6, cz) + 3, z: cz - 0.9, r: 2.3 }, { x: cx + 6.4, y: bedY(cx + 6, cz) + 3, z: cz + 0.9, r: 2.3 }); garden(cx, cz, 10, 10); R.chestSpots.push([cx + 1, cz - 7]); }
  // stern section
  { const [cx, cz] = [-36, 36]; put('stern', cx, cz, 0.8, 2.0, 0.1, 0.12, -0.2); solid('stern', cx, cz, 2.0); garden(cx + 4, cz - 4, 6, 6); R.chestSpots.push([cx + 5, cz - 3]); }
  R.chestSpots.push([-41, -30]);
  // loose rocks, pinnacles and coral patches everywhere else
  for (let i = 0; i < 9; i++) { const [x, z] = ring(16, 50, A0 + i * 0.7 + rr() * 0.3); rock('pinnacle', x, z, 2.3 + rr() * 1.8, 0.1); if (rr() < 0.6) garden(x, z, 4, 4); }
  for (let i = 0; i < 12; i++) { const [x, z] = ring(12, 52, i * 0.53 + rr() * 0.4); rock(rr() < 0.5 ? 'eboulder' : 'boulder', x, z, 1.4 + rr() * 1.6, 0.25); }
  for (let i = 0; i < 9; i++) { const [x, z] = ring(10, 50, i * 0.71 + 1.3); put('blob', x, z, rr() * TAU, 1.2 + rr() * 0.9, 0.25); }
  for (let i = 0; i < 9; i++) { const [x, z] = ring(9, 48, i * 0.7 + 2.1 + rr() * 0.3); garden(x, z, 5 + Math.floor(rr() * 4), 5); }
  for (let i = 0; i < 16; i++) { const [x, z] = ring(8, 54, rr() * TAU); put(rr() < 0.5 ? 'srock' : 'rock', x, z, rr() * TAU, 1.5 + rr() * 2.5, 0.2); if (rr() < 0.4) put('star', x + 1.2, z + 0.6, rr() * 6, 2.4, 0.02); }
  // the slopes round the rim
  for (let i = 0; i < 22; i++) { const a = i / 22 * TAU + rr() * 0.2, d = WORLD.R - 6 + rr() * 9, x = Math.cos(a) * d, z = Math.sin(a) * d; put(rr() < 0.6 ? 'stack' : 'pinnacle', x, z, rr() * TAU, 3 + rr() * 3, 0.3); }

  // ---- vents, urchin beds, loose things
  for (const [x, z] of [[17, -17], [-15, 21], [22, 9]]) { R.vents.push({ x, z, y: bedY(x, z), off: R.vents.length * 3, st: 0 }); put('vent', x, z, rr() * TAU, 1.6, 0.03); }
  for (const [x, z] of [[11, 12], [-12, -3], [3, -19], [-24, 30], [36, 8]]) {
    for (let i = 0; i < 3; i++) { const a = i * 2.1 + rr(), d = 0.9 + rr() * 0.7, ux = x + Math.cos(a) * d, uz = z + Math.sin(a) * d, s = 0.55 + rr() * 0.3; put('urchin', ux, uz, rr() * TAU, s, 0.05); R.beds.push({ x: ux, y: bedY(ux, uz) + s * 0.95, z: uz, r: s * 1.05 }); }
  }
  const loose = [['barrel', 3], ['crate', 2], ['ball', 2], ['beach', 1], ['amphora', 3], ['urchin', 3], ['drum', 2]];
  let k = 0;
  for (const [type, n] of loose) for (let i = 0; i < n; i++) { const [x, z] = ring(8, 44, k++ * 2.4 + rr()); R.props.push([type, x, z]); }

  // ---- schools of little fish, each circling its own patch of water
  const tiers = [0, 0, 0, 0, 1, 1, 1, 2, 2];
  tiers.forEach((tier, i) => {
    const [cx, cz] = ring(6, 40, i * 0.72 + 0.4), ground = bedY(cx, cz);
    R.schools.push({ tier, cx, cz, cy: ground + 4 + rr() * (WORLD.SEA - ground - 12), ax: 7 + rr() * 9, az: 7 + rr() * 9, ay: 1 + rr() * 2.5, w: (0.16 + rr() * 0.1) * (rr() < 0.5 ? 1 : -1), ph: rr() * TAU, n: [14, 10, 8][tier] });
  });

  // ---- make the solid things solid
  for (const s of R.solids) {
    const b = new CANNON.Body({ mass: 0, material: P.mS }); b.addShape(new CANNON.Sphere(s.r)); b.position.set(s.x, s.y, s.z);
    b.collisionFilterGroup = GRP.STATIC; b.collisionFilterMask = GRP.FISH | GRP.PROP; w.addBody(b);
  }
  return R;
}

function pendAt(pd, t, out) {
  const th = pd.amp * Math.sin(pd.w * t + 1.1), al = 0.5 + pd.prec * t, s = Math.sin(th), c = Math.cos(th);
  out.x = pd.px + pd.len * s * Math.cos(al); out.y = pd.py - pd.len * c; out.z = pd.pz + pd.len * s * Math.sin(al);
  return out;
}
