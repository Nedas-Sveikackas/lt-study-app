// Daily set on the exercise pages (rasyba.html / skyryba.html / pratimai.html with ?daily).
// The run lives in sessionStorage (Game.saveRun / loadRun, game-core.js): { items:[{topic,id,kind,rule}], pos, results }.
// A page plays the items of its own topic from run.pos; the next topic's page takes over, the end goes to app.html?done.
// Leaving with the back arrow keeps the run, so Tęsti on home resumes it.
window.Daily = (() => {
  const PAGE = { rasyba: "rasyba.html", skyryba: "skyryba.html", pratimai: "pratimai.html" };
  const on = new URLSearchParams(location.search).has("daily") && !!window.Game;
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  // the unit one screen plays: a sentence for rasyba / skyryba ("r:3:1" -> "3"), the question for pratimai
  const unit = it => it.topic === "pratimai" ? it.id : String(it.id).split(":")[1];
  const pageOf = it => (PAGE[it.topic] || "app.html") + "?daily";

  function go(href) { location.href = href; }
  function finish() { try { window.Game.finishSet(); } catch {} go("app.html?done"); }

  // -> { run, items: [this screen's items], pos, total } or null (the page was handed off)
  function current(topic) {
    const run = window.Game.loadRun();
    if (!run || !run.items.length) { location.replace("app.html"); return null; }
    if (run.pos >= run.items.length) { finish(); return null; }
    const first = run.items[run.pos];
    if (first.topic !== topic) { location.replace(pageOf(first)); return null; }
    const items = [first];
    for (let p = run.pos + 1; p < run.items.length && run.items[p].topic === topic && unit(run.items[p]) === unit(first); p++) items.push(run.items[p]);
    return { run, items, pos: run.pos, total: run.items.length };
  }

  // one screen played: oks = { id: true/false }. Saves the run, then calls stay() when the next item is
  // this page's topic, or hands off to the next page / home.
  function advance(cur, oks, topic, stay) {
    const run = cur.run, results = [...run.results, ...cur.items.map(it => ({ id: it.id, ok: oks[it.id] ?? null }))];
    const pos = cur.pos + cur.items.length;
    window.Game.saveRun({ items: run.items, pos, results });
    if (pos >= run.items.length) return finish();
    const next = run.items[pos];
    if (next.topic === topic && stay) return stay();
    go(pageOf(next));
  }

  // "Sakinys 1 / 5"-style meta row for the whole run
  const progress = cur => `<span>${cur.pos + 1} / ${cur.total}</span><i style="width:${cur.pos / cur.total * 100}%"></i>`;

  // the rule card shown before a leech (item.rule === true): "Suklydai N kartus", rule, then the sentence
  // ruleOf(item) -> { title, text } from the page's own data; no text -> no card
  function ruleCard(cur, ruleOf) {
    const it = cur.items.find(x => x.rule);
    if (!it) return "";
    let title = "", text = "";
    try { ({ title, text } = ruleOf(it) || {}); } catch {}
    if (!text) return "";
    let miss = 0;
    try { miss = window.Game.read().mistakes2[it.id]?.miss || 0; } catch {}
    const word = n => (n % 10 === 1 && n % 100 !== 11) ? "kartą" : (n % 10 === 0 || (n % 100 > 10 && n % 100 < 20)) ? "kartų" : "kartus";
    return (miss ? `<p class="rtag">Suklydai ${miss} ${word(miss)}</p>` : "") +
      `<div class="rule rcard">${title ? `<h3>${esc(title)}</h3>` : ""}<p>${esc(text)}</p></div>`;
  }

  return { on, current, advance, progress, ruleCard, isLast: cur => cur.pos + cur.items.length >= cur.total };
})();
