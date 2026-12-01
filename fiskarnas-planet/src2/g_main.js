// ============================================================ the loop: menu sea, a round, results
const App = { state: 'load', live: null, waiting: false, G: null, me: null, acc: 0, last: 0, slowT: 0, paused: false, introT: 0, lastCount: 9, eatN: 0, eatT: 0, warned: false, busy: false, tGrab: 0 };
const Main = {
  async attract() {
    const chs = [0, 1, 2, 3, 4, 5, 6, 7].sort(() => Math.random() - 0.5).slice(0, 4);
    const G = newGame({ seed: (Math.random() * 1e9) | 0, players: chs.map((ch, i) => ({ ch, kind: 'bot', slot: i, name: '', skill: 1 })) });
    await V.buildWorld(G);
    App.G = G; App.me = null; V.cam.who = -1;
  },
  async start() {
    if (App.busy) return; App.busy = true;
    sfx.init(); sfx.ui(); App.live = null; Net.end();
    const S = UI.S, name = ($('#inName').value || '').trim().slice(0, 12); store.set('name', name);
    const p = getProg(), skill = clamp([0, 1, 2][S.diff] + Math.min(0.6, p.streak * 0.15), 0, 2);
    const others = [0, 1, 2, 3, 4, 5, 6, 7].filter(c => c !== S.ch).sort(() => Math.random() - 0.5).slice(0, 3);
    const G = newGame({ seed: (Math.random() * 1e9) | 0, players: [{ ch: S.ch, kind: 'human', slot: 0, name }, ...others.map((ch, i) => ({ ch, kind: 'bot', slot: i + 1, name: '', skill }))] });
    G.freeze = true;
    await V.buildWorld(G);
    App.G = G; App.me = G.fish[0]; V.cam.who = 0; V.cam.snap = true;
    if (window.__fbAuto) App.me.ai = newBrain(1, G.rng);          // tests: let a bot brain steer the player
    App.state = 'play'; App.paused = false; App.introT = 3.3; App.lastCount = 9; App.eatN = 0; App.warned = false; App.acc = 0; Input.touch.grab = false;
    $('#menu').hidden = true; $('#lobby').hidden = true; $('#results').hidden = true; $('#hud').hidden = false; $('#pause').hidden = true; $('#bPause').hidden = false;
    UI.hudStart(G, App.me); App.busy = false;
  },
  /** a live round: the same sea on every screen, built from the same seed and cast */
  async startLive(cfg, role, sid) {
    // the menu sea may be mid-rebuild: wait for it rather than miss the round
    for (let i = 0; App.busy && i < 300; i++) await new Promise(r => setTimeout(r, 50));
    if (App.busy || App.state === 'play') { Net.abort(role, sid); return; } App.busy = true;
    sfx.init(); sfx.ui();
    const G = newGame({ seed: cfg.seed, players: cfg.players.map(p => ({ ch: p.ch, kind: p.kind, slot: p.slot, name: p.name, skill: p.skill, net: p.net })) });
    G.freeze = true;
    try { await V.buildWorld(G); } catch (e) { console.error(e); App.busy = false; Net.abort(role, sid); return; }
    const idx = Math.max(0, cfg.players.findIndex(p => p.net === Net.id));
    if (window.__fbSlow) await new Promise(r => setTimeout(r, window.__fbSlow));      // tests: a slow device
    App.G = G; App.me = G.fish[idx]; V.cam.who = idx; V.cam.snap = true; App.live = role;
    if (window.__fbAuto && role === 'host') App.me.ai = newBrain(1, G.rng);          // tests: let a bot brain steer the player
    // nobody counts down until every screen has the sea built: the host says go
    App.state = 'play'; Net.begin(role, sid); App.paused = false; App.waiting = true; App.introT = 0; App.lastCount = 9; App.eatN = 0; App.warned = false; App.acc = 0; Input.touch.grab = false;
    $('#menu').hidden = true; $('#lobby').hidden = true; $('#results').hidden = true; $('#hud').hidden = false; $('#pause').hidden = true; $('#bPause').hidden = true;
    UI.hudStart(G, App.me); UI.count('wait'); App.busy = false;
    if (role === 'guest') Net.loaded();
  },
  /** every screen is ready: count down together (or, if the signal was missed, just get going) */
  go(skip) {
    if (!App.waiting || App.state !== 'play') return;
    App.waiting = false; App.lastCount = 9; App.introT = skip ? 0 : 3.3;
    if (skip) { UI.count(null); if (App.live !== 'guest' && App.G) App.G.freeze = false; } else sfx.go();
  },
  toLobby() {
    if (!Net.on) return Main.toMenu();
    sfx.init(); sfx.ui();
    $('#hud').hidden = true; UI.count(null); $('#floats').textContent = '';
    App.state = 'lobby'; App.live = null; App.waiting = false; V.cam.who = -1; Net.enter(); UI.show('lobby'); UI.liveChanged();
  },
  liveLost() {
    if (App.state !== 'play' || !App.live) return;
    UI.banner(t('live_lost'), 'bad'); App.live = null; App.waiting = false; Net.end(); Main.toMenu();
  },
  pause(on) {
    if (App.state !== 'play' || App.introT > 0 || App.live) return;
    App.paused = on; $('#pause').hidden = !on; if (on) $('#bResume').focus();
  },
  async toMenu() {
    if (App.busy) return; App.busy = true;
    $('#pause').hidden = true; $('#hud').hidden = true; UI.count(null); $('#floats').textContent = '';
    App.state = 'menu'; App.paused = false; App.live = null; App.waiting = false; Net.leave();
    await Main.attract();
    UI.show('menu'); UI.buildChars(); App.busy = false;
  },
  finish() {
    const G = App.G, me = App.me, rk = ranked(G), won = rk[0] === me, p = getProg(), before = p.wins;
    p.streak = won ? p.streak + 1 : 0; if (won) p.wins++;
    const newBest = me.score > p.best; if (newBest) p.best = me.score;
    store.set('prog', p);
    let unlock = null; CH.forEach((c, i) => { if (c.need > before && c.need <= p.wins) unlock = i; });
    const live = !!App.live;
    App.state = 'results'; V.cam.who = -1; UI.count(null); $('#floats').textContent = '';
    if (won) sfx.win(); else sfx.end();
    UI.results(G, me, { streak: p.streak, newBest, unlock, live }); App.wasLive = live; App.live = null; Net.end();
  },
  // ---- what just happened: sparks, sounds, words
  events(G) {
    const me = App.me, play = App.state === 'play', mp = me ? me.body.position : null;
    const near = (x, y, z) => !mp ? 99 : Math.hypot(x - mp.x, y - mp.y, z - mp.z);
    const nm = UI.nameOf;
    for (const e of G.ev) {
      switch (e.k) {
        case 'eat':
          V.burst(e.x, e.y, e.z, 'bubble', 4, 1.2, 0.14);
          if (play && e.f === me) { App.eatN = App.eatT > 0 ? App.eatN + 1 : 0; App.eatT = 2; sfx.eat(App.eatN); UI.floater(e.x, e.y + 0.5, e.z, '+' + e.pts, 'good'); }
          break;
        case 'gem': V.burst(e.x, e.y, e.z, 'spark', 3, 1.5, 0.16); if (play && e.f === me) { sfx.gem(); UI.floater(e.x, e.y + 0.4, e.z, '+1', 'pow'); } break;
        case 'lvl':
          if (play && e.f === me) { sfx.level(); UI.banner(me.lvl >= LV.length ? t('grew_max') : t('grew', { s: t('p' + (me.lvl - 1)) }), 'good'); const p = me.body.position; V.burst(p.x, p.y, p.z, 'star', 24, 5, 0.3); }
          break;
        case 'hit': {
          const d = near(e.x, e.y, e.z), mine = e.t === me || e.by === me;
          V.burst(e.x, e.y, e.z, e.kind === 'spike' ? 'red' : 'star', e.ko ? 22 : 10, e.ko ? 7 : 4.5, 0.3); V.burst(e.x, e.y, e.z, 'bubble', 6, 2, 0.2);
          if (!play || d > 34) break;
          if (e.kind === 'clash') sfx.clash(); else sfx.hit(e.dmg, !mine);
          if (mine) { V.shake(e.ko ? 0.9 : 0.5); Input.rumble(e.t === me ? 0.9 : 0.5, e.ko ? 260 : 120); if (e.dmg > 14) App.slowT = e.ko ? 0.14 : 0.05; if (e.t === me) UI.flash(); }
          if (e.dmg > 12 && d < 22) { const w = t('pow').split('|'); UI.floater(e.x, e.y + 0.8, e.z, w[(Math.random() * w.length) | 0], 'pow'); }
          break;
        }
        case 'ko':
          if (!play) break;
          { const p = e.t.body.position; if (near(p.x, p.y, p.z) < 30) { UI.floater(p.x, p.y + 1.2, p.z, t('ko'), 'ko'); sfx.ko(); } }
          if (e.t === me) UI.banner(t('you_ko'), 'bad'); else if (e.by) UI.feed(t('feed_ko', { a: nm(e.by), b: nm(e.t) }));
          break;
        case 'wake': if (play && e.t === me) sfx.wake(); break;
        case 'bash': { const p = e.f.body.position; V.burst(p.x, p.y, p.z, 'bubble', 5, 1.5, 0.16); if (play && e.f === me) sfx.bash(); break; }
        case 'grab': if (play && (e.f === me || e.target === me)) { sfx.grab(); Input.rumble(0.35, 90); } break;
        case 'free': if (play && (e.t === me || e.h === me)) sfx.free(); break;
        case 'throw': { const p = e.f.body.position; V.burst(p.x, p.y, p.z, 'bubble', 9, 3, 0.2); if (play && (e.f === me || e.target === me)) { sfx.thrw(); Input.rumble(0.6, 140); } break; }
        case 'bat': V.burst(e.x, e.y, e.z, 'wood', 8, 4, 0.22); if (play && near(e.x, e.y, e.z) < 20) sfx.bat(); break;
        case 'boom': V.burst(e.x, e.y, e.z, 'spark', 40, 11, 0.5); V.burst(e.x, e.y, e.z, 'bubble', 40, 7, 0.4); if (play && near(e.x, e.y, e.z) < 45) { sfx.boom(); V.shake(clamp(1.4 - near(e.x, e.y, e.z) / 30, 0.2, 1.3)); } break;
        case 'bank':
          V.burst(e.x, e.y, e.z, 'spark', 36, 7, 0.4); V.burst(e.x, e.y, e.z, 'bubble', 20, 4, 0.3);
          if (!play) break;
          if (e.f === me) { sfx.bank(); UI.banner(t(e.p.type === 'crown' ? 'crown_banked' : 'banked', { n: e.worth }), 'gold'); Input.rumble(0.7, 220); } else { UI.feed(t('feed_bank', { a: nm(e.f), n: e.worth })); if (near(e.x, e.y, e.z) < 30) sfx.chomp(); }
          break;
        case 'chomp':
          V.burst(e.x, e.y, e.z, 'star', 26, 7, 0.35); V.burst(e.x, e.y, e.z, 'bubble', 24, 5, 0.3);
          if (!play) break;
          if (near(e.x, e.y, e.z) < 34) sfx.chomp();
          if (e.t === me) { UI.banner(t('you_chomped'), 'bad'); V.shake(1); } else UI.feed(t('feed_chomp', { a: nm(e.by), b: nm(e.t) }));
          if (e.by === me) UI.floater(e.x, e.y + 2, e.z, '+12', 'pow');
          break;
        case 'crown': if (play) { UI.banner(t('crown'), 'gold'); sfx.crown(); } break;
        case 'vent': if (play && near(e.x, e.y, e.z) < 22) sfx.vent(); break;
        case 'end': if (play) { UI.banner(t('time_up'), 'gold'); sfx.go(); } break;
      }
    }
    G.ev.length = 0;
  },
  loop(now) {
    requestAnimationFrame(Main.loop);
    const real = Math.min(0.1, (now - App.last) / 1000 || 0.016); App.last = now;
    const G = App.G, me = App.me, inp = Input.poll();
    // a live round keeps the tab of whoever holds it honest: no pausing
    let dt = real;
    if (App.state === 'play' && G) {
      if (Input.nav.start) Main.pause(!App.paused);
      if (!App.waiting && App.introT > 0) {
        App.introT -= real;
        const c = Math.ceil(App.introT / 0.8) - 1;      // 3, 2, 1, then go
        if (c !== App.lastCount && c >= 0) { App.lastCount = c; UI.count(c); if (c > 0) sfx.count(); else { sfx.go(); if (App.live !== 'guest') G.freeze = false; const n = store.get('seen', 0); if (n < 3) { store.set('seen', n + 1); setTimeout(() => { if (App.state === 'play') UI.banner(t('h2t'), 'gold'); }, 900); } } }
        if (App.introT <= 0) UI.count(null);
      }
      if (!App.paused) {
        // the bite button on a touch screen latches; let go once whatever was held is gone
        const tc = Input.touch;
        if (tc.grab) { tc.grabT += real; if (!me.grab && tc.grabT > 0.6) tc.grab = false; }
        if (App.live === 'guest') me.inp.grab = inp.grab;
        else if (!me.ai) { me.inp.sx = inp.sx; me.inp.sy = inp.sy; me.inp.thr = inp.thr; me.inp.grab = inp.grab; if (inp.bash) me.inp.bash = true; if (inp.tap) me.inp.tap = true; }
        if (App.slowT > 0) { App.slowT -= real; dt = real * 0.2; }
        App.eatT = Math.max(0, App.eatT - real);
        if (!App.warned && G.time <= 30 && G.time > 0) { App.warned = true; UI.banner(t('last'), 'bad'); sfx.warn(); }
        if (G.time <= 5.05 && G.time > 0 && Math.ceil(G.time) !== App.tick5) { App.tick5 = Math.ceil(G.time); sfx.tick(); }
        if (App.live === 'guest') { Net.guestTick(G, real, window.__fbAuto ? Main.autoInput(G, me) : inp, now); Main.events(G); }
        else {
          App.acc += dt + (window.__fbWarp || 0) * DT; let n = 0; const cap = 4 + (window.__fbWarp || 0);
          while (App.acc >= DT && n++ < cap) { gameStep(G); if (App.live === 'host') Net.collect(G.ev, G); Main.events(G); App.acc -= DT; }
          if (n >= cap) App.acc = 0;
          if (App.live === 'host') Net.hostTick(G, now, G.phase === 'done');
        }
        UI.hud(G, me, real);
        if (G.phase === 'done') Main.finish();
      }
    } else if (G) {
      UI.nav(); UI.keys();
      if (App.state === 'menu' || App.state === 'results' || App.state === 'lobby') {
        App.acc += real; let n = 0;
        while (App.acc >= DT && n++ < 3) { gameStep(G); Main.events(G); App.acc -= DT; }
        if (n >= 3) App.acc = 0;
        if (G.phase === 'done' && App.state !== 'results' && !App.busy) { App.busy = true; Main.attract().then(() => { App.busy = false; }); }
      }
    }
    V.frame(App.G, App.paused ? 0 : dt, real, App.state === 'play' && !App.paused ? inp : null);
  },
  /** tests only: a bot brain's steering for a guest, who has no sea of their own to think in */
  autoInput(G, me) {
    if (!me.ai) me.ai = newBrain(1, G.rng);
    const keep = Object.assign({}, me.inp); me.inp.bash = false; me.inp.tap = false;
    botThink(G, me, DT);
    const o = { sx: me.inp.sx, sy: me.inp.sy, thr: me.inp.thr == null ? 1 : me.inp.thr, bash: me.inp.bash, grab: me.inp.grab, tap: me.inp.tap, lx: 0, ly: 0 };
    me.inp.bash = false; me.inp.tap = false; me.inp.grab = keep.grab;
    return o;
  },
  async boot() {
    window.__fb = { V, App, Main, UI, Input, CH, Net, get G() { return App.G; } };
    UI.applyLang();
    const fail = k => { $('#loadMsg').textContent = t(k); $('#loadBar').parentNode.hidden = true; };
    $('#loadMsg').textContent = t('load');
    if (!V.init($('#sea'))) return fail('no_gl');
    try {
      await V.load('models.json', f => { $('#loadBar').style.width = Math.round(8 + f * 72) + '%'; });
      UI.S.ports = await V.portraits(CH.map((c, i) => i), 256);
      $('#loadBar').style.width = '92%';
      await Main.attract();
    } catch (e) { console.error(e); return fail('load_fail'); }
    // a challenge code in the link?
    try { const c = decodeChallenge(decodeURIComponent((location.hash || '').slice(1))); if (c) UI.S.chal = c; } catch { /* no code */ }
    UI.buildChars(); UI.challenge(); UI.bind(); Input.bind(); Net.init();
    $('#bPlay').addEventListener('click', () => Main.start());
    $('#bAgain').addEventListener('click', () => (App.wasLive && Net.on ? Main.toLobby() : Main.start()));
    $('#bLive').addEventListener('click', () => Main.toLobby());
    $('#bLiveGo').addEventListener('click', () => { sfx.init(); sfx.ui(); Net.setReady(!Net.N.ready); });
    $('#bLiveForce').addEventListener('click', () => Net.start());
    $('#bLiveBack').addEventListener('click', () => Main.toMenu());
    $('#bMenu').addEventListener('click', () => Main.toMenu());
    $('#bPause').addEventListener('click', () => Main.pause(true));
    $('#bResume').addEventListener('click', () => Main.pause(false));
    $('#bQuit').addEventListener('click', () => Main.toMenu());
    addEventListener('keydown', e => { if ((e.code === 'Escape' || e.code === 'KeyP') && App.state === 'play') Main.pause(!App.paused); });
    addEventListener('resize', () => V.resize());
    document.addEventListener('visibilitychange', () => { sfx.hush(document.hidden); if (document.hidden) Main.pause(true); });
    App.state = 'menu'; UI.show('menu'); $('#load').hidden = true; V.ready = true;
    App.last = performance.now(); requestAnimationFrame(Main.loop);
  },
};
Main.boot();
})();
