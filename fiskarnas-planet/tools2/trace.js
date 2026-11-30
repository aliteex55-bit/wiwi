// One bot round, narrated: node trace.js [seed] [skill] [seconds]
const { newGame, gameStep, CH, WORLD, bedY } = require('./sim.js');
const seed = +(process.argv[2] || 100), skill = +(process.argv[3] || 1), secs = +(process.argv[4] || 60);
const G = newGame({ seed, players: [0, 1, 2, 3].map(i => ({ ch: i, kind: 'bot', slot: i, name: CH[i].id, skill })) });
const B = G.reef.bank, d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
console.log('bank', B.x, B.y.toFixed(1), B.z, 'chests', G.props.filter(p => p.type === 'chest').map(p => [p.body.position.x | 0, p.body.position.z | 0, 'd=' + d3(p.body.position, B).toFixed(0)]).join(' ; '));
let last = {};
while (G.t < secs && G.phase !== 'done') {
  gameStep(G);
  for (const e of G.ev) {
    const who = e.f ? e.f.c.id : '';
    if (e.k === 'grab') console.log(G.t.toFixed(1), who, 'grabs', e.target.isFish ? e.target.c.id : e.target.type, 'bankdist', d3(e.f.body.position, B).toFixed(0));
    if (e.k === 'throw') console.log(G.t.toFixed(1), who, 'throws', e.target.isFish ? e.target.c.id : e.target.type, 'bankdist', d3(e.f.body.position, B).toFixed(1));
    if (e.k === 'release' && !G.ev.some(x => x.k === 'throw' && x.f === e.f)) console.log(G.t.toFixed(1), who, 'lets go of', e.target.isFish ? e.target.c.id : e.target.type, 'bankdist', d3(e.f.body.position, B).toFixed(1));
    if (e.k === 'bank') console.log(G.t.toFixed(1), who, 'BANKS', e.p.type, e.worth);
    if (e.k === 'hit') console.log(G.t.toFixed(1), 'hit', e.t.c.id, e.kind, e.dmg.toFixed(0), e.ko ? 'KO' : '');
    if (e.k === 'chomp') console.log(G.t.toFixed(1), 'CHOMP', e.t.c.id, 'by', e.by.c.id);
    if (e.k === 'lvl') console.log(G.t.toFixed(1), who, 'grows to', e.f.lvl);
  }
  G.ev.length = 0;
  if (G.tick % 300 === 0) console.log('  @' + G.t.toFixed(0), G.fish.map(f => f.c.id[0] + ':' + f.ai.mode + (f.grab ? '*' : '') + ' sc' + f.score + ' sp' + Math.hypot(f.body.velocity.x, f.body.velocity.y, f.body.velocity.z).toFixed(1) + ' y' + f.body.position.y.toFixed(0) + ' bd' + d3(f.body.position, B).toFixed(0)).join(' | '));
}
