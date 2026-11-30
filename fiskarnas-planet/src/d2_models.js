
  // ---------------------------------------------------------- building blocks: splines, lofted bodies, fins
  const crs = (p0, p1, p2, p3, t) => 0.5 * ((2 * p1) + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
  /** rows of numbers through a Catmull-Rom spline, `sub` steps per span */
  function splineRows(rows, sub) {
    const out = [], n = rows.length, w = rows[0].length;
    for (let i = 0; i < n - 1; i++) {
      const a = rows[Math.max(0, i - 1)], b = rows[i], c = rows[i + 1], d = rows[Math.min(n - 1, i + 2)];
      for (let j = 0; j < sub; j++) { const t = j / sub, r = new Array(w); for (let k = 0; k < w; k++) r[k] = crs(a[k], b[k], c[k], d[k], t); out.push(r); }
    }
    out.push(rows[n - 1].slice());
    return out;
  }
  /** a polyline of [x, y, z] resampled to exactly n points along its spline */
  function resample(pts, n) {
    const out = [], m = pts.length;
    for (let i = 0; i < n; i++) {
      if (m === 1) { out.push([pts[0][0], pts[0][1], pts[0][2] || 0]); continue; }
      const f = i / (n - 1) * (m - 1), k = Math.min(m - 2, Math.floor(f)), t = f - k;
      const a = pts[Math.max(0, k - 1)], b = pts[k], c = pts[k + 1], d = pts[Math.min(m - 1, k + 2)];
      out.push([crs(a[0], b[0], c[0], d[0], t), crs(a[1], b[1], c[1], d[1], t), crs(a[2] || 0, b[2] || 0, c[2] || 0, d[2] || 0, t)]);
    }
    return out;
  }
  const part = () => ({ P: [], U: [], F: [], I: [] });
  /** weld a list of parts into one geometry: position, uv, flutter weight, smooth normals */
  function finish(parts) {
    const P = [], U = [], F = [], I = [];
    for (const p of parts) {
      const o = P.length / 3;
      for (let i = 0; i < p.P.length; i++) P.push(p.P[i]);
      for (let i = 0; i < p.U.length; i++) U.push(p.U[i]);
      for (let i = 0; i < p.F.length; i++) F.push(p.F[i]);
      for (let i = 0; i < p.I.length; i++) I.push(p.I[i] + o);
    }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3));
    g.setAttribute('uv', new T.Float32BufferAttribute(U, 2));
    g.setAttribute('aFl', new T.Float32BufferAttribute(F, 1));
    g.setIndex(I); g.computeVertexNormals();
    return g;
  }
  /** one point on a body ring: a is the angle from the top. Top and bottom halves may differ in depth and squareness. */
  function ringPoint(g, a) {
    const c = Math.cos(a), s = Math.sin(a), up = c >= 0, e = 2 / ((up ? g.e : g.eb || g.e) || 2);
    return [(up ? g.h : (g.hb == null ? g.h : g.hb)) * Math.sign(c) * Math.pow(Math.abs(c), e) + (g.cy || 0), g.w * Math.sign(s) * Math.pow(Math.abs(s), e)];
  }
  /** skin a row of rings {x, w, h, hb, e, eb, cy} (nose first). uv: u along the body (by o.u0..o.u1 over x), v from back (0) to belly (1).
   *  o.dx(y, z, ring) pushes points along the body axis: that is how a face gets its relief. o.a0/o.a1 keep only part of the way round. */
  function loftPart(rings, seg, o = {}) {
    const G = part(), n = rings.length, x0 = o.u0 === undefined ? rings[0].x : o.u0, x1 = o.u1 === undefined ? rings[n - 1].x : o.u1;
    const a0 = o.a0 || 0, a1 = o.a1 === undefined ? TAU : o.a1, closed = a1 - a0 >= TAU - 1e-6, cols = closed ? seg : seg + 1;
    for (let i = 0; i < n; i++) {
      const g = rings[i];
      for (let j = 0; j < cols; j++) {
        const a = a0 + (a1 - a0) * j / seg, yz = ringPoint(g, a);
        G.P.push(g.x + (o.dx ? o.dx(yz[0], yz[1], g) : 0), yz[0], yz[1]);
        const am = ((a % TAU) + TAU) % TAU;
        if (o.uv) { const q = o.uv(g, yz[0], yz[1]); G.U.push(q[0], q[1]); }
        else G.U.push((x0 - g.x) / (x0 - x1 || 1), 1 - (am <= Math.PI ? am : TAU - am) / Math.PI);
        G.F.push(0);
      }
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) {
      const j1 = closed ? (j + 1) % seg : j + 1, a = i * cols + j, b = i * cols + j1, c = (i + 1) * cols + j, d = (i + 1) * cols + j1;
      G.I.push(a, c, b, b, c, d);
    }
    return G;
  }
  /** a fin: a surface swept from a root curve through a middle curve to a tip curve (each a list of [x, y, z]).
   *  o.th gives it body (a solid fin, thick at the root and thin at every edge); o.fl makes it a soft membrane that flutters;
   *  o.wave adds a standing ripple; o.uv = [u0, v0, du, dv] places it on a skin texture instead of a fin texture. */
  function sheet(o) {
    const nS = o.nS || 12, nT = o.nT || 8, W = nT + 1;
    const C = o.c.map(c => resample(c, nS + 1));
    if (C.length === 2) C.splice(1, 0, C[0].map((p, i) => [(p[0] + C[1][i][0]) / 2, (p[1] + C[1][i][1]) / 2, (p[2] + C[1][i][2]) / 2]));
    const pts = [];
    for (let s = 0; s <= nS; s++) for (let j = 0; j <= nT; j++) {
      const t = j / nT, a = C[0][s], b = C[1][s], c = C[2][s], k0 = (1 - t) * (1 - t), k1 = 2 * t * (1 - t), k2 = t * t;
      pts.push([a[0] * k0 + b[0] * k1 + c[0] * k2, a[1] * k0 + b[1] * k1 + c[1] * k2, a[2] * k0 + b[2] * k1 + c[2] * k2]);
    }
    const nrm = [];
    for (let s = 0; s <= nS; s++) for (let j = 0; j <= nT; j++) {
      const p0 = pts[Math.max(0, s - 1) * W + j], p1 = pts[Math.min(nS, s + 1) * W + j], q0 = pts[s * W + Math.max(0, j - 1)], q1 = pts[s * W + Math.min(nT, j + 1)];
      const ax = p1[0] - p0[0], ay = p1[1] - p0[1], az = p1[2] - p0[2], bx = q1[0] - q0[0], by = q1[1] - q0[1], bz = q1[2] - q0[2];
      let nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; const l = Math.hypot(nx, ny, nz) || 1;
      nrm.push([nx / l, ny / l, nz / l]);
    }
    const G = part(), layers = o.th ? [1, -1] : [0];
    layers.forEach((side, li) => {
      const base = G.P.length / 3;
      for (let s = 0; s <= nS; s++) for (let j = 0; j <= nT; j++) {
        const t = j / nT, sf = s / nS, p = pts[s * W + j], n = nrm[s * W + j];
        let off = side ? side * 0.5 * o.th * (1 - Math.pow(t, 1.5)) * Math.pow(4 * sf * (1 - sf), 0.4) : 0;
        if (o.wave) off += o.wave * Math.sin(sf * 9 + t * 4) * t;
        G.P.push(p[0] + n[0] * off, p[1] + n[1] * off, p[2] + n[2] * off);
        if (o.uv) G.U.push(o.uv[0] + o.uv[2] * t, 1 - (o.uv[1] + o.uv[3] * sf)); else G.U.push(t, sf);
        G.F.push((o.fl || 0) * Math.pow(t, 1.4));
      }
      for (let s = 0; s < nS; s++) for (let j = 0; j < nT; j++) {
        const a = base + s * W + j, b = a + 1, c = a + W, d = c + 1;
        if (side >= 0 && li === 0) G.I.push(a, c, b, b, c, d); else G.I.push(a, b, c, b, d, c);
      }
    });
    return G;
  }
  const mirror = c => c.map(curve => curve.map(p => [p[0], p[1], -(p[2] || 0)]));
  /** a tapering tube along a curve (a barbel, a tail) */
  function tube(curve, r0, r1, o = {}) {
    const n = o.n || 10, seg = o.seg || 7, C = resample(curve, n + 1), G = part();
    for (let i = 0; i <= n; i++) {
      const t = i / n, p = C[i], q = C[Math.min(n, i + 1)], p0 = C[Math.max(0, i - 1)];
      let tx = q[0] - p0[0], ty = q[1] - p0[1], tz = q[2] - p0[2]; const tl = Math.hypot(tx, ty, tz) || 1; tx /= tl; ty /= tl; tz /= tl;
      let ax = ty * 0 - tz * 0, ay = tz * 1 - tx * 0, az = tx * 0 - ty * 1;       // tangent x (1,0,0)
      let al = Math.hypot(ax, ay, az); if (al < 0.2) { ax = -tz; ay = 0; az = tx; al = Math.hypot(ax, ay, az); } ax /= al; ay /= al; az /= al;
      const bx = ty * az - tz * ay, by = tz * ax - tx * az, bz = tx * ay - ty * ax, r = lerp(r0, r1, t);
      for (let j = 0; j < seg; j++) {
        const a = j / seg * TAU, c = Math.cos(a) * r, s = Math.sin(a) * r;
        G.P.push(p[0] + ax * c + bx * s, p[1] + ay * c + by * s, p[2] + az * c + bz * s);
        G.U.push(o.uv ? o.uv[0] : t, o.uv ? 1 - o.uv[1] : j / seg); G.F.push((o.fl || 0) * t * t);
      }
    }
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = a + seg, d = b + seg; G.I.push(a, b, c, b, d, c); }
    return G;
  }

  // ---------------------------------------------------------- the four from the poster, as the animals they are
  // Units: one is the half-height of the head. Nose along +x, belly toward -y. The face from the picture sits on the
  // front of the head, and its sculpt (heights[i]) pushes that surface in and out, so brows, snout, lips and beak are real.
  const SPEC = [
    { // great white: heavy torpedo, conical head, tall first dorsal, long swept pectorals, a crescent of a tail
      Aw: 1.18, Ah: 0.87, X0: 1.28, n: 1.9, k: 0.6, ef: 2.2, bend: [1.28, 8.2, 0.46, 3.3], rough: 0.5, metal: 0.05, relief: 1.0,
      body: [[0, 1.18, 0.87, 0.87, 2.2], [-0.7, 1.21, 0.97, 0.96, 2.15], [-1.5, 1.17, 1.04, 1.03, 2.1], [-2.4, 1.0, 0.96, 0.93, 2.05], [-3.3, 0.74, 0.75, 0.71, 2],
        [-4.1, 0.46, 0.5, 0.46, 2], [-4.8, 0.25, 0.28, 0.26, 2], [-5.25, 0.21, 0.14, 0.14, 2.6], [-5.55, 0.09, 0.12, 0.12, 2]] },
    { // green sea turtle: the head and neck here; shell and flippers are built on their own
      Aw: 1.12, Ah: 0.86, X0: 0.95, n: 2.4, k: 0.46, ef: 2.3, bend: [0.95, 6, 0, 3], rough: 0.6, metal: 0.0, relief: 1.0,
      body: [[0, 1.12, 0.86, 0.86, 2.3], [-0.5, 0.96, 0.76, 0.74, 2.2], [-1.0, 0.82, 0.64, 0.62, 2.1], [-1.6, 0.7, 0.5, 0.5, 2]] },
    { // atlantic cod: deep head, pot belly, three dorsal fins and two anal fins, a square tail, the barbel on its chin
      Aw: 0.92, Ah: 1.0, X0: 1.0, n: 2.2, k: 0.5, ef: 2.2, bend: [1.0, 8, 0.46, 3.7], rough: 0.46, metal: 0.08, relief: 1.0,
      body: [[0, 0.92, 1.0, 1.0, 2.2], [-0.8, 0.96, 1.05, 1.12, 2.15], [-1.7, 0.9, 1.02, 1.14, 2.1], [-2.7, 0.74, 0.88, 0.92, 2.05], [-3.7, 0.54, 0.66, 0.66, 2],
        [-4.6, 0.34, 0.44, 0.44, 2], [-5.3, 0.19, 0.27, 0.27, 2], [-5.75, 0.12, 0.2, 0.2, 2], [-5.95, 0.07, 0.17, 0.17, 2]] },
    { // fantail goldfish: an egg of a body under a tall sail, a split veil tail, long soft fins
      Aw: 1.02, Ah: 0.97, X0: 0.92, n: 2.3, k: 0.5, ef: 2.2, bend: [0.92, 6.4, 0.5, 3.3], rough: 0.34, metal: 0.32, relief: 1.0,
      body: [[0, 1.02, 0.97, 0.97, 2.2], [-0.6, 1.1, 1.12, 1.12, 2.15], [-1.3, 1.08, 1.2, 1.22, 2.1], [-2.1, 0.86, 1.0, 1.02, 2.05], [-2.8, 0.52, 0.66, 0.66, 2],
        [-3.25, 0.26, 0.36, 0.36, 2], [-3.5, 0.13, 0.24, 0.24, 2]] },
  ];
  const heights = [];        // the sculpts, 256 x 256 floats in model units
  const HLO = -0.25, HHI = 0.55, HN = 256;
  function reliefAt(i, u, v) {
    const h = heights[i];
    if (!h || u <= 0 || u >= 1 || v <= 0 || v >= 1) return 0;
    const x = u * HN - 0.5, y = v * HN - 0.5, x0 = clamp(Math.floor(x), 0, HN - 2), y0 = clamp(Math.floor(y), 0, HN - 2), fx = clamp(x - x0, 0, 1), fy = clamp(y - y0, 0, 1);
    return lerp(lerp(h[y0 * HN + x0], h[y0 * HN + x0 + 1], fx), lerp(h[(y0 + 1) * HN + x0], h[(y0 + 1) * HN + x0 + 1], fx), fy);
  }
  /** the rings of a head, nose first, ending on the full face oval at x = 0 */
  function headRings(S, nF) {
    const out = [];
    for (let i = 0; i <= nF; i++) {
      const rho = Math.max(0.0006, Math.pow(Math.sin(i / nF * Math.PI / 2), 0.9));
      out.push({ x: S.X0 * Math.pow(Math.max(0, 1 - Math.pow(rho, S.n)), S.k), w: S.Aw * rho, h: S.Ah * rho, hb: S.Ah * rho, e: S.ef, head: true });
    }
    out[nF].x = 0;
    return out;
  }
  function buildHero(ch) {
    const S = SPEC[ch], seg = HQ ? 88 : 60, nF = HQ ? 46 : 32;
    const rows = splineRows(S.body, 5), head = headRings(S, nF);
    const rings = head.concat(rows.slice(1).map(r => ({ x: r[0], w: r[1], h: r[2], hb: r[3], e: r[4] })));
    const xEnd = rows[rows.length - 1][0];
    const faceU = z => 0.5 - z / (2 * S.Aw), faceV = y => 0.5 - y / (2 * S.Ah);      // v measured down the picture
    const dx = (y, z, g) => (g.head ? reliefAt(ch, faceU(z), faceV(y)) * S.relief : 0);
    const skin = [loftPart(rings, seg, { dx, u0: S.X0, u1: xEnd })];
    const cap = finish([loftPart(head, seg, { dx: (y, z, g) => dx(y, z, g) + 0.012, uv: (g, y, z) => [faceU(z), 1 - faceV(y)] })]);
    // where the body's back, belly and flank are at a given x, for seating fins
    const at = x => { let b = rows[0]; for (const r of rows) if (Math.abs(r[0] - x) < Math.abs(b[0] - x)) b = r; return b; };
    const top = (x, k = 0.93) => at(x)[2] * k, bot = (x, k = 0.93) => -at(x)[3] * k;
    const side = (x, y, k = 0.95) => { const r = at(x), hh = y >= 0 ? r[2] : r[3]; return r[1] * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(y) / hh), r[4])), 1 / r[4]) * k; };
    const fins = [], out = { S, xEnd };
    const BACK = [0.5, 0.05, 0.25, 0.1];            // a patch of dark back skin for solid fins to wear
    if (ch === 0) {
      const solid = (c, th, uv = BACK) => skin.push(sheet({ c, th, uv, nS: 14, nT: 10 }));
      solid([[[-1.25, top(-1.25), 0], [-2.6, top(-2.6), 0]], [[-2.0, 1.95, 0], [-2.95, 1.75, 0]], [[-2.8, 2.6, 0], [-3.02, 2.5, 0]]], 0.17);          // first dorsal
      solid([[[-5.0, 0.06, 0], [-5.6, 0, 0]], [[-5.7, 1.0, 0], [-6.15, 0.75, 0]], [[-6.6, 1.95, 0], [-6.78, 1.84, 0]]], 0.1);                        // tail, upper lobe
      solid([[[-5.05, -0.06, 0], [-5.6, 0, 0]], [[-5.65, -0.8, 0], [-6.05, -0.6, 0]], [[-6.32, -1.5, 0], [-6.48, -1.42, 0]]], 0.09);                 // tail, lower lobe
      const pec = [[[-0.7, -0.4, side(-0.7, -0.4)], [-1.6, -0.48, side(-1.6, -0.48)]], [[-1.65, -0.78, 1.95], [-2.3, -0.82, 1.8]], [[-2.8, -1.2, 2.7], [-3.0, -1.2, 2.58]]];
      solid(pec, 0.11); solid(mirror(pec), 0.11);
      const pel = [[[-3.15, bot(-3.15, 0.8), 0.3], [-3.65, bot(-3.65, 0.8), 0.26]], [[-3.75, -1.0, 0.62], [-3.92, -0.94, 0.56]]];
      solid(pel, 0.05, [0.6, 0.86, 0.1, 0.08]); solid(mirror(pel), 0.05, [0.6, 0.86, 0.1, 0.08]);
      solid([[[-4.0, top(-4.0), 0], [-4.32, top(-4.32), 0]], [[-4.42, 0.82, 0], [-4.52, 0.76, 0]]], 0.05);                                           // second dorsal
      solid([[[-4.25, bot(-4.25), 0], [-4.52, bot(-4.52), 0]], [[-4.64, -0.7, 0], [-4.72, -0.64, 0]]], 0.045, [0.6, 0.86, 0.1, 0.08]);               // anal fin
      for (let k = 0; k < 7; k++) {                                                                                                                  // the mane from the picture
        const x = 0.5 - k * 0.2, rho = x > 0 ? Math.pow(Math.max(0, 1 - Math.pow(x / S.X0, 1 / S.k)), 1 / S.n) : 1, y = (x > 0 ? S.Ah * rho : top(x, 1)) - 0.05, hh = 0.34 + (k % 3) * 0.1;
        solid([[[x + 0.09, y, 0], [x - 0.13, y, 0]], [[x - 0.2, y + hh, 0], [x - 0.24, y + hh - 0.03, 0]]], 0.09, [0.3, 0.02, 0.05, 0.03]);
      }
    } else if (ch === 2) {
      const fin = (c, fl = 0.05) => fins.push(sheet({ c, fl, nS: 14, nT: 8 }));
      fin([[[-1.0, top(-1.0), 0], [-1.6, top(-1.6), 0], [-2.25, top(-2.25), 0]], [[-1.55, 2.05, 0], [-2.1, 2.0, 0], [-2.55, 1.25, 0]]]);
      fin([[[-2.5, top(-2.5), 0], [-3.1, top(-3.1), 0], [-3.8, top(-3.8), 0]], [[-3.0, 1.78, 0], [-3.55, 1.62, 0], [-4.05, 0.95, 0]]]);
      fin([[[-4.0, top(-4.0), 0], [-4.5, top(-4.5), 0], [-5.15, top(-5.15), 0]], [[-4.5, 1.22, 0], [-4.95, 1.06, 0], [-5.35, 0.55, 0]]]);
      fin([[[-2.9, bot(-2.9), 0], [-3.4, bot(-3.4), 0], [-3.9, bot(-3.9), 0]], [[-3.35, -1.62, 0], [-3.8, -1.46, 0], [-4.15, -0.92, 0]]]);
      fin([[[-4.05, bot(-4.05), 0], [-4.55, bot(-4.55), 0], [-5.15, bot(-5.15), 0]], [[-4.55, -1.12, 0], [-4.95, -0.96, 0], [-5.35, -0.5, 0]]]);
      fin([[[-5.8, 0.2, 0], [-5.9, 0, 0], [-5.8, -0.2, 0]], [[-6.98, 1.0, 0], [-6.76, 0, 0], [-6.98, -1.0, 0]]], 0.09);
      const pec = [[[-0.85, -0.1, side(-0.85, -0.1)], [-0.95, -0.55, side(-0.95, -0.55)]], [[-2.05, 0.3, 1.6], [-2.2, -0.75, 1.5]]];
      fin(pec, 0.1); fin(mirror(pec), 0.1);
      const pel = [[[-0.6, bot(-0.6), 0.25], [-0.9, bot(-0.9), 0.22]], [[-1.3, -1.8, 0.48], [-1.62, -1.6, 0.42]]];
      fin(pel, 0.07); fin(mirror(pel), 0.07);
      const by = (0.5 - 0.745) * 2 * S.Ah, bz = (0.5 - 0.20) * 2 * S.Aw, bx = S.X0 * Math.pow(Math.max(0, 1 - Math.pow(Math.hypot(by / S.Ah, bz / S.Aw), S.n)), S.k) + reliefAt(2, 0.20, 0.745);
      skin.push(tube([[bx - 0.03, by, bz], [bx + 0.02, by - 0.22, bz + 0.02], [bx - 0.04, by - 0.42, bz + 0.03], [bx - 0.14, by - 0.56, bz + 0.02]], 0.05, 0.014, { uv: [0.07, 0.9], fl: 0.1 }));
    } else if (ch === 3) {
      const fin = (c, fl, wave = 0.05, nT = 12) => fins.push(sheet({ c, fl, wave, nS: 18, nT }));
      fin([[[-0.85, top(-0.85), 0], [-1.7, top(-1.7), 0], [-2.55, top(-2.55), 0]], [[-1.3, 2.05, 0], [-2.2, 2.1, 0], [-3.0, 1.4, 0]], [[-1.9, 2.8, 0], [-2.9, 2.8, 0], [-3.65, 1.9, 0]]], 0.14);
      const tail = [[[-3.38, 0.24, 0.05], [-3.5, 0, 0.05], [-3.38, -0.24, 0.05]], [[-4.5, 1.25, 0.45], [-4.55, 0, 0.3], [-4.5, -1.25, 0.45]], [[-6.1, 2.1, 0.95], [-5.3, 0, 0.5], [-6.1, -2.1, 0.95]]];
      fin(tail, 0.22, 0.09, 14); fin(mirror(tail), 0.22, 0.09, 14);
      const pec = [[[-0.8, -0.4, side(-0.8, -0.4)], [-0.95, -0.75, side(-0.95, -0.75)]], [[-2.35, -0.6, 1.95], [-2.45, -1.55, 1.65]]];
      fin(pec, 0.15); fin(mirror(pec), 0.15);
      const ven = [[[-1.5, bot(-1.5), 0.3], [-1.9, bot(-1.9), 0.28]], [[-2.65, -2.55, 0.78], [-3.15, -2.15, 0.62]]];
      fin(ven, 0.16); fin(mirror(ven), 0.16);
      const anal = [[[-2.55, bot(-2.55), 0.15], [-2.9, bot(-2.9), 0.12]], [[-3.55, -1.65, 0.42], [-3.85, -1.2, 0.32]]];
      fin(anal, 0.14); fin(mirror(anal), 0.14);
    } else {
      // carapace: a teardrop dome with a flat belly plate. Built from its own rings so the outline can be an outline.
      const nR = HQ ? 40 : 28, sx0 = -0.7, sx1 = -5.05, WM = 1.95, dome = [];
      const wOf = s => WM * Math.pow(Math.sin(Math.PI * Math.pow(0.08 + 0.92 * s, 0.78)), 0.62);
      for (let i = 0; i <= nR; i++) {
        const s = i / nR, k = Math.pow(Math.sin(Math.PI * Math.pow(0.1 + 0.9 * s, 0.85)), 0.55);
        dome.push({ x: lerp(sx0, sx1, s), w: Math.max(0.02, wOf(s)), h: Math.max(0.02, 1.0 * k), hb: Math.max(0.02, 0.46 * Math.pow(k, 0.7)), e: 2.15, eb: 3.6, cy: 0.06, s });
      }
      const sg = HQ ? 56 : 40;
      out.shell = finish([loftPart(dome, sg, { a0: -Math.PI / 2 - 0.12, a1: Math.PI / 2 + 0.12, uv: (g, y, z) => [g.s, 0.5 + z / (2 * WM)] })]);
      out.plastron = finish([loftPart(dome, sg, { a0: Math.PI / 2, a1: Math.PI * 1.5, uv: (g, y, z) => [g.s, 0.5 + z / (2 * WM)] })]);
      out.shellW = wOf; out.WM = WM;
      skin.push(tube([[-4.85, -0.08, 0], [-5.3, -0.12, 0], [-5.65, -0.16, 0]], 0.16, 0.02, { uv: [0.5, 0.5] }));
      const flip = (c, th) => finish([sheet({ c, th, nS: 16, nT: 12 })]);
      out.flipF = flip([[[0.4, 0, 0], [-0.5, 0, 0]], [[0.15, -0.05, 1.6], [-0.8, -0.05, 1.45]], [[-1.0, -0.14, 2.95], [-1.25, -0.14, 2.8]]], 0.15);
      out.flipR = flip([[[0.28, 0, 0], [-0.32, 0, 0]], [[0.0, -0.03, 0.75], [-0.75, -0.03, 0.6]], [[-0.8, -0.06, 1.3], [-1.05, -0.06, 1.1]]], 0.1);
    }
    out.skin = finish(skin); out.cap = cap; out.fins = fins.length ? finish(fins) : null;
    return out;
  }

  // ---------------------------------------------------------- what they are made of
  const HT = [], heroGeo = [], fxGeo = {};
  let shellMap = null, shellNrm = null, platMap = null;
  /** grow a whole carapace from one patch of shell in the picture: vertebral, costal and marginal scutes with grooves between */
  function growShell(patch, wOf, WM) {
    const N = 512, seeds = [];
    for (const a of [-0.66, -0.34, 0, 0.34, 0.66]) seeds.push([a, 0, 0]);
    for (const a of [-0.52, -0.18, 0.18, 0.52]) { const w = wOf((a + 1) / 2) / WM; seeds.push([a, w * 0.52, 1], [a, -w * 0.52, 1]); }
    for (let i = 0; i < 13; i++) { const s = 0.03 + i / 12 * 0.94, w = wOf(s) / WM; seeds.push([s * 2 - 1, w * 0.93, 2], [s * 2 - 1, -w * 0.93, 2]); }
    const hf = new Float32Array(N * N);
    const base = canvasOf(N, N, g => {
      const img = g.createImageData(N, N), d = img.data;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const a = (x + 0.5) / N * 2 - 1, b = (y + 0.5) / N * 2 - 1;
        let d1 = 9, d2 = 9, k1 = 0;
        for (let k = 0; k < seeds.length; k++) { const s = seeds[k], dd = Math.hypot((a - s[0]) * 1.25, b - s[1]); if (dd < d1) { d2 = d1; d1 = dd; k1 = k; } else if (dd < d2) d2 = dd; }
        const s = seeds[k1], groove = clamp((d2 - d1) / 0.035, 0, 1), an = Math.atan2(b - s[1], a - s[0]);
        const streak = 0.5 + 0.5 * Math.sin(an * 11 + k1 * 2.3 + Math.sin(d1 * 40) * 0.8), ring = 0.5 + 0.5 * Math.sin(d1 * 85);
        const r0 = clamp(d1 / 0.3, 0, 1), light = (0.55 + 0.45 * streak * r0) * (0.9 + 0.1 * ring) * (s[2] === 2 ? 1.12 : 1);
        const gk = 0.22 + 0.78 * groove * groove * (3 - 2 * groove), i = (y * N + x) * 4;
        d[i] = (70 + 150 * light) * gk; d[i + 1] = (44 + 96 * light) * gk; d[i + 2] = (20 + 36 * light) * gk; d[i + 3] = 255;
        hf[y * N + x] = gk * (0.75 + 0.25 * (1 - r0 * r0));
      }
      g.putImageData(img, 0, 0);
      if (patch) { g.globalCompositeOperation = 'overlay'; g.globalAlpha = 0.6; for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) g.drawImage(patch, i * N / 2, j * N / 2, N / 2, N / 2); }
    });
    shellMap = new T.CanvasTexture(base); shellMap.encoding = T.sRGBEncoding; shellMap.anisotropy = 4;
    shellNrm = normalTex(hf, N, N, 7, 7);
    platMap = canvasTex(256, 256, (g, w, h) => {
      g.fillStyle = '#d9c88a'; g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(96,78,36,.55)'; g.lineWidth = 3;
      g.beginPath(); g.moveTo(0, h / 2); g.lineTo(w, h / 2);
      for (let i = 1; i < 6; i++) { g.moveTo(i * w / 6, 0); g.lineTo(i * w / 6 + 8, h / 2); g.lineTo(i * w / 6, h); }
      g.stroke();
    });
  }
  async function loadHeroes() {
    const names = ['f0', 'f1', 'f2', 'f3', 'b0', 'b1', 'b2', 'b3', 'fl1', 'sh1', 'fin2', 'fin3'];
    const [imgs, hs] = await Promise.all([Promise.all(names.map(n => loadImg(n + '.webp'))), Promise.all([0, 1, 2, 3].map(i => loadImg('h' + i + '.png')))]);
    const I = {}; names.forEach((n, i) => { I[n] = imgs[i]; });
    for (let i = 0; i < 4; i++) {
      const d = canvasOf(HN, HN, g => g.drawImage(hs[i], 0, 0, HN, HN)).getContext('2d').getImageData(0, 0, HN, HN).data, h = new Float32Array(HN * HN);
      for (let k = 0; k < HN * HN; k++) h[k] = HLO + d[k * 4] / 255 * (HHI - HLO);
      heights.push(h);
    }
    for (let i = 0; i < 4; i++) {
      const S = SPEC[i], fw = 384, fh = Math.round(384 * I['f' + i].height / I['f' + i].width);
      // the face's normal map: the sculpt itself, plus the grain of the picture (scales, bristles, wrinkles) as fine relief
      const lum = lumOf(I['f' + i], fw, fh), hf = new Float32Array(fw * fh);
      for (let y = 0; y < fh; y++) for (let x = 0; x < fw; x++) {
        let m = 0, c = 0;
        for (let oy = -2; oy <= 2; oy += 2) for (let ox = -2; ox <= 2; ox += 2) { const xx = clamp(x + ox, 0, fw - 1), yy = clamp(y + oy, 0, fh - 1); m += lum[yy * fw + xx]; c++; }
        hf[y * fw + x] = reliefAt(i, (x + 0.5) / fw, (y + 0.5) / fh) * S.relief + (lum[y * fw + x] - m / c) * 0.006;
      }
      const X = { face: texFrom(I['f' + i]), faceN: normalTex(hf, fw, fh, fw / (4 * S.Aw), fh / (4 * S.Ah)) };
      const bw = i === 1 ? 256 : 512, bh = i === 1 ? 128 : 256, bl = lumOf(I['b' + i], bw, bh);
      X.skin = i === 1 ? texFrom(I.b1, 3, 3) : texFrom(I['b' + i]);
      const sn = [1.1, 0.8, 1.2, 1.9][i];
      X.skinN = normalTex(bl, bw, bh, sn, sn, i === 1);
      if (i === 1) { X.skinN.repeat.set(3, 3); X.flip = texFrom(I.fl1, 2, 3); X.flipN = normalTex(lumOf(I.fl1, 128, 128), 128, 128, 0.9, 0.9, true); X.flipN.repeat.set(2, 3); }
      if (i >= 2) { const im = I['fin' + i]; X.fin = texFrom(im); X.finN = normalTex(lumOf(im, 256, 128), 256, 128, 1.6, 1.6); }
      HT.push(X);
      heroGeo.push(buildHero(i));
    }
    growShell(I.sh1, heroGeo[1].shellW, heroGeo[1].WM);
    fxGeo.bubble = new T.SphereGeometry(1, 24, 16);
    fxGeo.glow = canvasTex(128, 128, g => { const r = g.createRadialGradient(64, 64, 4, 64, 64, 62); r.addColorStop(0, 'rgba(255,214,90,.9)'); r.addColorStop(0.5, 'rgba(255,170,40,.32)'); r.addColorStop(1, 'rgba(255,170,40,0)'); g.fillStyle = r; g.fillRect(0, 0, 128, 128); });
  }
  const NS1 = T ? new T.Vector2(1, 1) : null;
  function makeHero(ch) {
    const S = SPEC[ch], G0 = heroGeo[ch], X = HT[ch], u = [];
    const std = (p, o) => { const m = fishify(new T.MeshStandardMaterial(p), Object.assign({ bend: S.bend, flutter: true }, o)); u.push(m.userData.u); return m; };
    const group = new T.Group(), pivot = new T.Group();
    pivot.rotation.order = 'YZX'; group.add(pivot);
    const skinMat = std({ map: X.skin, normalMap: X.skinN, normalScale: NS1, roughness: S.rough, metalness: S.metal, envMapIntensity: 1.0 });
    pivot.add(new T.Mesh(G0.skin, skinMat));
    const face = new T.Mesh(G0.cap, std({ map: X.face, normalMap: X.faceN, normalScale: NS1, roughness: 0.62, metalness: 0, envMapIntensity: 0.45, emissive: 0xffffff, emissiveMap: X.face, emissiveIntensity: 0.14,
      transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -6 }, { rim: rimSoft }));
    face.renderOrder = 2; pivot.add(face);
    const parts = { flippers: [] };
    if (G0.fins) pivot.add(new T.Mesh(G0.fins, std({ map: X.fin, normalMap: X.finN, alphaTest: 0.5, side: T.DoubleSide, roughness: 0.4, metalness: 0.05, emissive: 0xffffff, emissiveMap: X.fin, emissiveIntensity: ch === 3 ? 0.42 : 0.22 })));
    if (ch === 1) {
      pivot.add(new T.Mesh(G0.shell, std({ map: shellMap, normalMap: shellNrm, normalScale: new T.Vector2(1.6, 1.6), roughness: 0.32, metalness: 0.12, envMapIntensity: 1.2 }, { bend: [0, 1, 0, 0], flutter: false })));
      pivot.add(new T.Mesh(G0.plastron, std({ map: platMap, roughness: 0.6, metalness: 0 }, { bend: [0, 1, 0, 0], flutter: false })));
      const fmat = std({ map: X.flip, normalMap: X.flipN, roughness: 0.5, metalness: 0.03, side: T.DoubleSide }, { bend: [0, 1, 0, 0], flutter: false });
      for (const [gx, x, y, z, big] of [[G0.flipF, -1.5, -0.2, 1.5, 1], [G0.flipF, -1.5, -0.2, -1.5, 1], [G0.flipR, -4.35, -0.22, 1.0, 0], [G0.flipR, -4.35, -0.22, -1.0, 0]]) {
        const hinge = new T.Group(), m = new T.Mesh(gx, fmat);
        if (z < 0) m.scale.z = -1;
        hinge.position.set(x, y, z); hinge.rotation.order = 'YXZ'; hinge.add(m); pivot.add(hinge);
        parts.flippers.push({ hinge, sd: Math.sign(z), big });
      }
    }
    const bubble = new T.Mesh(fxGeo.bubble, new T.MeshPhongMaterial({ color: col('#9ff3ee'), transparent: true, opacity: 0.22, shininess: 140, specular: 0xffffff, depthWrite: false }));
    bubble.scale.set(4.4, 2.6, 2.6); bubble.position.x = -2.2; bubble.visible = false; bubble.renderOrder = 3; pivot.add(bubble);
    const dome = new T.Mesh(fxGeo.bubble, new T.MeshPhongMaterial({ color: col('#b7e24a'), emissive: col('#3c5a10'), transparent: true, opacity: 0.38, shininess: 60, depthWrite: false }));
    dome.scale.set(3.6, 1.8, 2.7); dome.position.x = -2.3; dome.visible = false; dome.renderOrder = 3; pivot.add(dome);
    const glow = new T.Sprite(new T.SpriteMaterial({ map: fxGeo.glow, blending: T.AdditiveBlending, depthWrite: false, transparent: true }));
    glow.scale.set(9, 9, 1); glow.position.x = -1.5; glow.visible = false; pivot.add(glow);
    group.traverse(o => { o.frustumCulled = false; });
    scene.add(group);
    return { ch, group, pivot, u, parts, bubble, dome, glow };
  }
  /** put a model where its fish is. yaw 0 looks down +z; pitch up is positive; the nose is the model's +x. */
  function poseHero(m, a, x, y, z, scale, visible) {
    const blink = a.invT > 0 && !(a.abT > 0) && a.fx[3] <= 0 && G.state === 'play';
    m.group.visible = visible && !(blink && Math.sin(timeU.value * 26) < -0.2);
    if (!m.group.visible) return;
    m.group.position.set(x, y, z);
    m.group.scale.setScalar(scale * (1 + Math.max(0, a.chomp) * 0.8));
    const stun = a.stunT > 0 ? Math.sin(timeU.value * 40) * 0.25 : 0;
    m.pivot.rotation.set((a.roll || 0) + stun, a.yaw - Math.PI / 2, a.pitch || 0);
    for (const u of m.u) u.uPh.value = a.wag;
    for (const f of m.parts.flippers) {          // sea turtles fly: the front pair beats, the back pair steers
      const w = Math.sin(a.wag * 0.5 + (f.big ? 0 : 1.4)), c = Math.cos(a.wag * 0.5);
      if (f.big) f.hinge.rotation.set(f.sd * (0.1 + w * 0.6), f.sd * (-0.25 + c * 0.22), c * 0.2);
      else f.hinge.rotation.set(f.sd * (0.15 + w * 0.2), f.sd * -1.0, 0);
    }
    m.bubble.visible = a.fx[3] > 0;
    m.dome.visible = a.ch === 1 && a.abT > 0;
    m.glow.visible = (a.ch === 3 && a.abT > 0) || a.fx[2] > 0;
  }

  // ---------------------------------------------------------- the small fry (instanced)
  function loftC(rings, seg, color) {
    const n = rings.length, P = [], C = [], I = [], x0 = rings[0].x, span = x0 - rings[n - 1].x || 1;
    for (let i = 0; i < n; i++) for (let j = 0; j < seg; j++) {
      const a = j / seg * TAU, yz = ringPoint(rings[i], a), k = color((x0 - rings[i].x) / span, (a <= Math.PI ? a : TAU - a) / Math.PI, i, j);
      P.push(rings[i].x, yz[0], yz[1]); C.push(k.r, k.g, k.b);
    }
    for (let i = 0; i < n - 1; i++) for (let j = 0; j < seg; j++) { const a = i * seg + j, b = i * seg + (j + 1) % seg, c = (i + 1) * seg + j, d = (i + 1) * seg + (j + 1) % seg; I.push(a, c, b, b, c, d); }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3));
    g.setIndex(I); g.computeVertexNormals();
    return g;
  }
  /** a membrane fin in one colour (fading to c2 at the tips), for the small fry */
  function finC(c, c1, c2) {
    const G0 = sheet({ c, nS: 6, nT: 4 }), n = G0.P.length / 3, C = [];
    for (let i = 0; i < n; i++) { const t = G0.U[i * 2]; C.push(lerp(c1.r, c2.r, t), lerp(c1.g, c2.g, t), lerp(c1.b, c2.b, t)); }
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(G0.P, 3)); g.setAttribute('color', new T.Float32BufferAttribute(C, 3));
    g.setIndex(G0.I); g.computeVertexNormals();
    return g;
  }
  function ball(r, x, y, z, c, ws = 8, hs = 6) {
    const g = new T.SphereGeometry(r, ws, hs), n = g.attributes.position.count, C = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { C[i * 3] = c.r; C[i * 3 + 1] = c.g; C[i * 3 + 2] = c.b; }
    g.setAttribute('color', new T.BufferAttribute(C, 3)); g.translate(x, y, z);
    return g;
  }
  function mergeC(list) {
    const gs = list.map(g => (g.index ? g.toNonIndexed() : g));
    let n = 0;
    for (const g of gs) n += g.attributes.position.count;
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3);
    let o = 0;
    for (const g of gs) {
      const c = g.attributes.position.count;
      if (!g.attributes.normal) g.computeVertexNormals();
      P.set(g.attributes.position.array, o * 3); N.set(g.attributes.normal.array, o * 3); C.set(g.attributes.color.array, o * 3); o += c;
    }
    const out = new T.BufferGeometry();
    out.setAttribute('position', new T.BufferAttribute(P, 3)); out.setAttribute('normal', new T.BufferAttribute(N, 3)); out.setAttribute('color', new T.BufferAttribute(C, 3));
    return out;
  }
  const prof = (s, nose) => (s < 0.34 ? Math.pow(Math.sin((s / 0.34) * Math.PI / 2), lerp(0.6, 1.3, nose)) : 1 - 0.82 * Math.pow((s - 0.34) / 0.66, 1.55));
  function fishGeom(sp, i0) {
    const r = sp.r, L = sp.len * r, hh = sp.ht * r * 0.5, hw = hh * 0.56;
    const cT = col(sp.top), cM = col(sp.mid), cB = col(sp.bot), cF = col(sp.fin), cF2 = cF.clone().lerp(new T.Color(1, 1, 1), 0.35), tc = new T.Color();
    const dark = col('#22301a'), pale = col('#ecebb6'), stripe = col('#0b3440'), white = new T.Color(1, 1, 1), black = new T.Color(0.01, 0.01, 0.02);
    const N = [0, 9, 12, 14, 16, 18][i0], seg = [0, 8, 10, 10, 12, 12][i0], rings = [];
    for (let i = 0; i <= N; i++) { const s = i / N, p = Math.max(0.03, prof(s, sp.nose)); rings.push({ x: L / 2 - s * L, w: hw * p, h: hh * p, e: 2.1 }); }
    const parts = [loftC(rings, seg, (u, v, i, j) => {
      if (v < 0.42) tc.copy(cT).lerp(cM, v / 0.42); else tc.copy(cM).lerp(cB, clamp((v - 0.42) / 0.3, 0, 1));
      if (i0 === 2 && v < 0.62 && u > 0.2 && u < 0.8 && i % 2 === 1) tc.lerp(dark, 0.6);
      if (i0 === 3 && v < 0.36 && (i + Math.min(j, seg - j)) % 2 === 0 && i > 2) tc.lerp(stripe, 0.6);
      if (i0 === 4 && v > 0.15 && v < 0.75 && hash2(i * 7, j) / 4294967296 > 0.6) tc.lerp(pale, 0.65);
      return tc;
    })];
    const hp = s => hh * Math.max(0.03, prof(s, sp.nose)), tl = sp.tail * r, th = hh * sp.tf, xt = -L / 2 + L * 0.04, f = 1 - sp.fork;
    parts.push(finC([[[xt, hh * 0.16, 0], [xt, 0, 0], [xt, -hh * 0.16, 0]], [[-L / 2 - tl, th, 0], [-L / 2 - tl * f, 0, 0], [-L / 2 - tl, -th, 0]]], cF, cF2));
    const dh = i0 === 2 ? 1.0 : i0 === 5 ? 0.9 : 0.72;
    parts.push(finC([[[L * 0.12, hp(0.38) * 0.9, 0], [-L * 0.22, hp(0.72) * 0.9, 0]], [[-L * 0.03, hp(0.5) + hh * dh, 0], [-L * 0.26, hp(0.76) + hh * 0.2, 0]]], cF, cF2));
    parts.push(finC([[[-L * 0.1, -hp(0.6) * 0.9, 0], [-L * 0.3, -hp(0.8) * 0.9, 0]], [[-L * 0.2, -hp(0.7) - hh * 0.6, 0], [-L * 0.33, -hp(0.83) - hh * 0.1, 0]]], cF, cF2));
    if (i0 === 5 || i0 === 3) for (let k = 0; k < 4; k++) {
      const x = -L * (0.27 + k * 0.05), hy = hp(0.77 + k * 0.05) * 0.9;
      parts.push(finC([[[x, hy, 0], [x - L * 0.045, hy, 0]], [[x - L * 0.035, hy + hh * 0.24, 0], [x - L * 0.045, hy + hh * 0.2, 0]]], cF, cF));
      parts.push(finC([[[x, -hy, 0], [x - L * 0.045, -hy, 0]], [[x - L * 0.035, -hy - hh * 0.24, 0], [x - L * 0.045, -hy - hh * 0.2, 0]]], cF, cF));
    }
    for (const sd of [1, -1]) {
      const zs = hw * prof(0.3, sp.nose) * 0.9 * sd;
      parts.push(finC([[[L * 0.2, -hh * 0.2, zs], [L * 0.1, -hh * 0.5, zs]], [[-L * 0.08, -hh * 0.5, zs + sd * hw * 1.5], [-L * 0.1, -hh * 1.0, zs + sd * hw * 1.0]]], cF, cF2));
      const er = Math.max(1.2, hh * 0.22), ez = hw * prof(0.16, sp.nose) * 0.84;
      parts.push(ball(er, L * 0.34, hh * 0.2, sd * ez, white, 6, 4));
      parts.push(ball(er * 0.58, L * 0.345, hh * 0.2, sd * (ez + er * 0.6), black, 5, 3));
    }
    return mergeC(parts);
  }
  function shrimpGeom(r) {
    const cA = col('#ff8f7a'), cB = col('#ffd2c4'), tc = new T.Color(), rings = [];
    for (let i = 0; i <= 5; i++) { const s = i / 5, x = r * 1.25 - s * r * 2.5; rings.push({ x, cy: -Math.pow(x / r, 2) * r * 0.32, w: r * 0.36 * Math.sin(0.25 + s * 2.6), h: r * 0.44 * Math.sin(0.25 + s * 2.6), e: 2 }); }
    const parts = [loftC(rings, 6, (u, v, i) => tc.copy(cA).lerp(cB, i % 2 ? 0.55 : v * 0.5))];
    parts.push(finC([[[-r * 1.15, -r * 0.45, 0], [-r * 1.2, -r * 0.62, 0]], [[-r * 1.9, -r * 0.2, r * 0.3], [-r * 1.95, -r * 0.85, -r * 0.3]]], cA, cB));
    for (const sd of [1, -1]) {
      parts.push(finC([[[r * 1.1, 0, sd * r * 0.1], [r * 1.1, -r * 0.08, sd * r * 0.1]], [[r * 2.5, r * 0.5, sd * r * 0.5], [r * 2.5, r * 0.46, sd * r * 0.5]]], cA, cA));
      parts.push(ball(r * 0.14, r * 0.95, r * 0.06, sd * r * 0.3, new T.Color(0.02, 0.02, 0.03), 4, 3));
    }
    return mergeC(parts);
  }
  function orcaGeom() {
    const r = ORCA.r, L = ORCA.len * r, hh = ORCA.ht * r * 0.5, hw = hh * 0.82;
    const bl = col('#0c1219'), wh = col('#f1f4f2'), gr = col('#5e6a74'), tc = new T.Color(), N = 24, seg = 20, rings = [];
    for (let i = 0; i <= N; i++) { const s = i / N, p = Math.max(0.03, prof(s, 0.35)); rings.push({ x: L / 2 - s * L, w: hw * p, h: hh * p, e: 2.1 }); }
    const hp = s => hh * Math.max(0.03, prof(s, 0.35));
    const parts = [loftC(rings, seg, (u, v) => {
      tc.copy(bl);
      if (v > 0.66 && u < 0.82) tc.copy(wh);
      if (u > 0.09 && u < 0.2 && v > 0.27 && v < 0.43) tc.copy(wh);
      if (u > 0.5 && u < 0.64 && v < 0.24) tc.copy(gr);
      return tc;
    })];
    parts.push(finC([[[L * 0.06, hp(0.42) * 0.9, 0], [-L * 0.14, hp(0.62) * 0.9, 0]], [[-L * 0.06, hp(0.5) + hh * 1.8, 0], [-L * 0.16, hp(0.62) + hh * 1.7, 0]]], bl, bl));
    for (const sd of [1, -1]) {
      parts.push(finC([[[-L * 0.47, 0, 0], [-L * 0.56, 0, 0]], [[-L * 0.6, 0, sd * hh * 1.25], [-L * 0.7, 0, sd * hh * 1.15]]], bl, bl));
      parts.push(finC([[[L * 0.22, -hh * 0.5, sd * hw * 0.7], [L * 0.06, -hh * 0.6, sd * hw * 0.66]], [[L * 0.02, -hh * 1.2, sd * hw * 1.9], [-L * 0.08, -hh * 1.1, sd * hw * 1.7]]], bl, bl));
      parts.push(ball(r * 0.035, L * 0.36, hh * 0.12, sd * hw * 0.62, new T.Color(0.9, 0.9, 0.9)));
    }
    return mergeC(parts);
  }
  const npc = [], rim = [], phA = [], phB = [], orcaPool = [];
  function buildNpc() {
    const red = col('#ff3b30');
    for (let i = 0; i < SP.length; i++) {
      const sp = SP[i], g = i === 0 ? shrimpGeom(sp.r) : fishGeom(sp, i);
      const L = (i === 0 ? 2.6 : sp.len) * sp.r, tl = (sp.tail || 0.7) * sp.r;
      const a = new Float32Array(CAP[i]), b = new Float32Array(CAP[i]);
      g.setAttribute('aPh', new T.InstancedBufferAttribute(a, 1));
      const g2 = g.clone(); g2.setAttribute('aPh', new T.InstancedBufferAttribute(b, 1));
      const bend = [L / 2, L + tl, sp.r * (i === 0 ? 0.12 : 0.26), 4.2];
      const m = new T.InstancedMesh(g, fishify(new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: 46, specular: col('#3d5560') }), { inst: true, bend }), CAP[i]);
      const o = new T.InstancedMesh(g2, fishify(new T.MeshBasicMaterial({ color: red, side: T.BackSide }), { inst: true, bend, out: 1.6 + sp.r * 0.07, light: false }), CAP[i]);
      m.frustumCulled = o.frustumCulled = false; m.count = o.count = 0;
      scene.add(m); scene.add(o);
      npc.push(m); rim.push(o); phA.push(a); phB.push(b);
    }
    const og = orcaGeom(), L = ORCA.len * ORCA.r;
    for (let i = 0; i < 2; i++) {
      const bend = [L / 2, L * 1.2, ORCA.r * 0.22, 3.4];
      const body = new T.Mesh(og, fishify(new T.MeshPhongMaterial({ vertexColors: true, side: T.DoubleSide, shininess: 70, specular: col('#3a5a68') }), { bend }));
      const out = new T.Mesh(og, fishify(new T.MeshBasicMaterial({ color: red, side: T.BackSide }), { bend, out: 7, light: false }));
      const grp = new T.Group(); grp.add(body); grp.add(out); grp.rotation.order = 'YZX'; grp.visible = false;
      body.frustumCulled = out.frustumCulled = false;
      scene.add(grp); orcaPool.push({ grp, u: [body.material.userData.u, out.material.userData.u] });
    }
  }

  // ---------------------------------------------------------- drifting things: jellyfish and power-up bubbles
  const jellyPool = [], pupPool = [];
  function buildDrifters() {
    const dome = new T.SphereGeometry(1, 20, 10, 0, TAU, 0, Math.PI * 0.55);
    const dm = new T.MeshPhongMaterial({ color: col('#ff9ad2'), emissive: col('#7a2a66'), transparent: true, opacity: 0.62, shininess: 80, side: T.DoubleSide, depthWrite: false });
    const tg = new T.CylinderGeometry(0.07, 0.015, 1, 5, 5); tg.translate(0, -0.5, 0);
    const tm = new T.MeshLambertMaterial({ color: col('#ffc4e6'), emissive: col('#5a2450'), transparent: true, opacity: 0.7 });
    for (let i = 0; i < 20; i++) {
      const grp = new T.Group(), d = new T.Mesh(dome, dm), arms = [];
      grp.add(d);
      for (let k = 0; k < 9; k++) {
        const a = new T.Mesh(tg, tm), an = k / 9 * TAU, rr = k % 3 ? 0.6 : 0.25;
        a.position.set(Math.cos(an) * rr, -0.1, Math.sin(an) * rr); a.scale.set(1, 1.6 + (k % 3) * 0.6, 1);
        grp.add(a); arms.push(a);
      }
      grp.visible = false; scene.add(grp); jellyPool.push({ grp, d, arms });
    }
    const icons = [
      g => { g.beginPath(); g.moveTo(74, 14); g.lineTo(34, 70); g.lineTo(60, 70); g.lineTo(50, 114); g.lineTo(96, 54); g.lineTo(68, 54); g.closePath(); g.fill(); },
      g => { g.lineWidth = 20; g.lineCap = 'butt'; g.beginPath(); g.arc(64, 58, 30, Math.PI, 0); g.lineTo(94, 96); g.moveTo(34, 58); g.lineTo(34, 96); g.stroke(); g.fillStyle = '#fff'; g.fillRect(24, 88, 20, 14); g.fillRect(84, 88, 20, 14); },
      g => { g.font = '900 64px "Titan One", Impact, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('×2', 64, 68); },
      g => { g.beginPath(); g.moveTo(64, 14); g.lineTo(104, 30); g.quadraticCurveTo(104, 88, 64, 114); g.quadraticCurveTo(24, 88, 24, 30); g.closePath(); g.fill(); },
    ];
    const tints = ['#ffe45a', '#ff6a5a', '#ffb347', '#7fe3df'];
    const bg = new T.SphereGeometry(1, 20, 14);
    const beamTex = canvasTex(32, 128, (g, w, h) => { const img = g.createImageData(w, h), d = img.data; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const fx = Math.exp(-Math.pow((x + 0.5 - w / 2) / (w * 0.2), 2)), fy = Math.pow(Math.sin(Math.PI * (y + 0.5) / h), 1.5), i = (y * w + x) * 4; d[i] = d[i + 1] = d[i + 2] = 255; d[i + 3] = 150 * fx * fy; } g.putImageData(img, 0, 0); });
    for (let i = 0; i < 10; i++) {
      const grp = new T.Group();
      const b = new T.Mesh(bg, new T.MeshPhongMaterial({ color: 0xffffff, transparent: true, opacity: 0.28, shininess: 120, specular: 0xffffff, depthWrite: false }));
      const sprites = icons.map((draw, k) => {
        const s = new T.Sprite(new T.SpriteMaterial({ map: canvasTex(128, 128, g => { g.fillStyle = tints[k]; g.strokeStyle = tints[k]; draw(g); }), depthWrite: false }));
        s.scale.set(1.25, 1.25, 1); s.visible = false; grp.add(s); return s;
      });
      const beam = new T.Sprite(new T.SpriteMaterial({ map: beamTex, blending: T.AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.5 }));
      beam.scale.set(2.6, 30, 1); grp.add(beam);          // a shaft of light so you can find it from far away
      grp.add(b); grp.visible = false; scene.add(grp); pupPool.push({ grp, b, sprites, beam, tints: tints.map(col) });
    }
  }
