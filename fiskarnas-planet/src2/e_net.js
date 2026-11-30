// ============================================================ live play (the web version only)
// Everyone on the same link is in one room. The browser that holds the room runs the whole sea; the others send
// what their sticks are doing and get the sea back twenty times a second, which they smooth and draw.
// Inside Claude there is no open room, so none of this switches on there.
const Net = (() => {
  const room = hasDOM ? window.FiskNet || null : null;
  const N = { on: !!room, role: null, people: [], lobby: false, lastSnap: 0, seqB: 0, seqT: 0, lastIn: 0, lastOut: 0, evq: [], inputs: new Map(), ids: [] };
  const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100, r3 = v => Math.round(v * 1000) / 1000;
  const clean = n => String(n == null ? '' : n).replace(/[^\p{L}\p{N} _.\-]/gu, '').slice(0, 12);
  const mode = () => App.state === 'play' ? 'p' : N.lobby ? 'l' : App.state === 'results' ? 'r' : 'm';
  function say() { if (!room) return; room.presence({ v: 1, n: clean($('#inName').value || store.get('name', '')), c: UI.S.ch, m: mode(), h: room.isHost ? 1 : 0, live: N.role ? 1 : 0 }); }
  function onPeers(ch) {
    N.people = ch.peers.map(p => { const s = p.presence || {}; return { id: p.peer, me: p.isMe, name: clean(s.n), ch: clamp(+s.c | 0, 0, CH.length - 1), mode: typeof s.m === 'string' ? s.m[0] : 'm', host: s.h === 1, live: s.live === 1 }; });
    N.people.sort((a, b) => (b.host - a.host) || (a.id < b.id ? -1 : 1));
    UI.liveChanged();
  }
  // ---------------------------------------------------------- the browser that runs the sea
  function start() {
    if (!room || !room.isHost || App.busy) return;
    const humans = N.people.filter(p => p.me || p.mode === 'l').slice(0, 4);
    humans.sort((a, b) => (b.me - a.me) || (a.id < b.id ? -1 : 1));
    const taken = humans.map(h => h.ch), spare = [0, 1, 2, 3, 4, 5, 6, 7].filter(c => !taken.includes(c)).sort(() => Math.random() - 0.5);
    const players = humans.map((h, i) => ({ ch: h.ch, kind: 'human', slot: i, name: h.name, net: h.id }));
    while (players.length < 4) players.push({ ch: spare[players.length], kind: 'bot', slot: players.length, name: '', skill: 1 });
    const cfg = { seed: (Math.random() * 1e9) | 0, players };
    room.toAll({ k: 'start', cfg });
    Main.startLive(cfg, 'host');
  }
  function collect(ev, G) {          // called before the page uses up the events of a step
    for (const e of ev) {
      const human = f => f && f.pl && f.pl.net && f.pl.net !== room.id;
      if ((e.k === 'eat' || e.k === 'gem') && !human(e.f)) continue;
      if (e.k === 'release' || e.k === 'spill' || e.k === 'cargo' || e.k === 'ventwarn') continue;
      const o = { k: e.k };
      if (e.f) o.f = e.f.id; if (e.t && e.t.isFish) o.t = e.t.id; if (e.by) o.by = e.by.id; if (e.h) o.h = e.h.id;
      if (e.p) o.p = G.props.indexOf(e.p); if (e.target) o.tg = e.target.isFish ? 100 + e.target.id : G.props.indexOf(e.target);
      if (e.x != null) { o.x = r1(e.x); o.y = r1(e.y); o.z = r1(e.z); }
      if (e.dmg != null) o.dmg = Math.round(e.dmg); if (e.kind) o.kind = e.kind; if (e.ko) o.ko = 1; if (e.pts) o.pts = e.pts; if (e.worth) o.worth = e.worth;
      N.evq.push(o);
    }
    if (N.evq.length > 60) N.evq.splice(0, N.evq.length - 60);
  }
  function hostTick(G, now) {
    // the others' sticks
    for (const f of G.fish) {
      const id = f.pl.net; if (!id || id === room.id || f.ai) continue;
      const m = N.inputs.get(id);
      if (!m || now - m.at > 4000) { if (G.t > 5) { f.ai = newBrain(1, G.rng); UI.feed(t('left', { a: UI.nameOf(f) })); } continue; }
      f.inp.sx = m.x; f.inp.sy = m.y; f.inp.thr = m.h; f.inp.grab = m.g === 1;
      if (m.b !== f.nb) { if (f.nb != null) f.inp.bash = true; f.nb = m.b; }
      if (m.p !== f.np) { if (f.np != null) f.inp.tap = true; f.np = m.p; }
    }
    if (now - N.lastOut < 50) return;
    N.lastOut = now;
    const s = { k: 's', t: r2(G.t), tm: r1(G.time), ph: G.phase === 'play' ? (G.freeze ? 0 : 1) : G.phase === 'over' ? 2 : 3, b: r1(G.reef.bank.snapT), ev: N.evq };
    s.f = G.fish.map(f => {
      const p = f.body.position, q = f.body.quaternion, v = f.body.velocity;
      const fl = (f.atkT > 0 ? 1 : 0) | (f.thrownT > 0 ? 2 : 0) | (f.hurtT > 0 ? 4 : 0) | (f.eatT > 0 ? 8 : 0) | (f.inp.grab ? 16 : 0);
      return [r2(p.x), r2(p.y), r2(p.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w), r1(v.x), r1(v.y), r1(v.z), f.score, f.lvl, Math.round(f.bal), f.ko > 0 ? r1(f.ko) : 0, fl,
        f.heldBy ? f.heldBy.id : -1, f.grab ? (f.grab.target.isFish ? 100 + f.grab.target.id : G.props.indexOf(f.grab.target)) : -1, f.food, f.st.banked, f.st.eaten, f.st.kos, f.st.chomps];
    });
    s.p = G.props.map(p => { const b = p.body, q = b.quaternion; return p.live ? [r2(b.position.x), r2(b.position.y), r2(b.position.z), r3(q.x), r3(q.y), r3(q.z), r3(q.w), r1(b.velocity.x), r1(b.velocity.y), r1(b.velocity.z), p.heldBy ? p.heldBy.id : -1, p.fuse > 0 ? 1 : 0] : 0; });
    s.g = []; for (const g of G.pearls) if (g.life > 0 && s.g.length < 180) s.g.push(r1(g.x), r1(g.y), r1(g.z));
    s.e = []; G.prey.forEach((q, i) => { if (!q.live) s.e.push(i); });
    room.toAll(s);
    N.evq = [];
  }
  // ---------------------------------------------------------- everyone else: a copy of the sea, fed from the host
  function unpack(G, e) {
    const o = { k: e.k, x: e.x, y: e.y, z: e.z, dmg: e.dmg, kind: e.kind, ko: !!e.ko, pts: e.pts, worth: e.worth };
    if (e.f != null) o.f = G.fish[e.f]; if (e.t != null) o.t = G.fish[e.t]; if (e.by != null) o.by = G.fish[e.by]; if (e.h != null) o.h = G.fish[e.h];
    if (e.p != null) o.p = G.props[e.p]; if (e.tg != null) o.target = e.tg >= 100 ? G.fish[e.tg - 100] : G.props[e.tg];
    return o;
  }
  function onSnap(s) {
    const G = App.G; if (N.role !== 'guest' || !G || !Array.isArray(s.f)) return;
    const now = performance.now(); N.lastSnap = now; N.ht = s.t; N.hAt = now;
    G.time = s.tm; G.freeze = s.ph === 0;
    if (s.ph === 2 && G.phase === 'play') G.phase = 'over'; else if (s.ph === 3) G.phase = 'done';
    G.reef.bank.snapT = s.b || 0;
    const tgt = (ent, a, o) => { const T = ent.net || (ent.net = { fresh: true }); T.x = a[0]; T.y = a[1]; T.z = a[2]; T.qx = a[3]; T.qy = a[4]; T.qz = a[5]; T.qw = a[6]; T.vx = a[7]; T.vy = a[8]; T.vz = a[9]; T.at = now; };
    s.f.forEach((a, i) => {
      const f = G.fish[i]; if (!f || !Array.isArray(a)) return;
      tgt(f, a);
      f.score = a[10] | 0; if (a[11] !== f.lvl && a[11] >= 1 && a[11] <= LV.length) { f.lvl = a[11]; setSize(G, f); }
      f.bal = a[12]; f.ko = a[13]; const fl = a[14];
      f.atkT = fl & 1 ? 0.15 : 0; f.thrownT = fl & 2 ? 0.15 : 0; f.hurtT = fl & 4 ? 0.2 : 0; f.eatT = fl & 8 ? 0.15 : 0; if (f !== App.me) f.inp.grab = !!(fl & 16);
      f.heldBy = a[15] >= 0 ? G.fish[a[15]] || null : null;
      const g = a[16], target = g < 0 ? null : g >= 100 ? G.fish[g - 100] : G.props[g]; f.grab = target ? { target, t0: 0 } : null;
      f.food = a[17]; f.st.banked = a[18]; f.st.eaten = a[19]; f.st.kos = a[20]; f.st.chomps = a[21];
    });
    if (Array.isArray(s.p)) {
      while (G.props.length < s.p.length) addProp(G, 'crown', 0, WORLD.SEA - 2, 0);        // the crown is the only thing that turns up mid-round
      s.p.forEach((a, i) => { const p = G.props[i]; if (!a) { p.live = false; p.heldBy = null; p.net = null; return; } tgt(p, a); p.live = true; p.heldBy = a[10] >= 0 ? G.fish[a[10]] || null : null; p.fuse = a[11] ? 0.5 : 0; });
    }
    if (Array.isArray(s.g)) { G.pearls.length = 0; for (let i = 0; i + 2 < s.g.length; i += 3) G.pearls.push({ x: s.g[i], y: s.g[i + 1], z: s.g[i + 2], vx: 0, vy: 0, vz: 0, life: 2, age: 9, from: null }); }
    if (Array.isArray(s.e)) { const gone = new Set(s.e); G.prey.forEach((q, i) => { q.live = !gone.has(i); }); }
    if (Array.isArray(s.ev)) for (const e of s.ev) if (e && typeof e.k === 'string') G.ev.push(unpack(G, e));
  }
  const _tq = hasDOM ? new CANNON.Quaternion() : null;
  function guestTick(G, dt, inp, now) {
    // send the sticks
    if (inp.bash) N.seqB++; if (inp.tap) N.seqT++;
    if (now - N.lastIn > 33) { N.lastIn = now; room.toHost({ k: 'i', x: r2(inp.sx), y: r2(inp.sy), h: inp.thr, g: inp.grab ? 1 : 0, b: N.seqB, p: N.seqT }); }
    // glide everything toward where the host says it is, a touch ahead along its speed
    const k = 1 - Math.exp(-dt * 22);
    const glide = ent => {
      const T = ent.net; if (!T) return; const b = ent.body, age = Math.min(0.12, (now - T.at) / 1000);
      const x = T.x + T.vx * age, y = T.y + T.vy * age, z = T.z + T.vz * age;
      if (T.fresh || Math.abs(x - b.position.x) + Math.abs(y - b.position.y) + Math.abs(z - b.position.z) > 14) { b.position.set(x, y, z); b.quaternion.set(T.qx, T.qy, T.qz, T.qw); T.fresh = false; }
      else { b.position.x += (x - b.position.x) * k; b.position.y += (y - b.position.y) * k; b.position.z += (z - b.position.z) * k; _tq.set(T.qx, T.qy, T.qz, T.qw); b.quaternion.slerp(_tq, k, b.quaternion); }
      b.velocity.set(T.vx, T.vy, T.vz);
    };
    for (const f of G.fish) {
      glide(f); f.spikeT = 0;
      const fw = fwdOf(f); f.fx = fw.x; f.fy = fw.y; f.fz = fw.z;
      if (f.ko <= 0 && !f.heldBy && f.thrownT <= 0) { f.yaw = Math.atan2(fw.x, fw.z); f.pitch = Math.asin(clamp(fw.y, -1, 1)); }
    }
    for (const p of G.props) if (p.live) glide(p);
    // the things that only depend on the clock run here too
    G.t = (N.ht || 0) + (now - (N.hAt || now)) / 1000;
    pendAt(G.pend.d, G.t, G.pend);
    for (const vt of G.reef.vents) { const ph = (G.t + vt.off) % VENT.T; vt.st = ph >= VENT.T - VENT.DUR ? 2 : ph >= VENT.T - VENT.DUR - VENT.WARN ? 1 : 0; }
    const live = G.prey.map(q => q.live); preyStep(G, dt); G.prey.forEach((q, i) => { q.live = live[i]; });
  }
  function onMessage(from, d) {
    if (!d || typeof d !== 'object') return;
    if (d.k === 'i') { if (N.role === 'host') N.inputs.set(from, { x: clamp(+d.x || 0, -1, 1), y: clamp(+d.y || 0, -1, 1), h: clamp(d.h == null ? 1 : +d.h, 0, 1), g: d.g === 1 ? 1 : 0, b: d.b | 0, p: d.p | 0, at: performance.now() }); }
    else if (d.k === 'start') { if (!room.isHost && N.lobby && d.cfg && Array.isArray(d.cfg.players) && d.cfg.players.some(p => p.net === room.id)) Main.startLive(d.cfg, 'guest'); }
    else if (d.k === 's') onSnap(d);
  }
  function init() {
    if (!room) return;
    room.onPeers(onPeers, () => { N.on = false; UI.liveChanged(); });
    room.onMessage(onMessage);
    room.onStatus(() => { say(); UI.liveChanged(); });
    setInterval(() => {
      if (N.sig !== mode() + UI.S.ch + ($('#inName').value || '') + room.isHost) { N.sig = mode() + UI.S.ch + ($('#inName').value || '') + room.isHost; say(); }
      // a guest whose host went quiet has lost the round
      if (N.role === 'guest' && App.state === 'play' && performance.now() - N.lastSnap > 5000) Main.liveLost();
    }, 400);
    say();
  }
  return {
    N, init, start, collect, hostTick, guestTick, say,
    get on() { return N.on && !!room && room.status !== 'off'; }, get connected() { return !!room && room.status === 'on'; }, get isHost() { return !!room && room.isHost; },
    get others() { return N.people.filter(p => !p.me).length; }, get id() { return room ? room.id : ''; }, get link() { return room ? room.link() : ''; }, get code() { return room ? room.code : ''; },
    enter() { N.lobby = true; say(); }, leave() { N.lobby = false; N.role = null; say(); },
    begin(role) { N.role = role; N.lobby = false; N.evq = []; N.inputs.clear(); N.lastSnap = performance.now(); N.ht = 0; N.hAt = performance.now(); say(); },
    end() { N.role = null; say(); },
  };
})();
