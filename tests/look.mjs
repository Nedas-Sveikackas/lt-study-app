// The look holds on every page: near-black ground, Instrument Sans, no gradients, no coloured glows or shadows.
// node tests/look.mjs [base url]   (default http://127.0.0.1:5577, started from the repo if nothing answers)
import { createRequire } from 'node:module';
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire('C:/Users/user/.claude/tools/package.json');
const { chromium } = require('playwright');
const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const BASE = process.argv[2] || 'http://127.0.0.1:5577';
const PAGES = ['index.html', 'app.html', 'rasyba.html', 'skyryba.html', 'test.html', 'pratimai.html', 'klaidos.html', 'nuotrauka.html'];

const up = async () => { try { return (await fetch(BASE + '/app.html')).ok; } catch { return false; } };
let server = null;
if (!(await up())) {
  const port = new URL(BASE).port || '80';
  server = spawn('python', ['-m', 'http.server', port, '--bind', '127.0.0.1'], { cwd: root, stdio: 'ignore' });
  for (let i = 0; i < 40 && !(await up()); i++) await new Promise(r => setTimeout(r, 250));
}

const browser = await chromium.launch();
const fails = [];
for (const [w, h] of [[390, 844], [1440, 900]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h } });
  const page = await ctx.newPage();
  // stale dev overrides would hide the look; start each page clean
  await page.addInitScript(() => { try { localStorage.removeItem('dev-changes'); } catch {} });
  for (const p of PAGES) {
    await page.goto(`${BASE}/${p}`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    const r = await page.evaluate(() => {
      const out = [];
      const cs = getComputedStyle(document.body);
      if (cs.backgroundColor !== 'rgb(18, 17, 19)') out.push(`body background ${cs.backgroundColor}`);
      if (!/^"?Instrument Sans"?/.test(cs.fontFamily)) out.push(`body font ${cs.fontFamily}`);
      const pink = getComputedStyle(document.documentElement).getPropertyValue('--pink').trim().toLowerCase();
      if (pink !== '#eba3b8') out.push(`--pink is "${pink}"`);
      // a shadow may only be black / transparent (rgba(0,0,0,a)); colours are rgb(...) in computed values
      const okShadow = s => s === 'none' || [...s.matchAll(/rgba?\(([^)]*)\)/g)].every(m => { const [r, g, b, a] = m[1].split(',').map(Number); return (r === 0 && g === 0 && b === 0) || a === 0; });
      const name = el => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (typeof el.className === 'string' && el.className ? '.' + el.className.trim().split(/\s+/).join('.') : '');
      for (const el of [document.documentElement, ...document.querySelectorAll('*')]) {
        for (const pseudo of [null, '::before', '::after']) {
          const s = getComputedStyle(el, pseudo);
          if (pseudo && s.content === 'none') continue;
          const where = name(el) + (pseudo || '');
          if (/gradient\(/.test(s.backgroundImage)) out.push(`gradient on ${where}`);
          if (!okShadow(s.boxShadow)) out.push(`coloured shadow on ${where}: ${s.boxShadow}`);
          if (s.backdropFilter && s.backdropFilter !== 'none') out.push(`backdrop blur on ${where}`);
        }
      }
      return out;
    });
    for (const f of r) fails.push(`${p} @${w}: ${f}`);
  }
  await ctx.close();
}
await browser.close();
if (server) server.kill();
if (fails.length) { console.log(`look: ${fails.length} fail\n` + fails.map(f => '  ' + f).join('\n')); process.exit(1); }
console.log(`look: ${PAGES.length} pages x 2 sizes clean (bg #121113, Instrument Sans, pink #eba3b8, no gradient / coloured shadow / blur)`);
