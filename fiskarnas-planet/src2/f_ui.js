// ============================================================ words
const STR = {
  sv: {
    sub: 'Skattbråket', pick: 'Välj din fisk', name: 'Ditt namn', diff: 'Motstånd', d0: 'Snälla', d1: 'Lagom', d2: 'Elaka',
    play: 'Spela', play_chal: 'Anta utmaningen', chal: '{a} utmanar dig: {n} poäng', pad_on: 'Handkontroll ansluten',
    h1: 'Ät', h1t: 'Småfisk ger poäng och gör dig större och starkare.', h2: 'Skatt', h2t: 'Bit tag i en kista och släpa den till jättemusslan i mitten.',
    h3: 'Bråka', h3t: 'Ramma de andra, bit tag i dem och släng iväg dem. Tappade ädelstenar är fritt fram.', h4: 'Vinn', h4t: 'Flest poäng när tiden är ute vinner.',
    keys_kb: 'Styr med musen eller <kbd>WASD</kbd>. <kbd>Mellanslag</kbd>/klick rammar, <kbd>Shift</kbd>/högerklick biter och håller. Ramma medan du håller för att kasta.',
    keys_pad: 'Handkontroll: vänster spak styr, höger tittar. <kbd>A</kbd>/<kbd>✕</kbd> rammar, <kbd>RT</kbd> eller <kbd>B</kbd>/<kbd>○</kbd> biter och håller, <kbd>LT</kbd> bromsar.',
    keys_touch: 'Styr med vänster tumme. Knapparna till höger rammar och biter. Bit håller kvar tills du trycker igen.',
    best: 'Vinster {w} · Rekord {s}', best0: 'Vinn rundor för att låsa upp fler fiskar', sound_on: 'Ljud på', sound_off: 'Ljud av', lang: 'English', credits: 'Modeller & tack', inv0: 'Upp/ner: vanlig', inv1: 'Upp/ner: omvänd',
    c0: 'Hajen', c1: 'Sköldpaddan', c2: 'Torsken', c3: 'Guldfisken', c4: 'Bläckfisken', c5: 'Pingvinen', c6: 'Delfinen', c7: 'Clownfisken',
    t0: 'Tung och stark. Kastar längst.', t1: 'Pansar. Svår att knocka.', t2: 'Allroundare utan svagheter.', t3: 'Kvick och hal.',
    t4: 'Åtta armar. Släpper aldrig taget.', t5: 'Raket i vattnet.', t6: 'Snabb och stark.', t7: 'Minst och snabbast.',
    sPow: 'Kraft', sSpd: 'Fart', sTgh: 'Tålighet', sGrp: 'Grepp', locked: '{n} vinster',
    go: 'Kör!', size: 'Storlek {n}', size_max: 'Störst i havet', grew: 'Du växte! Nu äter du {s}', grew_max: 'Du är störst i havet!', p1: 'blå tangar', p2: 'ängelfiskar',
    banked: '+{n} Kista i musslan!', crown_banked: '+{n} Kronan är din!', feed_bank: '{a} matade musslan (+{n})', feed_chomp: 'Musslan tuggade på {b}. {a} +12', you_chomped: 'Musslan tuggade på dig!',
    feed_ko: '{a} knockade {b}', you_ko: 'Du blev knockad! Ädelstenarna rann ut', crown: 'Kronan sjunker ner. Värd 60 poäng!', last: '30 sekunder kvar!', time_up: 'Tiden är ute!',
    ko: 'K.O.!', pow: 'PANG!|SMOCK!|DUNS!|POW!', mash: 'Slit dig loss!', you: 'Du', hint_chest: 'Släpa kistan till musslan', hint_fish: 'Släng fisken i musslan', hint_throw: 'Ramma-knappen kastar',
    m_chest: 'Kista', m_crown: 'Kronan', m_bank: 'Musslan', m_thief: 'Tjuv!',
    res_win: 'Du vann!', res_place: 'Du kom {n}', res_sub: '{n} poäng', again: 'En runda till', menu: 'Byt fisk', share: 'Utmana en kompis',
    v_win: 'Snyggt! {n} vinster i rad. Motståndet blir lite tuffare nu.', v_lose: 'Nära! {a} tog det med {n} poäng.', v_best: 'Nytt rekord!', v_beat: 'Du slog {a}:s {n} poäng!', v_miss: '{a}:s {n} poäng står sig. En gång till?',
    r_bank: '{n} kistor', r_eat: '{n} fiskar', r_ko: '{n} knockar', r_thr: '{n} kast', r_chomp: '{n} musselmatningar',
    unlock: 'Ny fisk upplåst!', pause: 'Paus', resume: 'Fortsätt', quit: 'Avsluta rundan',
    cr_title: 'Modeller & tack', cr_intro: 'Alla 3D-modeller är fria modeller av Polyfork (polyfork.dev), licens CC BY 4.0. De är förminskade för webben; de med * är också omfärgade.',
    cr_libs: 'Byggt med three.js och cannon-es (MIT). Logotypen kommer från affischen Fiskarnas Planet.', close: 'Stäng',
    load: 'Hämtar fiskarna…', load_fail: 'Det gick inte att ladda spelet. Ladda om sidan och försök igen.', no_gl: 'Din webbläsare kan inte visa 3D här (WebGL saknas).',
    share_text: 'Jag fick {n} poäng som {c} i Fiskarnas Planet: Skattbråket. Slå det!', copied: 'Kopierat. Klistra in till en kompis.', copy_fail: 'Markera texten och kopiera.',
    live: 'Live', live_n: 'Live · {n} här', live_hint: 'Spela mot kompisar: skicka länken, så dyker de upp under Live.', invite: 'Kopiera länk till kompis', hub: '← Alla spel',
    lb_title: 'Live-runda', lb_sub: 'Tryck Redo när du vill köra. Rundan startar när alla i lobbyn är redo. Upp till fyra spelar; tomma platser fylls med datorfiskar.', lb_ready: 'Jag är redo', lb_unready: 'Redo ✓ (ångra)', lb_force: 'Starta ändå', lb_conn: 'Kopplar upp…',
    lb_busy: 'En runda pågår. Du är med i nästa.', lb_alone: 'Du är ensam i lobbyn. Skicka länken till en kompis.', lb_away: 'Har sidan öppen men är inte i lobbyn: {a}. De måste trycka på Live.', lb_holder: '{a} håller i rummet och måste också gå in i lobbyn.', lb_old: '{a} har en äldre version av sidan öppen och behöver ladda om den.',
    lb_all: 'Alla är redo. Startar…', lb_count: '{r} av {n} är redo.', lb_tip: '★ håller i rundan: den fliken ska vara öppen och synlig tills rundan är slut.', st_rd: 'Redo', st_no: 'Inte redo', st_hid: 'Fliken är dold', live_wait: 'Live · {a} väntar', wait_players: 'Väntar på de andra…', back_in: '{a} är tillbaka.', copy: 'Kopiera länk', back: 'Tillbaka',
    live_lost: 'Tappade kontakten med rundan', left: '{a} lämnade. En datorfisk tar över.', to_lobby: 'Till lobbyn',
    grab: 'Bit', drop: 'Släpp', bash: 'Ramma', thrw: 'Kasta',
  },
  en: {
    sub: 'Treasure Brawl', pick: 'Pick your fish', name: 'Your name', diff: 'Opponents', d0: 'Gentle', d1: 'Fair', d2: 'Mean',
    play: 'Play', play_chal: 'Take the challenge', chal: '{a} dares you: {n} points', pad_on: 'Controller connected',
    h1: 'Eat', h1t: 'Small fish give points and make you bigger and stronger.', h2: 'Treasure', h2t: 'Bite on to a chest and drag it to the giant clam in the middle.',
    h3: 'Brawl', h3t: 'Ram the others, bite on and fling them away. Any gems they drop are fair game.', h4: 'Win', h4t: 'Most points when the time is up wins.',
    keys_kb: 'Steer with the mouse or <kbd>WASD</kbd>. <kbd>Space</kbd>/click rams, <kbd>Shift</kbd>/right-click bites and holds. Ram while holding to throw.',
    keys_pad: 'Controller: left stick steers, right stick looks. <kbd>A</kbd>/<kbd>✕</kbd> rams, <kbd>RT</kbd> or <kbd>B</kbd>/<kbd>○</kbd> bites and holds, <kbd>LT</kbd> brakes.',
    keys_touch: 'Steer with your left thumb. The buttons on the right ram and bite. Bite holds on until you tap it again.',
    best: 'Wins {w} · Best {s}', best0: 'Win rounds to unlock more fish', sound_on: 'Sound on', sound_off: 'Sound off', lang: 'Svenska', credits: 'Models & credits', inv0: 'Up/down: normal', inv1: 'Up/down: inverted',
    c0: 'The Shark', c1: 'The Turtle', c2: 'The Cod', c3: 'The Goldfish', c4: 'The Octopus', c5: 'The Penguin', c6: 'The Dolphin', c7: 'The Clownfish',
    t0: 'Heavy and strong. Throws the farthest.', t1: 'Armoured. Hard to knock out.', t2: 'An all-rounder with no weak spot.', t3: 'Quick and slippery.',
    t4: 'Eight arms. Never lets go.', t5: 'A rocket in the water.', t6: 'Fast and strong.', t7: 'Smallest and fastest.',
    sPow: 'Power', sSpd: 'Speed', sTgh: 'Toughness', sGrp: 'Grip', locked: '{n} wins',
    go: 'Go!', size: 'Size {n}', size_max: 'Biggest in the sea', grew: 'You grew! Now you eat {s}', grew_max: 'You are the biggest in the sea!', p1: 'blue tangs', p2: 'angelfish',
    banked: '+{n} Chest in the clam!', crown_banked: '+{n} The crown is yours!', feed_bank: '{a} fed the clam (+{n})', feed_chomp: 'The clam chewed on {b}. {a} +12', you_chomped: 'The clam chewed on you!',
    feed_ko: '{a} knocked out {b}', you_ko: 'Knocked out! Your gems spilled', crown: 'The crown is sinking down. Worth 60 points!', last: '30 seconds left!', time_up: 'Time is up!',
    ko: 'K.O.!', pow: 'POW!|BONK!|WHAM!|SMACK!', mash: 'Shake loose!', you: 'You', hint_chest: 'Drag the chest to the clam', hint_fish: 'Fling the fish into the clam', hint_throw: 'The ram button throws',
    m_chest: 'Chest', m_crown: 'Crown', m_bank: 'The clam', m_thief: 'Thief!',
    res_win: 'You won!', res_place: 'You came {n}', res_sub: '{n} points', again: 'One more round', menu: 'Change fish', share: 'Challenge a friend',
    v_win: 'Nice! {n} wins in a row. The opponents get a little tougher now.', v_lose: 'So close! {a} took it with {n} points.', v_best: 'New personal best!', v_beat: 'You beat {a}\'s {n} points!', v_miss: '{a}\'s {n} points still stand. One more go?',
    r_bank: '{n} chests', r_eat: '{n} fish', r_ko: '{n} knock-outs', r_thr: '{n} throws', r_chomp: '{n} clam feedings',
    unlock: 'New fish unlocked!', pause: 'Paused', resume: 'Resume', quit: 'End the round',
    cr_title: 'Models & credits', cr_intro: 'All 3D models are free models by Polyfork (polyfork.dev), licence CC BY 4.0. They are reduced for the web; the ones marked * are also recoloured.',
    cr_libs: 'Built with three.js and cannon-es (MIT). The logo comes from the Fiskarnas Planet poster.', close: 'Close',
    load: 'Fetching the fish…', load_fail: 'The game could not be loaded. Reload the page and try again.', no_gl: 'Your browser cannot show 3D here (no WebGL).',
    share_text: 'I scored {n} points as {c} in Fiskarnas Planet: Treasure Brawl. Beat that!', copied: 'Copied. Paste it to a friend.', copy_fail: 'Select the text and copy it.',
    live: 'Live', live_n: 'Live · {n} here', live_hint: 'Play against friends: send them the link and they show up under Live.', invite: 'Copy link for a friend', hub: '← All games',
    lb_title: 'Live round', lb_sub: 'Press Ready when you want to go. The round starts when everyone in the lobby is ready. Up to four play; empty seats are filled with computer fish.', lb_ready: 'I am ready', lb_unready: 'Ready ✓ (undo)', lb_force: 'Start anyway', lb_conn: 'Connecting…',
    lb_busy: 'A round is on. You are in the next one.', lb_alone: 'You are alone in the lobby. Send the link to a friend.', lb_away: 'Has the page open but is not in the lobby: {a}. They need to press Live.', lb_holder: '{a} holds the room and has to come into the lobby too.', lb_old: '{a} has an older version of the page open and needs to reload it.',
    lb_all: 'Everyone is ready. Starting…', lb_count: '{r} of {n} are ready.', lb_tip: '★ holds the round: that tab has to stay open and visible until the round ends.', st_rd: 'Ready', st_no: 'Not ready', st_hid: 'Tab hidden', live_wait: 'Live · {a} is waiting', wait_players: 'Waiting for the others…', back_in: '{a} is back.', copy: 'Copy link', back: 'Back',
    live_lost: 'Lost touch with the round', left: '{a} left. A computer fish takes over.', to_lobby: 'To the lobby',
    grab: 'Bite', drop: 'Drop', bash: 'Ram', thrw: 'Throw',
  },
};
let LANG = store.get('lang', null) || ((hasDOM && (navigator.language || 'sv').toLowerCase().startsWith('sv')) ? 'sv' : 'en');
const t = (k, v) => { let s = STR[LANG][k]; if (s == null) s = STR.en[k]; if (s == null) return k; if (v) for (const key in v) s = s.split('{' + key + '}').join(v[key]); return s; };
const ORD = { sv: ['', '1:a', '2:a', '3:e', '4:e'], en: ['', '1st', '2nd', '3rd', '4th'] };

// ============================================================ sound, all synthesized
const sfx = (() => {
  let ac = null, out = null, on = store.get('snd', true), nbuf = null;
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ac = new AC();
      out = ac.createGain(); out.gain.value = on ? 0.5 : 0;
      const comp = ac.createDynamicsCompressor(); out.connect(comp); comp.connect(ac.destination);
      nbuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = nbuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      const src = ac.createBufferSource(); src.buffer = nbuf; src.loop = true;       // the hush of the deep
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 240;
      const g = ac.createGain(); g.gain.value = 0.1; src.connect(lp); lp.connect(g); g.connect(out); src.start();
    } catch { ac = null; }
  }
  function tone(f0, f1, dur, type = 'sine', vol = 0.25, delay = 0) {
    if (!ac || !on) return;
    const s = ac.currentTime + delay, o = ac.createOscillator(), g = ac.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, s); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), s + dur);
    g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(vol, s + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
    o.connect(g); g.connect(out); o.start(s); o.stop(s + dur + 0.03);
  }
  function hiss(dur, f0, f1, vol = 0.2, delay = 0, q = 1.2) {
    if (!ac || !on || !nbuf) return;
    const s = ac.currentTime + delay, src = ac.createBufferSource(), bp = ac.createBiquadFilter(), g = ac.createGain();
    src.buffer = nbuf; bp.type = 'bandpass'; bp.Q.value = q;
    bp.frequency.setValueAtTime(f0, s); bp.frequency.exponentialRampToValueAtTime(Math.max(30, f1), s + dur);
    g.gain.setValueAtTime(0.0001, s); g.gain.exponentialRampToValueAtTime(vol, s + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, s + dur);
    src.connect(bp); bp.connect(g); g.connect(out); src.start(s, Math.random()); src.stop(s + dur + 0.03);
  }
  return {
    init, get on() { return on; },
    set(v) { on = v; store.set('snd', v); if (out) out.gain.value = v ? 0.5 : 0; },
    hush(hidden) { if (ac) (hidden ? ac.suspend() : ac.resume()).catch(() => {}); },
    eat(n) { const f = 380 * Math.pow(1.06, Math.min(n, 14)); tone(f, f * 2.1, 0.085, 'sine', 0.2); hiss(0.05, 1800, 900, 0.05); },
    gem() { tone(1180, 1760, 0.09, 'sine', 0.16); tone(1760, 2360, 0.08, 'sine', 0.1, 0.05); },
    level() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.2, i * 0.07)); },
    hit(p, far) { const k = clamp(p / 45, 0.3, 1.3) * (far ? 0.45 : 1); tone(190 * k + 60, 55, 0.16, 'square', 0.2 * k + 0.05); hiss(0.12, 1600, 300, 0.22 * k + 0.04); },
    clash() { tone(520, 180, 0.12, 'square', 0.16); tone(780, 260, 0.1, 'triangle', 0.14, 0.02); hiss(0.1, 3000, 900, 0.15); },
    ko() { tone(880, 110, 0.5, 'sawtooth', 0.2); for (let i = 0; i < 4; i++) tone(1500 - i * 140, 600, 0.08, 'sine', 0.12, 0.12 + i * 0.07); },
    wake() { tone(300, 620, 0.16, 'triangle', 0.14); },
    bash() { hiss(0.22, 500, 2600, 0.18); tone(170, 90, 0.16, 'sawtooth', 0.08); },
    grab() { tone(210, 150, 0.07, 'square', 0.16); tone(120, 90, 0.09, 'sine', 0.2, 0.02); },
    free() { tone(420, 760, 0.12, 'triangle', 0.16); hiss(0.1, 1500, 3000, 0.08); },
    thrw() { hiss(0.34, 400, 3000, 0.22); tone(260, 120, 0.22, 'sawtooth', 0.1); },
    bat() { tone(160, 70, 0.1, 'square', 0.18); hiss(0.08, 900, 400, 0.14); },
    bank() { [659, 784, 988, 1319].forEach((f, i) => tone(f, f * 1.01, 0.18, 'triangle', 0.2, i * 0.06)); tone(130, 60, 0.3, 'sine', 0.25); },
    chomp() { tone(140, 50, 0.22, 'square', 0.25); hiss(0.2, 700, 200, 0.25); tone(90, 40, 0.3, 'sine', 0.25, 0.08); },
    boom() { tone(110, 30, 0.6, 'sawtooth', 0.35); hiss(0.7, 800, 60, 0.4, 0, 0.6); },
    vent() { hiss(1.3, 300, 1500, 0.12, 0, 2); },
    crown() { [784, 988, 1175, 1568, 1976].forEach((f, i) => tone(f, f, 0.22, 'sine', 0.16, i * 0.08)); },
    count() { tone(440, 440, 0.12, 'square', 0.12); },
    go() { tone(660, 990, 0.3, 'square', 0.14); tone(990, 1320, 0.3, 'sine', 0.14, 0.05); },
    warn() { for (let i = 0; i < 3; i++) tone(170, 150, 0.28, 'sawtooth', 0.2, i * 0.34); },
    tick() { tone(880, 880, 0.05, 'square', 0.07); },
    end() { [784, 659, 523, 392].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.2, i * 0.12)); },
    win() { [523, 659, 784, 1047, 1319, 1568].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.2, i * 0.1)); },
    ui() { tone(700, 900, 0.05, 'sine', 0.12); },
  };
})();

// ============================================================ input: controller, keys, mouse, touch -> one set of controls
const Input = (() => {
  const down = new Set(), o = { sx: 0, sy: 0, thr: 1, lx: 0, ly: 0, selfie: false, bash: false, grab: false, tap: false };
  const ed = { bash: false, tap: false }, pv = {}, nav = { up: false, dn: false, left: false, right: false, ok: false, back: false, start: false };
  const touch = { id: null, ox: 0, oy: 0, x: 0, y: 0, grab: false, grabT: 0 }, mouse = { x: 0, y: 0, has: false, grab: false };
  let last = coarse ? 'touch' : 'mouse', padOn = false, padName = '';
  const K = { l: ['KeyA', 'ArrowLeft'], r: ['KeyD', 'ArrowRight'], u: ['KeyW', 'ArrowUp'], d: ['KeyS', 'ArrowDown'], bash: ['Space', 'KeyJ', 'KeyF', 'Enter'], grab: ['ShiftLeft', 'ShiftRight', 'KeyK', 'KeyG'], slow: ['ControlLeft', 'KeyX', 'KeyC'], look: ['KeyV'] };
  const any = list => list.some(c => down.has(c));
  function onKey(e, isDown) {
    if (e.target && e.target.tagName === 'INPUT') return;
    const c = e.code, mine = Object.values(K).some(l => l.includes(c));
    if (!mine) return;
    if (isDown && !down.has(c)) { ed.tap = true; if (K.bash.includes(c)) ed.bash = true; last = 'keys'; }
    if (isDown) down.add(c); else down.delete(c);
    if (App.state === 'play') e.preventDefault();
  }
  function poll() {
    let pad = null; try { const ps = navigator.getGamepads ? navigator.getGamepads() : []; for (const p of ps) if (p && p.connected) { pad = p; break; } } catch { pad = null; }
    for (const k in nav) nav[k] = false;
    padOn = !!pad; o.bash = false; o.tap = false; o.lx = o.ly = 0; o.selfie = any(K.look); o.thr = 1;
    let psx = 0, psy = 0, pgrab = false;
    if (pad) {
      padName = pad.id || '';
      const b = n => !!(pad.buttons[n] && (pad.buttons[n].pressed || pad.buttons[n].value > 0.45));
      const dz = v => { const a = Math.abs(v || 0); return a < 0.18 ? 0 : Math.sign(v) * Math.min(1, (a - 0.18) / 0.74); };
      psx = dz(pad.axes[0]); psy = -dz(pad.axes[1]);
      if (b(14)) psx = -1; if (b(15)) psx = 1; if (b(12)) psy = 1; if (b(13)) psy = -1;
      const cur = { bash: b(0) || b(2), grab: b(1) || b(5) || b(7), slow: b(4) || b(6), look: b(3), start: b(9), left: psx < -0.6, right: psx > 0.6, up: psy > 0.6, dn: psy < -0.6 };
      if (cur.bash && !pv.bash) { ed.bash = true; ed.tap = true; nav.ok = true; }
      if (cur.grab && !pv.grab) { ed.tap = true; nav.back = true; }
      nav.start = cur.start && !pv.start; nav.left = cur.left && !pv.left; nav.right = cur.right && !pv.right; nav.up = cur.up && !pv.up; nav.dn = cur.dn && !pv.dn;
      pgrab = cur.grab;
      if (cur.bash || cur.grab || Math.abs(psx) > 0.4 || Math.abs(psy) > 0.4 || cur.start) last = 'pad';
      if (last === 'pad') { o.lx = dz(pad.axes[2]); o.ly = -dz(pad.axes[3]); if (cur.slow) o.thr = 0.35; if (cur.look) o.selfie = true; }
      Object.assign(pv, cur);
    } else for (const k in pv) pv[k] = false;
    const kx = (any(K.r) ? 1 : 0) - (any(K.l) ? 1 : 0), ky = (any(K.u) ? 1 : 0) - (any(K.d) ? 1 : 0);
    o.sx = o.sy = 0; o.grab = false;
    if (last === 'pad' && pad) { o.sx = psx; o.sy = psy; o.grab = pgrab; }
    else if (last === 'keys' || kx || ky) { o.sx = kx; o.sy = ky; o.grab = any(K.grab) || mouse.grab; if (any(K.slow)) o.thr = 0.35; }
    else if (last === 'touch') {
      if (touch.id != null) { const dx = touch.x - touch.ox, dy = touch.y - touch.oy; o.sx = clamp(dx / 48, -1, 1); o.sy = clamp(-dy / 48, -1, 1); }
      o.grab = touch.grab;
    } else if (mouse.has) {
      const w = V.w, h = V.h, m = Math.min(w, h), dzn = v => { const a = Math.abs(v); return a < 0.07 ? 0 : Math.sign(v) * Math.min(1, (a - 0.07) / 0.93); };
      o.sx = dzn((mouse.x - w / 2) / (m * 0.4)); o.sy = dzn((h / 2 - mouse.y) / (m * 0.36)); o.grab = mouse.grab || any(K.grab);
    } else o.grab = any(K.grab) || mouse.grab;
    if (store.get('inv', false)) o.sy = -o.sy;
    if (ed.bash) { o.bash = true; ed.bash = false; } if (ed.tap) { o.tap = true; ed.tap = false; }
    return o;
  }
  function rumble(strong, ms) {
    try { const ps = navigator.getGamepads ? navigator.getGamepads() : []; for (const p of ps) if (p && p.connected && p.vibrationActuator && p.vibrationActuator.playEffect) { p.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: strong * 0.6 }).catch(() => {}); break; } } catch { /* no rumble here */ }
  }
  function bind() {
    addEventListener('keydown', e => { if (!e.repeat) onKey(e, true); else if (App.state === 'play' && e.target.tagName !== 'INPUT' && /^(Space|Arrow)/.test(e.code)) e.preventDefault(); });
    addEventListener('keyup', e => onKey(e, false));
    addEventListener('blur', () => { down.clear(); mouse.grab = false; });
    const sea = $('#sea');
    sea.addEventListener('pointermove', e => { if (e.pointerType === 'mouse') { mouse.x = e.clientX; mouse.y = e.clientY; mouse.has = true; if (last !== 'pad' || Math.abs(e.movementX) + Math.abs(e.movementY) > 2) { if (last !== 'keys' || Math.abs(e.movementX) + Math.abs(e.movementY) > 6) last = 'mouse'; } } });
    sea.addEventListener('pointerdown', e => { if (e.pointerType !== 'mouse' || App.state !== 'play') return; e.preventDefault(); ed.tap = true; if (e.button === 0) ed.bash = true; else if (e.button === 2) mouse.grab = true; last = 'mouse'; mouse.has = true; mouse.x = e.clientX; mouse.y = e.clientY; });
    addEventListener('pointerup', e => { if (e.pointerType === 'mouse' && e.button === 2) mouse.grab = false; });
    sea.addEventListener('contextmenu', e => e.preventDefault());
    const padL = $('#padL'), stick = $('#stick'), knob = $('#knob');
    const place = () => {
      if (touch.id == null) { stick.style.left = ''; stick.style.top = ''; stick.style.bottom = ''; knob.style.transform = ''; return; }
      const r = padL.getBoundingClientRect(); stick.style.left = (touch.ox - r.left) + 'px'; stick.style.top = (touch.oy - r.top) + 'px'; stick.style.bottom = 'auto';
      let dx = touch.x - touch.ox, dy = touch.y - touch.oy; const l = Math.hypot(dx, dy); if (l > 46) { dx *= 46 / l; dy *= 46 / l; }
      knob.style.transform = 'translate(' + dx + 'px,' + dy + 'px)';
    };
    padL.addEventListener('pointerdown', e => { if (touch.id != null) return; touch.id = e.pointerId; touch.ox = touch.x = e.clientX; touch.oy = touch.y = e.clientY; try { padL.setPointerCapture(e.pointerId); } catch { /* fine */ } last = 'touch'; place(); e.preventDefault(); });
    padL.addEventListener('pointermove', e => { if (e.pointerId !== touch.id) return; touch.x = e.clientX; touch.y = e.clientY; place(); });
    const end = e => { if (e.pointerId !== touch.id) return; touch.id = null; place(); };
    padL.addEventListener('pointerup', end); padL.addEventListener('pointercancel', end);
    const tb = (sel, fn) => { const b = $(sel); b.addEventListener('pointerdown', e => { e.preventDefault(); last = 'touch'; ed.tap = true; fn(); b.classList.add('down'); }); const up = () => b.classList.remove('down'); b.addEventListener('pointerup', up); b.addEventListener('pointercancel', up); b.addEventListener('pointerleave', up); b.addEventListener('contextmenu', e => e.preventDefault()); };
    tb('#tbBash', () => { ed.bash = true; });
    tb('#tbGrab', () => { touch.grab = !touch.grab; touch.grabT = 0; });
  }
  return { poll, rumble, bind, nav, touch, out: o, get last() { return last; }, get padOn() { return padOn; }, get padName() { return padName; } };
})();

// ============================================================ progress and challenge links
const getProg = () => store.get('prog', { wins: 0, streak: 0, best: 0 });
const unlocked = ch => getProg().wins >= CH[ch].need;
const slug = s => (s || '').toLowerCase().normalize('NFD').replace(/[^a-z0-9]/g, '').slice(0, 12);
function chk(str) { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return ((h >>> 0) % 46656).toString(36).padStart(3, '0'); }
const encodeChallenge = (ch, score, name) => { const n = slug(name) || 'fisk', body = 'u' + ch + '-' + score + '-' + n; return body + '-' + chk(body + '|skatt4'); };
function decodeChallenge(code) {
  const m = /^u(\d)-(\d{1,4})-([a-z0-9]{1,12})-([a-z0-9]{3})$/.exec((code || '').trim().toLowerCase());
  if (!m || chk('u' + m[1] + '-' + m[2] + '-' + m[3] + '|skatt4') !== m[4] || +m[1] >= CH.length) return null;
  return { ch: +m[1], score: +m[2], name: m[3].toUpperCase() };
}

// ============================================================ menus, HUD, everything that is not the sea
const UI = (() => {
  const S = { ch: store.get('ch', 0), diff: store.get('diff', 1), ports: [], tags: [], marks: [], floats: [], rankKey: '', chal: null, hintT: 0, eatN: 0 };
  const SND_ON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l5 5V4L7 9H3zm13.5 3a4.5 4.5 0 0 0-2.5-4v8a4.5 4.5 0 0 0 2.5-4zM14 3.2v2.1a7 7 0 0 1 0 13.4v2.1a9 9 0 0 0 0-17.6z"/></svg>';
  const SND_OFF = '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M3 9v6h4l5 5V4L7 9H3zm18.3 0.1-1.4-1.4L17 10.6l-2.9-2.9-1.4 1.4 2.9 2.9-2.9 2.9 1.4 1.4 2.9-2.9 2.9 2.9 1.4-1.4-2.9-2.9 2.9-2.9z"/></svg>';
  const nameOf = f => f === App.me ? (f.name || t('you')) : f.kind === 'human' && f.name ? f.name : t('c' + f.ch);
  const show = id => { for (const s of ['menu', 'lobby', 'results']) $('#' + s).hidden = s !== id; };
  function sound() {
    const on = sfx.on; $('#bSound').innerHTML = on ? SND_ON : SND_OFF; $('#bSound').setAttribute('aria-label', t(on ? 'sound_on' : 'sound_off'));
    $('#bSound2').innerHTML = (on ? SND_ON : SND_OFF) + '<span>' + t(on ? 'sound_on' : 'sound_off') + '</span>';
  }
  function applyLang() {
    document.documentElement.lang = LANG;
    const set = (id, k, v) => { $(id).textContent = t(k, v); };
    set('#tSub', 'sub'); set('#lPick', 'pick'); set('#lName', 'name'); set('#lDiff', 'diff'); set('#bLang', 'lang'); set('#bCred', 'credits');
    $('#inName').placeholder = t('you'); $('#bInv').textContent = t(store.get('inv', false) ? 'inv1' : 'inv0');
    $$('#segDiff button').forEach(b => { b.textContent = t('d' + b.dataset.d); b.setAttribute('aria-checked', String(+b.dataset.d === S.diff)); });
    $('#how').innerHTML = [1, 2, 3, 4].map(i => '<li><b>' + t('h' + i) + '</b><span>' + t('h' + i + 't') + '</span></li>').join('');
    set('#pzTitle', 'pause'); set('#bResume', 'resume'); set('#bQuit', 'quit'); set('#bAgain', 'again'); set('#bMenu', 'menu'); set('#bShare', 'share');
    set('#crTitle', 'cr_title'); set('#crIntro', 'cr_intro'); set('#crLibs', 'cr_libs'); set('#bCredClose', 'close');
    set('#tbBash', 'bash'); set('#tbGrab', 'grab'); $('#bPause').setAttribute('aria-label', t('pause'));
    set('#lbTitle', 'lb_title'); set('#lbSub', 'lb_sub'); set('#bLiveBack', 'back'); set('#bLbCopy', 'copy'); set('#bInvite', 'invite'); set('#aHub', 'hub');
    sound(); keys(); best(); if (S.ports.length) buildChars(); challenge(); liveChanged();
  }
  /** the Live button, the invite line and the lobby follow whoever is on the link right now */
  function liveChanged() {
    const on = Net.on, n = Net.others;
    $('#bLive').hidden = !on; $('#bInvite').hidden = !on; $('#liveHint').hidden = !on; $('#aHub').hidden = !on;
    if (!on) return;
    const wt = Net.waiting; $('#tLive').textContent = wt.length ? t('live_wait', { a: wt[0].name || t('c' + wt[0].ch) }) : n ? t('live_n', { n: n + 1 }) : t('live'); $('#bLive').classList.toggle('calling', wt.length > 0); $('#liveHint').textContent = t('live_hint'); $('#aHub').href = '../?rum=' + Net.code;
    // the lobby: only the people who are actually in it, each with a ready mark
    const L = Net.lobbyState(), ul = $('#lbPeers'), nm = p => (p.name || t('c' + p.ch));
    ul.textContent = '';
    for (const p of L.inL) {
      const li = el('li', (p.me ? 'me ' : '') + (p.ready ? 'rd' : '')), im = el('img'); im.src = S.ports[p.ch] || ''; im.alt = '';
      li.appendChild(im); li.appendChild(el('span', 'nm', nm(p) + (p.host ? ' ★' : '') + (p.me ? ' · ' + t('you') : ''))); li.appendChild(el('span', 'st', t(p.hid ? 'st_hid' : p.ready ? 'st_rd' : 'st_no')));
      ul.appendChild(li);
    }
    const aw = L.away.filter(p => !p.old), olds = L.away.filter(p => p.old), awTxt = [aw.length ? t('lb_away', { a: aw.map(nm).join(', ') }) : '', olds.length ? t('lb_old', { a: olds.map(nm).join(', ') }) : ''].filter(Boolean).join(' ');
    const away = $('#lbAway'); away.hidden = !awTxt; away.textContent = awTxt;
    const go = $('#bLiveGo'), me = Net.N.ready, note = $('#lbNote');
    go.disabled = !Net.connected || L.busy; go.textContent = !Net.connected ? t('lb_conn') : t(me ? 'lb_unready' : 'lb_ready'); go.classList.toggle('is-ready', me);
    const force = $('#bLiveForce'); force.hidden = !(Net.isHost && me && L.some && !L.busy); force.textContent = t('lb_force');
    const msg = L.busy ? t('lb_busy') : L.inL.length < 2 ? t('lb_alone') : !L.hostIn && L.host ? t('lb_holder', { a: nm(L.host) }) : L.all ? t('lb_all') : t('lb_count', { r: L.rdy.length, n: L.inL.length }) + ' ' + t('lb_tip');
    note.textContent = msg; note.classList.toggle('go', L.all && !L.busy);
  }
  function keys() {
    const k = Input.last === 'pad' && Input.padOn ? 'keys_pad' : Input.last === 'touch' ? 'keys_touch' : 'keys_kb';
    if (S.keysK !== k + LANG) { S.keysK = k + LANG; $('#keys').innerHTML = t(k); }
    const pl = $('#padLine'); if (pl.hidden === Input.padOn) { pl.hidden = !Input.padOn; pl.textContent = t('pad_on'); }
  }
  function best() { const p = getProg(); $('#bestLine').textContent = p.wins || p.best ? t('best', { w: p.wins, s: p.best }) : t('best0'); }
  function challenge() {
    const b = $('#chalBox'); b.hidden = !S.chal;
    if (S.chal) b.textContent = t('chal', { a: S.chal.name, n: S.chal.score });
    $('#bPlay').textContent = t(S.chal ? 'play_chal' : 'play');
  }
  function buildChars() {
    const box = $('#chars'); box.textContent = '';
    CH.forEach((c, i) => {
      const ok = unlocked(i), b = el('button', 'char' + (ok ? '' : ' locked'));
      b.type = 'button'; b.setAttribute('role', 'radio'); b.dataset.ch = i; b.setAttribute('aria-checked', String(i === S.ch));
      if (!ok) { b.dataset.need = t('locked', { n: c.need }); b.dataset.n = c.need; b.setAttribute('aria-disabled', 'true'); }
      b.title = t('c' + i) + (ok ? '' : ' · ' + t('locked', { n: c.need })); b.setAttribute('aria-label', b.title);
      const f = el('span', 'face'), im = el('img'); im.src = S.ports[i]; im.alt = ''; f.appendChild(im); b.appendChild(f); b.appendChild(el('span', '', t('c' + i)));
      b.addEventListener('click', () => { if (unlocked(i)) { pick(i); sfx.ui(); } });
      box.appendChild(b);
    });
    pick(unlocked(S.ch) ? S.ch : 0);
  }
  function pick(ch) {
    S.ch = ch; store.set('ch', ch);
    $$('#chars .char').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.ch === ch)));
    const c = CH[ch], bar = (k, v) => '<span>' + t(k) + '</span><div class="meter"><i style="width:' + Math.round(clamp(v, 0.08, 1) * 100) + '%"></i></div>';
    $('#abil').innerHTML = '<b>' + t('c' + ch) + '<small>' + t('t' + ch) + '</small></b>' + bar('sPow', (c.power * Math.sqrt(c.mass / 2.4) - 0.6) / 0.85) + bar('sSpd', (c.speed - 7) / 3.6) + bar('sTgh', (c.tough - 0.7) / 0.85) + bar('sGrp', (c.grip - 0.7) / 1.05);
  }
  // ---------------------------------------------------------- in play
  function hudStart(G, me) {
    const fl = $('#floats'); fl.textContent = ''; S.tags = []; S.marks = []; S.floats = []; S.rankKey = ''; S.eatN = 0;
    for (const f of G.fish) {
      if (f === me) { S.tags.push(null); continue; }
      const e = el('div', 'tag'); e.innerHTML = '<em></em><b></b><i></i><small></small>'; e.style.setProperty('--pc', V.PCOLS[f.slot]); e.querySelector('b').textContent = nameOf(f); e.querySelector('em').textContent = t('mash');
      fl.appendChild(e); S.tags.push({ e, sm: e.querySelector('small'), sc: -1, vis: true });
    }
    const mt = el('div', 'tag mash'); mt.innerHTML = '<em></em>'; mt.querySelector('em').textContent = t('mash'); mt.style.display = 'none'; fl.appendChild(mt); S.mash = mt;
    for (let i = 0; i < 7; i++) { const e = el('div', 'mk'); e.innerHTML = '<b></b><small></small><i></i>'; e.style.display = 'none'; fl.appendChild(e); S.marks.push({ e, b: e.querySelector('b'), sm: e.querySelector('small'), i: e.querySelector('i'), on: false, k: '' }); }
    $('#hFeed').textContent = ''; $('#banner').textContent = ''; $('#hHint').hidden = true; $('#hCarry').textContent = '';
  }
  const loc = { sx: 0, sy: 0, d: 0, on: false, ang: 0 };
  function mark(i, cls, label, x, y, z) {
    const m = S.marks[i]; if (!m) return;
    V.locate(x, y, z, loc);
    if (!m.on) { m.e.style.display = ''; m.on = true; }
    const k = cls + label; if (m.k !== k) { m.k = k; m.e.className = 'mk ' + cls; m.b.textContent = label; }
    m.sm.textContent = Math.round(loc.d) + ' m';
    let px, py, rot = 0;
    if (loc.on) { px = loc.sx; py = loc.sy - 46 - clamp(260 / Math.max(loc.d, 4), 0, 60); }
    else {
      // pin it to the edge of the screen, pointing the way
      const w = V.w, h = V.h, cx = w / 2, cy = h / 2, dx = Math.cos(loc.ang), dy = Math.sin(loc.ang), kx = (cx - 54) / Math.abs(dx || 1e-3), ky = (cy - 70) / Math.abs(dy || 1e-3), kk = Math.min(kx, ky);
      px = cx + dx * kk; py = cy + dy * kk - 14; rot = loc.ang - Math.PI / 2;
    }
    m.e.style.transform = 'translate(' + px.toFixed(1) + 'px,' + py.toFixed(1) + 'px) translate(-50%,-50%)';
    m.i.style.transform = 'rotate(' + rot.toFixed(2) + 'rad)';
  }
  function hud(G, me, dt) {
    $('#hScore').textContent = me.score;
    const tm = Math.ceil(G.time), te = $('#hTime'); te.textContent = Math.floor(tm / 60) + ':' + String(tm % 60).padStart(2, '0'); te.classList.toggle('low', tm <= 10 && G.phase === 'play');
    const max = me.lvl >= LV.length;
    $('#hLvl').textContent = max ? t('size_max') : t('size', { n: me.lvl });
    $('#hGrow').style.width = (max ? 100 : clamp((me.food - LV[me.lvl - 1]) / (LV[me.lvl] - LV[me.lvl - 1]), 0, 1) * 100) + '%';
    const bw = $('#hBalWrap'); bw.style.opacity = me.bal < 99 || me.ko > 0 ? 1 : 0; bw.classList.toggle('low', me.bal < 35); $('#hBal').style.width = Math.max(0, me.bal) + '%';
    // ranking
    const rk = ranked(G), key = rk.map(f => f.id + ':' + f.score).join(',');
    if (key !== S.rankKey) { S.rankKey = key; $('#hRank').innerHTML = rk.map(f => '<li' + (f === me ? ' class="me"' : '') + '><img src="' + S.ports[f.ch] + '" alt=""><span class="nm"></span><span class="pts">' + f.score + '</span></li>').join(''); $$('#hRank .nm').forEach((n, i) => { n.textContent = nameOf(rk[i]); }); }
    // tags over the others
    G.fish.forEach((f, i) => {
      const tg = S.tags[i]; if (!tg) return;
      const p = f.body.position, pr = V.project(p.x, p.y + 1.1 * f.sz + 0.4, p.z), d = dist3(p, me.body.position), vis = pr.on && d < 46;
      if (vis !== tg.vis) { tg.vis = vis; tg.e.style.display = vis ? '' : 'none'; }
      if (!vis) return;
      tg.e.style.transform = 'translate(' + pr.x.toFixed(1) + 'px,' + pr.y.toFixed(1) + 'px) translate(-50%,-100%)';
      if (tg.sc !== f.score) { tg.sc = f.score; tg.sm.textContent = f.score; }
      tg.e.classList.toggle('hurt', f.bal < 99 || f.ko > 0); tg.e.classList.toggle('low', f.bal < 35); tg.e.style.setProperty('--bal', Math.max(0, f.bal) + '%');
      tg.e.classList.toggle('mash', false);
    });
    // being held: shake loose
    const held = !!me.heldBy && me.ko <= 0;
    S.mash.style.display = held ? '' : 'none';
    if (held) { const pr = V.project(me.body.position.x, me.body.position.y + 1.4 * me.sz, me.body.position.z); S.mash.style.transform = 'translate(' + pr.x.toFixed(1) + 'px,' + pr.y.toFixed(1) + 'px) translate(-50%,-100%)'; }
    // markers: treasure, thieves, the clam
    let n = 0; const B = G.reef.bank, carrying = me.grab && (me.grab.target.isFish || me.grab.target.d.worth);
    if (carrying) mark(n++, 'bank', t('m_bank'), B.x, B.y, B.z);
    for (const p of G.props) {
      if (!p.live || !p.d.worth || n >= S.marks.length) continue;
      const q = p.body.position;
      if (p.heldBy === me) continue;
      if (p.heldBy) mark(n++, 'thief', t('m_thief'), q.x, q.y + 1, q.z); else mark(n++, p.type === 'crown' ? 'crown' : 'chest', t(p.type === 'crown' ? 'm_crown' : 'm_chest'), q.x, q.y + 0.6, q.z);
    }
    for (let i = n; i < S.marks.length; i++) if (S.marks[i].on) { S.marks[i].on = false; S.marks[i].e.style.display = 'none'; }
    // one line of advice at the bottom, and what the bite button does right now
    const hint = held ? '' : me.grab ? (me.grab.target.isFish ? t('hint_fish') : me.grab.target.d.worth ? t('hint_chest') : t('hint_throw')) : '';
    const he = $('#hHint'); if (S.hint !== hint) { S.hint = hint; he.hidden = !hint; he.textContent = hint; }
    $('#hCarry').textContent = me.grab && !me.grab.target.isFish && me.grab.target.d.worth ? '+' + me.grab.target.d.worth : '';
    const gb = $('#tbGrab'), on = Input.touch.grab; if (S.gbOn !== on) { S.gbOn = on; gb.classList.toggle('on', on); gb.textContent = t(on ? 'drop' : 'grab'); }
    const bb = $('#tbBash'), th = !!me.grab; if (S.bbTh !== th) { S.bbTh = th; bb.textContent = t(th ? 'thrw' : 'bash'); }
    // floating words
    for (let i = S.floats.length - 1; i >= 0; i--) {
      const f = S.floats[i]; f.age += dt;
      if (f.age > f.life) { f.e.remove(); S.floats.splice(i, 1); continue; }
      const pr = V.project(f.x, f.y + f.age * 1.6, f.z), k = f.age / f.life;
      f.e.style.opacity = pr.on ? (k < 0.12 ? k / 0.12 : 1 - Math.max(0, (k - 0.6) / 0.4)) : 0;
      f.e.style.transform = 'translate(' + pr.x.toFixed(1) + 'px,' + pr.y.toFixed(1) + 'px) translate(-50%,-50%) scale(' + (k < 0.15 ? 0.5 + k * 4 : 1.1).toFixed(2) + ')';
    }
  }
  function floater(x, y, z, text, cls) {
    if (S.floats.length > 14) { S.floats[0].e.remove(); S.floats.shift(); }
    const e = el('div', 'fl ' + (cls || ''), text); $('#floats').appendChild(e);
    S.floats.push({ e, x, y, z, age: 0, life: 1.1 });
  }
  function banner(text, cls) { const b = $('#banner'); while (b.children.length > 1) b.firstChild.remove(); const d = el('div', cls || '', text); b.appendChild(d); setTimeout(() => d.remove(), 2700); }
  function feed(text) { const f = $('#hFeed'); while (f.children.length > 3) f.firstChild.remove(); const s = el('span', '', text); f.appendChild(s); setTimeout(() => s.remove(), 4600); }
  function count(n) { const c = $('#count'); if (n == null) { c.hidden = true; return; } c.hidden = false; c.className = n === 'wait' ? 'wait' : n === 0 ? 'go' : ''; c.innerHTML = ''; c.appendChild(el('span', '', n === 'wait' ? t('wait_players') : n === 0 ? t('go') : String(n))); }
  function flash() { const f = $('#flash'); f.style.opacity = 0.85; setTimeout(() => { f.style.opacity = 0; }, 140); }
  // ---------------------------------------------------------- after the round
  function results(G, me, info) {
    const rk = ranked(G), place = rk.indexOf(me) + 1;
    $('#resTitle').textContent = place === 1 ? t('res_win') : t('res_place', { n: ORD[LANG][place] });
    $('#resSub').textContent = t('res_sub', { n: me.score });
    const ol = $('#resRanks'); ol.textContent = '';
    rk.forEach((f, i) => {
      const li = el('li', i === 0 ? 'win' : ''); li.style.setProperty('--pc', V.PCOLS[f.slot]);
      const bits = [f.st.banked && t('r_bank', { n: f.st.banked }), f.st.eaten && t('r_eat', { n: f.st.eaten }), f.st.kos && t('r_ko', { n: f.st.kos }), f.st.chomps && t('r_chomp', { n: f.st.chomps })].filter(Boolean).join(' · ');
      li.appendChild(el('span', 'pos', String(i + 1))); const im = el('img'); im.src = S.ports[f.ch]; im.alt = ''; li.appendChild(im);
      const nm = el('span', 'nm', nameOf(f)); nm.appendChild(el('span', 'sub', bits)); li.appendChild(nm); li.appendChild(el('span', 'pips', String(f.score)));
      ol.appendChild(li);
    });
    const u = $('#resUnlock'); u.hidden = info.unlock == null;
    if (info.unlock != null) { $('#resUnlockImg').src = S.ports[info.unlock]; $('#resUnlockT').textContent = t('unlock'); $('#resUnlockN').textContent = t('c' + info.unlock) + '. ' + t('t' + info.unlock); }
    let v = place === 1 ? t('v_win', { n: info.streak }) : t('v_lose', { a: nameOf(rk[0]), n: rk[0].score });
    if (info.newBest) v = t('v_best') + ' ' + v;
    if (S.chal) v = t(me.score > S.chal.score ? 'v_beat' : 'v_miss', { a: S.chal.name, n: S.chal.score }) + ' ' + v;
    $('#resVerdict').textContent = v;
    $('#shareBox').hidden = true; S.share = { score: me.score, ch: me.ch, name: me.name };
    $('#bAgain').textContent = t(info.live ? 'to_lobby' : 'again');
    $('#hud').hidden = true; show('results'); buildChars(); best();
    setTimeout(() => { try { $('#bAgain').focus({ preventScroll: true }); } catch { /* fine */ } }, 50);
  }
  function share() {
    const s = S.share; if (!s) return;
    const code = encodeChallenge(s.ch, s.score, s.name), url = PAGE_URL ? PAGE_URL + '#' + code : '';
    const text = t('share_text', { n: s.score, c: t('c' + s.ch) }) + (url ? ' ' + url : '');
    $('#shareBox').hidden = false; const ta = $('#shareText'); ta.value = text;
    const done = ok => { $('#shareNote').textContent = t(ok ? 'copied' : 'copy_fail'); if (!ok) { ta.focus(); ta.select(); } };
    try { navigator.clipboard.writeText(text).then(() => done(true), () => done(false)); } catch { done(false); }
  }
  function credits(on) {
    const m = $('#credits'); m.hidden = !on; if (!on) return;
    const ul = $('#crList'); if (!ul.children.length) for (const c of MODELS.credits) { const li = el('li'), a = el('a', '', c.title + (c.changed ? ' *' : '')); a.href = c.url; a.target = '_blank'; a.rel = 'noopener'; li.appendChild(a); ul.appendChild(li); }
    $('#bCredClose').focus();
  }
  // ---------------------------------------------------------- controller in the menus
  function focusables() { const root = !$('#credits').hidden ? $('#credits') : !$('#pause').hidden ? $('#pause') : !$('#results').hidden ? $('#results') : !$('#lobby').hidden ? $('#lobby') : $('#menu'); return [...root.querySelectorAll('button, input')].filter(e => !e.disabled && e.offsetParent !== null && e.getAttribute('aria-disabled') !== 'true'); }
  function nav() {
    const n = Input.nav; if (!(n.up || n.dn || n.left || n.right || n.ok || n.back || n.start)) return;
    const list = focusables(); if (!list.length) return;
    let i = list.indexOf(document.activeElement);
    if (n.ok) { if (i >= 0) list[i].click(); else list[0].focus(); return; }
    if (n.start) { const b = !$('#pause').hidden ? $('#bResume') : !$('#results').hidden ? $('#bAgain') : !$('#lobby').hidden ? $('#bLiveGo') : $('#bPlay'); if (!b.disabled) b.click(); return; }
    if (n.back) { if (!$('#credits').hidden) credits(false); return; }
    const inChars = i >= 0 && list[i].classList.contains('char');
    const step = n.dn ? (inChars ? 4 : 1) : n.up ? (inChars ? -4 : -1) : n.right ? 1 : -1;
    i = i < 0 ? 0 : clamp(i + step, 0, list.length - 1);
    list[i].focus(); list[i].scrollIntoView({ block: 'nearest' }); sfx.ui();
  }
  function bind() {
    $$('#segDiff button').forEach(b => b.addEventListener('click', () => { S.diff = +b.dataset.d; store.set('diff', S.diff); applyLang(); sfx.ui(); }));
    const snd = () => { sfx.init(); sfx.set(!sfx.on); sound(); };
    $('#bSound').addEventListener('click', snd); $('#bSound2').addEventListener('click', snd);
    $('#bLang').addEventListener('click', () => { LANG = LANG === 'sv' ? 'en' : 'sv'; store.set('lang', LANG); applyLang(); });
    $('#bInv').addEventListener('click', () => { store.set('inv', !store.get('inv', false)); applyLang(); });
    $('#bCred').addEventListener('click', () => credits(true)); $('#bCredClose').addEventListener('click', () => credits(false));
    $('#bShare').addEventListener('click', share);
    $('#inName').value = store.get('name', ''); $('#inName').addEventListener('change', e => store.set('name', e.target.value.trim().slice(0, 12)));
  }
  return { S, applyLang, buildChars, pick, hudStart, hud, floater, banner, feed, count, flash, results, credits, nav, bind, show, keys, challenge, nameOf, liveChanged };
})();
