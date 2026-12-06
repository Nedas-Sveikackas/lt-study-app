// Every id / class / attribute the JS depends on (.claude/research/ui-redo-audit.md, "hooks to keep") must still exist.
// Two checks: the hook is still produced (in the html or js that owns it), and the visual ones are still styled (theme.css or the page's <style>).
// node tests/hooks.mjs  -> exit 1 listing anything missing.
import { readFileSync, existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = f => existsSync(join(root, f)) ? readFileSync(join(root, f), 'utf8') : '';
const word = s => new RegExp(`(?<![\\w-])${s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\w-])`);

// [owner files, hooks produced there]
const produced = [
  [['shell.js'], ['shell', 'smain', 'sbar', 'shead', 'slogo', 'srail', 'sgrp', 'sgbtn', 'schev', 'sgl', 'sl', 'sdim', 'tbar', 'sburger', 'sback', 'crumb', 'sset', 'sprof', 'data-set', 'authSlot', 'tabbar', 'on', 'open', 'rail', 'fly', 'set-', 'inert']],
  [['game.js'], ['gstat', 'gstreak', 'off', 'glvl', 'gbar', '--w', 'gfloat', 'gtoast', 'gbump', 'vh']],
  [['hyphen.js'], ['bw', 'bw-mark', 'cut']],
  [['motion.js'], ['data-reveal', 'in', 'done', 'data-count', 'rsum', 'score', 'big', 'ring', 'arc', 'burst']],
  [['data.js'], ['mistake', 'w', 'more', 'r', 'full', 'body', 'exp']],
  [['rasyba.html', 'skyryba.html', 'round.js'], ['progress', 'sentence', 'fixing', 'actions', 'check', 'next', 'result', 'title', 'sub', 'modeLink', 'ok', 'bad', 'kept', 'miss', 'score', 'allok', 'hint', 'rsum', 'good', 'mid', 'low', 'ractions', 'fixRound', 'newRound', 'fixbtn', 'fixAgain', 'empty', 'qmark', 'tip']],
  [['skyryba.html', 'skyryba-data.js'], ['gap', 'data-g', 'data-m', 'set', 'locked', 'picker', 'data-mark', 'cur']],
  [['test.html'], ['app', 'choice', 'data-t', 'bar', 'dots', 'dot', 'timer', 'low', 'tag', 'prev', 'next', 'finish', 'toResults', 'review', 'score', 'big', 'redo', 'danger', 'again', 'sres']],
  [['pratimai.html'], ['tabs', 'tab', 'card', 'progress', 'q', 'slot', 'opt', 'data-i', 'legend', 'after', 'rule', 'next', 'rsum', 'fixAll', 'again', 'kbd']],
  [['klaidos.html'], ['content', 'tab', 'data-t', 'btn', 'primary', 'cols', 'cat-line', 'bar', 'pages', 'pg', 'pager', 'data-pg', 'data-d', 'word', 'fixed', 'clear', 'clearFixed']],
  [['nuotrauka.html'], ['drop', 'over', 'file', 'pick', 'preview', 'check', 'other', 'status', 'quiet', 'out', 'skel', 'fix', 'none']],
  [['index.html', 'login.js', 'auth.js'], ['lForm', 'fName', 'fEmail', 'fPass', 'toSignup', 'toForgot', 'toLogin', 'logout', 'lSkip', 'lMsg', 'lmsg', 'lBtn']],
  // app.html home redo (phase 3b): the Pažanga dashboard and the tiles are gone with their JS (#hello #fStreak #fLevel #fXp #fBar #p-* #dAct #dFix #dActC #dFixC #topList);
  // the home now has the big line, the meta line, Tęsti and the topic list with its count spans
  [['app.html'], ['today', 'todayMeta', 'go', 'topics', 'n-', 'data-k']],
];

// classes that carry a look: must be styled somewhere (theme.css or any page <style>)
const styled = ['shell', 'smain', 'sbar', 'shead', 'slogo', 'srail', 'sgrp', 'sgbtn', 'schev', 'sgl', 'sdim', 'tbar', 'sburger', 'sback', 'crumb', 'sset', 'sprof', 'tabbar', 'rail', 'fly',
  'gstat', 'gstreak', 'glvl', 'gbar', 'gfloat', 'gtoast', 'gbump', 'vh', 'bw', 'bw-mark', 'cut', 'ring', 'arc', 'burst',
  'mistake', 'more', 'full', 'exp', 'progress', 'sentence', 'fixing', 'kept', 'miss', 'score', 'allok', 'hint', 'rsum', 'ractions', 'fixbtn', 'qmark', 'tip',
  'gap', 'locked', 'picker', 'cur', 'choice', 'dots', 'dot', 'timer', 'tag', 'danger', 'sres', 'tab', 'slot', 'opt', 'legend', 'rule',
  'primary', 'secondary', 'cols', 'cat-line', 'pager', 'word', 'fixed', 'drop', 'over', 'skel', 'fix', 'none', 'lmsg', 'set-big', 'set-calm'];

const missing = [];
const p = (s, n) => n.startsWith('--') || n.endsWith('-') ? s.includes(n) : word(n).test(s);
for (const [files, hooks] of produced) {
  const src = files.map(read).join('\n');
  if (!src) { missing.push(`no source: ${files.join(', ')}`); continue; }
  for (const h of hooks) if (!p(src, h)) missing.push(`not produced: ${h}  (${files.join(', ')})`);
}
const pages = ['app.html', 'index.html', 'rasyba.html', 'skyryba.html', 'test.html', 'pratimai.html', 'klaidos.html', 'nuotrauka.html'];
// page styles moved out of the <style> blocks into css/pages-*.css (phase 3)
const css = read('theme.css') + read('css/pages-b.css') + read('css/pages-c.css') + pages.map(f => (read(f).match(/<style>[\s\S]*?<\/style>/g) || []).join('\n')).join('\n');
for (const c of styled) if (!new RegExp(`\\.${c.replace(/-/g, '\\-')}(?![\\w-])`).test(css)) missing.push(`not styled: .${c}`);
// the two rules hyphen.js marks depend on
if (!/body\s*\{[^}]*hyphens:\s*none/.test(read('theme.css'))) missing.push('theme.css: body{hyphens:none}');
if (!/\.sentence \.bw\s*\{[^}]*position:\s*relative/.test(read('theme.css'))) missing.push('theme.css: .sentence .bw{position:relative}');

const total = produced.reduce((n, [, h]) => n + h.length, 0) + styled.length + 2;
if (missing.length) { console.log(`hooks: ${missing.length} missing of ${total}\n` + missing.map(m => '  ' + m).join('\n')); process.exit(1); }
console.log(`hooks: all ${total} present`);
