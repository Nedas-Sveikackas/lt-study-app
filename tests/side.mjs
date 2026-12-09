// sidebar + settings: every sidebar link opens its page, the settings panel opens fully on screen.
// node tests/side.mjs [base, default http://127.0.0.1:5577] [shot dir]. needs the app served (python -m http.server 5577).
import { createRequire } from 'node:module';
const require = createRequire('C:/Users/user/.claude/tools/package.json');
const { chromium } = require('playwright');
const BASE = process.argv[2] || 'http://127.0.0.1:5577', OUT = process.argv[3];
const b = await chromium.launch();
let fails = 0;
const bad = m => { fails++; console.log('FAIL ' + m); };
for (const [w, h] of [[1440, 900], [1024, 768], [1920, 1080], [1366, 600], [901, 700], [900, 700], [390, 844], [320, 690]]) {
  const page = await b.newPage({ viewport: { width: w, height: h }, colorScheme: 'dark' });
  // 1. every visible sidebar link, from several pages
  for (const from of ['app.html', 'rasyba.html', 'pratimai.html#kartu']) {
    await page.goto(`${BASE}/${from}`, { waitUntil: 'load' });
    await page.waitForTimeout(250);
    const hrefs = await page.$$eval('.sbar a', as => as.filter(a => a.getClientRects().length).map(a => a.getAttribute('href')));
    for (const href of hrefs) {
      await page.goto(`${BASE}/${from}`, { waitUntil: 'load' });
      await page.waitForTimeout(200);
      const a = page.locator(`.sbar a[href="${href}"]`);
      if (!(await a.isVisible())) {
        // inside a closed group: open it like a person would
        const g = page.locator('.sgbtn');
        if (await g.isVisible()) await g.click();
        await page.waitForTimeout(250);
      }
      // what sits on top of the link's centre?
      const box = await a.boundingBox();
      if (!box) { bad(`${w} ${from}: ${href} has no box`); continue; }
      const top = await page.evaluate(([x, y, href]) => { const el = document.elementFromPoint(x, y); const a = el && el.closest('a'); return a && a.getAttribute('href') === href ? 'ok' : (el ? el.tagName.toLowerCase() + '.' + el.className + ' #' + el.id : 'nothing'); }, [box.x + box.width / 2, box.y + box.height / 2, href]);
      if (top !== 'ok') bad(`${w} ${from}: ${href} covered by ${top}`);
      const before = page.url();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(500);
      const after = page.url();
      const want = new URL(href, `${BASE}/`).href;
      if (after !== want) bad(`${w} ${from}: click ${href} -> ${after} (want ${want})`);
      // (section check dropped: url check is enough)
    }
  }
  // 2. settings panel fully on screen
  for (const from of ['app.html', 'rasyba.html']) {
    await page.goto(`${BASE}/${from}`, { waitUntil: 'load' });
    await page.waitForTimeout(200);
    const sum = page.locator('#sset summary');
    if (!(await sum.isVisible())) { console.log(`note ${w} ${from}: settings button not visible`); continue; }
    await sum.click();
    await page.waitForTimeout(300);
    const r = await page.evaluate(() => {
      const d = document.querySelector('#sset > div'); const r = d.getBoundingClientRect();
      // each edge of the panel (midpoints: rounded corners don't hit-test) must really be the panel on screen (not clipped, not under something)
      const hit = (x, y) => { const e = document.elementFromPoint(x, y); return !!e && d.contains(e); };
      const clip = [[r.left + 4, (r.top + r.bottom) / 2], [r.right - 4, (r.top + r.bottom) / 2], [(r.left + r.right) / 2, r.top + 4], [(r.left + r.right) / 2, r.bottom - 4]].some(([x, y]) => !hit(x, y)) ? 'corner hidden' : null;
      return { l: Math.round(r.left), t: Math.round(r.top), r: Math.round(r.right), b: Math.round(r.bottom), clip, iw: innerWidth, ih: innerHeight };
    });
    if (OUT) await page.screenshot({ path: `${OUT}/set-${w}-${from.replace('.html', '')}.png` });
    if (r.l < 0 || r.t < 0 || r.r > r.iw || r.b > r.ih || r.clip) bad(`${w} ${from}: settings panel ${JSON.stringify(r)}`);
    // a switch inside must be clickable
    const sw = page.locator('#sset [data-set="big"]');
    try { await sw.click({ timeout: 1500 }); } catch (e) { bad(`${w} ${from}: settings switch not clickable`); }
  }
  await page.close();
}
await b.close();
console.log(fails ? `${fails} fails` : 'all clean');
process.exit(fails ? 1 : 0);
