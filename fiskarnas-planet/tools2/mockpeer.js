// A stand-in for PeerJS in local tests: same surface (Peer, connect, connections), carried over BroadcastChannel
// between pages of one browser, with a little delay. It lets the room logic be tested without the real network.
(() => {
  const bc = new BroadcastChannel('mockpeer'), LAT = () => (window.__lat == null ? 40 : window.__lat);
  const peers = new Map(), conns = new Map(), waits = new Map();
  const emitter = () => { const h = {}; return { on(e, f) { (h[e] = h[e] || []).push(f); return this; }, emit(e, ...a) { for (const f of (h[e] || []).slice()) f(...a); } }; };
  const post = m => bc.postMessage(m);
  class Conn {
    constructor(owner, cid, other, metadata) { Object.assign(this, emitter()); this.owner = owner; this.cid = cid; this.peer = other; this.metadata = metadata; this.open = false; conns.set(cid + '|' + owner.id, this); }
    send(d) { if (this.open) post({ t: 'data', cid: this.cid, to: this.peer, d: JSON.parse(JSON.stringify(d)) }); }
    close() { if (this._closed) return; this._closed = true; this.open = false; conns.delete(this.cid + '|' + this.owner.id); post({ t: 'close', cid: this.cid, to: this.peer }); setTimeout(() => this.emit('close'), 0); }
  }
  class Peer {
    constructor(id) {
      Object.assign(this, emitter()); this.destroyed = false; this.id = null;
      const want = id || 'r' + Math.random().toString(36).slice(2, 12);
      if (id) {
        const nonce = Math.random(); let taken = false; waits.set(nonce, () => { taken = true; });
        post({ t: 'claim', id: want, nonce });
        setTimeout(() => { waits.delete(nonce); if (this.destroyed) return; if (taken || peers.has(want)) this.emit('error', { type: 'unavailable-id' }); else { this.id = want; peers.set(want, this); this.emit('open', want); } }, 450);
      } else setTimeout(() => { if (this.destroyed) return; this.id = want; peers.set(want, this); this.emit('open', want); }, 30);
    }
    connect(to, opts) {
      const cid = 'c' + Math.random().toString(36).slice(2, 10), c = new Conn(this, cid, to, opts && opts.metadata);
      let ok = false; waits.set(cid, () => { ok = true; c.open = true; c.emit('open'); });
      post({ t: 'conn', cid, to, from: this.id, metadata: opts && opts.metadata });
      setTimeout(() => { waits.delete(cid); if (!ok && !this.destroyed) { conns.delete(cid + '|' + this.id); this.emit('error', { type: 'peer-unavailable' }); } }, 2500);
      return c;
    }
    reconnect() {}
    destroy() { if (this.destroyed) return; this.destroyed = true; for (const [k, c] of [...conns]) if (c.owner === this) c.close(); if (this.id) peers.delete(this.id); }
  }
  bc.onmessage = e => { const m = e.data;
    // the meeting-point part answers at once (background tabs slow timers down); only game data gets the delay
    if (m.t === 'claim') { if (peers.has(m.id)) post({ t: 'taken', nonce: m.nonce }); return; }
    if (m.t === 'taken') { const w = waits.get(m.nonce); if (w) w(); return; }
    setTimeout(() => {
    if (m.t === 'conn') { const p = peers.get(m.to); if (!p) return; const c = new Conn(p, m.cid, m.from, m.metadata); p.emit('connection', c); post({ t: 'ack', cid: m.cid, to: m.from }); setTimeout(() => { c.open = true; c.emit('open'); }, 0); }
    else if (m.t === 'ack') { const w = waits.get(m.cid); if (w) w(); }
    else if (m.t === 'data') { const c = conns.get(m.cid + '|' + m.to); if (c && c.open) c.emit('data', m.d); }
    else if (m.t === 'close') { const c = conns.get(m.cid + '|' + m.to); if (c && !c._closed) { c._closed = true; c.open = false; conns.delete(m.cid + '|' + m.to); c.emit('close'); } }
  }, LAT()); };
  addEventListener('pagehide', () => { for (const p of [...peers.values()]) p.destroy(); });
  window.Peer = Peer; window.__mockPeer = true;
})();
