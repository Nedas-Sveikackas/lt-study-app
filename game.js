// Game layer (DOM side): streak + level pill in the top bar, +XP float, level-up toast.
// All the rules live in game-core.js (GameCore, must load before this file); this file only reads/writes
// localStorage through it and draws. Pages call:
//   Game.answer(id, ok, given, opts)  one answered blank/gap/choice, id with topic prefix ("r:3:1", "s:0:2", "p:kartu:4")
//   Game.finishSet()                  a set/round/test was finished: today counts for the streak
//   Game.addTest({score, max, secs})  a finished test, -> { best, last }
//   Game.dailySet(), Game.saveRun/loadRun/clearRun, Game.nearestExam(), Game.setExam(key, date), Game.mistakeCount()
// The old record functions (data.js recordAnswer, skyryba-data.js skRecord, pratimai-data.js prRecord) call Game.answer.
// Lithuanian plural: ltPlural(n, ["diena", "dienos", "dienų"]) -> 1 diena, 2-9 dienos, 0 and 10-20 dienų, 21 diena
window.ltPlural = (n, f) => { n = Math.abs(Math.floor(n)) || 0; const a = n % 10, b = n % 100; return a === 1 && b !== 11 ? f[0] : a >= 2 && (b < 10 || b > 20) ? f[1] : f[2]; };
(() => {
  const GC = window.GameCore;
  if (!GC) return; // game-core.js missing: no game layer, the pages still work
  const store = GC.createStore(localStorage, () => window.onProgressSaved?.());
  const ss = (() => { try { return sessionStorage; } catch { return null; } })();
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("set-calm");

  // ---- top bar: streak + level pill (built once, then only its numbers change, so the bar can animate) ----
  const flame = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.6 3-1 4.6-2.5 6.3C8 10.5 6.5 12.3 6.5 15a5.5 5.5 0 0 0 11 0c0-2.2-.9-3.9-2-5.2-.3 1.3-1 2.2-2 2.6.6-3.6-.2-7.4-1.5-9.9z" fill="currentColor"/><path d="M12 21a2.8 2.8 0 0 1-2.8-2.8c0-1.6 1.3-2.6 2.1-3.9.4 1 1.1 1.4 1.7 1.6.4-.7.5-1.4.5-2 1 .9 1.3 2.3 1.3 3.2A2.8 2.8 0 0 1 12 21z" fill="var(--g-flame-core)"/></svg>';
  let pill, el = {};
  function render() {
    if (!pill) return;
    const g = store.read().game, s = GC.streakInfo(g, GC.day()), L = GC.level(g.xp);
    el.streak.classList.toggle("off", !s.streak);
    // the visible "N d." is aria-hidden; screen readers get one line: "Serija: N d. iš eilės"
    if (s.streak) el.streak.removeAttribute("title"); else el.streak.title = "Išspręsk vieną rinkinį šiandien";
    el.s.textContent = s.streak; el.sTxt.textContent = `Serija: ${s.streak} d. iš eilės`;
    el.lvl.title = `${g.xp} XP, iki kito lygio ${L.per - L.into} XP`;
    el.l.textContent = L.n; el.xp.textContent = `${g.xp} XP`;
    el.bar.style.setProperty("--w", L.into / L.per);
  }
  function mount() {
    const tbar = document.querySelector(".tbar");
    if (!tbar || tbar.querySelector(".gstat")) return;
    pill = document.createElement("div");
    pill.className = "gstat";
    pill.setAttribute("role", "group");
    pill.setAttribute("aria-label", "Serija ir lygis");
    pill.innerHTML = `<span class="gstreak">${flame}<span class="vh"></span><b aria-hidden="true"></b><small aria-hidden="true">d.</small></span>` +
      `<span class="glvl"><span class="vh">Lygis </span><b></b><span class="gbar"><i></i></span><small></small></span>`;
    tbar.querySelector(".sset")?.before(pill);
    const [st, lv] = pill.children;
    el = { streak: st, s: st.querySelector("b"), sTxt: st.querySelector(".vh"), lvl: lv, l: lv.querySelector("b"), bar: lv.querySelector("i"), xp: lv.querySelector("small") };
    render();
  }

  // ---- +XP float (batched: one "+30" per check, not three "+10"s) ----
  let pend = 0, timer;
  function floatXp(n) {
    pend += n;
    clearTimeout(timer);
    timer = setTimeout(() => {
      const amount = pend; pend = 0;
      render();
      // the level is hidden in the top bar now: float from the streak instead
      let to = pill?.querySelector(".glvl");
      if (to && !to.offsetWidth) to = pill.querySelector(".gstreak");
      if (!to || reduce()) return;
      const r = to.getBoundingClientRect(), f = document.createElement("span");
      f.className = "gfloat"; f.textContent = `+${amount} XP`;
      f.style.left = r.left + r.width / 2 + "px"; f.style.top = r.bottom + 6 + "px";
      document.body.appendChild(f);
      to.classList.remove("gbump"); void to.offsetWidth; to.classList.add("gbump");
      f.addEventListener("animationend", () => f.remove());
    }, 60);
  }

  // one live region (created empty, filled later) so screen readers announce the level-up
  const live = document.createElement("div");
  live.className = "vh"; live.setAttribute("role", "status");
  document.body.appendChild(live);
  function toast(text) {
    live.textContent = text;
    const t = document.createElement("div");
    t.className = "gtoast"; t.setAttribute("aria-hidden", "true"); t.textContent = text;
    document.body.appendChild(t);
    setTimeout(() => t.remove(), 2600);
  }

  // A page checking a whole sentence wraps its record calls in Game.beginItem() / Game.endItem(allRight):
  // the answers in between are saved together and the item pays XP once (game-core.js itemXp).
  // Outside an item, one answer is one item (a pratimai question).
  let batch = null;
  function commit(r, before) {
    store.save(r.state, ["game", "mistakes2", "reviews"]);
    if (r.xp) floatXp(r.xp); else render();
    badge();
    const after = GC.level(r.state.game.xp).n;
    if (after > before) setTimeout(() => toast(`Lygis ${after}!`), 400);
  }
  function answer(id, ok, given, opts = {}) {
    if (batch) { batch.push({ id, ok, given, xp: opts.xp }); return { xp: 0, graduated: false, isNew: false, wasDue: false, batched: true }; }
    const st = store.read(), before = GC.level(st.game.xp).n;
    const r = GC.applyAnswer(st, id, ok, { given, today: GC.day(), now: Date.now(), xp: opts.xp });
    commit(r, before);
    return { xp: r.xp, graduated: r.graduated, isNew: r.isNew, wasDue: r.wasDue };
  }
  function beginItem() { batch = []; }
  function endItem(allRight = true) {
    const list = batch; batch = null;
    if (!list || !list.length) return { xp: 0, graduated: [] };
    const st = store.read(), before = GC.level(st.game.xp).n;
    const r = GC.applyItem(st, list, { today: GC.day(), now: Date.now(), allRight: allRight !== false });
    commit(r, before);
    return { xp: r.xp, graduated: r.graduated };
  }

  // every live item id per topic, from whatever data files this page loaded
  function pools() {
    const p = {};
    try { if (typeof SENTENCES !== "undefined") p.rasyba = SENTENCES.flatMap((s, si) => parse(s).flatMap((x, k) => x.t === undefined ? [`r:${si}:${k}`] : [])); } catch {}
    try { if (typeof SK_SENTENCES !== "undefined") p.skyryba = SK_SENTENCES.flatMap((s, si) => skParse(s).gaps.flatMap((x, g) => x.def ? [] : [`s:${si}:${g}`])); } catch {}
    try { if (typeof PR_MODES !== "undefined") p.pratimai = Object.keys(PR_MODES).flatMap(m => PR_MODES[m].items.map((_, i) => `p:${m}:${i}`)); } catch {}
    return p;
  }

  window.Game = {
    core: GC, store,
    read: () => store.read(),
    answer, beginItem, endItem,
    finishSet() {
      const st = store.read(), g = GC.finishSet(st.game, GC.day());
      if (g.days.length !== st.game.days.length) { store.save({ game: g }, ["game"]); render(); }
      return GC.streakInfo(g, GC.day());
    },
    addTest(res) {
      const st = store.read(), tests = GC.addTestResult(st.tests, { date: GC.dayTime(), ...res });
      store.save({ tests }, ["tests"]);
      return { best: GC.best(tests), last: GC.last(tests, 10) };
    },
    tests: () => { const t = store.read().tests; return { best: GC.best(t), last: GC.last(t, 10), all: t }; },
    exams: () => store.read().exams,
    setExam(key, date) {
      if (date !== "" && !GC.isDay(date)) return false;
      const ex = { ...store.read().exams, [key]: date };
      return store.save({ exams: ex }, ["exams"]);
    },
    nearestExam: () => GC.nearestExam(store.read().exams, GC.day()),
    pools,
    dailySet: (p = pools(), n = 10) => GC.dailySet(p, store.read(), GC.day(), n),
    saveRun: run => ss ? GC.saveRun(ss, { day: GC.day(), ...run }) : false,
    loadRun: () => ss ? GC.loadRun(ss, GC.day()) : null,
    clearRun: () => ss && GC.clearRun(ss),
    // open rašyba + skyryba + pratimai mistakes (the same lists the daily set pulls), dead ids pruned the
    // same way klaidos does (shell.js badge)
    mistakeCount() {
      try {
        // a topic whose data file isn't on this page is counted unpruned
        const m = store.read().mistakes2;
        const r = typeof loadMistakes === "function" ? Object.keys(loadMistakes()).length : GC.openCount(m, "r");
        const s = typeof skLoadMistakes === "function" ? Object.keys(skLoadMistakes()).length : GC.openCount(m, "s");
        const p = typeof prLoad === "function" ? Object.keys(prLoad()).length : GC.openCount(m, "p");
        return r + s + p;
      } catch { return 0; }
    },
    render
  };

  // old entry point, still called by test.html for right answers in a redo: an easy repeat, no XP
  window.gameAward = () => render();
  window.gameState = () => {
    const st = store.read(), g = st.game, s = GC.streakInfo(g, GC.day());
    return { ...g, streak: s.streak, best: s.best, freezes: s.freezes, level: GC.level(g.xp), today: s.today };
  };
  addEventListener("storage", e => { if (e.key === "game") render(); });
  mount();
  // the Klaidos badge in the menu: pruned count, set again once the data files below this script have loaded
  function badge() { try { window.shellBadge?.(window.Game.mistakeCount()); } catch {} }
  badge();
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", badge); else setTimeout(badge);
})();
