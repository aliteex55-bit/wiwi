// Shared by the sync tests: one browser per player (so every screen draws at full speed), joined through the
// bridge; a per-frame recording of where everything is on each screen; and the sums that compare two recordings.
const { chromium } = require('playwright');
const { Bridge } = require('./bridge.js');
const ARGS = ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const sleep = ms => new Promise(r => setTimeout(r, ms));
const errs = [];
async function player(bridge, url, tag, init, ready, size, arg) {
  // no bridge: the real PeerJS library and its real meeting-point server, reached through this machine's proxy
  const browser = await chromium.launch(bridge ? { args: ARGS } : { args: [...ARGS, '--disable-features=WebRtcHideLocalIpsWithMdns'], proxy: { server: process.env.HTTPS_PROXY, bypass: '127.0.0.1,localhost' } });
  const ctx = await browser.newContext({ viewport: size || { width: 440, height: 280 }, locale: 'sv-SE' });
  const page = await ctx.newPage();
  if (bridge) await bridge.attach(page);
  await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
  page.on('console', m => { if (m.type() === 'error') errs.push(tag + ' ' + m.text().slice(0, 300)); });
  page.on('pageerror', e => errs.push(tag + ' PAGEERROR: ' + e.message + ' | ' + (e.stack || '').split('\n').slice(1, 4).join(' | ')));
  await page.addInitScript(init, arg);
  await page.goto(url);
  await page.waitForFunction(ready, null, { timeout: 240000 });
  return { page, browser, tag, close: () => browser.close().catch(() => {}) };
}
async function until(fn, ms, step) { const t0 = Date.now(); for (;;) { const v = await fn(); if (v) return v; if (Date.now() - t0 > ms) return null; await sleep(step || 100); } }
const pct = (a, p) => { if (!a.length) return NaN; const s = a.slice().sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
/** value of a recording at time T (rows sorted by time; row[0] is the time, the rest are numbers), or null outside it */
function at(rows, T) {
  let lo = 0, hi = rows.length - 1; if (hi < 1 || T < rows[0][0] || T > rows[hi][0]) return null;
  while (hi - lo > 1) { const m = (lo + hi) >> 1; if (rows[m][0] <= T) lo = m; else hi = m; }
  const a = rows[lo], b = rows[hi], k = b[0] > a[0] ? (T - a[0]) / (b[0] - a[0]) : 0;
  return a.map((v, i) => v + (b[i] - v) * k);
}
/** how far apart two screens have the same things (cols = first column of each x,y,z triple), now and at the best-fitting delay */
function compare(ref, copy, t0, t1, cols) {
  const C = copy.filter(r => r[0] >= t0 && r[0] <= t1), out = { n: C.length, fpsRef: 0, fpsCopy: 0 };
  const R = ref.filter(r => r[0] >= t0 - 800 && r[0] <= t1 + 200);
  out.fpsCopy = C.length / ((t1 - t0) / 1000); out.fpsRef = ref.filter(r => r[0] >= t0 && r[0] <= t1).length / ((t1 - t0) / 1000);
  const errsAt = lag => { const e = []; for (const c of C) { const h = at(R, c[0] - lag); if (!h) continue; for (const i of cols) e.push(Math.hypot(c[i] - h[i], c[i + 1] - h[i + 1], c[i + 2] - h[i + 2])); } return e; };
  const now = errsAt(0); out.med = pct(now, 0.5); out.p95 = pct(now, 0.95); out.max = pct(now, 1);
  let best = 0, bm = Infinity;
  for (let lag = 0; lag <= 700; lag += 10) { const e = errsAt(lag); if (e.length < 5) continue; const m = e.reduce((s, v) => s + v, 0) / e.length; if (m < bm) { bm = m; best = lag; } }
  const eb = errsAt(best); out.lag = best; out.medLag = pct(eb, 0.5); out.p95Lag = pct(eb, 0.95);
  // typical speed of the things compared, to put the distances in proportion
  const sp = []; for (let i = 1; i < R.length; i++) { const dt = (R[i][0] - R[i - 1][0]) / 1000; if (dt > 0.004) for (const c of cols) sp.push(Math.hypot(R[i][c] - R[i - 1][c], R[i][c + 1] - R[i - 1][c + 1], R[i][c + 2] - R[i - 1][c + 2]) / dt); }
  out.speed = pct(sp, 0.5);
  return out;
}
const results = [];
function check(name, ok, detail) { results.push({ name, ok: !!ok, detail: detail || '' }); console.log((ok ? 'PASS  ' : 'FAIL  ') + name + (detail ? '  |  ' + detail : '')); }
function summary() {
  const bad = results.filter(r => !r.ok);
  console.log('\n' + (results.length - bad.length) + ' of ' + results.length + ' checks passed' + (bad.length ? '; FAILED: ' + bad.map(b => b.name).join('; ') : ''));
  console.log(errs.length ? 'PAGE ERRORS:\n' + [...new Set(errs)].slice(0, 12).join('\n') : 'no page errors');
}
module.exports = { Bridge, player, until, sleep, pct, at, compare, check, summary, errs, results };
