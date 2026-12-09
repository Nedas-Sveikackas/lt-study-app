// The Naktis look holds on every page, whatever the phone's light/dark setting: near-black ground #121214,
// Switzer headings, one lime #d3f27a, no pure black, no gradients, no coloured glows or shadows.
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
const GROUND = { light: 'rgb(18, 18, 20)', dark: 'rgb(18, 18, 20)' };
for (const scheme of ['light', 'dark']) for (const [w, h] of [[390, 844], [1440, 900]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, colorScheme: scheme });
  const page = await ctx.newPage();
  // stale dev overrides would hide the look; start each page clean
  await page.addInitScript(() => { try { localStorage.removeItem('dev-changes'); } catch {} });
  for (const p of PAGES) {
    await page.goto(`${BASE}/${p}`, { waitUntil: 'load' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(150);
    const r = await page.evaluate(({ ground, dark }) => {
      const out = [];
      const cs = getComputedStyle(document.body);
      if (cs.backgroundColor !== ground) out.push(`body background ${cs.backgroundColor}`);
      if (dark && getComputedStyle(document.documentElement).colorScheme !== 'dark') out.push(`html color-scheme ${getComputedStyle(document.documentElement).colorScheme}`);
      if (!/^"?Switzer"?/.test(cs.fontFamily)) out.push(`body font ${cs.fontFamily}`);
      // the real file loaded (not the Arial stand-in), and it covers Lithuanian letters
      if (!document.fonts.check('16px Switzer', 'ąčęėįšųūž')) out.push('Switzer did not load');
      if (![...document.fonts].some(f => f.family.replace(/"/g, '') === 'Switzer' && f.status === 'loaded')) out.push('no Switzer face loaded');
      const accent = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim().toLowerCase();
      if (accent !== '#d3f27a') out.push(`--accent is "${accent}"`);
      const h = document.querySelector('h1, h2');
      if (h && !/Switzer/.test(getComputedStyle(h).fontFamily)) out.push(`heading font ${getComputedStyle(h).fontFamily}`);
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
          // dark: no pure black text, fill or edge on anything the dev panel does not own
          if (dark && !el.closest('#dev-root, #dev-hl') && s.display !== 'none') {
            const black = /^rgba?\(0, 0, 0(, 1)?\)$/;
            if (black.test(s.color) && el.textContent.trim()) out.push(`pure black text on ${where}`);
            if (black.test(s.backgroundColor)) out.push(`pure black fill on ${where}`);
            for (const side of ['Top', 'Right', 'Bottom', 'Left']) if (parseFloat(s['border' + side + 'Width']) > 0 && s['border' + side + 'Style'] !== 'none' && black.test(s['border' + side + 'Color'])) { out.push(`pure black border on ${where}`); break; }
          }
        }
      }
      return out;
    }, { ground: GROUND[scheme], dark: true });
    for (const f of r) fails.push(`${p} @${w} ${scheme}: ${f}`);
  }
  await ctx.close();
}
await browser.close();
if (server) server.kill();
if (fails.length) { console.log(`look: ${fails.length} fail\n` + fails.map(f => '  ' + f).join('\n')); process.exit(1); }
console.log(`look: ${PAGES.length} pages x 2 sizes x light + dark settings clean (bg #121214, Switzer headings, lime #d3f27a, no pure black in dark, no gradient / coloured shadow / blur)`);
