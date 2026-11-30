const { chromium } = require('playwright'); const path = require('path');
(async () => {
  const browser = await chromium.launch();
  for (const [w, h, tag] of [[1100, 820, 'd'], [390, 844, 'm']]) {
    const page = await browser.newPage({ viewport: { width: w, height: h }, locale: 'sv-SE' });
    const errs = []; page.on('pageerror', e => errs.push(e.message)); page.on('console', m => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
    await page.route('https://fonts.googleapis.com/**', r => r.fulfill({ status: 200, contentType: 'text/css', body: '' }));
    await page.goto('http://127.0.0.1:8767/?rum=abc123'); await page.waitForTimeout(500);
    console.log(tag, await page.evaluate(() => [document.getElementById('link').value, document.getElementById('g1').getAttribute('href'), document.getElementById('g2').getAttribute('href'), document.documentElement.scrollWidth <= innerWidth]), errs.join('|'));
    await page.screenshot({ path: path.join(__dirname, '..', 'shots2', 'hub_' + tag + '.png'), fullPage: true });
  }
  await browser.close();
})();
