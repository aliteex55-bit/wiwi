// A stand-in for the claude.ai `room` capability, for local tests: presence only, over BroadcastChannel.
(() => {
  const skew = window.__skew || 0, real = Date.now.bind(Date);
  if (skew) Date.now = () => real() + skew;
  const peerId = 'p' + Math.random().toString(36).slice(2, 14);
  const bc = new BroadcastChannel('mockroom'), LAT = window.__lat || 70;
  const peers = new Map(), handlers = [];
  let my = {}, pending = { j: new Set(), l: new Set(), u: new Set() }, scheduled = false, snapshot = Object.freeze([]);
  const view = id => { const p = peers.get(id); return Object.freeze({ peer: id, by: null, isMe: id === peerId, sameTab: id === peerId, kind: 'viewer', guest: false, presence: Object.freeze(Object.assign({}, p.presence)), updatedAt: p.updatedAt }); };
  function flush() {
    scheduled = false;
    snapshot = Object.freeze([...peers.keys()].map(view));
    const ch = { peers: snapshot, joined: [...pending.j].filter(id => peers.has(id)).map(view),
      left: [...pending.l].map(id => ({ peer: id, isMe: false, sameTab: false, kind: 'viewer', guest: false, presence: {}, updatedAt: 0 })),
      updated: [...pending.u].filter(id => peers.has(id) && !pending.j.has(id)).map(view) };
    pending = { j: new Set(), l: new Set(), u: new Set() };
    for (const h of handlers) h(ch);
  }
  const sched = () => { if (!scheduled) { scheduled = true; requestAnimationFrame(flush); } };
  peers.set(peerId, { presence: {}, updatedAt: Date.now() }); pending.j.add(peerId);
  bc.onmessage = e => { const m = e.data; setTimeout(() => {
    if (m.from === peerId) return;
    if (m.t === 'hello') bc.postMessage({ t: 'state', from: peerId, presence: my });
    if (m.t === 'state' || m.t === 'hello') { const isNew = !peers.has(m.from); peers.set(m.from, { presence: m.presence || {}, updatedAt: Date.now() }); (isNew ? pending.j : pending.u).add(m.from); sched(); }
    if (m.t === 'bye' && peers.delete(m.from)) { pending.l.add(m.from); sched(); }
  }, LAT); };
  bc.postMessage({ t: 'hello', from: peerId, presence: my });
  addEventListener('pagehide', () => bc.postMessage({ t: 'bye', from: peerId }));
  let sent = 0, bytes = 0;
  const room = {
    presence(patch) {
      for (const k in patch) { if (patch[k] === null) delete my[k]; else my[k] = patch[k]; }
      const js = JSON.stringify(my); sent++; bytes = Math.max(bytes, js.length);
      if (js.length > 4096) return Promise.reject({ code: 'invalid_argument', message: 'over 4 KiB' });
      peers.set(peerId, { presence: JSON.parse(js), updatedAt: Date.now() }); pending.u.add(peerId); sched();
      bc.postMessage({ t: 'state', from: peerId, presence: JSON.parse(js) });
      return Promise.resolve();
    },
    onPeers(h) { handlers.push(h); pending.j = new Set(peers.keys()); sched(); return () => {}; },
    peers() { return snapshot; }, emit() { return Promise.resolve(); }, on() { return () => {}; },
    connected() { return true; }, onConnection(h) { setTimeout(() => h(true), 0); return () => {}; },
    join() { return Promise.reject({ code: 'not_permitted' }); },
  };
  window.__mock = { peerId, stats: () => ({ sent, bytes }) };
  window.claude = { use: async n => (n === 'room' ? room : null) };
})();
