// A stand-in for PeerJS that runs through this Node process, so the players can sit in SEPARATE browsers (each
// one in front, drawing at full speed) and the "network" between them can be made slow, uneven or stalling.
// Same surface as the real library where net.js touches it: Peer (open/connection/error), connect, send, close.
const PAGE_SIDE = `(() => {
  const emitter = () => { const h = {}; return { on(e, f) { (h[e] = h[e] || []).push(f); return this; }, emit(e, ...a) { for (const f of (h[e] || []).slice()) f(...a); } }; };
  const peers = new Map(), conns = new Map(), waits = new Map();
  const out = m => window.__bx(JSON.stringify(m));
  class Conn {
    constructor(owner, cid, other, metadata) { Object.assign(this, emitter()); this.owner = owner; this.cid = cid; this.peer = other; this.metadata = metadata; this.open = false; conns.set(cid + '|' + owner.id, this); }
    send(d) { if (this.open) out({ t: 'data', cid: this.cid, to: this.peer, d }); }
    close() { if (this._closed) return; this._closed = true; this.open = false; conns.delete(this.cid + '|' + this.owner.id); out({ t: 'close', cid: this.cid, to: this.peer }); setTimeout(() => this.emit('close'), 0); }
  }
  class Peer {
    constructor(id) {
      Object.assign(this, emitter()); this.destroyed = false; this.disconnected = false; this.id = null;
      const want = id || 'r' + Math.random().toString(36).slice(2, 12), rid = 'q' + Math.random().toString(36).slice(2);
      waits.set(rid, ok => { if (this.destroyed) return; if (!ok) { this.emit('error', { type: 'unavailable-id' }); return; } this.id = want; peers.set(want, this); this.emit('open', want); });
      out({ t: 'claim', id: want, rid });
    }
    connect(to, opts) {
      const cid = 'c' + Math.random().toString(36).slice(2, 10), c = new Conn(this, cid, to, opts && opts.metadata);
      waits.set(cid, ok => { if (ok) { c.open = true; c.emit('open'); } else { conns.delete(cid + '|' + this.id); this.emit('error', { type: 'peer-unavailable' }); } });
      out({ t: 'conn', cid, to, from: this.id, metadata: opts && opts.metadata });
      return c;
    }
    reconnect() {}
    destroy() { if (this.destroyed) return; this.destroyed = true; for (const c of [...conns.values()]) if (c.owner === this) c.close(); if (this.id) { peers.delete(this.id); out({ t: 'gone', id: this.id }); } }
  }
  window.__bxIn = m => {
    if (m.t === 'claimed') { const w = waits.get(m.rid); waits.delete(m.rid); if (w) w(m.ok); }
    else if (m.t === 'conn') { const p = peers.get(m.to); if (!p) return; const c = new Conn(p, m.cid, m.from, m.metadata); p.emit('connection', c); out({ t: 'ack', cid: m.cid, to: m.from, ok: true }); setTimeout(() => { c.open = true; c.emit('open'); }, 0); }
    else if (m.t === 'ack') { const w = waits.get(m.cid); waits.delete(m.cid); if (w) w(m.ok); }
    else if (m.t === 'data') { const c = conns.get(m.cid + '|' + m.to); if (c && c.open) c.emit('data', m.d); }
    else if (m.t === 'close') { const c = conns.get(m.cid + '|' + m.to); if (c && !c._closed) { c._closed = true; c.open = false; conns.delete(m.cid + '|' + m.to); c.emit('close'); } }
  };
  addEventListener('pagehide', () => { for (const p of [...peers.values()]) p.destroy(); });
  window.Peer = Peer; window.__mockPeer = 'bridge';
})();`;

class Bridge {
  /** lat: one-way delay in ms; jit: extra random delay per message (so messages overtake each other);
   *  stallEvery/stallFor: every so often nothing gets through for a while, then it all arrives at once */
  constructor(o) { this.o = Object.assign({ lat: 40, jit: 0, stallEvery: 0, stallFor: 0 }, o); this.ids = new Map(); this.stats = { msgs: 0, bytes: 0, big: 0 }; }
  set(o) { Object.assign(this.o, o); }
  delay() {
    let d = this.o.lat + Math.random() * this.o.jit;
    if (this.o.stallEvery && this.o.stallFor) { const ph = Date.now() % this.o.stallEvery; if (ph < this.o.stallFor) d += this.o.stallFor - ph; }
    return d;
  }
  async attach(page) {
    await page.exposeBinding('__bx', ({ page: pg }, raw) => { this.from(pg, JSON.parse(raw), raw.length); });
    await page.route('**/peerjs.min.js', r => r.fulfill({ body: PAGE_SIDE, contentType: 'application/javascript' }));
    page.on('close', () => { for (const [id, p] of [...this.ids]) if (p === page) this.ids.delete(id); });
  }
  to(page, m, d) { setTimeout(() => { if (!page.isClosed()) page.evaluate(x => { if (window.__bxIn) window.__bxIn(x); }, m).catch(() => {}); }, d); }
  from(page, m, size) {
    if (m.t === 'claim') { const taken = this.ids.has(m.id); if (!taken) this.ids.set(m.id, page); this.to(page, { t: 'claimed', rid: m.rid, ok: !taken }, 60); }
    else if (m.t === 'gone') { if (this.ids.get(m.id) === page) this.ids.delete(m.id); }
    else if (m.t === 'conn') { const p = this.ids.get(m.to); if (!p) this.to(page, { t: 'ack', cid: m.cid, ok: false }, 400); else this.to(p, m, 80 + this.delay()); }
    else { const p = this.ids.get(m.to); if (!p) return; if (m.t === 'data') { this.stats.msgs++; this.stats.bytes += size; if (size > this.stats.big) this.stats.big = size; } this.to(p, m, this.delay()); }
  }
}
module.exports = { Bridge, PAGE_SIDE };
