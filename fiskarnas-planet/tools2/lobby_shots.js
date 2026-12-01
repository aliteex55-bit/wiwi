// Pictures of the new lobbies in both games (drawing on), on a phone-sized and a desktop-sized screen.
const { Bridge, player, until, sleep, errs } = require('./synclib.js');
const path = require('path'), OUT = path.join(__dirname, '..', 'shots3');
const code = 'shot' + Math.random().toString(36).slice(2, 6);
const INIT = () => { window.__fbAuto = true; window.__fpAuto = true; };
const PHONE = { width: 390, height: 780 }, DESK = { width: 960, height: 600 };
(async () => {
  const net = new Bridge({ lat: 30, jit: 5 });
  // ---- the new game
  const R2 = () => window.__fb && window.__fb.V.ready, U2 = 'http://127.0.0.1:8767/skatt/?rum=' + code;
  const A = await player(net, U2, 'A', INIT, R2, PHONE); await A.page.click('.char[data-ch="0"]'); await A.page.fill('#inName', 'Anna');
  const B = await player(net, U2, 'B', INIT, R2, DESK); await B.page.click('.char[data-ch="3"]'); await B.page.fill('#inName', 'Bo');
  const C = await player(net, U2, 'C', INIT, R2, PHONE); await C.page.click('.char[data-ch="1"]'); await C.page.fill('#inName', 'Cia');
  await sleep(2500);
  await A.page.click('#bLive'); await sleep(400); await A.page.click('#bLiveGo'); await B.page.click('#bLive'); await sleep(1500);
  await A.page.screenshot({ path: path.join(OUT, 'skatt_lobby_phone_ready.png') });
  await B.page.screenshot({ path: path.join(OUT, 'skatt_lobby_desk_notready.png') });
  await C.page.screenshot({ path: path.join(OUT, 'skatt_menu_phone_waiting.png') });
  await C.page.click('#bLive'); await sleep(600); await B.page.click('#bLiveGo'); await sleep(1500);
  await A.page.screenshot({ path: path.join(OUT, 'skatt_lobby_phone_force.png') });
  await B.page.evaluate(() => { window.__fbSlow = 7000; });
  await C.page.click('#bLiveGo'); await until(async () => A.page.evaluate(() => window.__fb.App.state === 'play'), 30000); await sleep(1500);
  await A.page.screenshot({ path: path.join(OUT, 'skatt_waiting_phone.png') });
  await until(async () => A.page.evaluate(() => window.__fb.App.state === 'play' && !window.__fb.App.waiting), 40000); await sleep(1200);
  await A.page.screenshot({ path: path.join(OUT, 'skatt_countdown_phone.png') });
  await sleep(5000); await B.page.screenshot({ path: path.join(OUT, 'skatt_play_desk_guest.png') });
  await A.close(); await B.close(); await C.close();
  // ---- the first game
  const R1 = () => window.__fp && window.__fp.R.ready, U1 = 'http://127.0.0.1:8767/klassisk/?rum=' + code;
  const D = await player(net, U1, 'D', INIT, R1, PHONE); await D.page.click('.char[data-ch="0"]'); await D.page.fill('#inName', 'Anna');
  const E = await player(net, U1, 'E', INIT, R1, DESK); await E.page.click('.char[data-ch="2"]'); await E.page.fill('#inName', 'Bo');
  const F = await player(net, U1, 'F', INIT, R1, PHONE); await F.page.click('.char[data-ch="1"]'); await F.page.fill('#inName', 'Cia');
  await sleep(2500);
  await D.page.click('#bLive'); await sleep(400); await D.page.click('#bLobStart'); await E.page.click('#bLive'); await sleep(1500);
  await D.page.screenshot({ path: path.join(OUT, 'klassisk_lobby_phone_ready.png') });
  await E.page.screenshot({ path: path.join(OUT, 'klassisk_lobby_desk_notready.png') });
  await F.page.screenshot({ path: path.join(OUT, 'klassisk_menu_phone_waiting.png') });
  await F.page.click('#bLive'); await sleep(500); await E.page.click('#bLobStart'); await sleep(1500);
  await D.page.screenshot({ path: path.join(OUT, 'klassisk_lobby_phone_force.png') });
  await D.page.click('#bLobForce'); await sleep(2500);
  await F.page.screenshot({ path: path.join(OUT, 'klassisk_lobby_phone_jump.png') });
  await D.close(); await E.close(); await F.close();
  console.log(errs.length ? 'PAGE ERRORS: ' + [...new Set(errs)].join('\n') : 'no page errors');
})().catch(e => { console.error('CRASH', String(e).split('\n').slice(0, 6).join('\n')); process.exit(1); });
