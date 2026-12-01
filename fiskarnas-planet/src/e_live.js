
// ============================================================ live: everyone who has this page open, in one sea
// All of it rides on room presence (the one channel every admitted viewer may send on): each player
// publishes where they are, how big they are, which fish they have eaten and who ate them last.
// Nobody is the server. You are the judge of your own death; a bite by you counts when the other side confirms it.
const Live = (() => {
  let room = null, state = 'wait';      // wait | on | off
  let me = '';
  const peers = new Map();              // peer label -> record (an actor plus what the network said)
  const ghosts = new Map();             // players who left mid-round, kept for the results
  const myEaten = new Map();            // id -> round time after which it no longer matters
  const claimAt = new Map();
  let lastSend = 0, claimN = 0, claim = null, eatDirty = true, eatArr = [], sig = '';

  const clean = n => String(n == null ? '' : n).replace(/[^\p{L}\p{N} _.\-]/gu, '').slice(0, 10);
  const num = (v, d, lo, hi) => (typeof v === 'number' && isFinite(v) ? clamp(v, lo, hi) : d);
  const str = (v, n) => (typeof v === 'string' ? v.slice(0, n) : '');

  function read(r, pr, upd, fresh) {
    const p = pr && typeof pr === 'object' ? pr : {};
    r.name = clean(p.n); r.ch = num(p.c, 0, 0, 3) | 0; r.mode = str(p.m, 1) || 't'; r.hid = p.hd === 1; r.rd = r.mode === 'l' && p.rd === 1 && !r.hid;
    r.old = (num(p.v, 0, 0, 99) | 0) < 3;          // a page opened before the ready button existed: it has to be reloaded
    const ts = num(p.ts, 0, 0, 1e15);
    if (ts && upd !== r.upd) { r.offs.push(upd - ts); if (r.offs.length > 30) r.offs.shift(); r.off = Math.min(...r.offs); }
    r.upd = upd;
    r.ri = str(p.ri, 8); r.rs = num(p.rs, 0, 0, 2147483647) | 0; r.rt = num(p.rt, 0, 0, 1e15); r.ro = str(p.ro, 48);
    r.score = num(p.sc, 0, 0, 1e7);
    r.px = num(p.x, 0, -RAD, RAD); r.py = num(p.y, SEA / 2, 0, SEA); r.pz = num(p.z, 0, -RAD, RAD);
    r.pvx = num(p.vx, 0, -900, 900); r.pvy = num(p.vy, 0, -900, 900); r.pvz = num(p.vz, 0, -900, 900);
    const gPrev = r.g;
    r.g = num(p.g, 0, 0, 20000); r.r = radiusOf(r.g);
    r.aliveP = p.al === 1; r.invP = p.iv === 1; r.abP = p.ab === 1; r.fxP = num(p.fx, 0, 0, 15) | 0;
    const d = num(p.d, 0, 0, 1e6) | 0, k = str(p.k, 48);
    const bt = Array.isArray(p.bt) && typeof p.bt[0] === 'string' ? [p.bt[0].slice(0, 48), num(p.bt[1], 0, 0, 1e9) | 0] : null;
    const mine = r.ri && r.ri === G.id && G.mode === 'live' && G.state === 'play';
    if (fresh) { r.seenD = d; r.seenBt = bt ? bt[1] : 0; }
    if (d < r.seenD) r.seenD = d;                 // a new round starts their count again
    if (d > r.seenD) {
      if (mine) {
        R.burst(r.x, r.y, r.z, 'pop', 26, CH[r.ch].col);
        if (k === me && G.me) {
          G.me.stats.ate++;
          gain(G.me, 100 + 50 * levelOf(gPrev), 60 + gPrev * 0.25, r.x, r.y, r.z);
          UI.banner(t('you_ate', { b: displayName(r) }), 'gold'); sfx.big(); cam.shake = 0.25; UI.rumble(1, 260);
          UI.feed(t('feed_ate', { a: displayName(G.me), b: displayName(r) }));
        } else {
          const by = peers.get(k);
          UI.feed(by ? t('feed_ate', { a: displayName(by), b: displayName(r) }) : t('feed_died', { b: displayName(r) }));
        }
      }
      r.seenD = d;
    }
    if (bt && bt[1] > r.seenBt) {
      r.seenBt = bt[1];
      const P = G.me;
      if (mine && bt[0] === me && P && P.alive && !isInv(P) && r.r >= P.r * 1.02 &&
          Math.hypot(r.px - P.x, r.py - P.y, r.pz - P.z) < (r.r + P.r) * 1.8 + 80) killActor(P, r);
    }
    if (Array.isArray(p.e)) { r.e = p.e; if (mine) merge(r); } else r.e = null;
  }
  function merge(r) {
    const e = r.e;
    if (!e) return;
    for (let i = 0, n = Math.min(e.length, 400); i < n; i++) {
      const id = e[i];
      if (typeof id !== 'number' || world.eaten.has(id)) continue;
      world.eaten.set(id, G.t + 95);
      for (let j = 0; j < world.n; j++) if (world.fish[j].id === id) { const f = world.fish[j]; f.gone = true; R.burst(f.x, f.y, f.z, 'pop', 3, SP[f.sp].mid || '#ffb3a1'); break; }
    }
  }
  function onPeers(ch) {
    for (const p of ch.left) {
      const r = peers.get(p.peer);
      if (r) { if (r.ri && r.ri === G.id) ghosts.set(p.peer, r); peers.delete(p.peer); }
    }
    for (const p of ch.joined) handle(p);
    for (const p of ch.updated) handle(p);
    let s = me + '|';
    for (const r of peers.values()) s += r.peer + r.name + r.ch + r.mode + r.ri + (r.rd ? 'R' : '') + (r.hid ? 'H' : '') + (r.old ? 'O' : '') + '|';
    if (s !== sig) { sig = s; UI.liveChanged(); }
    else if (G.state === 'results' && G.mode === 'live') UI.liveScores();
  }
  function handle(p) {
    if (p.isMe && p.sameTab) { me = p.peer; return; }
    if (p.kind !== 'viewer') return;
    let r = peers.get(p.peer);
    const fresh = !r;
    if (!r) {
      r = newActor('remote', 0, '');
      r.peer = p.peer; r.offs = []; r.off = 0; r.upd = 0; r.seenD = 0; r.seenBt = 0; r.shown = false; r.active = false; r.e = null;
      peers.set(p.peer, r); ghosts.delete(p.peer);
    }
    read(r, p.presence, p.updatedAt, fresh);
  }
  async function init() {
    let r = null;
    try { r = window.claude && window.claude.use ? await window.claude.use('room') : null; } catch { r = null; }
    if (!r) { state = 'off'; UI.liveChanged(); return; }
    room = r; state = 'on';
    const dead = () => { if (state === 'off') return; state = 'off'; peers.clear(); UI.liveChanged(); Main.liveLost(); };
    try { room.onPeers(onPeers, dead); } catch { state = 'off'; }
    UI.liveChanged();
    push(true);
  }
  function modeCode() {
    if (G.state === 'menu') return 't';
    if (G.state === 'lobby') return 'l';
    if (G.state === 'results') return 'd';
    if (G.mode !== 'live') return 's';
    return G.state === 'count' ? 'c' : 'p';
  }
  function push(force) {
    if (!room || state !== 'on') return;
    const now = Date.now(), inRound = G.mode === 'live' && (G.state === 'count' || G.state === 'play'), P = G.me;
    if (!force && now - lastSend < (inRound ? 85 : 1600)) return;
    lastSend = now;
    const p = { v: 3, n: G.name || '', c: G.ch, m: modeCode(), ts: now, rd: G.state === 'lobby' && G.ready ? 1 : 0, hd: document.hidden ? 1 : 0 };
    if (inRound && P) {
      if (eatDirty) {
        eatDirty = false; eatArr = [];
        for (const [id, end] of myEaten) { if (end < G.t) myEaten.delete(id); else eatArr.push(id); }
        if (eatArr.length > 170) eatArr = eatArr.slice(-170);
      }
      Object.assign(p, { ri: G.id, rs: G.seed, rt: G.t0, ro: G.origin || '', x: Math.round(P.x), y: Math.round(P.y), z: Math.round(P.z),
        vx: Math.round(P.vx), vy: Math.round(P.vy), vz: Math.round(P.vz),
        g: Math.round(P.g), sc: Math.round(P.score), al: P.alive && !document.hidden ? 1 : 0, iv: isInv(P) ? 1 : 0, ab: P.abT > 0 ? 1 : 0,
        fx: (P.fx[0] > 0 ? 1 : 0) | (P.fx[1] > 0 ? 2 : 0) | (P.fx[2] > 0 ? 4 : 0) | (P.fx[3] > 0 ? 8 : 0), d: P.d, k: P.k, bt: claim, e: eatArr });
    } else {
      const done = G.mode === 'live' && G.state === 'results' && G.final;
      Object.assign(p, { ri: done ? G.id : null, sc: done ? G.final.score : null, rs: null, rt: null, ro: null, x: null, y: null, z: null, vx: null, vy: null, vz: null,
        g: null, al: null, iv: null, ab: null, fx: null, d: null, k: null, bt: null, e: null });
    }
    room.presence(p).catch(() => {});
  }
  /** each frame of a live round: ease the others toward where they said they are, a little ahead */
  function tick(dt) {
    const now = Date.now(), k = 1 - Math.exp(-dt * 14);
    for (const r of peers.values()) {
      r.active = r.ri === G.id && (r.mode === 'p' || r.mode === 'c');
      if (!r.active) { r.shown = false; continue; }
      const age = clamp((now - r.upd) / 1000 + 0.04, 0, 0.3);
      const tx = clamp(r.px + r.pvx * age, -RAD, RAD), ty = clamp(r.py + r.pvy * age, 0, SEA), tz = clamp(r.pz + r.pvz * age, -RAD, RAD);
      if (!r.shown || Math.hypot(tx - r.x, ty - r.y, tz - r.z) > 420) { r.x = tx; r.y = ty; r.z = tz; r.shown = true; }
      else { r.x += (tx - r.x) * k; r.y += (ty - r.y) * k; r.z += (tz - r.z) * k; }
      r.vx = r.pvx; r.vy = r.pvy; r.vz = r.pvz;
      const h = Math.hypot(r.vx, r.vz); r.spd = Math.hypot(h, r.vy);
      if (h > 20) { const ty0 = Math.atan2(r.vx, r.vz), dy = angDiff(ty0, r.yaw); r.yaw += dy * (1 - Math.exp(-dt * 10)); r.roll += (-dy * 1.2 - r.roll) * (1 - Math.exp(-dt * 6)); }
      r.pitch += ((r.spd > 20 ? Math.atan2(r.vy, h || 1) : 0) - r.pitch) * (1 - Math.exp(-dt * 8));
      r.wag += dt * (4.5 + Math.min(1, r.spd / 300) * 10);
      r.alive = r.aliveP; r.invT = r.invP ? 1 : 0; r.abT = r.abP ? 1 : 0;
      r.fx[0] = r.fxP & 1; r.fx[1] = r.fxP & 2; r.fx[2] = r.fxP & 4; r.fx[3] = r.fxP & 8;
      if (r.chomp > 0) r.chomp -= dt;
      aim(r);
    }
  }
  function collide() {
    const P = G.me, now = Date.now();
    if (!P || !P.alive) return;
    for (const r of peers.values()) {
      if (!r.active || !r.alive || !P.alive) continue;
      const d = dist3(r, P);
      if (canEatActor(r, P)) {
        if (d < r.r * 0.9 + P.r * 0.5) killActor(P, r);
      } else if (canEatActor(P, r)) {
        if (d < P.r * 0.9 + r.r * 0.5 && now - (claimAt.get(r.peer) || 0) > 450) { claimAt.set(r.peer, now); claim = [r.peer, ++claimN]; r.chomp = 0.1; push(true); }
      }
    }
  }
  /** the round the others are in, if any: the starter's own word on when it began, else the earliest report */
  function bestRound() {
    const now = Date.now(), byId = new Map();
    for (const r of peers.values()) {
      if (!r.ri || !r.rt || (r.mode !== 'p' && r.mode !== 'c')) continue;
      const t0 = r.rt + r.off, own = r.ro === r.peer;
      if (now > t0 + ROUND * 1000) continue;
      const b = byId.get(r.ri);
      if (!b || (own && !b.own) || (own === b.own && t0 < b.t0)) byId.set(r.ri, { id: r.ri, seed: r.rs, t0, origin: r.ro, own, by: r });
    }
    let best = null;
    for (const b of byId.values()) if (!best || b.t0 < best.t0 - 80 || (Math.abs(b.t0 - best.t0) <= 80 && b.id < best.id)) best = b;
    return best;
  }
  return {
    init, push, tick, collide, bestRound,
    get on() { return state === 'on'; }, get state() { return state; }, get me() { return me; },
    get others() { return peers.size; },
    ate(id, end) { if (G.mode === 'live') { myEaten.set(id, end); eatDirty = true; } },
    players() { const out = []; for (const r of peers.values()) if (r.active) out.push(r); return out; },
    roster() { return [...peers.values()]; },
    /** the lobby as it stands: who is in it, who is ready, who only has the page open */
    lobby() {
      const inL = [], away = [], playing = [], old = [];
      for (const r of peers.values()) (r.mode === 'p' || r.mode === 'c' ? playing : r.old ? old : r.mode === 'l' ? inL : away).push(r);
      inL.sort((a, b) => (a.peer < b.peer ? -1 : 1));
      const rdy = inL.filter(r => r.rd), n = inL.length + 1, nr = rdy.length + (G.ready ? 1 : 0);
      // one of the ready ones gets the round going: the one whose label sorts first
      return { inL, away, playing, old, n, nr, all: n >= 2 && nr === n, some: nr >= 2 && nr < n, first: G.ready && rdy.every(r => me < r.peer) };
    },
    /** everyone who took part in the current round, for the results */
    roundList() {
      const out = [];
      for (const r of peers.values()) if (r.ri === G.id) out.push(r);
      for (const r of ghosts.values()) if (r.ri === G.id) out.push(r);
      return out;
    },
    resetRound() {
      myEaten.clear(); eatDirty = true; eatArr = []; claim = null; claimAt.clear(); ghosts.clear();
      for (const r of peers.values()) { r.shown = false; if (r.ri === G.id) merge(r); }
    },
  };
})();
