// Game layer logic: pure functions, no DOM. Runs in the browser (globalThis.GameCore) and in node (tests/).
// Storage keys (one per thing): game {xp, days, done}, mistakes2 {id: entry}, reviews {id: entry}, tests [..], exams {..}.
// Ids carry their topic: rasyba "r:si:k", skyryba "s:si:g", pratimai "p:mode:i".
// The old keys (rasyba-mistakes, rasyba-fixed, skyryba-mistakes, skyryba-fixed, pratimai-mistakes) stay as they are
// and are read through an adapter: an id they hold that mistakes2 doesn't know yet is brought in.
(function (root, factory) {
  const api = factory();
  if (typeof module === "object" && module.exports) module.exports = api;
  else root.GameCore = api;
})(typeof globalThis !== "undefined" ? globalThis : this, function () {
  "use strict";

  const KEYS = ["game", "mistakes2", "reviews", "tests", "exams"];
  const LEGACY = [
    ["rasyba-mistakes", "r", false], ["skyryba-mistakes", "s", false], ["pratimai-mistakes", "p", false],
    ["rasyba-fixed", "r", true], ["skyryba-fixed", "s", true]
  ];
  const XP_NEW = 10, XP_DUE = 5, XP_GRAD = 15, PER_LEVEL = 250;
  const STEPS = [1, 3, 7], MAX_FREEZES = 2, FREEZE_EVERY = 7, MAX_DAYS = 400, MAX_TESTS = 200;
  const EXAM_DEFAULTS = { pupp: "2027-05-06", vbe1: "" };
  const EXAM_NAMES = { pupp: "PUPP", vbe1: "VBE" };

  // ---------- small helpers ----------
  const isObj = x => !!x && typeof x === "object" && !Array.isArray(x);
  const parseMaybe = x => { if (typeof x !== "string") return x; try { return JSON.parse(x); } catch { return null; } };
  const int = x => { const n = Math.floor(Number(x)); return Number.isFinite(n) && n > 0 ? n : 0; };
  const num = x => { if (x === null || x === undefined || x === "" || typeof x === "boolean") return null; const n = Number(x); return Number.isFinite(n) && n >= 0 ? n : null; };
  const pad = n => String(n).padStart(2, "0");

  // local date (never toISOString: that is UTC and would put a 01:00 answer on the day before)
  const day = (d = new Date()) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
  const dayTime = (d = new Date()) => `${day(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  const isDay = s => {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
    const [y, m, d] = s.split("-").map(Number), t = new Date(Date.UTC(y, m - 1, d));
    return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
  };
  // day arithmetic on the calendar date only (UTC math on Y-M-D, so DST never shifts a day)
  const dayNum = s => { const [y, m, d] = s.split("-").map(Number); return Date.UTC(y, m - 1, d) / 864e5; };
  const diffDays = (a, b) => dayNum(b) - dayNum(a);
  const addDays = (s, n) => { const t = new Date(dayNum(s) * 864e5 + n * 864e5); return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`; };
  const dayList = a => Array.isArray(a) ? [...new Set(a.filter(isDay))].sort() : [];

  // ---------- id helpers ----------
  const ID_RE = /^([rsp]):(.+)$/;
  const topicOf = id => ({ r: "rasyba", s: "skyryba", p: "pratimai" })[(ID_RE.exec(id) || [])[1]] || null;
  // the id and topic the old code used (game.done[topic][id], rasyba-mistakes keys)
  function oldId(id) {
    const m = ID_RE.exec(id || "");
    if (!m) return null;
    if (m[1] === "p") return { topic: m[2].split(":")[0], id: m[2] };
    return { topic: m[1] === "r" ? "rasyba" : "skyryba", id: m[2] };
  }

  // ---------- normalize ----------
  function normGame(g) {
    g = parseMaybe(g);
    const src = isObj(g) ? g : {}, done = {};
    if (isObj(src.done)) for (const t in src.done) if (isObj(src.done[t])) done[t] = { ...src.done[t] };
    return { ...src, xp: int(src.xp), days: dayList(src.days).slice(-MAX_DAYS), done };
  }

  // entry: { miss, rightDays:[days], wrongDay, last, at, gone, fixedAt }
  //   at = ms of the last wrong, gone = ms it was cleared from a list, fixedAt = ms it graduated
  // old shape { wrong, streak, last, fixed } -> { miss: wrong, rightDays: [] } (+ fixedAt from fixed)
  function normEntry(e) {
    e = parseMaybe(e);
    if (!isObj(e)) return null;
    const { wrong, streak, fixed, ...rest } = e;
    const out = {
      ...rest,
      miss: int(e.miss !== undefined ? e.miss : wrong),
      rightDays: dayList(e.rightDays),
      wrongDay: isDay(e.wrongDay) ? e.wrongDay : "",
      last: typeof e.last === "string" ? e.last : e.last == null ? "" : String(e.last),
      at: int(e.at),
      gone: int(e.gone),
      fixedAt: int(e.fixedAt !== undefined ? e.fixedAt : fixed)
    };
    return out;
  }
  function normMistakes(m) {
    m = parseMaybe(m);
    const out = {};
    if (isObj(m)) for (const id in m) { const e = normEntry(m[id]); if (e) out[id] = e; }
    return out;
  }
  // bring in old-key mistakes that mistakes2 doesn't know (active ones first, so an id in both stays open)
  function importLegacy(m, state) {
    for (const [key, p, fixed] of LEGACY) {
      const old = parseMaybe(state[key]);
      if (!isObj(old)) continue;
      for (const id in old) {
        const full = p + ":" + id, e = old[id];
        if (full in m || !isObj(e) || !/^[\w-]+:\d+$/.test(id)) continue;
        m[full] = normEntry({ miss: int(e.wrong) || 1, rightDays: [], wrongDay: "", last: e.last, at: 0, gone: 0, fixedAt: fixed ? (int(e.fixed) || 1) : 0 });
      }
    }
    return m;
  }

  // review: { step: 0..2, due: day, seen: day, at: ms }
  function normReviews(r) {
    r = parseMaybe(r);
    const out = {};
    if (!isObj(r)) return out;
    for (const id in r) {
      const e = parseMaybe(r[id]);
      if (!isObj(e)) continue;
      out[id] = { ...e, step: Math.min(int(e.step), STEPS.length - 1), due: isDay(e.due) ? e.due : "", seen: isDay(e.seen) ? e.seen : "", at: int(e.at) };
    }
    return out;
  }

  function normTest(t) {
    t = parseMaybe(t);
    if (!isObj(t) || typeof t.date !== "string" || !t.date) return null;
    const max = num(t.max), score = num(t.score);
    if (!max || score === null) return null;
    const secs = num(t.secs);
    return { ...t, date: t.date, score: Math.min(score, max), max, secs };
  }
  const testKey = t => t.date + "|" + t.score;
  function normTests(a) {
    a = parseMaybe(a);
    if (!Array.isArray(a)) return [];
    const seen = new Set(), out = [];
    for (const x of a) { const t = normTest(x); if (t && !seen.has(testKey(t))) { seen.add(testKey(t)); out.push(t); } }
    return out.sort((x, y) => x.date < y.date ? -1 : x.date > y.date ? 1 : 0).slice(-MAX_TESTS);
  }

  function normExams(e) {
    e = parseMaybe(e);
    const src = isObj(e) ? e : {}, out = { ...src };
    for (const k in EXAM_DEFAULTS) {
      const v = src[k];
      out[k] = v === "" || isDay(v) ? v : EXAM_DEFAULTS[k];
    }
    return out;
  }

  // Any old or new shape (object, JSON string, garbage) -> the new shape. Never throws, keeps unknown fields,
  // running it twice gives the same result.
  function normalize(state) {
    try {
      state = parseMaybe(state);
      const src = isObj(state) ? state : {};
      const out = { ...src };
      out.game = normGame(src.game);
      out.mistakes2 = importLegacy(normMistakes(src.mistakes2), src);
      out.reviews = normReviews(src.reviews);
      out.tests = normTests(src.tests);
      out.exams = normExams(src.exams);
      return out;
    } catch {
      return { game: normGame(null), mistakes2: {}, reviews: {}, tests: [], exams: normExams(null) };
    }
  }

  // ---------- mistakes ----------
  // rights only count on days after the last wrong
  const rightsAfter = e => e.rightDays.filter(d => !e.wrongDay || d > e.wrongDay);
  const graduated = e => !!e && (rightsAfter(e).length >= 2 || e.fixedAt > e.at);
  const hidden = e => !!e && e.gone > e.at && e.gone >= e.fixedAt;
  const isOpen = e => !!e && !graduated(e) && !(e.gone > e.at);
  const isFixed = e => !!e && graduated(e) && !hidden(e);
  const needsRule = e => !!e && e.miss >= 3;

  function recordWrong(m, id, given, today, now) {
    const out = normMistakes(m);
    if (typeof id !== "string" || !ID_RE.test(id)) return out;
    const e = out[id] || normEntry({});
    out[id] = {
      ...e,
      miss: e.miss + 1,
      rightDays: [],
      wrongDay: isDay(today) ? today : e.wrongDay,
      last: given == null ? "" : String(given),
      // always newer than the last clear / graduation, even if the device clock went back
      at: Math.max(int(now), e.at + 1, e.gone + 1, e.fixedAt + 1)
    };
    return out;
  }
  // -> { mistakes, graduated: true when this answer made it leave the list }
  function recordRight(m, id, today, now) {
    const out = normMistakes(m), e = out[id];
    if (!e || !isOpen(e) || !isDay(today)) return { mistakes: out, graduated: false };
    // a right on the wrong day itself (or before it, clock back) doesn't count
    if (e.wrongDay && today <= e.wrongDay) return { mistakes: out, graduated: false };
    if (e.rightDays.includes(today)) return { mistakes: out, graduated: false };
    const n = { ...e, rightDays: dayList([...e.rightDays, today]) };
    const grad = graduated(n);
    if (grad) n.fixedAt = Math.max(int(now), n.at + 1);
    out[id] = n;
    return { mistakes: out, graduated: grad };
  }
  // the old {wrong, streak, last, fixed} shape the pages read
  const toLegacy = e => {
    const o = { wrong: e.miss, streak: rightsAfter(e).length, last: e.last };
    if (e.fixedAt) o.fixed = e.fixedAt;
    if (needsRule(e)) o.rule = true;
    return o;
  };
  // Mistakes of one topic letter ("r"/"s"/"p") in the old shape keyed by the old id; fixed = graduated list
  function legacyView(m, p, fixed) {
    const out = {};
    for (const id in m) {
      if (!id.startsWith(p + ":")) continue;
      if (fixed ? isFixed(m[id]) : isOpen(m[id])) out[id.slice(2)] = toLegacy(m[id]);
    }
    return out;
  }
  // A page replaced a whole list (klaidos "clear"): every entry of that list it no longer holds is hidden
  function applyListSave(m, p, fixed, keep, now) {
    const out = normMistakes(m), k = isObj(keep) ? keep : {};
    for (const id in out) {
      if (!id.startsWith(p + ":") || id.slice(2) in k) continue;
      const e = out[id];
      if (fixed ? isFixed(e) : isOpen(e)) out[id] = { ...e, gone: Math.max(int(now), e.at + 1, e.fixedAt + 1) };
    }
    return out;
  }
  const openCount = (m, p, isLive) => Object.keys(m || {}).filter(id => (!p || id.startsWith(p + ":")) && isOpen(m[id]) && (!isLive || isLive(id))).length;

  // ---------- streak ----------
  // Replays every active day in order: +1 per day in a row, a freeze earned per 7 days (max 2 held),
  // each missed day costs one; not enough freezes -> starts again at 1 (freezes kept).
  function replay(days) {
    let streak = 0, best = 0, freezes = 0, last = "";
    const frozen = [];
    for (const d of dayList(days)) {
      if (!last) streak = 1;
      else {
        const missed = diffDays(last, d) - 1;
        if (missed <= 0) streak++;
        else if (missed <= freezes) { freezes -= missed; for (let i = 1; i <= missed; i++) frozen.push(addDays(last, i)); streak++; }
        else streak = 1;
      }
      if (streak % FREEZE_EVERY === 0 && freezes < MAX_FREEZES) freezes++;
      if (streak > best) best = streak;
      last = d;
    }
    return { streak, best, freezes, last, frozen };
  }
  // what the top bar shows today: the streak stays alive while held freezes cover the missed days
  function streakInfo(game, today) {
    const g = normGame(game), r = replay(g.days);
    const doneToday = isDay(today) && g.days.includes(today);
    if (!r.last || !isDay(today)) return { streak: r.streak, best: r.best, freezes: r.freezes, today: doneToday };
    const missed = diffDays(r.last, today) - 1;   // < 0 when the clock went back: keep what we had
    if (missed <= 0) return { streak: r.streak, best: r.best, freezes: r.freezes, today: doneToday };
    if (missed <= r.freezes) return { streak: r.streak, best: r.best, freezes: r.freezes - missed, today: false };
    return { streak: 0, best: r.best, freezes: r.freezes, today: false };
  }
  // a day counts after one finished set
  function finishSet(game, today) {
    const g = normGame(game);
    if (!isDay(today) || g.days.includes(today)) return g;
    return { ...g, days: dayList([...g.days, today]).slice(-MAX_DAYS) };
  }

  // ---------- xp ----------
  const level = xp => { const x = int(xp); return { n: Math.floor(x / PER_LEVEL) + 1, into: x % PER_LEVEL, per: PER_LEVEL }; };

  // ---------- exams ----------
  function nearestExam(exams, today) {
    if (!isDay(today)) return null;
    const e = normExams(exams);
    let best = null;
    for (const k in e) {
      if (!isDay(e[k])) continue;
      const days = diffDays(today, e[k]);
      if (days >= 0 && (!best || days < best.days)) best = { key: k, name: EXAM_NAMES[k] || k, date: e[k], days };
    }
    return best;
  }
  // longest review gap: 20% of the days to the nearest exam, at least 1; no exam -> no cap
  const reviewCap = (exams, today) => { const x = nearestExam(exams, today); return x ? Math.max(1, Math.floor(x.days * 0.2)) : Infinity; };

  // ---------- reviews ----------
  const isDue = (e, today) => !!e && (!e.due || (isDay(today) && e.due <= today));
  // -> { reviews, isNew, wasDue }
  function reviewAnswer(r, id, ok, today, cap = Infinity, now = 0) {
    const out = normReviews(r);
    if (typeof id !== "string" || !id || !isDay(today)) return { reviews: out, isNew: false, wasDue: false };
    const gap = s => Math.max(1, Math.min(STEPS[s], cap > 0 ? cap : 1));
    const e = out[id];
    const at = Math.max(int(now), e ? e.at + 1 : 0);
    if (!e) { out[id] = { step: 0, due: addDays(today, gap(0)), seen: today, at }; return { reviews: out, isNew: true, wasDue: false }; }
    const wasDue = isDue(e, today);
    if (!ok) out[id] = { ...e, step: 0, due: addDays(today, gap(0)), seen: today, at };
    else if (wasDue) { const s = Math.min(e.step + 1, STEPS.length - 1); out[id] = { ...e, step: s, due: addDays(today, gap(s)), seen: today, at }; }
    // right but not due: an easy repeat, the schedule doesn't move
    return { reviews: out, isNew: false, wasDue };
  }

  // ---------- one answer ----------
  // XP is paid per item (a sentence, a question), never per blank:
  //   +15 a mistake graduated, else when every answer was right: +10 a new item on the first try, +5 a due review, else 0.
  // results: [{ ok, isNew, wasDue, graduated, pays }] (pays:false = a blank that never pays, e.g. a "no mark" gap)
  function itemXp(results, allRight = true) {
    const list = Array.isArray(results) ? results.filter(isObj) : [];
    if (list.some(r => r.graduated === true)) return XP_GRAD;
    if (!list.length || allRight !== true || !list.every(r => r.ok === true)) return 0;
    const paying = list.filter(r => r.pays !== false);
    if (!paying.length) return 0;
    if (paying.every(r => r.isNew === true)) return XP_NEW;
    if (paying.some(r => r.wasDue === true || r.isNew === true)) return XP_DUE;
    return 0;
  }
  // records one answer, pays nothing -> { state, ok, graduated, isNew, wasDue, pays }
  function recordOne(st, id, ok, opts, today, now) {
    ok = ok === true;
    const rv = reviewAnswer(st.reviews, id, ok, today, reviewCap(st.exams, today), now);
    let mistakes = st.mistakes2, grad = false;
    if (ok) ({ mistakes, graduated: grad } = recordRight(mistakes, id, today, now));
    else mistakes = recordWrong(mistakes, id, opts.given, today, now);
    // solved before the review queue existed (old game.done): a review, not a new item
    const o = oldId(id), seenBefore = !!(o && st.game.done[o.topic] && st.game.done[o.topic][o.id]);
    const isNew = rv.isNew && !seenBefore && !(id in st.mistakes2), wasDue = rv.wasDue || (rv.isNew && !isNew);
    const game = { ...st.game, done: { ...st.game.done } };
    if (ok && o) game.done[o.topic] = { ...(game.done[o.topic] || {}), [o.id]: 1 };
    return { state: { ...st, game, mistakes2: mistakes, reviews: rv.reviews }, ok, graduated: grad, isNew, wasDue, pays: opts.xp !== false };
  }
  const addXp = (st, xp) => xp ? { ...st, game: { ...st.game, xp: st.game.xp + xp } } : st;

  // one answer that is a whole item (a pratimai question) -> { state, xp, graduated, isNew, wasDue }.
  // opts: { given, today, now, xp:false for items that never pay }
  function applyAnswer(state, id, ok, opts = {}) {
    const st = normalize(state), today = isDay(opts.today) ? opts.today : day(), now = int(opts.now) || Date.now();
    if (typeof id !== "string" || !ID_RE.test(id)) return { state: st, xp: 0, graduated: false, isNew: false, wasDue: false };
    const r = recordOne(st, id, ok, isObj(opts) ? opts : {}, today, now), xp = itemXp([r]);
    return { state: addXp(r.state, xp), xp, graduated: r.graduated, isNew: r.isNew, wasDue: r.wasDue };
  }
  // every answer of one item (the blanks of one sentence) at once, paid once.
  // answers: [{ id, ok, given, xp }]; opts: { today, now, allRight: false when a blank was left out of answers wrong }
  // -> { state, xp, graduated: ids that graduated, results }
  function applyItem(state, answers, opts = {}) {
    let st = normalize(state);
    const o = isObj(opts) ? opts : {}, today = isDay(o.today) ? o.today : day(), now = int(o.now) || Date.now();
    const results = [];
    for (const a of Array.isArray(answers) ? answers : []) {
      if (!isObj(a) || typeof a.id !== "string" || !ID_RE.test(a.id)) continue;
      const r = recordOne(st, a.id, a.ok, a, today, now);
      st = r.state;
      results.push({ id: a.id, ok: r.ok, graduated: r.graduated, isNew: r.isNew, wasDue: r.wasDue, pays: r.pays });
    }
    const xp = itemXp(results, o.allRight !== false);
    return { state: addXp(st, xp), xp, graduated: results.filter(r => r.graduated).map(r => r.id), results };
  }

  // ---------- daily set ----------
  function hash(s) { let h = 2166136261; for (const c of String(s)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; }
  function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function shuffle(a, r) { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; }

  // pools: { rasyba: ["r:0:1", ...], skyryba: [...], pratimai: [...] } (only live ids; anything else in state is skipped)
  // -> { items: [{ topic, id, kind: "review"|"mistake"|"new", rule }], counts: { review, mistakes, new } }
  function dailySet(pools, state, today, n = 10) {
    const st = normalize(state), r = rng(hash(isDay(today) ? today : "")), size = Number.isFinite(Number(n)) ? Math.max(0, Math.floor(n)) : 10;
    const live = new Map(), byTopic = {};
    if (isObj(pools)) for (const t of Object.keys(pools).sort()) {
      if (!Array.isArray(pools[t])) continue;
      for (const id of pools[t]) if (typeof id === "string" && ID_RE.test(id) && !live.has(id)) { live.set(id, t); (byTopic[t] ||= []).push(id); }
    }
    const items = [], used = new Set(), counts = { review: 0, mistakes: 0, new: 0 };
    const take = (id, kind) => {
      if (items.length >= size || used.has(id)) return;
      used.add(id);
      items.push({ topic: live.get(id), id, kind, rule: needsRule(st.mistakes2[id]) });
      counts[kind === "mistake" ? "mistakes" : kind]++;
    };
    const ids = [...live.keys()];
    shuffle(ids.filter(id => st.reviews[id] && isDue(st.reviews[id], today)), r)
      .sort((a, b) => st.reviews[a].due < st.reviews[b].due ? -1 : st.reviews[a].due > st.reviews[b].due ? 1 : 0)
      .forEach(id => take(id, "review"));
    shuffle(ids.filter(id => isOpen(st.mistakes2[id])), r)
      .sort((a, b) => needsRule(st.mistakes2[b]) - needsRule(st.mistakes2[a]))
      .forEach(id => take(id, "mistake"));
    // new items: round-robin across topics so a set mixes them
    const fresh = Object.keys(byTopic).map(t => shuffle(byTopic[t].filter(id => !st.reviews[id] && !st.mistakes2[id]), r));
    for (let i = 0; items.length < size && fresh.some(f => i < f.length); i++) for (const f of fresh) if (i < f.length) take(f[i], "new");
    return { items, counts };
  }

  // ---------- tests ----------
  function addTestResult(tests, res) {
    const t = normTest(res), list = normTests(tests);
    return t ? normTests([...list, t]) : list;
  }
  const pct = t => t.score / t.max;
  function best(tests) {
    let b = null;
    for (const t of normTests(tests)) if (!b || pct(t) > pct(b) || (pct(t) === pct(b) && t.score > b.score)) b = t;
    return b;
  }
  const last = (tests, n = 10) => { const k = int(n); return k ? normTests(tests).slice(-k) : []; };

  // ---------- merging two devices (auth.js) ----------
  // a = cloud, b = this browser. Unknown fields kept (b wins on a clash).
  function mergeGame(a, b) {
    const x = normGame(a), y = normGame(b), done = { ...x.done };
    for (const t in y.done) done[t] = { ...(done[t] || {}), ...y.done[t] };
    return { ...x, ...y, xp: Math.max(x.xp, y.xp), days: dayList([...x.days, ...y.days]).slice(-MAX_DAYS), done };
  }
  function mergeMistakes(a, b) {
    const x = normMistakes(a), y = normMistakes(b), out = { ...x };
    for (const id in y) {
      const p = x[id], q = y[id];
      if (!p) { out[id] = q; continue; }
      out[id] = {
        ...p, ...q,
        miss: Math.max(p.miss, q.miss),
        rightDays: dayList([...p.rightDays, ...q.rightDays]),
        wrongDay: p.wrongDay > q.wrongDay ? p.wrongDay : q.wrongDay,
        last: p.at > q.at ? p.last : q.last,
        at: Math.max(p.at, q.at), gone: Math.max(p.gone, q.gone), fixedAt: Math.max(p.fixedAt, q.fixedAt)
      };
    }
    return out;
  }
  function mergeReviews(a, b) {
    const x = normReviews(a), y = normReviews(b), out = { ...x };
    for (const id in y) if (!x[id] || y[id].at >= x[id].at) out[id] = y[id];
    return out;
  }
  const mergeTests = (a, b) => normTests([...normTests(a), ...normTests(b)]);
  const mergeExams = (a, b) => { const x = parseMaybe(a), y = parseMaybe(b); return normExams({ ...(isObj(x) ? x : {}), ...(isObj(y) ? y : {}) }); };
  // whole state: legacy keys b-over-a as before, every game key merged, then normalized
  function mergeState(a, b) {
    const ra = isObj(parseMaybe(a)) ? parseMaybe(a) : {}, rb = isObj(parseMaybe(b)) ? parseMaybe(b) : {};
    const x = normalize(ra), y = normalize(rb);
    const out = { ...x, ...y };
    for (const [k] of LEGACY) if (k in ra || k in rb) out[k] = { ...(isObj(parseMaybe(ra[k])) ? parseMaybe(ra[k]) : {}), ...(isObj(parseMaybe(rb[k])) ? parseMaybe(rb[k]) : {}) };
    out.game = mergeGame(x.game, y.game);
    out.mistakes2 = mergeMistakes(x.mistakes2, y.mistakes2);
    out.reviews = mergeReviews(x.reviews, y.reviews);
    out.tests = mergeTests(x.tests, y.tests);
    out.exams = mergeExams(ra.exams, rb.exams);
    return normalize(out);
  }

  // What auth.js writes after a cloud pull. mode: "first" (first login in this browser: join both),
  // "other" (another account's leftovers here: cloud only), "dirty" (unsaved local changes win the old lists),
  // "clean" (the account wins the old lists). Game keys are always joined (except "other"), then normalized.
  const OLD_PAIRS = [["rasyba-mistakes", "rasyba-fixed"], ["skyryba-mistakes", "skyryba-fixed"]];
  function pullMerge(cloud, local, mode) {
    const c = isObj(parseMaybe(cloud)) ? parseMaybe(cloud) : {}, l = isObj(parseMaybe(local)) ? parseMaybe(local) : {};
    const obj = x => { x = parseMaybe(x); return isObj(x) ? { ...x } : {}; };
    const out = {};
    if (mode === "first" || mode === "other") {
      for (const [k] of LEGACY) out[k] = mode === "other" ? obj(c[k]) : { ...obj(c[k]), ...obj(l[k]) };
      const lm = Object.fromEntries(LEGACY.map(([k]) => [k, obj(l[k])]));
      for (const [m, f] of OLD_PAIRS)
        for (const id in out[m]) if (out[f][id]) (mode === "other" || !(id in lm[f]) || id in lm[m]) ? delete out[f][id] : delete out[m][id];
    } else for (const [k] of LEGACY) out[k] = obj((mode === "dirty" ? l : c)[k]);
    if (mode === "other") for (const k of KEYS) out[k] = c[k];
    else {
      const x = normalize(c), y = normalize(l);
      out.game = mergeGame(x.game, y.game);
      out.mistakes2 = mergeMistakes(x.mistakes2, y.mistakes2);
      out.reviews = mergeReviews(x.reviews, y.reviews);
      out.tests = mergeTests(x.tests, y.tests);
      out.exams = mergeExams(c.exams, l.exams);
    }
    const n = normalize(out);
    for (const k of KEYS) out[k] = n[k];
    return out;
  }

  // ---------- storage (pass localStorage / sessionStorage in; nothing touched at import) ----------
  function createStore(storage, onSaved) {
    const get = k => { try { const v = storage.getItem(k); return v == null ? null : JSON.parse(v); } catch { return null; } };
    const set = k => v => { try { storage.setItem(k, JSON.stringify(v)); return true; } catch { return false; } };
    function read() {
      const raw = {};
      for (const k of KEYS) raw[k] = get(k);
      for (const [k] of LEGACY) raw[k] = get(k);
      return normalize(raw);
    }
    // writes the given keys of a state; a failed write returns false and never throws
    function save(state, keys = KEYS) {
      let ok = true;
      for (const k of keys) if (k in state) ok = set(k)(state[k]) && ok;
      try { onSaved && onSaved(); } catch {}
      return ok;
    }
    return { read, save, get, set: (k, v) => set(k)(v) };
  }
  // daily set progress in sessionStorage, so a sync reload mid-set resumes; another day's run is dropped
  const RUN_KEY = "dailyRun";
  function saveRun(storage, run) { try { storage.setItem(RUN_KEY, JSON.stringify(run)); return true; } catch { return false; } }
  function loadRun(storage, today) {
    let r; try { r = JSON.parse(storage.getItem(RUN_KEY)); } catch { r = null; }
    if (!isObj(r) || r.day !== today || !Array.isArray(r.items)) return null;
    return { ...r, pos: Math.min(int(r.pos), r.items.length), results: Array.isArray(r.results) ? r.results : [] };
  }
  function clearRun(storage) { try { storage.removeItem(RUN_KEY); } catch {} }

  return {
    KEYS, LEGACY, STEPS, XP_NEW, XP_DUE, XP_GRAD, PER_LEVEL, EXAM_DEFAULTS,
    day, dayTime, isDay, diffDays, addDays, topicOf, oldId,
    normalize, normGame, normMistakes, normReviews, normTests, normExams,
    recordWrong, recordRight, graduated, isOpen, isFixed, needsRule, legacyView, applyListSave, openCount, toLegacy,
    replay, streakInfo, finishSet, level,
    nearestExam, reviewCap, isDue, reviewAnswer, applyAnswer, applyItem, itemXp, dailySet,
    addTestResult, best, last,
    mergeGame, mergeMistakes, mergeReviews, mergeTests, mergeExams, mergeState, pullMerge,
    createStore, saveRun, loadRun, clearRun
  };
});
