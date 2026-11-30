// Bot-only rounds straight in Node (no browser): node sim.js [rounds] [skill]
const fs = require('fs'), path = require('path');
const S = path.join(__dirname, '..');
global.CANNON = require(path.join(S, 'nm/node_modules/cannon-es'));
let src = ['a_core.js', 'b_world.js', 'c_game.js'].map(f => fs.readFileSync(path.join(S, 'src2', f), 'utf8')).join('\n');
src += '\nreturn { newGame, gameStep, CH, PROPS, WORLD, bedY, ranked }; })()';
src = src.replace(/^\(\(\) => \{/, 'module.exports = (() => {');
const m = { exports: {} };
new Function('module', 'CANNON', src)(m, global.CANNON);
module.exports = m.exports;
if (require.main === module) {
  const { newGame, gameStep, CH, WORLD, ranked } = m.exports;
  const N = +(process.argv[2] || 6), skill = process.argv[3] == null ? 1 : +process.argv[3];
  const wins = {}, evc = {}, kinds = {}, scores = [], lvls = [], per = {}; let nan = 0, steps = 0, t0 = Date.now(), maxSp = 0;
  for (let r = 0; r < N; r++) {
    const G = newGame({ seed: 100 + r * 7919, players: [0, 1, 2, 3].map(i => ({ ch: (i + r) % 4, kind: 'bot', slot: i, name: CH[(i + r) % 4].id, skill })) });
    let guard = 0;
    while (G.phase !== 'done' && guard++ < 60 * 200) {
      gameStep(G); steps++;
      for (const e of G.ev) { evc[e.k] = (evc[e.k] || 0) + 1; if (e.k === 'hit') kinds[e.kind] = (kinds[e.kind] || 0) + 1; }
      G.ev.length = 0;
      for (const f of G.fish) { const p = f.body.position; if (!(p.x === p.x && p.y === p.y)) nan++; const s = Math.hypot(f.body.velocity.x, f.body.velocity.y, f.body.velocity.z); if (s > maxSp) maxSp = s; }
    }
    const rk = ranked(G); wins[rk[0].c.id] = (wins[rk[0].c.id] || 0) + 1;
    scores.push(rk.map(f => f.c.id[0] + f.score).join(' ')); for (const f of G.fish) { lvls.push(f.lvl); const o = per[f.c.id] = per[f.c.id] || { sc: 0, bank: 0, eat: 0, ko: 0, n: 0 }; o.sc += f.score; o.bank += f.st.banked; o.eat += f.st.eaten; o.ko += f.st.kos; o.n++; }
  }
  console.log('rounds', N, 'skill', skill, '| ms/round', ((Date.now() - t0) / N).toFixed(0), '| steps/s', Math.round(steps / ((Date.now() - t0) / 1000)), '| NaN', nan, '| top speed', maxSp.toFixed(1));
  console.log('wins', JSON.stringify(wins)); console.log('scores', scores.join(' | '));
  console.log('avg level', (lvls.reduce((a, b) => a + b, 0) / lvls.length).toFixed(2), '| per fish', Object.entries(per).map(([k, o]) => k + ': score ' + (o.sc / o.n).toFixed(0) + ' banked ' + (o.bank / o.n).toFixed(1) + ' eaten ' + (o.eat / o.n).toFixed(0) + ' kos ' + (o.ko / o.n).toFixed(1)).join(' ; '));
  console.log('per round:', Object.entries(evc).map(([k, v]) => k + ' ' + (v / N).toFixed(1)).join(', '));
  console.log('hit kinds per round:', Object.entries(kinds).map(([k, v]) => k + ' ' + (v / N).toFixed(1)).join(', '));
}
