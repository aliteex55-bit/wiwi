
// ============================================================ rounds, the camera, the loop, and getting started
const DEMO_SEED = 4242;
const Main = (() => {
  let last = 0, demoT = 0, booted = false, countShown = null, lobT = 0, myHash = '', autoAt = 0;
  const newSeed = () => 1 + Math.floor(Math.random() * 1679615);   // four base-36 digits
  const brain = c => Object.assign({ think: Math.random() * 0.3, tx: 0, ty: SEA / 2, tz: 0, mode: 2, wt: 0, wx: 0, wy: 0, wz: 0 }, BOT[c]);
  /** start positions: spaced round a ring, all facing the middle */
  function place(a, i, n) {
    const an = i / n * TAU + 0.6;
    a.x = Math.cos(an) * 430; a.z = Math.sin(an) * 430; a.y = SEA * 0.5 + (i % 2 ? 70 : -70);
    a.yaw = Math.atan2(-a.x, -a.z); a.pitch = 0; aim(a);
  }

  function startRound(o) {
    sfx.init();
    G.mode = o.mode; G.seed = o.seed; G.id = o.id || ''; G.origin = o.origin || null; G.t0 = o.t0; G.t = (Date.now() - o.t0) / 1000;
    resetWorld(o.seed);
    collect(Math.max(G.t, -4));
    const me = G.me = newActor('me', G.ch, G.name);
    me.peer = Live.me || '';
    G.bots = [];
    if (o.mode === 'solo') {
      place(me, 0, 4); me.invT = 2;
      let k = 1;
      for (let c = 0; c < 4; c++) {
        if (c === G.ch) continue;
        const b = newActor('bot', c, '');
        place(b, k++, 4); b.invT = 2; b.ai = brain(c);
        G.bots.push(b);
      }
    } else {
      G.locals = [me];
      const [x, y, z] = safeSpot(me);
      me.x = x; me.y = y; me.z = z; me.yaw = Math.atan2(-x, -z); me.invT = 2.6; aim(me);
    }
    if (window.__fpAuto) me.ai = brain(me.ch);
    G.locals = [me, ...G.bots];
    G.state = G.t < 0 ? 'count' : 'play'; G.paused = false; G.lastSec = 99; G.warned = -1; G.final = null; G.passed = 0; countShown = null;
    cam.snap = true; cam.yaw = me.yaw; cam.pit = 0; cam.oy = G.t < 0 ? Math.PI : 0; cam.op = 0; cam.shake = 0;
    Live.resetRound(); UI.show(); Live.push(true);
  }
  function startSolo() {
    if (!R.ready) return;
    const c = G.challenge, rival = c && c.board.some(e => !e.me);
    if (!rival) G.challenge = null;
    startRound({ mode: 'solo', seed: rival ? c.seed : newSeed(), t0: Date.now() + 3300 });
  }
  function enterLobby() {
    if (!Live.on || !R.ready) return;
    sfx.init();
    G.mode = 'live'; G.state = 'lobby'; G.ready = false; autoAt = 0; G.me = null; G.locals = []; G.bots = []; G.final = null;
    resetWorld(DEMO_SEED); UI.show(); Live.push(true);
  }
  /** "count me in": the round starts when everyone in the lobby has said so; a round already on is joined at once */
  function setReady(v) {
    if (G.state !== 'lobby') return;
    G.ready = !!v; autoAt = 0; UI.liveChanged(); Live.push(true);
  }
  function startLive(force) {
    if (!Live.on || G.state !== 'lobby' || !G.ready || Live.bestRound()) return;
    const L = Live.lobby();
    if (!(L.all || (force && L.some))) return;
    startRound({ mode: 'live', seed: newSeed(), t0: Date.now() + 4300, id: Math.random().toString(36).slice(2, 7), origin: Live.me });
  }
  function joinRound(b) {
    startRound({ mode: 'live', seed: b.seed, t0: b.t0, id: b.id, origin: b.origin });
    if (b.by && G.t < 0) UI.banner(t('lob_starting', { n: displayName(b.by) }), 'good');
  }
  /** who scored what, best first */
  function relist() {
    const P = G.me, F = G.final;
    if (!P || !F) return;
    let rows;
    if (G.mode === 'live') {
      for (const r of Live.roundList()) {
        const old = F.seen.get(r.peer);
        F.seen.set(r.peer, { name: displayName(r), ch: r.ch, score: Math.max(old ? old.score : 0, Math.round(r.score)), me: false });
      }
      rows = [{ name: displayName(P), ch: P.ch, score: F.score, me: true }, ...F.seen.values()];
    } else rows = G.locals.map(a => ({ name: displayName(a), ch: a.ch, score: Math.round(a.score), me: a === P }));
    rows.sort((a, b) => b.score - a.score);
    F.list = rows;
  }
  function endRound() {
    const P = G.me, score = Math.round(P.score);
    const F = G.final = { score, stats: P.stats, mode: G.mode, list: [], rival: null, newBest: false, seen: new Map() };
    relist();
    if (score > G.best) { G.best = score; store.set('best', score); F.newBest = true; }
    if (G.mode === 'solo') {
      // the leaderboard that travels in the link: one row per name, best four
      let board = (G.challenge && G.challenge.seed === G.seed ? G.challenge.board : []).map(e => Object.assign({}, e));
      F.rival = board.find(e => !e.me) || null;
      const mine = { c: G.ch, n: slug(G.name).toUpperCase(), s: score, me: true };
      const same = board.find(e => e.n === mine.n && (e.me || e.n));
      if (same) { if (mine.s > same.s) { same.s = mine.s; same.c = mine.c; } same.me = true; } else board.push(mine);
      board.sort((a, b) => b.s - a.s);
      board = board.slice(0, 4);
      G.challenge = { seed: G.seed, board };
      setHash(encodeChallenge(G.seed, board));
    }
    G.state = 'results';
    if (F.list.length > 1 && F.list[0].me) sfx.win(); else sfx.end();
    resetWorld(DEMO_SEED);
    UI.show(); Live.push(true);
  }
  function toMenu() {
    G.state = 'menu'; G.mode = 'solo'; G.me = null; G.locals = []; G.bots = []; G.paused = false; G.final = null;
    if (G.challenge && !G.challenge.board.some(e => !e.me)) { G.challenge = null; setHash(''); }
    resetWorld(DEMO_SEED); UI.show(); Live.push(true);
  }
  function again() { if (G.mode === 'live' && Live.on) enterLobby(); else startSolo(); }
  function askQuit() {
    if (G.state !== 'play' && G.state !== 'count') return;
    if (G.mode === 'solo' && !G.paused) { G.paused = true; G.pauseAt = Date.now(); }
    UI.quit(true);
  }
  function resume() {
    if (G.paused) { G.t0 += Date.now() - G.pauseAt; G.paused = false; }
    UI.quit(false);
  }
  function liveLost() {
    if (G.mode !== 'live') return;
    if (G.state === 'lobby') toMenu();
    else if (G.state === 'play' || G.state === 'count') UI.banner(t('lob_off'), 'bad');
  }
  function setHash(code) {
    myHash = code;
    try { if (code || location.hash) location.hash = code; } catch { /* the link just will not carry the code */ }
  }
  function readHash() {
    const h = String(location.hash || '').replace(/^#/, '');
    if (!h || h === myHash) return;
    const c = decodeChallenge(h);
    if (c) { G.challenge = c; if (G.state === 'menu') UI.menu(); }
  }

  // ---------------------------------------------------------- the camera
  /** follow from behind and a little above; the look stick swings it round, and so does asking to see your own face */
  function chase(dt, inp) {
    const P = G.me, rv = P.r * R.HERO_VIS;
    if (!P.alive) {
      // eaten: look whoever did it in the face until you are back
      const K = P.killer;
      if (K && K.alive) {
        const kv = K.r * R.HERO_VIS, d = kv * 6.2 + 120, k = 1 - Math.exp(-dt * 5);
        cam.x += (K.x + K.fwx * d - cam.x) * k; cam.y += (K.y + K.fwy * d + kv * 0.5 - cam.y) * k; cam.z += (K.z + K.fwz * d - cam.z) * k;
        cam.lx += (K.x - cam.lx) * k; cam.ly += (K.y - cam.ly) * k; cam.lz += (K.z - cam.lz) * k;
      }
      return;
    }
    cam.oyT = G.state === 'count' ? Math.PI * clamp((-G.t - 0.35) / 2.0, 0, 1) : inp.selfie ? Math.PI : -inp.lx * 1.9;
    cam.opT = G.state === 'count' || inp.selfie ? 0 : inp.ly * 0.7;
    cam.oy += (cam.oyT - cam.oy) * (1 - Math.exp(-dt * 5)); cam.op += (cam.opT - cam.op) * (1 - Math.exp(-dt * 5));
    cam.yaw += angDiff(P.yaw, cam.yaw) * (cam.snap ? 1 : 1 - Math.exp(-dt * 3.6));
    cam.pit += (P.pitch * 0.62 - cam.pit) * (cam.snap ? 1 : 1 - Math.exp(-dt * 3.2));
    const yaw = cam.yaw + cam.oy, pit = clamp(cam.pit + cam.op, -1.25, 1.25), cp = Math.cos(pit);
    const back = rv * 7.6 + 115, lift = rv * 1.7 + 28;
    const tx = P.x - Math.sin(yaw) * cp * back, ty = P.y - Math.sin(pit) * back + lift, tz = P.z - Math.cos(yaw) * cp * back;
    const k = cam.snap ? 1 : 1 - Math.exp(-dt * 9);
    cam.x += (tx - cam.x) * k; cam.y += (ty - cam.y) * k; cam.z += (tz - cam.z) * k;
    const ahead = (1 - Math.min(1, Math.abs(cam.oy) / 1.1)) * (rv * 1.8 + 40);
    cam.lx += (P.x + P.fwx * ahead - cam.lx) * k; cam.ly += (P.y + P.fwy * ahead + rv * 0.35 - cam.ly) * k; cam.lz += (P.z + P.fwz * ahead - cam.lz) * k;
    cam.snap = false;
  }
  /** menus: drift slowly round the basin and watch the sea go by */
  function menuCam(dt) {
    demoT += dt;
    const a = demoT * 0.045;
    cam.x = Math.sin(a) * 600; cam.z = Math.cos(a) * 600; cam.y = 500 + Math.sin(demoT * 0.07) * 60;
    cam.lx = Math.sin(a + 2.2) * 320; cam.lz = Math.cos(a + 2.2) * 320; cam.ly = 430;
  }

  function update(dt) {
    const now = Date.now();
    UI.pollPad();
    if (G.state === 'count' || G.state === 'play') {
      const P = G.me, inp = UI.readInput();
      if (!G.paused) G.t = (now - G.t0) / 1000;
      collect(G.t);
      if (G.state === 'count') {
        const n = Math.ceil(-G.t), s = n > 3 || n < 1 ? null : n;
        if (s !== countShown) { countShown = s; if (s) { UI.count(s); sfx.count(); } }
        for (const a of G.locals) { a.wag += dt * 5; aim(a); }
        if (G.t >= 0) { G.state = 'play'; UI.count('go'); sfx.go(); setTimeout(() => { if (G.state === 'play') UI.count(null); }, 850); Live.push(true); }
      }
      if (G.state === 'play' && !G.paused) {
        if (P.ai) botUpdate(P, dt);            // test autopilot only
        else { tickActor(P, dt); if (P.alive) steer(P, dt, -inp.sx, inp.sy, window.__fpHold ? 0 : inp.thr); }   // a turn to the right is a falling yaw
        for (const b of G.bots) botUpdate(b, dt);
        react(dt, P);
        collide();
        if (G.mode === 'live') { Live.tick(dt); Live.collide(); }
        const eta = orcaEta(G.t);
        if (eta && eta.d < 2.6 && G.warned !== eta.i) { G.warned = eta.i; UI.banner(t('orca'), 'bad'); sfx.warn(); UI.rumble(0.6, 500); }
        const c = G.challenge;
        if (G.mode === 'solo' && c && c.seed === G.seed) {
          const rivals = c.board.filter(e => !e.me).sort((a, b) => a.s - b.s);
          while (G.passed < rivals.length && P.score > rivals[G.passed].s) { UI.banner(t('passed', { n: entryName(rivals[G.passed]) }), 'gold'); sfx.level(); G.passed++; }
        }
        const sec = Math.ceil(ROUND - G.t);
        if (sec !== G.lastSec) { G.lastSec = sec; if (sec <= 5 && sec > 0) sfx.tick(); }
        if (G.t >= ROUND) { endRound(); menuCam(0); return; }
      } else if (G.mode === 'live') Live.tick(dt);
      chase(dt, inp);
    } else {
      collect(100 + demoT);
      menuCam(dt);
    }
    if (G.mode === 'live' && Live.on) {
      if (G.state === 'lobby') {
        const b = Live.bestRound();
        if (b && G.ready && now < b.t0 + (ROUND - 12) * 1000) joinRound(b);
        else {
          // everyone ready: one of them starts after a short beat and the rest follow it in (anyone, if that one stalls)
          const L = Live.lobby();
          if (!b && G.ready && L.all) { if (!autoAt) autoAt = now + (L.first ? 2400 : 6000); else if (now >= autoAt) { autoAt = 0; startLive(); } } else autoAt = 0;
          lobT -= dt; if (lobT <= 0) { lobT = 1; UI.liveChanged(); }
        }
      } else if (G.state === 'count' || (G.state === 'play' && G.t < 5)) {
        const b = Live.bestRound();
        if (b && b.id !== G.id && (b.t0 < G.t0 - 80 || (Math.abs(b.t0 - G.t0) <= 80 && b.id < G.id))) joinRound(b);
        else if (b && b.id === G.id && G.origin !== Live.me && b.t0 < G.t0 - 25) G.t0 = b.t0;
      }
    }
    Live.push(false);
  }
  function frame(ts) {
    requestAnimationFrame(frame);
    const dt = Math.min(0.25, Math.max(0.001, (ts - last) / 1000));
    last = ts;
    for (let rem = dt; rem > 1e-4; rem -= 0.05) update(Math.min(0.05, rem));
    R.frame(Math.min(0.1, dt));
    UI.hud(dt);
    if (G.state !== 'play' && G.state !== 'count') UI.clearFx();
  }
  function boot(data) {
    if (booted) return;
    booted = true;
    if (data && typeof data === 'object') {
      if (typeof data.name === 'string') G.name = data.name.slice(0, 10);
      if (data.ch >= 0 && data.ch < 4) G.ch = data.ch | 0;
      if (typeof data.code === 'string' && data.code) G.challenge = decodeChallenge(data.code) || G.challenge;
    }
    window.__fpTried = true;
    R.init($('#sea'));
    resetWorld(DEMO_SEED);
    UI.init(); readHash(); UI.show();
    R.onReady(ok => { if (ok) document.body.classList.add('has3d'); else window.__fpFail = true; UI.menu(); UI.liveChanged(); UI.resize(); });
    addEventListener('resize', () => { R.resize(); UI.resize(); });
    addEventListener('hashchange', readHash);
    document.addEventListener('visibilitychange', () => {
      sfx.hush(document.hidden);
      if (document.hidden && G.mode === 'solo') askQuit();
      if (document.hidden && G.state === 'lobby' && G.ready) { G.ready = false; autoAt = 0; UI.liveChanged(); }      // a tab nobody is looking at cannot play
      Live.push(true);
    });
    Live.init();
    try { if (document.fonts && document.fonts.load) document.fonts.load('20px "Titan One"').then(() => UI.resize(), () => {}); } catch { /* fallback faces are fine */ }
    setTimeout(() => UI.resize(), 400);
    last = performance.now();
    requestAnimationFrame(frame);
  }
  /** balance check: a whole round of four bots at 30 steps a second, nothing drawn */
  function sim(seed) {
    resetWorld(seed); G.mode = 'solo'; G.me = null; G.bots = [];
    for (let c = 0; c < 4; c++) { const b = newActor('bot', c, ''); place(b, c, 4); b.ai = brain(c); G.bots.push(b); }
    G.locals = G.bots.slice(); G.state = 'play';
    const track = [];
    for (let i = 0, dt = 1 / 30; i < ROUND * 30; i++) {
      G.t = i * dt; collect(G.t);
      for (const b of G.bots) botUpdate(b, dt);
      collide();
      if (i % 450 === 449) track.push(G.bots.map(b => Math.round(b.score)));
    }
    const out = G.bots.map(b => ({ ch: b.ch, score: Math.round(b.score), r: Math.round(b.r), died: b.stats.died, fish: b.stats.fish, ate: b.stats.ate, combo: b.stats.best }));
    const alive = world.n;
    toMenu();
    return { out, track, alive };
  }
  window.__fp = { G, cam, world, Live, R, sim };
  const hot = window.claude && window.claude.hot;
  try { if (hot && hot.snapshot) hot.snapshot(() => ({ name: G.name, ch: G.ch, code: G.challenge ? encodeChallenge(G.challenge.seed, G.challenge.board) : '' })); } catch { /* no hot updates here */ }
  function go() {
    if (hot && typeof hot.ready === 'function') {
      try { hot.ready(d => boot(d || hot.data || {})); } catch { boot({}); }
      setTimeout(() => boot(hot.data || {}), 1200);
    } else boot((hot && hot.data) || {});
  }
  return { go, startSolo, enterLobby, startLive, setReady, toMenu, again, askQuit, resume, liveLost, relist, setHash };
})();
Main.go();
})();
