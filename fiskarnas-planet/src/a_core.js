(() => {
'use strict';

/* The share link for challenge messages. Filled in after the first publish. */
const PAGE_URL = 'https://claude.ai/artifact/5k5KQSw1Beqf2ujxpu8BMb';

// ============================================================ utils
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rnd = (a = 1, b) => (b === undefined ? Math.random() * a : a + Math.random() * (b - a));
const fmt = n => String(Math.max(0, Math.round(n))).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function hash2(a, b) {
  let h = Math.imul((a | 0) ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul((b | 0) + 0x7F4A7C15, 0xC2B2AE35);
  h ^= h >>> 15; h = Math.imul(h, 0x2C1B3C6D); h ^= h >>> 12; h = Math.imul(h, 0x297A2D39); h ^= h >>> 15;
  return h >>> 0;
}
const store = {
  get(k, d) { try { const v = localStorage.getItem('fp_' + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('fp_' + k, JSON.stringify(v)); } catch { /* private mode: play on without it */ } },
};
const reduceMotion = (() => { try { return matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; } })();
const coarse = (() => { try { return matchMedia('(pointer: coarse)').matches; } catch { return false; } })();

// ============================================================ words
const STR = {
  sv: {
    alt_hero: 'Affischen Fiskarnas Planet: en haj, en sköldpadda med glasögon, en torsk och en guldfisk, alla med människoansikten',
    pick: 'Välj din fisk', name: 'Ditt namn', play: 'Spela', play_chal: 'Anta utmaningen', live: 'Live', live_n: '{n} här',
    live_hint: 'Live mot kompisar dyker upp här när ni är inloggade på Claude och inbjudna till sidan.',
    code_sum: 'Har du fått en kod?', code_ph: 'Klistra in koden', code_go: 'Kör', code_bad: 'Koden stämmer inte. Kopiera hela koden och försök igen.',
    how1: 'Ät allt som är mindre än du.', how2: 'Fly från allt med röd kant.', how3: 'Flest poäng efter 90 sekunder vinner.',
    how4_touch: 'Styr med tummen, fisken simmar av sig själv. Runda knappen är din specialare.',
    how4_mouse: 'Styr med musen eller WASD. Klick eller mellanslag är din specialare, C visar ditt ansikte.',
    how4_pad: 'Handkontroll: vänster spak styr, höger spak tittar runt, A eller kryss är din specialare.',
    pad_on: 'Handkontroll ansluten', look: 'Visa min fisk', inv0: 'Upp/ner: vanlig', inv1: 'Upp/ner: omvänd',
    best: 'Personbästa {n}', sound_on: 'Ljud på', sound_off: 'Ljud av', lang: 'English',
    c0: 'Hajen', c1: 'Sköldpaddan', c2: 'Torsken', c3: 'Guldfisken',
    a0: 'Hugg', a1: 'Skal', a2: 'Slurp', a3: 'Guldfeber',
    d0: 'Rusa framåt. Under rusningen äter du även dem som är lika stora som du.',
    d1: 'Kryp in i skalet. Ingen kan äta dig på 3 sekunder.',
    d2: 'Sug in alla småfiskar i närheten.',
    d3: 'Tredubbla poäng i 3 sekunder.',
    s0: 'räkor', s1: 'sardiner', s2: 'abborrar', s3: 'makrillar', s4: 'gäddor', s5: 'tonfiskar',
    lvl: 'Nivå {n}', next: 'Snart: {s}', next_max: 'Störst i havet', lvl_up: 'Nu äter du {s}!', lvl_max: 'Havets härskare!',
    orca: 'Späckhuggare!', jelly: 'Bränd av en manet!',
    ate_you: '{a} åt upp dig!', npc_ate_you: 'Uppäten!', you_ate: 'Du åt upp {b}!', feed_ate: '{a} åt upp {b}', feed_died: '{b} blev uppäten',
    p0: 'Turbo', p1: 'Magnet', p2: 'Dubbla poäng', p3: 'Bubbelsköld',
    go: 'Simma!', time_up: 'Tiden är ute!', passed: 'Du gick om {n}!', target: 'Mål: {n} {s}',
    res_title: 'Resultat', res_win: 'Du vann!', res_place: 'Plats {n} av {m}', res_sub_solo: 'Solo mot de andra tre', res_sub_live: 'Live-runda',
    st_fish: 'Fiskar', st_combo: 'Bästa kombo', st_ate: 'Uppätna rivaler', st_died: 'Gånger uppäten',
    new_best: 'Nytt personbästa!', again: 'Spela igen', menu: 'Meny', share: 'Utmana kompisar',
    share_ok: 'Kopierat. Klistra in det i chatten.', share_manual: 'Markera och kopiera texten:',
    share_text: 'Fiskarnas Planet: {n} fick {s} poäng som {c}. Slå det!', share_code: 'Kod: {code}',
    chal_from: 'Utmaning: slå {n} på {s} p', chal_clear: 'Ta bort utmaningen', board: 'Stimmets topplista',
    beat: 'Du slog {n}!', not_beat: '{n} leder fortfarande med {s} p.',
    lob_title: 'Live', lob_sub: 'Tryck Redo när du vill köra. Rundan startar när alla i lobbyn är redo.',
    lob_empty: 'Ingen annan är här just nu. Skicka länken till kompisarna och be dem öppna den.',
    lob_ready: 'Jag är redo', lob_unready: 'Redo ✓ (ångra)', lob_jump: 'Hoppa in i rundan', lob_force: 'Starta ändå', lob_back: 'Tillbaka', lob_soon: 'En runda är snart slut. Nästa börjar strax.',
    lob_away: 'Har sidan öppen men är inte i lobbyn: {a}. De måste trycka på Live.', lob_all: 'Alla är redo. Startar…', lob_count: '{r} av {n} är redo.', lob_busy: 'En runda pågår. Du kan hoppa in i den.', lob_playing: 'Spelar just nu: {a}.', lob_old: '{a} har en äldre version av sidan öppen och behöver ladda om den.',
    st_rd: 'Redo', st_no: 'Inte redo', st_hid: 'Fliken är dold', live_wait: '{a} väntar',
    lob_starting: '{n} startar rundan!', lob_off: 'Live-anslutningen bröts. Du kan fortfarande spela solo.',
    m_t: 'i menyn', m_l: 'redo', m_c: 'startar', m_p: 'spelar', m_d: 'kollar resultatet', m_s: 'spelar solo', you: 'du',
    quit_q: 'Avsluta rundan?', quit_no: 'Fortsätt', quit_yes: 'Avsluta', joined: '{n} hoppade in', key_hint: 'Mellanslag',
  },
  en: {
    alt_hero: 'The Fiskarnas Planet poster: a shark, a turtle in glasses, a cod and a goldfish, all with human faces',
    pick: 'Pick your fish', name: 'Your name', play: 'Play', play_chal: 'Take the challenge', live: 'Live', live_n: '{n} here',
    live_hint: 'Live play with friends shows up here once you are all signed in to Claude and invited to this page.',
    code_sum: 'Got a code?', code_ph: 'Paste the code', code_go: 'Go', code_bad: 'That code does not check out. Copy the whole code and try again.',
    how1: 'Eat everything smaller than you.', how2: 'Flee anything with a red rim.', how3: 'Most points after 90 seconds wins.',
    how4_touch: 'Steer with your thumb, the fish swims by itself. The round button is your special move.',
    how4_mouse: 'Steer with the mouse or WASD. Click or Space is your special move, C shows your face.',
    how4_pad: 'Controller: left stick steers, right stick looks around, A or Cross is your special move.',
    pad_on: 'Controller connected', look: 'Show my fish', inv0: 'Up/down: normal', inv1: 'Up/down: inverted',
    best: 'Personal best {n}', sound_on: 'Sound on', sound_off: 'Sound off', lang: 'Svenska',
    c0: 'The Shark', c1: 'The Turtle', c2: 'The Cod', c3: 'The Goldfish',
    a0: 'Chomp', a1: 'Shell', a2: 'Slurp', a3: 'Gold Fever',
    d0: 'Dash forward. While dashing you also eat fish your own size.',
    d1: 'Duck into your shell. Nobody can eat you for 3 seconds.',
    d2: 'Suck in every small fish nearby.',
    d3: 'Triple points for 3 seconds.',
    s0: 'shrimp', s1: 'sardines', s2: 'perch', s3: 'mackerel', s4: 'pike', s5: 'tuna',
    lvl: 'Level {n}', next: 'Next: {s}', next_max: 'Biggest in the sea', lvl_up: 'You eat {s} now!', lvl_max: 'Ruler of the sea!',
    orca: 'Killer whale!', jelly: 'Stung by a jellyfish!',
    ate_you: '{a} ate you!', npc_ate_you: 'Eaten!', you_ate: 'You ate {b}!', feed_ate: '{a} ate {b}', feed_died: '{b} got eaten',
    p0: 'Turbo', p1: 'Magnet', p2: 'Double points', p3: 'Bubble shield',
    go: 'Swim!', time_up: 'Time is up!', passed: 'You passed {n}!', target: 'Target: {n} {s}',
    res_title: 'Results', res_win: 'You won!', res_place: 'Place {n} of {m}', res_sub_solo: 'Solo against the other three', res_sub_live: 'Live round',
    st_fish: 'Fish', st_combo: 'Best combo', st_ate: 'Rivals eaten', st_died: 'Times eaten',
    new_best: 'New personal best!', again: 'Play again', menu: 'Menu', share: 'Challenge friends',
    share_ok: 'Copied. Paste it in the chat.', share_manual: 'Select and copy the text:',
    share_text: 'Fiskarnas Planet: {n} scored {s} points as {c}. Beat that!', share_code: 'Code: {code}',
    chal_from: 'Challenge: beat {n} at {s} pts', chal_clear: 'Remove the challenge', board: 'The shoal leaderboard',
    beat: 'You beat {n}!', not_beat: '{n} still leads with {s} pts.',
    lob_title: 'Live', lob_sub: 'Press Ready when you want to go. The round starts when everyone in the lobby is ready.',
    lob_empty: 'Nobody else is here right now. Send the link to your friends and ask them to open it.',
    lob_ready: 'I am ready', lob_unready: 'Ready ✓ (undo)', lob_jump: 'Jump into the round', lob_force: 'Start anyway', lob_back: 'Back', lob_soon: 'A round is about to end. The next one starts shortly.',
    lob_away: 'Has the page open but is not in the lobby: {a}. They need to press Live.', lob_all: 'Everyone is ready. Starting…', lob_count: '{r} of {n} are ready.', lob_busy: 'A round is on. You can jump into it.', lob_playing: 'Playing right now: {a}.', lob_old: '{a} has an older version of the page open and needs to reload it.',
    st_rd: 'Ready', st_no: 'Not ready', st_hid: 'Tab hidden', live_wait: '{a} is waiting',
    lob_starting: '{n} is starting the round!', lob_off: 'The live connection dropped. You can still play solo.',
    m_t: 'in the menu', m_l: 'ready', m_c: 'starting', m_p: 'playing', m_d: 'reading results', m_s: 'playing solo', you: 'you',
    quit_q: 'Quit this round?', quit_no: 'Keep playing', quit_yes: 'Quit', joined: '{n} jumped in', key_hint: 'Space',
  },
};
let lang = store.get('lang', null) || ((navigator.language || 'en').toLowerCase().startsWith('sv') ? 'sv' : 'en');
if (!STR[lang]) lang = 'en';
const t = (k, v) => {
  let s = STR[lang][k] ?? STR.en[k] ?? k;
  if (v) for (const key in v) s = s.replace('{' + key + '}', v[key]);
  return s;
};

// ============================================================ rules
const RAD = 1150, SEA = 900;            // the sea is a round basin: RAD from the middle to the kelp wall, SEA from sand to surface
const YMIN = 64, YMAX = SEA - 34;
const ROUND = 90;                      // seconds
const COMBO_T = 2.3;
const EAT_K = 1 / 1.15;                // prey must be this fraction of your radius or less
const SPAWN_DT = 0.25, LIFE_MAX = 80, MARGIN = 130, KOFF = 600;
const TURN = 2.5, PITCH = 1.05;        // how fast a fish can turn (rad/s) and how steeply it can climb or dive (rad)

// growth (food eaten) -> radius; each step unlocks the next species
const LV = [[0, 20], [90, 25.5], [300, 35], [760, 47.5], [1700, 61.5], [3600, 80]];
function radiusOf(g) {
  for (let i = 1; i < LV.length; i++) {
    if (g < LV[i][0]) { const a = LV[i - 1], b = LV[i]; return a[1] + (b[1] - a[1]) * (g - a[0]) / (b[0] - a[0]); }
  }
  return 80;
}
function levelOf(g) { let l = 1; for (let i = 1; i < LV.length; i++) if (g >= LV[i][0]) l = i + 1; return l; }
const speedOf = r => 305 - (r - 20) * 0.95;
const multOf = chain => 1 + Math.min(4, Math.floor(chain / 4));

// npc species, smallest first. chase/flee are extra speeds layered on the lane motion.
const SP = [
  { k: 'shrimp',   r: 8,  pts: 5,   v: [36, 56],   n: [6, 10], gap: 24, spread: 44, flee: 26, wag: 9 },
  { k: 'sardine',  r: 13, pts: 10,  v: [58, 84],   n: [4, 7],  gap: 40, spread: 58, flee: 62, wag: 11,
    len: 2.6, ht: 1.15, tail: .7, tf: 1.25, fork: .55, nose: .5, top: '#5a8fb6', mid: '#a9d0e2', bot: '#f0f8f9', fin: '#7fb2cc' },
  { k: 'perch',    r: 22, pts: 25,  v: [70, 96],   n: [1, 3],  gap: 78, spread: 74, flee: 54, wag: 9, chase: 70, leash: 100, vis: 150,
    len: 2.4, ht: 1.5, tail: .62, tf: 1.0, fork: .7, nose: .3, top: '#6f8f2e', mid: '#a9b455', bot: '#ece2a4', fin: '#e8662a' },
  { k: 'mackerel', r: 30, pts: 50,  v: [92, 122],  n: [1, 2],  gap: 110, spread: 60, flee: 40, wag: 12, chase: 105, leash: 150, vis: 190,
    len: 2.9, ht: 1.18, tail: .72, tf: 1.35, fork: .45, nose: .7, top: '#15808a', mid: '#69b3b2', bot: '#e8f0ef', fin: '#3f8f8d' },
  { k: 'pike',     r: 41, pts: 100, v: [78, 102],  n: [1, 1],  gap: 0, spread: 0, flee: 0, wag: 7, chase: 185, leash: 230, vis: 250,
    len: 3.5, ht: .98, tail: .6, tf: 1.25, fork: .7, nose: 1, top: '#56752f', mid: '#8a9a48', bot: '#ddd79e', fin: '#a8702a' },
  { k: 'tuna',     r: 53, pts: 200, v: [112, 138], n: [1, 1],  gap: 0, spread: 0, flee: 0, wag: 10, chase: 120, leash: 200, vis: 260,
    len: 2.9, ht: 1.45, tail: .78, tf: 1.5, fork: .3, nose: .75, top: '#15315c', mid: '#3d6a9c', bot: '#e2e9ec', fin: '#f2c531' },
];
const ORCA = { r: 105, v: 188, chase: 120, leash: 280, vis: 380, len: 3.0, ht: 1.3, tail: .62 };
const JELLY_R = 24, PUP_R = 20;
const W0 = [32, 38, 16, 8, 4, 2], W1 = [14, 22, 20, 18, 14, 12];   // species mix at the start and at the end of a round

// the four stars of the poster: colour for labels and sparks, special move length and cooldown
const CH = [
  { k: 'shark',  col: '#9db9c9', dur: .42, cd: 6 },
  { k: 'turtle', col: '#b5d266', dur: 3,   cd: 8 },
  { k: 'cod',    col: '#e0c388', dur: 1.1, cd: 8 },
  { k: 'gold',   col: '#ffab4d', dur: 3,   cd: 12 },
];

// ============================================================ sound (all synthesised, nothing to download)
const sfx = (() => {
  let ac = null, out = null, on = store.get('snd', true), nbuf = null;
  function init() {
    if (ac) { if (ac.state === 'suspended') ac.resume().catch(() => {}); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    try {
      ac = new AC();
      out = ac.createGain(); out.gain.value = on ? 0.55 : 0;
      const comp = ac.createDynamicsCompressor();
      out.connect(comp); comp.connect(ac.destination);
      nbuf = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = nbuf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      // the hush of the deep
      const src = ac.createBufferSource(); src.buffer = nbuf; src.loop = true;
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 260;
      const g = ac.createGain(); g.gain.value = 0.11;
      src.connect(lp); lp.connect(g); g.connect(out); src.start();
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
    init,
    get on() { return on; },
    set(v) { on = v; store.set('snd', v); if (out) out.gain.value = v ? 0.55 : 0; },
    hush(hidden) { if (ac) (hidden ? ac.suspend() : ac.resume()).catch(() => {}); },
    eat(chain) { const f = 380 * Math.pow(1.055, Math.min(chain, 18)); tone(f, f * 2.1, 0.085, 'sine', 0.22); hiss(0.05, 1800, 900, 0.05); },
    big() { tone(150, 60, 0.22, 'sawtooth', 0.22); hiss(0.2, 900, 200, 0.2); tone(520, 1040, 0.12, 'sine', 0.2, 0.05); },
    level() { [523, 659, 784, 1047].forEach((f, i) => tone(f, f, 0.16, 'triangle', 0.2, i * 0.07)); },
    die() { tone(330, 55, 0.5, 'sawtooth', 0.25); hiss(0.45, 1400, 120, 0.3); },
    stun() { for (let i = 0; i < 5; i++) tone(1400 + i * 90, 300, 0.06, 'square', 0.08, i * 0.05); },
    power() { [660, 880, 1320].forEach((f, i) => tone(f, f * 1.02, 0.14, 'sine', 0.2, i * 0.06)); },
    ability(ch) {
      if (ch === 0) { hiss(0.3, 500, 2600, 0.28); tone(190, 90, 0.2, 'sawtooth', 0.15); }
      else if (ch === 1) { tone(220, 330, 0.18, 'triangle', 0.25); tone(110, 110, 0.3, 'sine', 0.2); }
      else if (ch === 2) { hiss(0.9, 300, 2400, 0.25, 0, 3); tone(240, 620, 0.9, 'sine', 0.1); }
      else { [784, 988, 1175, 1568].forEach((f, i) => tone(f, f, 0.2, 'sine', 0.16, i * 0.05)); }
    },
    count() { tone(440, 440, 0.12, 'square', 0.12); },
    go() { tone(660, 990, 0.3, 'square', 0.14); tone(990, 1320, 0.3, 'sine', 0.14, 0.05); },
    warn() { for (let i = 0; i < 3; i++) tone(170, 150, 0.28, 'sawtooth', 0.2, i * 0.34); },
    tick() { tone(880, 880, 0.05, 'square', 0.07); },
    end() { [784, 659, 523, 392].forEach((f, i) => tone(f, f, 0.22, 'triangle', 0.2, i * 0.12)); },
    win() { [523, 659, 784, 1047, 1319].forEach((f, i) => tone(f, f, 0.2, 'triangle', 0.2, i * 0.09)); },
    ui() { tone(700, 900, 0.05, 'sine', 0.12); },
  };
})();
