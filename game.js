// Game layer: XP, levels and a day streak, all from real answers (nothing made up – a new user starts at 0).
// The record functions (data.js recordAnswer, skyryba-data.js skRecord, pratimai-data.js prRecord) call gameAward;
// test.html calls it directly for right answers in a redo. Shows a flame streak + level pill in the top bar.
(() => {
  const KEY = "game", XP = 10, XP_AGAIN = 2, PER_LEVEL = 250;
  const load = () => { let g; try { g = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { g = {}; } return { xp: g.xp || 0, days: g.days || [], done: g.done || {} }; };
  const save = g => { try { localStorage.setItem(KEY, JSON.stringify(g)); } catch {} window.onProgressSaved?.(); };
  // local date, not UTC, so practising at 01:00 counts for the right day
  const day = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("set-calm");

  // Days in a row up to today; if today isn't practised yet, up to yesterday (the streak isn't lost until the day ends)
  function streak(g = load()) {
    const set = new Set(g.days), d = new Date();
    if (!set.has(day(d))) d.setDate(d.getDate() - 1);
    let n = 0;
    while (set.has(day(d))) { n++; d.setDate(d.getDate() - 1); }
    return n;
  }
  const level = xp => ({ n: Math.floor(xp / PER_LEVEL) + 1, into: xp % PER_LEVEL, per: PER_LEVEL });

  // ---- top bar: streak + level pill (built once, then only its numbers change, so the bar can animate) ----
  const flame = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.6 3-1 4.6-2.5 6.3C8 10.5 6.5 12.3 6.5 15a5.5 5.5 0 0 0 11 0c0-2.2-.9-3.9-2-5.2-.3 1.3-1 2.2-2 2.6.6-3.6-.2-7.4-1.5-9.9z" fill="currentColor"/><path d="M12 21a2.8 2.8 0 0 1-2.8-2.8c0-1.6 1.3-2.6 2.1-3.9.4 1 1.1 1.4 1.7 1.6.4-.7.5-1.4.5-2 1 .9 1.3 2.3 1.3 3.2A2.8 2.8 0 0 1 12 21z" fill="var(--g-flame-core)"/></svg>';
  let pill, el = {};
  function render() {
    if (!pill) return;
    const g = load(), s = streak(g), L = level(g.xp);
    el.streak.classList.toggle("off", !s);
    el.streak.title = s ? `${s} d. iš eilės` : "Išspręsk bent vieną užduotį šiandien";
    el.s.textContent = s; el.sTxt.textContent = ` d. iš eilės`;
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
    pill.innerHTML = `<span class="gstreak">${flame}<span class="vh">Serija: </span><b></b><span class="vh"></span></span>` +
      `<span class="glvl"><span class="vh">Lygis </span><b></b><span class="gbar"><i></i></span><small></small></span>`;
    tbar.querySelector(".sset")?.before(pill);
    const [st, lv] = pill.children;
    el = { streak: st, s: st.querySelector("b"), sTxt: st.lastElementChild, lvl: lv, l: lv.querySelector("b"), bar: lv.querySelector("i"), xp: lv.querySelector("small") };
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
      const to = pill?.querySelector(".glvl");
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

  // Called once per answered blank / gap / choice. topic: rasyba | skyryba | kartu | rusis | kultura
  // Full XP the first time something is solved, a little for repeats (so grinding the same items doesn't pay much)
  window.gameAward = (topic, id, ok) => {
    const g = load(), before = level(g.xp).n, today = day();
    if (!g.days.includes(today)) { g.days.push(today); if (g.days.length > 400) g.days = g.days.slice(-400); }
    let got = 0;
    if (ok) {
      const d = (g.done[topic] ||= {});
      got = d[id] ? XP_AGAIN : XP;
      d[id] = 1;
      g.xp += got;
    }
    save(g);
    if (got) floatXp(got); else render();
    const after = level(g.xp).n;
    if (after > before) setTimeout(() => toast(`Lygis ${after}!`), 400);
  };

  window.gameState = () => { const g = load(); return { ...g, streak: streak(g), level: level(g.xp), today: g.days.includes(day()) }; };
  addEventListener("storage", e => { if (e.key === KEY) render(); });
  mount();
})();
