
// ============================================================ challenge codes
// A whole leaderboard travels inside the link: u-<seed>-<fish><name>-<score>-...-<check>. Letters, digits and hyphens only.
const slug = n => String(n || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]/g, '').slice(0, 8);
function chk(body) {
  let h = 0x811C9DC5; const s = body + '|stim3';
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return ((h >>> 0) % 1296).toString(36).padStart(2, '0');
}
function encodeChallenge(seed, board) {
  let body = (seed >>> 0).toString(36).padStart(4, '0').slice(-4);
  for (const e of board) {
    const part = '-' + (e.c | 0) + slug(e.n) + '-' + Math.max(0, Math.round(e.s)).toString(36);
    if (2 + body.length + part.length + 3 > 64) break;
    body += part;
  }
  return 'u-' + body + '-' + chk(body);
}
function decodeChallenge(text) {
  const m = String(text || '').toLowerCase().match(/u-[a-z0-9]{4}(?:-[a-z0-9]+)+/g);
  if (!m) return null;
  for (const code of m) {
    const parts = code.split('-');
    if (parts.length < 5 || parts.length % 2 === 0) continue;
    const c = parts.pop(), body = parts.slice(1).join('-');
    if (chk(body) !== c) continue;
    const seed = parseInt(parts[1], 36), board = [];
    let ok = Number.isFinite(seed);
    for (let i = 2; i < parts.length && ok; i += 2) {
      const ch = parseInt(parts[i][0], 10), s = parseInt(parts[i + 1], 36);
      if (!(ch >= 0 && ch < 4) || !Number.isFinite(s)) ok = false;
      else board.push({ c: ch, n: parts[i].slice(1).toUpperCase(), s });
    }
    if (ok && board.length) return { seed, board };
  }
  return null;
}
const entryName = e => e.n || t('c' + e.c).toUpperCase();

// ============================================================ everything that is not water: menus, HUD, controls
const UI = (() => {
  const D = {};
  const ICON = {
    snd1: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16 8.5a5 5 0 010 7M18.5 6a8.5 8.5 0 010 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    snd0: '<svg viewBox="0 0 24 24" fill="currentColor"><path d="M4 9v6h4l5 4V5L8 9H4z"/><path d="M16.5 9.5l5 5M21.5 9.5l-5 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    eye: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M2 12s3.6-6.5 10-6.5S22 12 22 12s-3.6 6.5-10 6.5S2 12 2 12z"/><circle cx="12" cy="12" r="3"/></svg>',
    ab: [
      '<svg viewBox="0 0 32 32" fill="currentColor"><path d="M3 13c4-7 22-7 26 0l-3 2-3-3-3 4-4-4-4 4-3-4-3 3z"/><path d="M4 19c4 7 20 7 24 0l-3-2-3 3-3-4-3 4-3-4-3 4-3-3z"/></svg>',
      '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linejoin="round"><path d="M3 23c0-9 6-15 13-15s13 6 13 15z"/><path d="M11 23l-3-7 5-7M21 23l3-7-5-7M8 16h16"/></svg>',
      '<svg viewBox="0 0 32 32" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round"><path d="M16 16a3 3 0 113 3 6 6 0 01-9-5 9 9 0 0114-6 12 12 0 014 12"/></svg>',
      '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="13" fill="currentColor"/><path d="M16 8l2.2 5.4 5.8.4-4.5 3.7 1.5 5.6-5-3.1-5 3.1 1.5-5.6L8 13.8l5.8-.4z" fill="#f6ecd0"/></svg>',
    ],
  };
  // one answer for every way of steering: sx turns, sy climbs or dives, thr is effort, lx/ly swing the camera, selfie turns it round
  const inp = { last: coarse ? 'touch' : 'mouse', mx: 0, my: 0, has: false, k: { l: 0, r: 0, u: 0, d: 0, slow: 0, look: 0 }, joy: null, lookBtn: false,
    padOn: false, padKind: 'xbox', pad: { sx: 0, sy: 0, lx: 0, ly: 0, slow: false, look: false }, out: { sx: 0, sy: 0, thr: 1, lx: 0, ly: 0, selfie: false } };
  const padWas = [];
  let padIdx = -1, navAt = 0;
  let fxg = null, fxW = 0, fxH = 0, fxR = 1, shown = 0, hudT = 0, rankSig = '', flashT = 0;
  const floats = [], tags = new Map();
  let fNext = 0;

  const face = ch => { const i = el('img'); i.src = 'f' + ch + '.webp'; i.alt = ''; return i; };
  const playing = () => G.state === 'play' || G.state === 'count';

  function applyLang() {
    document.documentElement.lang = lang;
    D.heroImg.alt = t('alt_hero');
    D.pickLabel.textContent = t('pick'); D.nameLabel.textContent = t('name');
    $$('.char').forEach(b => { b.lastElementChild.textContent = t('c' + b.dataset.ch); });
    D.liveLabel.textContent = t('live'); D.liveHint.textContent = t('live_hint');
    D.codeSum.textContent = t('code_sum'); D.inCode.placeholder = t('code_ph'); D.inCode.setAttribute('aria-label', t('code_ph')); D.bCode.textContent = t('code_go'); D.codeErr.textContent = t('code_bad');
    D.how1.textContent = t('how1'); D.how2.textContent = t('how2'); D.how3.textContent = t('how3');
    D.bLang.textContent = t('lang'); D.bChalClear.textContent = t('chal_clear');
    D.lobTitle.textContent = t('lob_title'); D.lobSub.textContent = t('lob_sub'); D.lobEmpty.textContent = t('lob_empty'); D.bLobForce.textContent = t('lob_force'); D.bLobBack.textContent = t('lob_back');
    D.bMenu.textContent = t('menu'); D.bShare.textContent = t('share'); D.bAgain.textContent = t('again');
    D.quitTitle.textContent = t('quit_q'); D.bQuitNo.textContent = t('quit_no'); D.bQuitYes.textContent = t('quit_yes');
    D.inName.placeholder = t('c' + G.ch).toUpperCase();
    D.bQuit.setAttribute('aria-label', t('quit_yes')); D.bLook.setAttribute('aria-label', t('look'));
    D.bInv.textContent = t(G.inv ? 'inv1' : 'inv0');
    sound(); pick(); pad(); menu(); liveChanged();
    if (G.state === 'results') results();
    rankSig = '';
  }
  function sound() {
    const on = sfx.on;
    D.bSound.innerHTML = on ? ICON.snd1 : ICON.snd0; D.bSound.setAttribute('aria-label', t(on ? 'sound_on' : 'sound_off'));
    D.bSound2.innerHTML = (on ? ICON.snd1 : ICON.snd0) + '<span></span>'; D.bSound2.lastElementChild.textContent = t(on ? 'sound_on' : 'sound_off');
  }
  function pick() {
    $$('.char').forEach(b => b.setAttribute('aria-checked', String(+b.dataset.ch === G.ch)));
    D.abil.textContent = '';
    D.abil.append(el('b', '', t('a' + G.ch)), document.createTextNode(t('d' + G.ch)));
    D.inName.placeholder = t('c' + G.ch).toUpperCase();
    D.abIcon.innerHTML = ICON.ab[G.ch]; D.abName.textContent = t('a' + G.ch);
    if (G.state === 'menu') stageBox();
  }
  /** what the page says about controllers and keys, depending on what is plugged in */
  function pad() {
    const on = inp.padOn;
    D.padLine.hidden = !on; D.padLine.textContent = t('pad_on') + '. ' + t('how4_pad');
    D.how4.textContent = on ? t('how4_pad') : t(coarse ? 'how4_touch' : 'how4_mouse');
    D.keyHint.textContent = on ? (inp.padKind === 'ps' ? '✕' : 'A') : t('key_hint');
    D.keyHint.classList.toggle('padkey', on);
  }
  function boardRows(ol, board) {
    ol.textContent = '';
    board.forEach((e, i) => {
      const li = el('li', e.me ? 'me' : '');
      const im = face(e.c); im.className = 'mini';
      li.append(el('span', 'pos', String(i + 1)), im, el('span', 'nm', entryName(e)), el('span', 'pts', fmt(e.s)));
      ol.append(li);
    });
  }
  function menu() {
    const c = G.challenge, rival = c && c.board.find(e => !e.me);
    D.chalBox.hidden = !rival; D.menu.classList.toggle('has-chal', !!rival);
    if (rival) { D.chalTitle.textContent = t('chal_from', { n: entryName(c.board[0]), s: fmt(c.board[0].s) }); boardRows(D.chalBoard, c.board); }
    D.bPlay.textContent = t(rival ? 'play_chal' : 'play');
    D.bPlay.disabled = !R.ready;
    D.bestLine.textContent = G.best > 0 ? t('best', { n: fmt(G.best) }) : '';
    if ((!R.ok && window.__fpTried) || window.__fpFail) { D.liveHint.hidden = false; D.liveHint.textContent = lang === 'sv' ? '3D-grafiken kunde inte startas i den här webbläsaren.' : '3D graphics could not start in this browser.'; }
  }
  function liveChanged() {
    const on = Live.on, n = Live.others;
    D.bLive.hidden = !on || !R.ready;
    const wt = on ? Live.lobby().inL : [];
    D.liveN.textContent = wt.length && G.state === 'menu' ? t('live_wait', { a: displayName(wt[0]) }) : on && n ? t('live_n', { n: n + 1 }) : '';
    if (R.ok && !window.__fpFail) { D.liveHint.hidden = Live.state !== 'off'; D.liveHint.textContent = t('live_hint'); }
    if (G.state === 'lobby') lobby();
    if (G.state === 'results' && G.mode === 'live') liveScores();
  }
  function lobby() {
    D.lobPeers.textContent = '';
    const row = (ch, name, st, cls) => {
      const li = el('li', cls);
      li.append(face(ch), el('span', 'nm', name), el('span', 'st', st));
      D.lobPeers.append(li);
    };
    // only the people who are in the lobby, each with a ready mark; the rest of the link gets one line
    const L = Live.lobby(), b = Live.bestRound(), late = b && Date.now() > b.t0 + (ROUND - 12) * 1000;
    row(G.ch, (G.name || t('c' + G.ch)).toUpperCase() + ' · ' + t('you'), t(G.ready ? 'st_rd' : 'st_no'), 'me' + (G.ready ? ' rd' : ''));
    for (const r of L.inL) row(r.ch, displayName(r), t(r.hid ? 'st_hid' : r.rd ? 'st_rd' : 'st_no'), r.rd ? 'rd' : '');
    D.lobEmpty.hidden = L.inL.length + L.away.length + L.playing.length + L.old.length > 0;
    const names = a => a.map(displayName).join(', '), aw = [L.playing.length ? t('lob_playing', { a: names(L.playing) }) : '', L.away.length ? t('lob_away', { a: names(L.away) }) : '', L.old.length ? t('lob_old', { a: names(L.old) }) : ''].filter(Boolean).join(' ');
    D.lobAway.hidden = !aw; D.lobAway.textContent = aw;
    const msg = late ? t('lob_soon') : b ? t('lob_busy') : L.n < 2 ? '' : L.all ? t('lob_all') : t('lob_count', { r: L.nr, n: L.n });
    D.lobStatus.hidden = !msg; D.lobStatus.textContent = msg;
    D.bLobStart.textContent = t(G.ready ? 'lob_unready' : b && !late ? 'lob_jump' : 'lob_ready'); D.bLobStart.classList.toggle('is-ready', G.ready); D.bLobStart.disabled = !!late;
    D.bLobForce.hidden = !(G.ready && L.some && !b);
  }

  // ---------------------------------------------------------- results
  function results() {
    const F = G.final;
    if (!F) return;
    const list = F.list, place = list.findIndex(e => e.me) + 1;
    D.resTitle.textContent = place === 1 && list.length > 1 ? t('res_win') : t('res_title');
    D.resSub.textContent = (F.mode === 'live' ? t('res_sub_live') : t('res_sub_solo')) + ' · ' + t('res_place', { n: place, m: list.length });
    D.resPodium.textContent = '';
    list.slice(0, 3).forEach((e, i) => {
      const p = el('div', 'p p' + (i + 1) + (e.me ? ' me' : ''));
      p.append(face(e.ch), el('span', 'nm', e.name), el('span', 'pts', fmt(e.score)), el('div', 'step', String(i + 1)));
      D.resPodium.append(p);
    });
    D.resAlso.textContent = ''; D.resAlso.hidden = list.length <= 3;
    list.slice(3).forEach((e, i) => { const li = el('li', e.me ? 'me' : ''); li.append(el('span', '', (i + 4) + '. ' + e.name), el('span', '', fmt(e.score))); D.resAlso.append(li); });
    D.resStats.textContent = '';
    for (const [k, v] of [['st_fish', F.stats.fish], ['st_combo', '×' + multOf(F.stats.best)], ['st_ate', F.stats.ate], ['st_died', F.stats.died]]) {
      const d = el('div'); d.append(el('dt', '', t(k)), el('dd', '', String(v))); D.resStats.append(d);
    }
    const c = G.challenge, showBoard = F.mode === 'solo' && c && c.board.some(e => !e.me);
    D.resChal.hidden = !showBoard;
    if (showBoard) { D.resChalTitle.textContent = t('board'); boardRows(D.resBoard, c.board); }
    const v = [];
    if (F.rival) v.push(F.score > F.rival.s ? t('beat', { n: entryName(F.rival) }) : t('not_beat', { n: entryName(F.rival), s: fmt(F.rival.s) }));
    if (F.newBest) v.push(t('new_best'));
    D.resVerdict.hidden = !v.length; D.resVerdict.textContent = v.join(' ');
    D.resVerdict.className = 'verdict' + (F.rival && F.score <= F.rival.s && !F.newBest ? ' low' : '');
    D.bShare.hidden = F.mode !== 'solo';
    D.bAgain.textContent = t('again');
    stageBox();
  }
  function liveScores() { if (G.final && G.mode === 'live') { Main.relist(); results(); } }
  function share() {
    const F = G.final, c = G.challenge;
    if (!F || !c) return;
    const code = encodeChallenge(c.seed, c.board);
    const text = t('share_text', { n: (G.name || t('c' + G.ch)).toUpperCase(), s: fmt(F.score).replace(/ /g, ' '), c: t('c' + G.ch) }) +
      (PAGE_URL ? '\n' + PAGE_URL + '#' + code : '') + '\n' + t('share_code', { code });
    D.shareText.value = text; D.shareBox.hidden = false;
    const manual = () => { D.shareNote.textContent = t('share_manual'); D.shareText.focus(); D.shareText.select(); };
    try {
      navigator.clipboard.writeText(text).then(() => { D.shareNote.textContent = t('share_ok'); }, manual);
    } catch { manual(); }
  }

  // ---------------------------------------------------------- in-play overlays
  function banner(text, cls) {
    const d = el('div', cls || '', text);
    D.banner.append(d);
    while (D.banner.children.length > 2) D.banner.firstElementChild.remove();
    setTimeout(() => d.remove(), 2300);
  }
  function feed(text) {
    const s = el('span', '', text);
    D.hFeed.append(s);
    while (D.hFeed.children.length > 3) D.hFeed.firstElementChild.remove();
    setTimeout(() => s.remove(), 4100);
  }
  function floater(x, y, z, text, cls) {
    let f = floats[fNext];
    if (!f) { f = floats[fNext] = { el: el('span', 'fl'), x: 0, y: 0, z: 0, t: 0 }; D.floats.append(f.el); }
    fNext = (fNext + 1) % 14;
    f.x = x; f.y = y; f.z = z; f.t = 0.9; f.el.textContent = text; f.el.className = 'fl ' + (cls || '');
  }
  function flash() { if (!reduceMotion) { flashT = 0.35; D.flash.style.opacity = '0.55'; } }
  function count(n) {
    D.count.hidden = n === null;
    if (n === null) return;
    D.count.className = n === 'go' ? 'go' : '';
    D.count.textContent = '';
    D.count.append(el('span', '', n === 'go' ? t('go') : String(n)));
  }
  /** a jolt in the hands: controller rumble where there is one */
  function rumble(strength, ms) {
    if (inp.last !== 'pad' || padIdx < 0) return;
    try {
      const gp = navigator.getGamepads()[padIdx], va = gp && gp.vibrationActuator;
      if (va && va.playEffect) va.playEffect('dual-rumble', { duration: ms, strongMagnitude: strength, weakMagnitude: strength * 0.6 }).catch(() => {});
      else if (gp && gp.hapticActuators && gp.hapticActuators[0]) gp.hapticActuators[0].pulse(strength, ms);
    } catch { /* no rumble on this one */ }
  }
  function show() {
    const s = G.state, play = playing();
    D.menu.hidden = s !== 'menu'; D.lobby.hidden = s !== 'lobby'; D.results.hidden = s !== 'results';
    D.hud.hidden = !play; D.quit.hidden = true;
    if (!play) { count(null); D.banner.textContent = ''; D.hFeed.textContent = ''; for (const f of floats) { f.t = 0; f.el.style.opacity = '0'; } for (const tg of tags.values()) tg.remove(); tags.clear(); }
    if (s === 'menu') menu();
    if (s === 'lobby') lobby();
    if (s === 'results') { D.shareBox.hidden = true; results(); }
    if (play) { rankSig = ''; shown = 0; D.hTarget.hidden = true; hud(1, true); }
    stageBox(); slots();
    if (inp.last === 'pad' && !play) setTimeout(() => { const f = focusables(); const want = s === 'menu' ? D.bPlay : s === 'results' ? D.bAgain : s === 'lobby' ? D.bLobStart : null; (want && !want.disabled ? want : f[0] || document.body).focus(); }, 30);
  }
  const rectOf = e => { const r = e.getBoundingClientRect(); return r.width > 10 && r.height > 10 ? { x: r.left, y: r.top, w: r.width, h: r.height } : null; };
  /** tell the 3D side which window on the page a fish should swim in */
  function stageBox() {
    if (G.state === 'menu') R.setStage(rectOf(D.stage), G.ch);
    else if (G.state === 'results' && G.final && G.final.list.length) R.setStage(rectOf(D.resStage), G.final.list[0].ch);
    else R.setStage(null);
  }
  function slots() {
    if (!playing()) { R.setPortrait(null); return; }
    const r = D.hPort.getBoundingClientRect();
    R.setPortrait(r.width > 8 ? { x: r.left + r.width / 2, y: r.top + r.height / 2, r: r.width / 2 - 3 } : null);
  }
  function hud(dt, force) {
    const P = G.me;
    if (flashT > 0) { flashT -= dt; if (flashT <= 0) D.flash.style.opacity = '0'; }
    for (const f of floats) {
      if (f.t <= 0) continue;
      f.t -= dt;
      const s = R.project(f.x, f.y, f.z), k = Math.max(0, f.t / 0.9);
      f.el.style.transform = 'translate(' + Math.round(s.x) + 'px,' + Math.round(s.y - (1 - k) * 56) + 'px) translate(-50%,-50%) scale(' + (0.8 + 0.4 * Math.min(1, (1 - k) * 6)) + ')';
      f.el.style.opacity = s.behind ? '0' : String(Math.min(1, k * 2.4));
    }
    if (!P || !playing()) return;
    const all = allActors();
    let lead = P;
    for (const a of all) if (a.score > lead.score) lead = a;
    for (const a of all) {
      if (a === P) continue;
      let tg = tags.get(a);
      if (!tg) { tg = el('span', 'tag'); D.floats.append(tg); tags.set(a, tg); }
      const nm = displayName(a);
      if (tg.textContent !== nm) tg.textContent = nm;
      tg.className = 'tag' + (a === lead && a.score > 0 ? ' lead' : '') + (canEatActor(a, P) ? ' bad' : canEatActor(P, a) ? ' good' : '');
      const s = a.alive ? R.project(a.x, a.y + a.r * 2.1, a.z) : null;
      if (!s || s.behind || dist3(a, P) > 1500) { tg.style.opacity = '0'; continue; }
      tg.style.opacity = '1'; tg.style.transform = 'translate(' + Math.round(s.x) + 'px,' + Math.round(s.y) + 'px) translate(-50%,-100%)';
    }
    for (const [a, tg] of tags) if (!all.includes(a)) { tg.remove(); tags.delete(a); }
    drawFx(P, all);

    hudT -= dt;
    if (hudT > 0 && !force) return;
    hudT = 0.09;
    shown += (P.score - shown) * 0.45; if (Math.abs(P.score - shown) < 2) shown = P.score;
    D.hScore.textContent = fmt(shown);
    const mult = multOf(P.chain) * (P.fx[2] > 0 ? 2 : 1) * (P.ch === 3 && P.abT > 0 ? 3 : 1);
    D.hMult.hidden = mult <= 1; D.hMult.textContent = '×' + mult;
    D.hCombo.style.width = (clamp(P.comboT / COMBO_T, 0, 1) * 100).toFixed(0) + '%';
    const lv = levelOf(P.g);
    D.hLvl.textContent = t('lvl', { n: lv });
    D.hGrow.style.width = (lv >= 6 ? 100 : clamp((P.g - LV[lv - 1][0]) / (LV[lv][0] - LV[lv - 1][0]), 0, 1) * 100).toFixed(0) + '%';
    D.hNext.textContent = lv >= 5 ? t('next_max') : t('next', { s: t('s' + (lv + 1)) });
    let fx = '';
    for (let i = 0; i < 4; i++) if (P.fx[i] > 0) fx += i + ':' + Math.ceil(P.fx[i]) + ',';
    if (D.hFx.dataset.s !== fx) {
      D.hFx.dataset.s = fx; D.hFx.textContent = '';
      for (let i = 0; i < 4; i++) if (P.fx[i] > 0) D.hFx.append(el('b', '', t('p' + i) + ' ' + Math.ceil(P.fx[i])));
    }
    const left = Math.max(0, Math.ceil(ROUND - Math.max(0, G.t)));
    D.hTime.textContent = Math.floor(left / 60) + ':' + String(left % 60).padStart(2, '0');
    D.hTime.classList.toggle('low', left <= 10 && G.state === 'play');
    const C = CH[P.ch], cd = clamp(P.abCd / C.cd, 0, 1);
    D.bAbility.style.setProperty('--cd', cd.toFixed(3));
    D.bAbility.classList.toggle('cool', cd > 0 && P.abT <= 0); D.bAbility.classList.toggle('on', P.abT > 0);
    const rows = all.slice().sort((a, b) => b.score - a.score).slice(0, 5);
    let sig = '';
    for (const a of rows) sig += a.ch + displayName(a) + Math.round(a.score) + (a === P) + '|';
    if (sig !== rankSig) {
      rankSig = sig; D.hRank.textContent = '';
      for (const a of rows) {
        const li = el('li', a === P ? 'me' : '');
        li.append(face(a.ch), el('span', 'nm', displayName(a)), el('span', 'pts', fmt(a.score)));
        D.hRank.append(li);
      }
    }
    const c = G.challenge, rival = G.mode === 'solo' && c && c.seed === G.seed ? c.board.find(e => !e.me) : null;
    D.hTarget.hidden = !rival;
    if (rival) D.hTarget.textContent = t('target', { n: entryName(rival), s: fmt(rival.s) });
  }
  function sizeFx() {
    fxR = Math.min(2, window.devicePixelRatio || 1); fxW = D.fx.clientWidth; fxH = D.fx.clientHeight;
    D.fx.width = Math.round(fxW * fxR); D.fx.height = Math.round(fxH * fxR);
  }
  function arrow(g, x, y, ang, size, color) {
    g.save(); g.translate(x, y); g.rotate(ang);
    g.beginPath(); g.moveTo(size, 0); g.lineTo(-size * 0.7, -size * 0.75); g.lineTo(-size * 0.35, 0); g.lineTo(-size * 0.7, size * 0.75); g.closePath();
    g.fillStyle = color; g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(3,19,29,.8)'; g.stroke(); g.restore();
  }
  /** where on the rim of the screen to point at something the camera cannot see */
  function rimPoint(x, y, z, w, h, pad) {
    const s = R.project(x, y, z);
    if (!s.behind && s.x > 0 && s.x < w && s.y > 0 && s.y < h) return null;
    const v = R.toView(x, y, z);
    let dx = v.x, dy = -v.y; const l = Math.hypot(dx, dy);
    if (l < 1e-3) { dx = 0; dy = 1; } else { dx /= l; dy /= l; }
    const k = Math.min((w / 2 - pad) / (Math.abs(dx) || 1e-6), (h / 2 - pad - 30) / (Math.abs(dy) || 1e-6));
    return { x: w / 2 + dx * k, y: h / 2 + 14 + dy * k, a: Math.atan2(dy, dx) };
  }
  function drawFx(P, all) {
    const g = fxg, w = fxW, h = fxH;
    g.setTransform(fxR, 0, 0, fxR, 0, 0); g.clearRect(0, 0, w, h);
    if (P.alive && !isInv(P)) {
      const pulse = 0.7 + 0.3 * Math.sin(performance.now() / 90);
      for (let i = 0; i < world.n; i++) {
        const f = world.fish[i];
        if (!f.danger || f.gone) continue;
        const d = dist3(f, P);
        if (d > 430) continue;
        const e = rimPoint(f.x, f.y, f.z, w, h, 26);
        if (e) arrow(g, e.x, e.y, e.a, 9 + f.r * 0.14, 'rgba(255,81,72,' + (pulse * (1 - d / 480)).toFixed(2) + ')');
      }
      for (let i = 0; i < world.no; i++) {
        const o = world.orcas[i], e = rimPoint(o.x, o.y, o.z, w, h, 32);
        if (e) arrow(g, e.x, e.y, e.a, 22, 'rgba(255,81,72,' + pulse.toFixed(2) + ')');
      }
    }
    for (const a of all) {
      if (a === P || !a.alive) continue;
      const e = rimPoint(a.x, a.y, a.z, w, h, 24);
      if (!e) continue;
      const c = canEatActor(a, P) ? '#ff5148' : canEatActor(P, a) ? '#a8cf45' : '#f6ecd0';
      g.beginPath(); g.arc(e.x, e.y, 9, 0, TAU); g.fillStyle = CH[a.ch].col; g.fill(); g.lineWidth = 3; g.strokeStyle = c; g.stroke();
    }
    // sonar: the sea around you, the way you are heading at the top
    const rr = Math.min(50, w * 0.13), cx = w / 2, cy = h - rr - 14, range = 900, k = rr / range, sn = Math.sin(P.yaw), cs = Math.cos(P.yaw);
    const put = (x, z) => { const dx = x - P.x, dz = z - P.z; return [cx + (dz * sn - dx * cs) * k, cy - (dx * sn + dz * cs) * k]; };
    g.save();
    g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.fillStyle = 'rgba(3,19,29,.5)'; g.fill(); g.clip();
    const c0 = put(0, 0);
    g.beginPath(); g.arc(c0[0], c0[1], RAD * k, 0, TAU); g.strokeStyle = 'rgba(168,207,69,.6)'; g.lineWidth = 2; g.stroke();
    for (let i = 0; i < world.np; i++) { const p = world.pups[i]; if (p.gone) continue; const q = put(p.x, p.z); g.fillStyle = 'rgba(127,227,223,.9)'; g.fillRect(q[0] - 1.5, q[1] - 1.5, 3, 3); }
    for (let i = 0; i < world.no; i++) { const o = world.orcas[i], q = put(o.x, o.z); g.fillStyle = '#ff5148'; g.fillRect(q[0] - 4, q[1] - 4, 8, 8); }
    for (const a of all) {
      if (a === P || !a.alive) continue;
      const q = put(a.x, a.z);
      g.beginPath(); g.arc(q[0], q[1], 3.4, 0, TAU); g.fillStyle = CH[a.ch].col; g.fill();
      g.lineWidth = 1.5; g.strokeStyle = canEatActor(a, P) ? '#ff5148' : canEatActor(P, a) ? '#a8cf45' : 'rgba(3,19,29,.8)'; g.stroke();
      if (Math.abs(a.y - P.y) > 110) { g.fillStyle = '#f6ecd0'; g.fillRect(q[0] - 0.75, a.y > P.y ? q[1] - 9 : q[1] + 4, 1.5, 5); }
    }
    g.restore();
    g.beginPath(); g.arc(cx, cy, rr, 0, TAU); g.strokeStyle = 'rgba(246,236,208,.35)'; g.lineWidth = 1.5; g.stroke();
    g.beginPath(); g.moveTo(cx, cy - 6); g.lineTo(cx - 4.5, cy + 4.5); g.lineTo(cx + 4.5, cy + 4.5); g.closePath(); g.fillStyle = '#f6ecd0'; g.fill(); g.strokeStyle = '#ff9a2a'; g.stroke();
    // depth: a slim gauge beside it, surface at the top
    const gx = cx + rr + 9, gh = rr * 1.5, gy = cy - gh / 2;
    g.fillStyle = 'rgba(3,19,29,.5)'; g.fillRect(gx, gy, 5, gh);
    g.fillStyle = '#f6ecd0'; g.fillRect(gx - 2, gy + (1 - clamp(P.y / SEA, 0, 1)) * gh - 1.5, 9, 3);
    if (inp.joy) {
      const j = inp.joy, dx = j.x - j.ox, dy = j.y - j.oy, d = Math.hypot(dx, dy) || 1, kk = Math.min(1, 52 / d);
      g.beginPath(); g.arc(j.ox, j.oy, 52, 0, TAU); g.fillStyle = 'rgba(246,236,208,.12)'; g.fill(); g.lineWidth = 2; g.strokeStyle = 'rgba(246,236,208,.35)'; g.stroke();
      g.beginPath(); g.arc(j.ox + dx * kk, j.oy + dy * kk, 22, 0, TAU); g.fillStyle = 'rgba(246,236,208,.55)'; g.fill();
    }
  }
  function clearFx() { if (fxg) { fxg.setTransform(1, 0, 0, 1, 0, 0); fxg.clearRect(0, 0, D.fx.width, D.fx.height); } }

  // ---------------------------------------------------------- controls: thumb, mouse, keys, controller
  function focusables() {
    const root = !D.quit.hidden ? D.quit : G.state === 'menu' ? D.menu : G.state === 'lobby' ? D.lobby : G.state === 'results' ? D.results : null;
    return root ? $$('button, input, summary', root).filter(e => !e.disabled && e.offsetParent !== null) : [];
  }
  function navStep(dir) {
    const list = focusables();
    if (!list.length) return;
    let i = list.indexOf(document.activeElement);
    i = i < 0 ? (dir > 0 ? 0 : list.length - 1) : (i + dir + list.length) % list.length;
    list[i].focus();
    try { list[i].scrollIntoView({ block: 'nearest' }); } catch { /* old browsers */ }
  }
  /** read the controller once a frame: sticks for steering, and buttons on their way down */
  function pollPad() {
    let gp = null;
    try { const list = navigator.getGamepads ? navigator.getGamepads() : []; for (const g of list) if (g && g.connected && g.axes.length >= 2 && g.buttons.length >= 4) { gp = g; break; } } catch { gp = null; }
    if (!!gp !== inp.padOn) { inp.padOn = !!gp; padIdx = gp ? gp.index : -1; if (gp) inp.padKind = /dualsense|dualshock|playstation|sony|054c/i.test(gp.id) ? 'ps' : 'xbox'; else if (inp.last === 'pad') inp.last = coarse ? 'touch' : 'mouse'; pad(); }
    if (!gp) return;
    const dz = v => { const a = Math.abs(v); return a < 0.16 ? 0 : Math.sign(v) * (a - 0.16) / 0.84; };
    const ax = dz(gp.axes[0] || 0), ay = dz(gp.axes[1] || 0), rx = dz(gp.axes[2] || 0), ry = dz(gp.axes[3] || 0);
    const down = i => !!(gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5));
    const hit = [];
    let any = !!(ax || ay || rx || ry);
    for (let i = 0; i < Math.min(17, gp.buttons.length); i++) { const d = down(i); hit[i] = d && !padWas[i]; padWas[i] = d; if (d) any = true; }
    if (any && inp.last !== 'pad') { inp.last = 'pad'; pad(); }
    const p = inp.pad;
    p.sx = ax; p.sy = -ay; p.lx = rx; p.ly = -ry; p.slow = down(6) || down(1); p.look = down(3) || down(11);
    if (playing() && D.quit.hidden) {
      if ((hit[0] || hit[2] || hit[7] || hit[5]) && G.me) { sfx.init(); useAbility(G.me); }
      if (hit[9]) Main.askQuit();
      return;
    }
    // menus: d-pad or stick moves the focus, A presses, B goes back, Start plays
    const now = performance.now(), dir = (hit[13] || hit[15]) ? 1 : (hit[12] || hit[14]) ? -1 : now > navAt && (ay > 0.6 || ax > 0.6) ? 1 : now > navAt && (ay < -0.6 || ax < -0.6) ? -1 : 0;
    if (dir) { navAt = now + 230; navStep(dir); }
    if (hit[0]) { sfx.init(); const a = document.activeElement; if (a && a !== document.body && a.click && focusables().includes(a)) a.click(); else navStep(1); }
    if (hit[1]) { if (!D.quit.hidden) Main.resume(); else if (G.state === 'lobby' || G.state === 'results') Main.toMenu(); }
    if (hit[9]) { sfx.init(); if (!D.quit.hidden) Main.resume(); else if (G.state === 'menu') Main.startSolo(); else if (G.state === 'results') Main.again(); else if (G.state === 'lobby') Main.setReady(!G.ready); }
  }
  function readInput() {
    const o = inp.out, k = inp.k, kx = k.r - k.l, ky = k.u - k.d;
    o.sx = o.sy = o.lx = o.ly = 0; o.thr = 1; o.selfie = !!k.look || inp.lookBtn;
    if (inp.last === 'pad' && inp.padOn) {
      const p = inp.pad;
      o.sx = p.sx; o.sy = p.sy; o.lx = p.lx; o.ly = p.ly; o.thr = p.slow ? 0.4 : 1; o.selfie = o.selfie || p.look;
    } else if (kx || ky || inp.last === 'keys') {
      o.sx = kx; o.sy = ky; o.thr = k.slow ? 0.4 : 1;
    } else if (inp.last === 'touch') {
      const j = inp.joy;
      if (j) { const dx = j.x - j.ox, dy = j.y - j.oy; o.sx = clamp(dx / 50, -1, 1); o.sy = clamp(-dy / 50, -1, 1); }
    } else if (inp.has) {
      const m = Math.min(fxW, fxH), dzn = v => { const a = Math.abs(v); return a < 0.07 ? 0 : Math.sign(v) * Math.min(1, (a - 0.07) / 0.93); };
      o.sx = dzn((inp.mx - fxW / 2) / (m * 0.4)); o.sy = dzn((fxH / 2 - inp.my) / (m * 0.36));
    }
    if (G.inv) o.sy = -o.sy;
    return o;
  }
  function bindInput() {
    const sea = D.sea;
    sea.addEventListener('pointerdown', e => {
      sfx.init();
      if (!playing()) return;
      e.preventDefault();
      if (e.pointerType === 'mouse') { inp.last = 'mouse'; inp.mx = e.clientX; inp.my = e.clientY; inp.has = true; if (e.button === 0 && G.me) useAbility(G.me); return; }
      inp.last = 'touch';
      if (!inp.joy) { inp.joy = { id: e.pointerId, ox: e.clientX, oy: e.clientY, x: e.clientX, y: e.clientY }; try { sea.setPointerCapture(e.pointerId); } catch { /* fine */ } }
      else if (G.me) useAbility(G.me);
    });
    sea.addEventListener('pointermove', e => {
      if (e.pointerType === 'mouse') { if (Math.abs(e.clientX - inp.mx) + Math.abs(e.clientY - inp.my) > 2) { inp.last = 'mouse'; inp.has = true; } inp.mx = e.clientX; inp.my = e.clientY; return; }
      const j = inp.joy;
      if (j && j.id === e.pointerId) {
        j.x = e.clientX; j.y = e.clientY;
        const dx = j.x - j.ox, dy = j.y - j.oy, d = Math.hypot(dx, dy);
        if (d > 78) { j.ox += dx / d * (d - 78); j.oy += dy / d * (d - 78); }   // the stick follows a thumb that drifts
      }
    });
    const up = e => { if (inp.joy && inp.joy.id === e.pointerId) inp.joy = null; };
    sea.addEventListener('pointerup', up); sea.addEventListener('pointercancel', up);
    sea.addEventListener('contextmenu', e => e.preventDefault());
    const KEY = { ArrowLeft: 'l', a: 'l', A: 'l', ArrowRight: 'r', d: 'r', D: 'r', ArrowUp: 'u', w: 'u', W: 'u', ArrowDown: 'd', s: 'd', S: 'd', Shift: 'slow', c: 'look', C: 'look' };
    addEventListener('keydown', e => {
      const tag = e.target && e.target.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (KEY[e.key]) { inp.k[KEY[e.key]] = 1; if (playing()) { if (KEY[e.key].length === 1) inp.last = 'keys'; e.preventDefault(); } }
      else if (e.key === ' ' && playing()) { e.preventDefault(); if (G.me && !e.repeat) useAbility(G.me); }
      else if (e.key === 'Escape' && playing()) Main.askQuit();
      else if (e.key === 'm' || e.key === 'M') { sfx.init(); sfx.set(!sfx.on); sound(); }
    });
    addEventListener('keyup', e => { if (KEY[e.key]) inp.k[KEY[e.key]] = 0; });
    addEventListener('blur', () => { for (const k in inp.k) inp.k[k] = 0; inp.joy = null; inp.lookBtn = false; });
    addEventListener('gamepadconnected', () => pollPad());
    addEventListener('gamepaddisconnected', () => pollPad());
    D.bAbility.addEventListener('pointerdown', e => { e.preventDefault(); sfx.init(); if (G.me) useAbility(G.me); });
    D.bLook.addEventListener('pointerdown', e => { e.preventDefault(); inp.lookBtn = true; try { D.bLook.setPointerCapture(e.pointerId); } catch { /* fine */ } });
    const lookUp = () => { inp.lookBtn = false; };
    D.bLook.addEventListener('pointerup', lookUp); D.bLook.addEventListener('pointercancel', lookUp);
  }

  function init() {
    $$('[id]').forEach(e => { D[e.id] = e; });
    fxg = D.fx.getContext('2d'); sizeFx();
    D.inName.value = G.name; D.bLook.innerHTML = ICON.eye;
    $$('.char').forEach(b => b.addEventListener('click', () => { G.ch = +b.dataset.ch; store.set('ch', G.ch); sfx.init(); sfx.ui(); pick(); Live.push(true); }));
    D.inName.addEventListener('input', () => {
      const v = D.inName.value.replace(/[^\p{L}\p{N} _.\-]/gu, '').slice(0, 10);
      if (v !== D.inName.value) D.inName.value = v;
      G.name = v.trim(); store.set('name', G.name); Live.push(true);
    });
    D.inName.addEventListener('keydown', e => { if (e.key === 'Enter') D.inName.blur(); });
    D.bPlay.addEventListener('click', () => Main.startSolo());
    D.bLive.addEventListener('click', () => Main.enterLobby());
    D.fCode.addEventListener('submit', e => {
      e.preventDefault();
      const c = decodeChallenge(D.inCode.value);
      D.codeErr.hidden = !!c;
      if (c) { G.challenge = c; D.inCode.value = ''; D.codeBox.open = false; sfx.init(); sfx.power(); menu(); stageBox(); try { D.chalBox.scrollIntoView({ block: 'center', behavior: reduceMotion ? 'auto' : 'smooth' }); } catch { /* fine */ } }
    });
    D.bChalClear.addEventListener('click', () => { G.challenge = null; Main.setHash(''); menu(); stageBox(); });
    D.bLang.addEventListener('click', () => { lang = lang === 'sv' ? 'en' : 'sv'; store.set('lang', lang); applyLang(); });
    D.bInv.addEventListener('click', () => { G.inv = !G.inv; store.set('inv', G.inv); D.bInv.textContent = t(G.inv ? 'inv1' : 'inv0'); });
    const snd = () => { sfx.init(); sfx.set(!sfx.on); sound(); };
    D.bSound.addEventListener('click', snd); D.bSound2.addEventListener('click', snd);
    D.bQuit.addEventListener('click', () => Main.askQuit());
    D.bQuitNo.addEventListener('click', () => Main.resume());
    D.bQuitYes.addEventListener('click', () => Main.toMenu());
    D.bLobStart.addEventListener('click', () => { sfx.init(); sfx.ui(); Main.setReady(!G.ready); });
    D.bLobForce.addEventListener('click', () => Main.startLive(true));
    D.bLobBack.addEventListener('click', () => Main.toMenu());
    D.bAgain.addEventListener('click', () => Main.again());
    D.bMenu.addEventListener('click', () => Main.toMenu());
    D.bShare.addEventListener('click', share);
    D.menu.addEventListener('scroll', stageBox, { passive: true });
    D.results.addEventListener('scroll', stageBox, { passive: true });
    bindInput();
    applyLang();
  }
  return {
    init, applyLang, show, hud, banner, feed, floater, flash, count, rumble, liveChanged, liveScores, results, menu, readInput, pollPad, stageBox, clearFx,
    resize() { sizeFx(); stageBox(); slots(); },
    quit(open) { D.quit.hidden = !open; if (open && inp.last === 'pad') setTimeout(() => D.bQuitNo.focus(), 30); },
  };
})();
