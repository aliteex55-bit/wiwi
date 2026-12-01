// A friend who still has the page open from before the ready button existed (their page says "version 2"):
// the up-to-date player must be told so, and no half-working round may start.
const { Bridge, player, sleep, check, summary } = require('./synclib.js');
const INIT = () => { window.__fbAuto = true; window.__fpAuto = true; window.__fbNoDraw = true; window.__fpNoDraw = true; };
const asOld = P => P.page.evaluate(() => { const p = FiskNet.presence.bind(FiskNet); FiskNet.presence = x => p(Object.assign({}, x, { v: 2, rd: null, hd: null })); });
(async () => {
  const net = new Bridge({ lat: 40, jit: 10 });
  for (const [game, ready, live, rd, away, ch] of [['skatt', () => window.__fb && window.__fb.V.ready, '#bLive', '#bLiveGo', '#lbAway', 3], ['klassisk', () => window.__fp && window.__fp.R.ready, '#bLive', '#bLobStart', '#lobAway', 2]]) {
    const url = 'http://127.0.0.1:8767/' + game + '/?rum=old' + Math.random().toString(36).slice(2, 6);
    const A = await player(net, url, 'A', INIT, ready); await A.page.fill('#inName', 'Anna');
    const B = await player(net, url, 'B', INIT, ready); await asOld(B); await B.page.click(`.char[data-ch="${ch}"]`); await B.page.fill('#inName', 'Bo');
    await sleep(2000);
    await A.page.click(live); await B.page.click(live); await sleep(600); await A.page.click(rd); await sleep(5500);
    const a = await A.page.evaluate(sel => ({ lobby: !document.getElementById('lobby').hidden, rows: document.querySelectorAll('#lbPeers li, #lobPeers li').length, away: document.querySelector(sel).hidden ? '' : document.querySelector(sel).textContent }), away);
    check(game + ': a friend on an outdated page is named, and nothing starts', a.lobby && a.rows === 1 && /Bo/i.test(a.away) && /äldre version/.test(a.away), `"${a.away}"`);
    await A.close(); await B.close();
  }
  summary();
})().catch(e => { console.error('CRASH', String(e).split('\n').slice(0, 5).join('\n')); summary(); process.exit(1); });
