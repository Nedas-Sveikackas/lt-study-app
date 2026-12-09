// node --test tests/  (no deps). Pure logic of game-core.js.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
const GC = createRequire(import.meta.url)("../game-core.js");

const GARBAGE = [null, undefined, "", "{not json", "null", 42, -1, NaN, true, [], [1, 2], "[]", () => 1, { a: 1 }];
const shapeOK = s => {
  assert.equal(typeof s.game.xp, "number");
  assert.ok(Array.isArray(s.game.days));
  assert.equal(typeof s.game.done, "object");
  assert.equal(typeof s.mistakes2, "object");
  assert.equal(typeof s.reviews, "object");
  assert.ok(Array.isArray(s.tests));
  assert.equal(typeof s.exams, "object");
};
const memStorage = (init = {}) => {
  const m = new Map(Object.entries(init));
  return { getItem: k => m.has(k) ? m.get(k) : null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k), map: m };
};

// ---------- realistic fixture: exactly what the current app writes ----------
// data.js recordAnswer: rasyba-mistakes {"si:k": {wrong, streak, last}}, rasyba-fixed {"si:k": {wrong, last, fixed: ms}}
// skyryba-data.js skRecord: same shapes in skyryba-*; pratimai-data.js prRecord: pratimai-mistakes {"mode:i": {wrong, streak, last}}
// game.js v2: game {xp, days:[YYYY-MM-DD], done:{topic:{id:1}}}; auth.js adds sync-owner / sync-dirty (not game keys)
const OLD = {
  "rasyba-mistakes": JSON.stringify({ "3:1": { wrong: 2, streak: 1, last: "nesąmonė" }, "12:0": { wrong: 1, streak: 0, last: "" } }),
  "rasyba-fixed": JSON.stringify({ "5:2": { wrong: 1, last: "kąsti", fixed: 1764000000000 } }),
  "skyryba-mistakes": JSON.stringify({ "0:2": { wrong: 4, streak: 0, last: "," } }),
  "skyryba-fixed": JSON.stringify({ "7:1": { wrong: 2, last: "", fixed: 1764100000000 } }),
  "pratimai-mistakes": JSON.stringify({ "kartu:4": { wrong: 1, streak: 0, last: "kartu" }, "rusis:0": { wrong: 3, streak: 1, last: "b" } }),
  "game": JSON.stringify({ xp: 260, days: ["2026-11-30", "2026-12-01", "2026-12-02"], done: { rasyba: { "3:1": 1, "1:0": 1 }, skyryba: { "2:0": 1 }, kartu: { "kartu:1": 1 } } })
};

// ---------- normalize ----------
test("normalize: garbage never throws and gives the full shape", () => {
  for (const g of GARBAGE) shapeOK(GC.normalize(g));
  shapeOK(GC.normalize({ game: "{bad", mistakes2: [1], reviews: "x", tests: { a: 1 }, exams: 5 }));
  shapeOK(GC.normalize({ game: { xp: "abc", days: "2026-01-01", done: [] } }));
  assert.equal(GC.normalize({ game: { xp: -50 } }).game.xp, 0);
  assert.equal(GC.normalize({ game: { xp: "120" } }).game.xp, 120);
});
test("normalize: idempotent, keeps unknown fields", () => {
  const raw = { ...OLD, extra: { keep: 1 }, game: JSON.parse(OLD.game) };
  raw.game.theme = "dark";
  const a = GC.normalize(raw), b = GC.normalize(a), c = GC.normalize(JSON.stringify(a));
  assert.deepEqual(b, a); assert.deepEqual(c, a);
  assert.deepEqual(a.extra, { keep: 1 });
  assert.equal(a.game.theme, "dark");
  a.mistakes2["r:3:1"].note = "x";
  assert.equal(GC.normalize(a).mistakes2["r:3:1"].note, "x");
});
test("normalize: bad days, bad entries, bad tests dropped", () => {
  const s = GC.normalize({
    game: { days: ["2026-12-01", "2026-12-01", "2026-13-40", "yesterday", 5, null, "2026-11-30"] },
    mistakes2: { "r:1:1": null, "r:1:2": "zz", "r:1:3": { miss: "2", rightDays: ["bad", "2026-12-01"] } },
    tests: [{ date: "2026-12-01T10:00:00", score: 5, max: 10 }, { score: 1, max: 2 }, { date: "x", score: 1, max: 0 }, "junk"]
  });
  assert.deepEqual(s.game.days, ["2026-11-30", "2026-12-01"]);
  assert.deepEqual(Object.keys(s.mistakes2), ["r:1:3"]);
  assert.equal(s.mistakes2["r:1:3"].miss, 2);
  assert.deepEqual(s.mistakes2["r:1:3"].rightDays, ["2026-12-01"]);
  assert.equal(s.tests.length, 1);
});

// ---------- migration ----------
test("migration: real old localStorage shapes load without loss", () => {
  const st = GC.createStore(memStorage(OLD)).read();
  shapeOK(st);
  const m = st.mistakes2;
  assert.deepEqual(Object.keys(m).sort(), ["p:kartu:4", "p:rusis:0", "r:12:0", "r:3:1", "r:5:2", "s:0:2", "s:7:1"]);
  // old {wrong, streak, last} -> {miss: wrong, rightDays: []}
  assert.equal(m["r:3:1"].miss, 2); assert.deepEqual(m["r:3:1"].rightDays, []); assert.equal(m["r:3:1"].last, "nesąmonė");
  assert.ok(!("wrong" in m["r:3:1"]) && !("streak" in m["r:3:1"]));
  // open stays open, fixed stays fixed
  assert.ok(GC.isOpen(m["r:3:1"]) && GC.isOpen(m["s:0:2"]) && GC.isOpen(m["p:rusis:0"]));
  assert.ok(GC.isFixed(m["r:5:2"]) && GC.isFixed(m["s:7:1"]));
  assert.ok(GC.needsRule(m["s:0:2"]) && GC.needsRule(m["p:rusis:0"]) && !GC.needsRule(m["r:3:1"]));
  // what the pages read back is the same lists as before
  assert.deepEqual(Object.keys(GC.legacyView(m, "r", false)).sort(), ["12:0", "3:1"]);
  assert.deepEqual(Object.keys(GC.legacyView(m, "r", true)), ["5:2"]);
  assert.deepEqual(Object.keys(GC.legacyView(m, "s", false)), ["0:2"]);
  assert.deepEqual(Object.keys(GC.legacyView(m, "p", false)).sort(), ["kartu:4", "rusis:0"]);
  assert.equal(GC.legacyView(m, "r", false)["3:1"].wrong, 2);
  // game: xp, days, done untouched
  assert.equal(st.game.xp, 260); assert.equal(st.game.days.length, 3); assert.equal(st.game.done.rasyba["3:1"], 1);
  assert.equal(GC.level(st.game.xp).n, 2);
  // defaults for new keys
  assert.deepEqual(st.reviews, {}); assert.deepEqual(st.tests, []); assert.equal(st.exams.pupp, "2027-05-06"); assert.equal(st.exams.vbe1, "");
});
test("migration: an id in both old and new keys keeps the new entry, garbage old keys ignored", () => {
  const st = GC.createStore(memStorage({ ...OLD, mistakes2: JSON.stringify({ "r:3:1": { miss: 9, rightDays: [] } }), "skyryba-mistakes": "{broken" })).read();
  assert.equal(st.mistakes2["r:3:1"].miss, 9);
  assert.ok(!("s:0:2" in st.mistakes2));
  const odd = GC.normalize({ "rasyba-mistakes": { "notanid": { wrong: 1 }, "1:2": "str", "2:3": { wrong: "x" } } });
  assert.deepEqual(Object.keys(odd.mistakes2), ["r:2:3"]);
  assert.equal(odd.mistakes2["r:2:3"].miss, 1);
});
test("migration: first answer on an item solved before (old game.done) is a review, not new XP", () => {
  const st = GC.createStore(memStorage(OLD)).read();
  const r = GC.applyAnswer(st, "r:1:0", true, { today: "2026-12-06", now: 1 });
  assert.equal(r.isNew, false); assert.equal(r.xp, GC.XP_DUE);
  const fresh = GC.applyAnswer(st, "r:2:0", true, { today: "2026-12-06", now: 1 });
  assert.equal(fresh.isNew, true); assert.equal(fresh.xp, GC.XP_NEW);
});

// ---------- dates ----------
test("day: local date, not UTC", () => {
  const d = new Date(2026, 0, 1, 0, 30); // 00:30 local
  assert.equal(GC.day(d), "2026-01-01");
  assert.match(GC.dayTime(d), /^2026-01-01T00:30:00$/);
  assert.equal(GC.addDays("2026-12-31", 1), "2027-01-01");
  assert.equal(GC.addDays("2028-02-28", 1), "2028-02-29");
  assert.equal(GC.diffDays("2026-03-28", "2026-03-30"), 2); // DST weekend
  assert.ok(!GC.isDay("2026-02-30") && !GC.isDay(null) && GC.isDay("2026-02-28"));
});

// ---------- mistakes ----------
const T = ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04"];
test("mistakes: bad input to record functions", () => {
  for (const g of GARBAGE) {
    assert.equal(typeof GC.recordWrong(g, "r:1:1", "x", T[0], 1), "object");
    assert.equal(typeof GC.recordRight(g, "r:1:1", T[0], 1).mistakes, "object");
    assert.deepEqual(GC.recordWrong({}, g, "x", T[0], 1), {});
  }
  assert.equal(GC.recordRight({}, "r:1:1", T[0], 1).graduated, false); // right on an item that was never wrong
  assert.equal(GC.recordWrong({}, "r:1:1", null, T[0], 1)["r:1:1"].last, "");
});
test("mistakes: graduates after right on exactly 2 different days after the wrong", () => {
  let m = GC.recordWrong({}, "r:1:1", "x", T[0], 1);
  let r = GC.recordRight(m, "r:1:1", T[1], 2); m = r.mistakes;
  assert.equal(r.graduated, false); assert.ok(GC.isOpen(m["r:1:1"]));
  r = GC.recordRight(m, "r:1:1", T[2], 3);
  assert.equal(r.graduated, true); assert.ok(GC.isFixed(r.mistakes["r:1:1"])); assert.ok(!GC.isOpen(r.mistakes["r:1:1"]));
});
test("mistakes: same day twice counts once; right on the wrong day doesn't count", () => {
  let m = GC.recordWrong({}, "s:0:0", ",", T[0], 1);
  m = GC.recordRight(m, "s:0:0", T[0], 2).mistakes;
  assert.deepEqual(m["s:0:0"].rightDays, []);
  m = GC.recordRight(m, "s:0:0", T[1], 3).mistakes;
  const r = GC.recordRight(m, "s:0:0", T[1], 4);
  assert.equal(r.graduated, false); assert.deepEqual(r.mistakes["s:0:0"].rightDays, [T[1]]);
});
test("mistakes: a wrong between rights starts over; miss>=3 needs the rule", () => {
  let m = GC.recordWrong({}, "p:kartu:1", "a", T[0], 1);
  m = GC.recordRight(m, "p:kartu:1", T[1], 2).mistakes;
  m = GC.recordWrong(m, "p:kartu:1", "b", T[2], 3);
  assert.deepEqual(m["p:kartu:1"].rightDays, []); assert.equal(m["p:kartu:1"].miss, 2);
  assert.equal(GC.needsRule(m["p:kartu:1"]), false);
  m = GC.recordWrong(m, "p:kartu:1", "c", T[2], 4);
  assert.equal(GC.needsRule(m["p:kartu:1"]), true);
  assert.equal(GC.toLegacy(m["p:kartu:1"]).rule, true);
  assert.equal(GC.recordRight(m, "p:kartu:1", T[3], 5).graduated, false);
});
test("mistakes: clock going back never graduates early or breaks", () => {
  let m = GC.recordWrong({}, "r:2:2", "x", T[2], 100);
  m = GC.recordRight(m, "r:2:2", T[1], 50).mistakes; // earlier day than the wrong
  assert.deepEqual(m["r:2:2"].rightDays, []);
  m = GC.recordWrong(m, "r:2:2", "y", T[0], 10); // clock back: still newer than before
  assert.ok(m["r:2:2"].at > 100);
});
test("mistakes: graduated then wrong again reopens; list save hides cleared ids", () => {
  let m = GC.recordWrong({}, "r:1:1", "x", T[0], 1);
  m = GC.recordRight(m, "r:1:1", T[1], 2).mistakes;
  m = GC.recordRight(m, "r:1:1", T[2], 3).mistakes;
  m = GC.recordWrong(m, "r:1:1", "z", T[3], 4);
  assert.ok(GC.isOpen(m["r:1:1"]));
  m = GC.recordWrong(m, "r:2:1", "q", T[3], 5);
  const cleared = GC.applyListSave(m, "r", false, { "2:1": {} }, 6);
  assert.deepEqual(Object.keys(GC.legacyView(cleared, "r", false)), ["2:1"]);
  assert.equal(GC.openCount(cleared, "r"), 1);
  assert.equal(GC.openCount(cleared, "r", id => id !== "r:2:1"), 0); // dead ids pruned like klaidos
  // wrong after a clear: back on the list
  assert.ok(GC.isOpen(GC.recordWrong(cleared, "r:1:1", "", T[3], 1)["r:1:1"]));
  assert.equal(GC.openCount(null), 0);
});

// ---------- streak ----------
const days = (start, n) => Array.from({ length: n }, (_, i) => GC.addDays(start, i));
test("streak: garbage and empty", () => {
  for (const g of GARBAGE) { const s = GC.streakInfo(g, "2026-12-06"); assert.equal(s.streak, 0); assert.equal(s.freezes, 0); }
  assert.equal(GC.streakInfo({ days: ["2026-12-06"] }, "garbage").streak, 1);
});
test("streak: a day counts after a finished set, twice the same day is one", () => {
  let g = GC.finishSet({}, "2026-12-06");
  g = GC.finishSet(g, "2026-12-06");
  assert.deepEqual(g.days, ["2026-12-06"]);
  assert.deepEqual(GC.streakInfo(g, "2026-12-06"), { streak: 1, best: 1, freezes: 0, today: true });
  assert.equal(GC.streakInfo(g, "2026-12-07").streak, 1); // yesterday's still alive today
  assert.equal(GC.finishSet(g, "bad").days.length, 1);
});
test("streak: freeze earned on the 7th day, max 2 held", () => {
  assert.equal(GC.replay(days("2026-11-01", 6)).freezes, 0);
  assert.equal(GC.replay(days("2026-11-01", 7)).freezes, 1);
  assert.equal(GC.replay(days("2026-11-01", 14)).freezes, 2);
  assert.equal(GC.replay(days("2026-11-01", 21)).freezes, 2);
  assert.equal(GC.replay(days("2026-11-01", 21)).streak, 21);
});
test("streak: missed days spend freezes; 2 missed with 1 freeze resets to 1", () => {
  const seven = days("2026-11-01", 7); // ends 11-07, 1 freeze
  assert.deepEqual(GC.replay([...seven, "2026-11-09"]), { streak: 8, best: 8, freezes: 0, last: "2026-11-09", frozen: ["2026-11-08"] });
  const r = GC.replay([...seven, "2026-11-10"]);
  assert.equal(r.streak, 1); assert.equal(r.best, 7); assert.equal(r.freezes, 1);
  // today view: 1 missed day covered, 2 not
  assert.equal(GC.streakInfo({ days: seven }, "2026-11-09").streak, 7);
  assert.equal(GC.streakInfo({ days: seven }, "2026-11-09").freezes, 0);
  assert.equal(GC.streakInfo({ days: seven }, "2026-11-10").streak, 0);
  const fourteen = days("2026-11-01", 14); // 2 freezes
  assert.equal(GC.replay([...fourteen, GC.addDays("2026-11-14", 3)]).streak, 15);
});
test("streak: device clock going backwards never breaks it", () => {
  const g = { days: days("2026-12-01", 5) };
  const s = GC.streakInfo(g, "2026-11-20");
  assert.equal(s.streak, 5); assert.ok(s.streak >= 0);
  const g2 = GC.finishSet(g, "2026-11-20"); // set finished while clock was back
  assert.equal(GC.streakInfo(g2, "2026-12-06").streak, 5);
  assert.ok(GC.replay(g2.days).streak >= 1);
});

// ---------- xp / level ----------
test("level: curve kept from game.js (250 per level)", () => {
  assert.deepEqual(GC.level(0), { n: 1, into: 0, per: 250 });
  assert.deepEqual(GC.level(249), { n: 1, into: 249, per: 250 });
  assert.deepEqual(GC.level(250), { n: 2, into: 0, per: 250 });
  for (const g of GARBAGE) assert.equal(GC.level(g).n, 1);
});
test("xp: +10 new first try, 0 repeat, +5 due review, +15 graduation, 0 wrong, xp:false pays nothing", () => {
  const D = "2026-12-01";
  let r = GC.applyAnswer({}, "r:1:1", true, { today: D, now: 1 });
  assert.equal(r.xp, 10); assert.equal(r.isNew, true);
  r = GC.applyAnswer(r.state, "r:1:1", true, { today: D, now: 2 });
  assert.equal(r.xp, 0); // easy repeat
  r = GC.applyAnswer(r.state, "r:1:1", true, { today: GC.addDays(D, 1), now: 3 });
  assert.equal(r.xp, 5); assert.equal(r.wasDue, true);
  assert.equal(r.state.game.xp, 15);
  // new item first try wrong: 0, then graduate on 2 later days
  let w = GC.applyAnswer({}, "s:0:1", false, { today: D, given: ",", now: 1 });
  assert.equal(w.xp, 0); assert.ok(GC.isOpen(w.state.mistakes2["s:0:1"]));
  w = GC.applyAnswer(w.state, "s:0:1", true, { today: GC.addDays(D, 1), now: 2 });
  assert.equal(w.xp, 5);
  w = GC.applyAnswer(w.state, "s:0:1", true, { today: GC.addDays(D, 2), now: 3 });
  assert.equal(w.graduated, true); assert.equal(w.xp, 15); // not due (3-day step) + graduation
  const nx = GC.applyAnswer({}, "s:0:9", true, { today: D, xp: false });
  assert.equal(nx.xp, 0);
  for (const g of GARBAGE) { const b = GC.applyAnswer(g, g, true, {}); assert.equal(b.xp, 0); shapeOK(b.state); }
  assert.equal(GC.applyAnswer({}, "r:1:1", "yes", { today: D }).xp, 0); // only true is right
});
test("xp: same answer submitted twice pays once", () => {
  const a = GC.applyAnswer({}, "p:rusis:2", true, { today: "2026-12-01", now: 1 });
  const b = GC.applyAnswer(a.state, "p:rusis:2", true, { today: "2026-12-01", now: 1 });
  assert.equal(a.xp + b.xp, 10);
  assert.equal(b.state.game.done.rusis["rusis:2"], 1);
});

test("xp per item: a 3 blank new sentence all right pays +10 once, not +30", () => {
  const D = "2026-12-01", ans = [0, 1, 2].map(k => ({ id: "r:4:" + k, ok: true, given: "a" }));
  const r = GC.applyItem({}, ans, { today: D, now: 1 });
  assert.equal(r.xp, 10); assert.equal(r.state.game.xp, 10);
  assert.equal(Object.keys(r.state.reviews).length, 3); // every blank still scheduled
  // same day again: easy repeat, 0
  assert.equal(GC.applyItem(r.state, ans, { today: D, now: 2 }).xp, 0);
  // next day: due review, +5 once
  const d = GC.applyItem(r.state, ans, { today: GC.addDays(D, 1), now: 3 });
  assert.equal(d.xp, 5);
});
test("xp per item: one wrong blank -> 0, allRight:false -> 0, wrong blank recorded", () => {
  const D = "2026-12-01";
  const r = GC.applyItem({}, [{ id: "r:5:0", ok: true }, { id: "r:5:1", ok: false, given: "x" }], { today: D, now: 1 });
  assert.equal(r.xp, 0); assert.ok(GC.isOpen(r.state.mistakes2["r:5:1"]));
  assert.equal(r.state.mistakes2["r:5:1"].last, "x");
  // an empty blank the page did not record: the caller says allRight:false
  assert.equal(GC.applyItem({}, [{ id: "r:6:0", ok: true }], { today: D, allRight: false }).xp, 0);
});
test("xp per item: a graduation pays +15 once per item, even with two graduations or xp:false", () => {
  const D = "2026-12-01";
  let s = GC.applyItem({}, [{ id: "s:1:0", ok: false, given: "" }, { id: "s:1:1", ok: false, given: "" }], { today: D, now: 1 }).state;
  s = GC.applyItem(s, [{ id: "s:1:0", ok: true }, { id: "s:1:1", ok: true }], { today: GC.addDays(D, 1), now: 2 }).state;
  const g = GC.applyItem(s, [{ id: "s:1:0", ok: true }, { id: "s:1:1", ok: true, xp: false }], { today: GC.addDays(D, 2), now: 3 });
  assert.deepEqual(g.graduated, ["s:1:0", "s:1:1"]); assert.equal(g.xp, 15);
});
test("xp per item: non paying gaps are skipped, only non paying -> 0, garbage safe", () => {
  const D = "2026-12-01";
  assert.equal(GC.applyItem({}, [{ id: "s:2:0", ok: true }, { id: "s:2:1", ok: true, xp: false }], { today: D }).xp, 10);
  assert.equal(GC.applyItem({}, [{ id: "s:3:1", ok: true, xp: false }], { today: D }).xp, 0);
  assert.equal(GC.applyItem({}, [], { today: D }).xp, 0);
  for (const g of GARBAGE) { const b = GC.applyItem(g, g, g); assert.equal(b.xp, 0); shapeOK(b.state); }
  assert.equal(GC.applyItem({}, [null, { id: "bad" }, { id: "r:7:0", ok: "yes" }], { today: D }).xp, 0);
  assert.equal(GC.itemXp(null), 0); assert.equal(GC.itemXp([{ ok: true, isNew: true }], false), 0);
});
test("xp per item: a full 10 sentence first set stays at level 1", () => {
  let st = {}, total = 0;
  for (let si = 0; si < 10; si++) {
    const r = GC.applyItem(st, [0, 1, 2, 3].map(k => ({ id: `r:${si}:${k}`, ok: true })), { today: "2026-12-01", now: si + 1 });
    st = r.state; total += r.xp;
  }
  assert.equal(total, 100); assert.equal(GC.level(st.game.xp).n, 1);
});

// ---------- reviews ----------
test("reviews: 1, 3, 7 days; wrong back to 1; past due counts as due", () => {
  let r = GC.reviewAnswer({}, "r:1:1", true, "2026-12-01").reviews;
  assert.equal(r["r:1:1"].due, "2026-12-02");
  r = GC.reviewAnswer(r, "r:1:1", true, "2026-12-02").reviews;
  assert.equal(r["r:1:1"].due, "2026-12-05");
  r = GC.reviewAnswer(r, "r:1:1", true, "2026-12-05").reviews;
  assert.equal(r["r:1:1"].due, "2026-12-12");
  r = GC.reviewAnswer(r, "r:1:1", true, "2026-12-12").reviews;
  assert.equal(r["r:1:1"].due, "2026-12-19"); // stays at 7
  r = GC.reviewAnswer(r, "r:1:1", false, "2026-12-20").reviews;
  assert.equal(r["r:1:1"].step, 0); assert.equal(r["r:1:1"].due, "2026-12-21");
  assert.ok(GC.isDue(r["r:1:1"], "2027-03-01")); assert.ok(!GC.isDue(r["r:1:1"], "2026-12-20"));
  const early = GC.reviewAnswer(r, "r:1:1", true, "2026-12-20"); // not due: nothing moves
  assert.equal(early.wasDue, false); assert.deepEqual(early.reviews["r:1:1"].due, "2026-12-21");
  for (const g of GARBAGE) assert.equal(typeof GC.reviewAnswer(g, "r:1:1", true, "2026-12-01").reviews, "object");
  assert.equal(GC.reviewAnswer({}, "r:1:1", true, "bad").isNew, false);
});
test("reviews: gap capped at 20% of days to the nearest exam, min 1", () => {
  const today = "2026-12-01";
  assert.equal(GC.reviewCap({ pupp: "" }, today), Infinity);           // no exam
  assert.equal(GC.reviewCap({ pupp: "2026-11-01" }, today), Infinity); // exam in past
  assert.equal(GC.reviewCap({ pupp: "2026-12-02" }, today), 1);        // exam tomorrow
  assert.equal(GC.reviewCap({ pupp: "2026-12-16" }, today), 3);        // 15 days -> 3
  let r = GC.reviewAnswer({ "r:1:1": { step: 1, due: today, seen: "2026-11-28" } }, "r:1:1", true, today, 3).reviews;
  assert.equal(r["r:1:1"].due, "2026-12-04"); // 7 capped to 3
  r = GC.reviewAnswer({}, "r:1:1", true, today, 0).reviews;
  assert.equal(r["r:1:1"].due, "2026-12-02"); // cap 0 -> min 1
  const a = GC.applyAnswer({ exams: { pupp: "2026-12-02" } }, "r:3:3", true, { today, now: 1 });
  assert.equal(a.state.reviews["r:3:3"].due, "2026-12-02");
});

// ---------- exams ----------
test("exams: defaults and nearestExam", () => {
  assert.deepEqual(GC.normalize(null).exams, { pupp: "2027-05-06", vbe1: "" });
  assert.deepEqual(GC.nearestExam(undefined, "2026-12-06"), { key: "pupp", name: "PUPP", date: "2027-05-06", days: 151 });
  assert.equal(GC.nearestExam({ pupp: "", vbe1: "" }, "2026-12-06"), null);
  assert.equal(GC.nearestExam({ pupp: "2026-01-01", vbe1: "" }, "2026-12-06"), null);
  assert.equal(GC.nearestExam({ pupp: "2026-12-07" }, "2026-12-06").days, 1);
  assert.equal(GC.nearestExam({ pupp: "2026-12-06" }, "2026-12-06").days, 0);
  assert.equal(GC.nearestExam({ pupp: "2027-05-06", vbe1: "2027-02-01" }, "2026-12-06").name, "VBE");
  assert.equal(GC.nearestExam({}, "bad"), null);
  assert.equal(GC.normalize({ exams: { pupp: "soon", vbe1: 3, mine: "x" } }).exams.pupp, "2027-05-06");
  assert.equal(GC.normalize({ exams: { mine: "x" } }).exams.mine, "x");
});

// ---------- daily set ----------
const POOLS = {
  rasyba: Array.from({ length: 20 }, (_, i) => `r:${i}:0`),
  skyryba: Array.from({ length: 20 }, (_, i) => `s:${i}:0`),
  pratimai: Array.from({ length: 20 }, (_, i) => `p:kartu:${i}`)
};
test("dailySet: bad input", () => {
  for (const g of GARBAGE) {
    const d = GC.dailySet(g, g, "2026-12-06");
    assert.ok(Array.isArray(d.items)); assert.deepEqual(Object.keys(d.counts).sort(), ["mistakes", "new", "review"]);
  }
  assert.equal(GC.dailySet({ rasyba: ["junk", 5, null, "r:1:1", "r:1:1"] }, {}, "2026-12-06").items.length, 1);
  assert.equal(GC.dailySet(POOLS, {}, "2026-12-06", 0).items.length, 0);
  assert.equal(GC.dailySet(POOLS, {}, "2026-12-06", "x").items.length, 10);
  assert.equal(GC.dailySet({}, {}, "2026-12-06").items.length, 0);
});
test("dailySet: reviews first, then mistakes (rule ones first), then new mixed across topics", () => {
  const today = "2026-12-06";
  const state = {
    reviews: { "r:1:0": { step: 1, due: "2026-12-05" }, "s:2:0": { step: 0, due: "2026-12-06" }, "r:9:0": { step: 0, due: "2026-12-20" } },
    mistakes2: {
      "s:5:0": { miss: 1, rightDays: [], at: 1 }, "p:kartu:3": { miss: 4, rightDays: [], at: 1 },
      "r:99:0": { miss: 5, rightDays: [], at: 1 } // dead id, not in pools
    }
  };
  const d = GC.dailySet(POOLS, state, today);
  assert.equal(d.items.length, 10);
  assert.deepEqual(d.counts, { review: 2, mistakes: 2, new: 6 });
  assert.deepEqual(d.items.slice(0, 2).map(x => x.id), ["r:1:0", "s:2:0"]); // oldest due first
  assert.deepEqual(d.items.slice(2, 4).map(x => x.id), ["p:kartu:3", "s:5:0"]);
  assert.equal(d.items[2].rule, true); assert.equal(d.items[3].rule, false);
  assert.ok(d.items.every(x => x.id !== "r:99:0" && x.id !== "r:9:0"));
  assert.deepEqual(new Set(d.items.slice(4).map(x => x.topic)), new Set(["rasyba", "skyryba", "pratimai"]));
  for (const x of d.items) assert.deepEqual(Object.keys(x).sort(), ["id", "kind", "rule", "topic"]);
  assert.equal(new Set(d.items.map(x => x.id)).size, 10);
});
test("dailySet: deterministic per day, differs across days", () => {
  const a = GC.dailySet(POOLS, {}, "2026-12-06"), b = GC.dailySet(POOLS, {}, "2026-12-06"), c = GC.dailySet(POOLS, {}, "2026-12-07");
  assert.deepEqual(a, b);
  assert.notDeepEqual(a.items.map(x => x.id), c.items.map(x => x.id));
});
test("dailySet: small pools and all done", () => {
  const d = GC.dailySet({ rasyba: ["r:0:0", "r:1:0"] }, {}, "2026-12-06");
  assert.equal(d.items.length, 2);
  const done = GC.dailySet({ rasyba: ["r:0:0"] }, { reviews: { "r:0:0": { step: 2, due: "2027-01-01" } } }, "2026-12-06");
  assert.deepEqual(done, { items: [], counts: { review: 0, mistakes: 0, new: 0 } });
});

// ---------- tests ----------
test("tests: add, best, last(10), bad input", () => {
  let t = [];
  for (const g of GARBAGE) { t = GC.addTestResult(t, g); assert.deepEqual(GC.addTestResult(g, g), []); assert.equal(GC.best(g), null); assert.deepEqual(GC.last(g), []); }
  assert.deepEqual(t, []);
  t = GC.addTestResult(t, { date: "2026-12-01T10:00:00", score: 7, max: 10, secs: 300 });
  t = GC.addTestResult(t, { date: "2026-12-02T10:00:00", score: 9, max: 10, secs: 280 });
  t = GC.addTestResult(t, { date: "2026-12-02T10:00:00", score: 9, max: 10, secs: 280 }); // request twice
  t = GC.addTestResult(t, { date: "2026-12-03T10:00:00", score: 14, max: 20, secs: "x" });
  t = GC.addTestResult(t, { date: "2026-12-04T10:00:00", score: 30, max: 20 }); // score capped at max
  assert.equal(t.length, 4);
  assert.deepEqual(t[2], { date: "2026-12-03T10:00:00", score: 14, max: 20, secs: null });
  assert.equal(GC.best(t).score, 20);
  assert.equal(GC.addTestResult([], { date: "d", score: 1, max: 0 }).length, 0);
  for (let i = 0; i < 15; i++) t = GC.addTestResult(t, { date: `2026-12-10T10:00:${String(i).padStart(2, "0")}`, score: i, max: 20 });
  assert.equal(GC.last(t).length, 10);
  assert.equal(GC.last(t).at(-1).score, 14);
  assert.equal(GC.last(t, 3).length, 3); assert.deepEqual(GC.last(t, 0), []);
});

// ---------- merging / sync ----------
test("merge: game max xp, union days, union done, unknown fields kept", () => {
  const g = GC.mergeGame({ xp: 100, days: ["2026-12-01"], done: { rasyba: { "1:1": 1 } }, a: 1 }, { xp: 50, days: ["2026-12-02"], done: { rasyba: { "2:2": 1 } }, b: 2 });
  assert.deepEqual(g, { xp: 100, days: ["2026-12-01", "2026-12-02"], done: { rasyba: { "1:1": 1, "2:2": 1 } }, a: 1, b: 2 });
  for (const x of GARBAGE) assert.equal(GC.mergeGame(x, x).xp, 0);
});
test("merge: mistakes union rightDays, max miss; tests deduped by date+score; exams", () => {
  const m = GC.mergeMistakes(
    { "r:1:1": { miss: 2, rightDays: ["2026-12-02"], wrongDay: "2026-12-01", at: 5, last: "a" } },
    { "r:1:1": { miss: 1, rightDays: ["2026-12-03"], wrongDay: "2026-12-01", at: 3, last: "b" }, "r:2:2": { miss: 1 } });
  assert.deepEqual(m["r:1:1"].rightDays, ["2026-12-02", "2026-12-03"]);
  assert.equal(m["r:1:1"].miss, 2); assert.equal(m["r:1:1"].last, "a");
  assert.ok(GC.graduated(m["r:1:1"])); assert.ok("r:2:2" in m);
  const t = GC.mergeTests([{ date: "2026-12-01T10:00:00", score: 5, max: 10 }], [{ date: "2026-12-01T10:00:00", score: 5, max: 10 }, { date: "2026-12-02T10:00:00", score: 6, max: 10 }]);
  assert.equal(t.length, 2);
  assert.deepEqual(GC.mergeExams({ pupp: "2027-05-06" }, { vbe1: "2027-06-01" }), { pupp: "2027-05-06", vbe1: "2027-06-01" });
  const rv = GC.mergeReviews({ "r:1:1": { step: 2, due: "2026-12-10", at: 9 } }, { "r:1:1": { step: 0, due: "2026-12-02", at: 4 } });
  assert.equal(rv["r:1:1"].step, 2);
});
test("sync: cloud pull with old-shaped data merged with new local data", () => {
  const cloud = { ...Object.fromEntries(Object.entries(OLD).map(([k, v]) => [k, JSON.parse(v)])) }; // a phone that never updated
  let local = GC.normalize({});
  local = GC.applyAnswer(local, "r:3:1", true, { today: "2026-12-05", now: 10 }).state; // 1 right day on a cloud mistake
  local = GC.applyAnswer(local, "s:4:4", false, { today: "2026-12-05", given: ",", now: 11 }).state;
  local.tests = GC.addTestResult([], { date: "2026-12-05T09:00:00", score: 8, max: 10, secs: 100 });
  local.exams = { pupp: "2027-05-06", vbe1: "2027-06-10" };
  local.game = GC.finishSet(local.game, "2026-12-05");
  for (const mode of ["first", "dirty", "clean"]) {
    const out = GC.pullMerge(cloud, local, mode);
    shapeOK(out);
    assert.equal(out.game.xp, 260); // cloud xp higher
    assert.deepEqual(out.game.days, ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-05"]);
    assert.ok(out.mistakes2["s:0:2"] && out.mistakes2["s:4:4"] && out.mistakes2["p:rusis:0"]);
    assert.equal(out.tests.length, 1); assert.equal(out.exams.vbe1, "2027-06-10");
    // nothing old-shaped written back into the game keys
    for (const id in out.mistakes2) assert.ok(!("wrong" in out.mistakes2[id]) && Array.isArray(out.mistakes2[id].rightDays));
    assert.deepEqual(GC.normalize(out), GC.normalize(GC.normalize(out)));
    // pulling twice gives the same result
    assert.deepEqual(GC.pullMerge(cloud, out, mode), GC.pullMerge(cloud, GC.pullMerge(cloud, out, mode), mode));
  }
  assert.ok("3:1" in GC.pullMerge(cloud, local, "clean")["rasyba-mistakes"]); // old lists still carried
  const other = GC.pullMerge(cloud, local, "other"); // another account's leftovers dropped
  assert.ok(!("s:4:4" in other.mistakes2)); assert.deepEqual(other.tests, []);
  for (const g of GARBAGE) shapeOK(GC.pullMerge(g, g, "first"));
});
test("mergeState: two devices, run twice = same", () => {
  const a = GC.normalize(Object.fromEntries(Object.entries(OLD).map(([k, v]) => [k, JSON.parse(v)])));
  const b = GC.applyAnswer({}, "r:0:0", true, { today: "2026-12-06", now: 1 }).state;
  const m = GC.mergeState(a, b);
  assert.deepEqual(GC.mergeState(m, b), m);
  assert.ok(m.reviews["r:0:0"]); assert.equal(m.game.xp, 260);
});

// ---------- storage ----------
test("store: failed writes never throw; reads go through normalize", () => {
  const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("quota"); }, removeItem: () => { throw new Error("x"); } };
  const s = GC.createStore(broken, () => { throw new Error("cb"); });
  shapeOK(s.read());
  assert.equal(s.save(GC.normalize({})), false);
  assert.equal(s.set("game", {}), false);
  const mem = memStorage({ game: "{bad json", tests: "\"str\"" });
  const ok = GC.createStore(mem);
  shapeOK(ok.read());
  assert.equal(ok.save({ game: { xp: 5 } }, ["game"]), true);
  assert.equal(ok.read().game.xp, 5);
  assert.ok(!mem.map.has("tests") || mem.map.get("tests") === "\"str\""); // save only writes the keys given
});
test("dailyRun: save/load/clear, other day dropped, garbage safe", () => {
  const ss = memStorage();
  assert.equal(GC.loadRun(ss, "2026-12-06"), null);
  assert.equal(GC.saveRun(ss, { day: "2026-12-06", items: [{ id: "r:1:1" }, { id: "s:1:1" }], pos: 1 }), true);
  assert.deepEqual(GC.loadRun(ss, "2026-12-06"), { day: "2026-12-06", items: [{ id: "r:1:1" }, { id: "s:1:1" }], pos: 1, results: [] });
  assert.equal(GC.loadRun(ss, "2026-12-07"), null);
  ss.setItem("dailyRun", JSON.stringify({ day: "2026-12-06", items: [1], pos: 99 }));
  assert.equal(GC.loadRun(ss, "2026-12-06").pos, 1);
  ss.setItem("dailyRun", "{garbage");
  assert.equal(GC.loadRun(ss, "2026-12-06"), null);
  GC.clearRun(ss); assert.equal(ss.getItem("dailyRun"), null);
  const broken = { getItem: () => { throw 1; }, setItem: () => { throw 1; }, removeItem: () => { throw 1; } };
  assert.equal(GC.saveRun(broken, {}), false); assert.equal(GC.loadRun(broken, "2026-12-06"), null); GC.clearRun(broken);
});
test("game-core: no DOM touched at import", () => {
  assert.equal(typeof globalThis.document, "undefined");
  assert.deepEqual(GC.KEYS, ["game", "mistakes2", "reviews", "tests", "exams"]);
});
