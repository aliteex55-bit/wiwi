// Fiskarnas Planet, the web version: rooms without a server of our own.
// Everyone who opens the same link (same ?rum= code) is connected browser to browser (WebRTC, through PeerJS and
// its free meeting-point server). One browser holds the room open and passes messages along; if it leaves, the
// next one takes over. The page talks to this through the same small "room" interface it uses inside Claude:
// presence(patch) to say where you are, onPeers(fn) to hear about everyone else - plus plain messages.
(() => {
  'use strict';
  const GAME = window.FISK_GAME || 'x';
  const qs = new URLSearchParams(location.search);
  let code = (qs.get('rum') || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 12);
  if (!code) {
    const abc = 'abcdefghjkmnpqrstuvwxyz23456789'; for (let i = 0; i < 6; i++) code += abc[Math.floor(Math.random() * abc.length)];
    qs.set('rum', code);
    try { history.replaceState(null, '', location.pathname + '?' + qs.toString() + location.hash); } catch { /* the link just will not carry the code */ }
  }
  const ROOM = 'fiskplanet1-' + GAME + '-' + code, MAX = 8, QUIET = 8000;      // everyone says something at least every 2.5 s; this long without a word means gone
  const pid = 'p' + Math.random().toString(36).slice(2, 12);
  const link = () => location.origin + location.pathname + '?rum=' + code;

  let peer = null, isHost = false, hostConn = null, status = 'connecting', dead = false, tries = 0, lastSent = 0, lastHost = 0, joinTimer = 0, joined = false;
  const conns = new Map();            // host only: pid -> { conn, seen }
  const others = new Map();           // pid -> { presence, updatedAt }
  let my = {}, myAt = Date.now();
  const peerHandlers = [], msgHandlers = [], statusHandlers = [];
  let pend = { j: new Set(), l: new Set(), u: new Set() }, scheduled = false;

  const view = (id, rec, me) => ({ peer: id, by: null, isMe: !!me, sameTab: !!me, kind: 'viewer', guest: true, presence: Object.assign({}, rec.presence), updatedAt: rec.updatedAt });
  function flush() {
    scheduled = false;
    const all = [view(pid, { presence: my, updatedAt: myAt }, true)]; for (const [id, r] of others) all.push(view(id, r));
    const pick = set => [...set].filter(id => id === pid || others.has(id)).map(id => id === pid ? all[0] : view(id, others.get(id)));
    const ch = { peers: all, joined: pick(pend.j), updated: pick(new Set([...pend.u].filter(id => !pend.j.has(id)))), left: [...pend.l].map(id => ({ peer: id, isMe: false, sameTab: false, kind: 'viewer', guest: true, presence: {}, updatedAt: 0 })) };
    pend = { j: new Set(), l: new Set(), u: new Set() };
    for (const h of peerHandlers) { try { h.fn(ch); } catch (e) { console.error(e); } }
  }
  const sched = () => { if (!scheduled) { scheduled = true; setTimeout(flush, 0); } };
  const setStatus = s => { if (s === status) return; status = s; for (const h of statusHandlers) { try { h(s); } catch (e) { console.error(e); } } };
  function setOther(id, s) { const isNew = !others.has(id); others.set(id, { presence: s && typeof s === 'object' ? s : {}, updatedAt: Date.now() }); (isNew ? pend.j : pend.u).add(id); sched(); }
  function dropOther(id) { if (others.delete(id)) { pend.l.add(id); pend.j.delete(id); pend.u.delete(id); sched(); } }
  function dropAll() { for (const id of [...others.keys()]) dropOther(id); }
  const emitMsg = (from, d) => { for (const h of msgHandlers) { try { h(from, d); } catch (e) { console.error(e); } } };
  const safeSend = (conn, m) => { try { if (conn && conn.open) conn.send(m); } catch { /* it will be noticed as a lost connection */ } };
  const soft = e => !!e && (e.type === 'not-open-yet' || e.type === 'message-too-big');      // one refused message is not a lost link
  const serverTrouble = t => t === 'network' || t === 'server-error' || t === 'socket-error' || t === 'socket-closed' || t === 'disconnected';

  // ---------------------------------------------------------- holding the room open
  function tryHost() {
    if (dead) return;
    if (typeof window.Peer !== 'function') { dead = true; setStatus('off'); return; }
    let p; try { p = new window.Peer(ROOM, { debug: 0 }); } catch { dead = true; setStatus('off'); return; }
    let mine = false;
    p.on('open', () => { mine = true; peer = p; isHost = true; tries = 0; setStatus('on'); sched(); });
    p.on('connection', conn => accept(conn));
    p.on('error', err => {
      const type = err && err.type;
      if (!mine && type === 'unavailable-id') { try { p.destroy(); } catch { /* gone already */ } asGuest(); return; }
      if (mine) {
        // away too long and someone else holds the room now: join them instead of sitting in an empty copy of it
        if (type === 'unavailable-id') { try { p.destroy(); } catch { /* gone already */ } if (peer === p) { peer = null; isHost = false; conns.clear(); dropAll(); setStatus('connecting'); retry(); } return; }
        if (serverTrouble(type)) try { p.reconnect(); } catch { /* keep the links we have */ }
        return;
      }
      try { p.destroy(); } catch { /* gone already */ }
      retry();
    });
    p.on('disconnected', () => { if (mine && !dead) setTimeout(() => { try { if (!p.destroyed) p.reconnect(); } catch { /* keep going on the links we have */ } }, 1500); });
  }
  function accept(conn) {
    let id = null;
    conn.on('open', () => {
      id = conn.metadata && typeof conn.metadata.pid === 'string' ? conn.metadata.pid.slice(0, 16) : null;
      if (!id || id === pid || conns.size >= MAX - 1) { try { conn.close(); } catch { /* fine */ } id = null; return; }
      const old = conns.get(id); if (old) { try { old.conn.close(); } catch { /* fine */ } }
      conns.set(id, { conn, seen: Date.now() });
      const all = [[pid, my]]; for (const [oid, r] of others) if (oid !== id) all.push([oid, r.presence]);
      safeSend(conn, { k: 'w', all });
    });
    conn.on('data', m => {
      if (!id || !m || typeof m !== 'object') return;
      const c = conns.get(id); if (!c || c.conn !== conn) return; c.seen = Date.now();
      if (m.k === 's') { setOther(id, m.s); for (const [oid, o] of conns) if (oid !== id) safeSend(o.conn, { k: 's', pid: id, s: m.s }); }
      else if (m.k === 'm') emitMsg(id, m.d);
    });
    const gone = () => { if (!id) return; const c = conns.get(id); if (c && c.conn === conn) { conns.delete(id); dropOther(id); for (const o of conns.values()) safeSend(o.conn, { k: 'l', pid: id }); } };
    conn.on('close', gone); conn.on('error', e => { if (!soft(e)) gone(); });
  }
  // ---------------------------------------------------------- joining someone else's
  function asGuest() {
    if (dead) return;
    let p; try { p = new window.Peer(undefined, { debug: 0 }); } catch { retry(); return; }
    let done = false;
    const fail = () => { if (done) return; done = true; clearTimeout(joinTimer); try { p.destroy(); } catch { /* gone already */ } if (peer === p) { peer = null; hostConn = null; dropAll(); setStatus('connecting'); } retry(); };
    p.on('open', () => {
      const c = p.connect(ROOM, { reliable: false, serialization: 'json', metadata: { pid } });
      // the room's name is taken but nobody answers: give a first join time, a rejoin (the holder just left) much less
      joinTimer = setTimeout(() => { if (!hostConn || hostConn !== c) fail(); }, joined ? 5000 : 15000);
      c.on('open', () => { clearTimeout(joinTimer); joined = true; peer = p; isHost = false; hostConn = c; lastHost = Date.now(); tries = 0; setStatus('on'); safeSend(c, { k: 's', s: my }); sched(); });
      c.on('data', m => {
        if (!m || typeof m !== 'object') return; lastHost = Date.now();
        if (m.k === 'w' && Array.isArray(m.all)) { for (const e of m.all) if (Array.isArray(e) && typeof e[0] === 'string' && e[0] !== pid) setOther(e[0].slice(0, 16), e[1]); }
        else if (m.k === 's' && typeof m.pid === 'string' && m.pid !== pid) setOther(m.pid.slice(0, 16), m.s);
        else if (m.k === 'l' && typeof m.pid === 'string') dropOther(m.pid);
        else if (m.k === 'm') emitMsg(typeof m.from === 'string' ? m.from : 'host', m.d);
      });
      c.on('close', fail); c.on('error', e => { if (!soft(e)) fail(); });
    });
    // once the link to the room is up, trouble with the meeting-point server does not touch it
    p.on('error', err => { if (peer === p && hostConn && hostConn.open && serverTrouble(err && err.type)) return; fail(); });
    p.on('disconnected', () => { if (!done && !dead) setTimeout(() => { try { if (!done && !p.destroyed && p.disconnected) p.reconnect(); } catch { /* the room link itself is still fine */ } }, 2000); });
  }
  function retry() {
    if (dead) return;
    tries++;
    // keep trying for as long as the page is open: quickly at first, then every several seconds
    setTimeout(tryHost, 300 + Math.random() * 1400 + Math.min(tries, 14) * 500);
  }
  // quiet links are dead links; and say hello now and then so nobody thinks we left
  setInterval(() => {
    if (dead) return; const now = Date.now();
    if (isHost) { for (const [id, c] of conns) if (now - c.seen > QUIET) { try { c.conn.close(); } catch { /* fine */ } conns.delete(id); dropOther(id); for (const o of conns.values()) safeSend(o.conn, { k: 'l', pid: id }); } }
    else if (hostConn && now - lastHost > QUIET) { try { hostConn.close(); } catch { /* fine */ } }
    if (status === 'on' && now - lastSent > 2500) push();
  }, 1000);
  function push() {
    lastSent = Date.now();
    if (isHost) { for (const o of conns.values()) safeSend(o.conn, { k: 's', pid, s: my }); }
    else safeSend(hostConn, { k: 's', s: my });
  }
  addEventListener('pagehide', () => { try { if (peer) peer.destroy(); } catch { /* closing anyway */ } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && status === 'on') push(); });

  const room = {
    presence(patch) {
      for (const k in patch) { if (patch[k] === null) delete my[k]; else my[k] = patch[k]; }
      myAt = Date.now(); pend.u.add(pid); sched();
      if (status === 'on') push();
      return Promise.resolve();
    },
    onPeers(fn, deadFn) { const h = { fn, dead: deadFn }; peerHandlers.push(h); pend.j = new Set([pid, ...others.keys()]); sched(); return () => { const i = peerHandlers.indexOf(h); if (i >= 0) peerHandlers.splice(i, 1); }; },
    peers() { return [view(pid, { presence: my, updatedAt: myAt }, true), ...[...others].map(([id, r]) => view(id, r))]; },
    connected() { return status === 'on'; },
    // plain messages: anyone to the browser holding the room, and from it to everyone or to one
    toHost(d) { if (isHost) emitMsg(pid, d); else safeSend(hostConn, { k: 'm', d }); },
    toAll(d) { if (!isHost) return; for (const o of conns.values()) safeSend(o.conn, { k: 'm', from: pid, d }); },
    toOne(id, d) { if (!isHost) return; const o = conns.get(id); if (o) safeSend(o.conn, { k: 'm', from: pid, d }); },
    onMessage(fn) { msgHandlers.push(fn); },
    onStatus(fn) { statusHandlers.push(fn); fn(status); },
    get isHost() { return isHost; }, get id() { return pid; }, get status() { return status; }, get code() { return code; }, link,
  };
  window.FiskNet = room;
  // inside Claude the page asks for the "room" capability; out here this is it
  window.claude = window.claude || { use: async n => (n === 'room' && !dead ? room : null) };

  // any "copy the invite link" control on the page
  const wire = () => {
    for (const e of document.querySelectorAll('[data-invite-link]')) { e.value = link(); e.addEventListener('focus', () => e.select()); }
    for (const b of document.querySelectorAll('[data-invite-copy]')) b.addEventListener('click', () => {
      const done = ok => { const t = b.textContent; b.textContent = ok ? '✓' : '…'; setTimeout(() => { b.textContent = t; }, 1300); if (!ok) { const i = document.querySelector('[data-invite-link]'); if (i) { i.focus(); i.select(); } } };
      try { navigator.clipboard.writeText(link()).then(() => done(true), () => done(false)); } catch { done(false); }
    });
  };
  if (document.readyState === 'loading') addEventListener('DOMContentLoaded', wire); else wire();
  tryHost();
})();
