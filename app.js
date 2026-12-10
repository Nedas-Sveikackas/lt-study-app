"use strict";
const PREP_MS = 25 * 60e3, MONO_MS = 5 * 60e3, QA_MS = 5 * 60e3, KEY = "kalbejimas.last", CARD_KEY = "kalbejimas.card", CONSENT_KEY = "kalbejimas.consent", PREP_KEY = "kalbejimas.prep";
const $ = id => document.getElementById(id);
let tasks, services, course, turns = [], question = null;
let phase = "start", deadline = 0, left = MONO_MS, ticking = false;
let recorder = null, chunks = [], pending = null, pendingId = null, stream = null, audio = null, wake = null, run = 0, micLost = false;

const show = (...ids) => ["join", "consent", "history", "start", "task", "talk", "log"].forEach(i => $(i).hidden = !ids.includes(i));
const mmss = ms => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${String(s / 60 | 0).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`; };
const status = t => $("status").textContent = t;
function primary(label, fn) { const b = $("primary"); b.hidden = !label; b.disabled = false; b.textContent = label || ""; b.onclick = fn || null; }

// laikas skaičiuojamas pagal laikrodį, todėl užrakintas ekranas jo nesugadina
function startClock(ms) { deadline = Date.now() + ms; ticking = true; $("clock").hidden = false; tick(); }
// laikrodžio pavadinimas: pasiruošimas, kalbėjimas (monologas) arba klausimai
// "+5" kaip futbole: kalbant rodoma, kad po monologo dar 5 min. klausimams
const clockLabel = t => { $("clock-label").textContent = t; $("extra").hidden = t !== "Kalbėjimas"; };
// paskutinės 10 sekundžių: laikrodis raudonas ir sudreba kas sekundę
let shownSec = -1, shownMs = 0, rollRun = 0;
function showTime(ms) {
  shownMs = Math.max(0, ms);
  const s = Math.max(0, Math.ceil(ms / 1000)), el = $("timer");
  // kiekvienas skaitmuo savo vienodo pločio langelyje, kad apvalus šriftas nesiūbuotų sukantis
  el.innerHTML = [...mmss(ms)].map(c => c === ":" ? "<span class=c>:</span>" : `<span class=d>${c}</span>`).join("");
  const low = ticking && s <= 10;
  el.classList.toggle("low", low);
  if (low && s !== shownSec) { el.classList.remove("shake"); void el.offsetWidth; el.classList.add("shake"); }
  if (!low) el.classList.remove("shake");
  shownSec = s;
}
function pauseClock() { rollRun++; if (ticking) left = Math.max(0, deadline - Date.now()); ticking = false; }
// laikrodis sklandžiai „prisuka“ iki naujo laiko (pvz. 00:00 -> 05:00); laikas pradeda bėgti tik animacijai pasibaigus.
// easeOutExpo (kaip CountUp.js): pradžioje greitai, paskutinės sekundės prisisuka lėtai
const ROLL_MS = 2600;
function rollTo(target, done) {
  const run = ++rollRun, from = shownMs, hold = from < 1000 ? 1000 : 0, t0 = performance.now() + hold;
  ticking = false; $("timer").classList.add("rolling");
  if (hold) { showTime(0); $("timer").classList.add("low"); }  // raudonas 00:00 matosi sekundę, tik tada sukasi aukštyn
  const step = now => {
    if (run !== rollRun) return; if (now < t0) return requestAnimationFrame(step);
    const k = Math.max(0, Math.min(1, (now - t0) / ROLL_MS)), e = k === 1 ? 1 : 1 - Math.pow(2, -10 * k);
    showTime(from + (target - from) * e);
    if (k < 1) return requestAnimationFrame(step);
    $("timer").classList.remove("rolling"); done?.();
  };
  requestAnimationFrame(step);
}
function tick() {
  if (!ticking) return;
  const ms = deadline - Date.now();
  showTime(ms);
  if (ms <= 0) { ticking = false; if (phase === "prep") beginSpeaking(); else if (phase === "speak") { left = 0; finishAnswer(); } }
}
setInterval(tick, 250);
document.addEventListener("visibilitychange", () => { if (!document.hidden) { tick(); if (phase !== "start" && phase !== "done") keepAwake(); } });
// ekranas neturi užgesti pasiruošimo ir kalbėjimo metu; jei naršyklė to nemoka, mokinys perspėjamas
async function keepAwake() {
  if (!navigator.wakeLock) { $("wake-hint").hidden = false; return; }
  try {
    const old = wake; wake = null; old?.release().catch(() => {});
    const w = await navigator.wakeLock.request("screen");
    if (phase === "start" || phase === "done") return w.release().catch(() => {});
    wake = w; $("wake-hint").hidden = true;
  } catch { if (phase !== "start" && phase !== "done") $("wake-hint").hidden = false; }
}
function letSleep() { wake?.release().catch(() => {}); wake = null; $("wake-hint").hidden = true; }

// kiekvienas kvietimas turi laiko ribą, kad pakibęs serveris nepaliktų mokinio laukti amžinai
const WAIT_MS = { "/api/transcribe": 180e3, "/api/followup": 70e3, "/api/grade": 320e3 };
async function call(path, init = {}) {
  const ctl = new AbortController();
  setTimeout(() => ctl.abort(), WAIT_MS[path] ?? 30e3); // ir atsakymo turinio skaitymui
  try { return await fetch(path, { ...init, signal: ctl.signal }); }
  catch (e) { throw ctl.signal.aborted ? Object.assign(new Error("timeout"), { why: "timeout" }) : e; }
}
const timedOut = e => e?.why === "timeout" || e?.name === "AbortError";
async function api(path, body, raw, headers) {
  const r = await call(path, { method: "POST", body: raw ? body : JSON.stringify(body), headers });
  if (!r.ok) throw new Error(r.status);
  return r;
}
const uploadId = () => crypto.randomUUID?.() ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, "0")).join("");

function renderTask() {
  const t = tasks[course];
  $("title").textContent = t.title;
  paintText();
  $("source").textContent = [t.origin, t.source].filter(Boolean).join(". ");
  $("questions").replaceChildren(...t.questions.map(q => Object.assign(document.createElement("li"), { textContent: q })));
}

function choose(c) {
  try { localStorage.removeItem(CARD_KEY); } catch { /* privatus režimas */ }
  enterPrep(c, PREP_MS, null);
  savePrep({ course: c, deadline, notes: "", ticks: [], marks: [], started: false });
}

// pasiruošimas: ms likęs laikas (0 = laikas baigėsi, bet kalbėti pradedama tik paspaudus)
function enterPrep(c, ms, p) {
  $("erase").hidden = true;
  course = c; turns = []; question = null; left = MONO_MS; phase = "prep"; clockLabel("Pasiruošimas");
  renderTask(); fillPrep(p); notesMode(false); show("task"); keepAwake();
  if (ms > 0) startClock(ms); else { ticking = false; $("clock").hidden = false; showTime(0); }
  primary("Pradėti kalbėti", beginSpeaking);
  scrollTo(0, 0);
}

// žymekliai: pažymėjimai saugomi kaip {p: pastraipa, s: pradžia, e: pabaiga, c: spalva}
const PENS = ["y", "g", "p", "b"];
let pen = null, marks = [];
// atšaukti / grąžinti: žymėjimų būsenų istorija (tik šiam tekstui, iki 100 žingsnių)
let undoStack = [], redoStack = [];
const snap = () => JSON.stringify(marks);
function remember(state = snap()) { undoStack.push(state); if (undoStack.length > 100) undoStack.shift(); redoStack = []; }
function historyButtons() {
  const f = document.activeElement;
  $("undo").disabled = !undoStack.length; $("redo").disabled = !redoStack.length;
  // išjungtas mygtukas nepasilieka su klaviatūros fokusu
  if (f?.disabled) (f.id === "undo" ? $("redo") : $("undo")).disabled ? $("pens").querySelector("[data-pen]").focus() : (f.id === "undo" ? $("redo") : $("undo")).focus();
}
function resetHistory() { undoStack = []; redoStack = []; historyButtons(); }
function stepHistory(from, to) {
  if (!from.length) return;
  to.push(snap()); marks = JSON.parse(from.pop());
  paintText(); savePrep({ marks }); historyButtons();
}
const undo = () => stepHistory(undoStack, redoStack), redo = () => stepHistory(redoStack, undoStack);
// sutvarko žymes: tos pačios spalvos persidengiančios ar besiliečiančios susilieja, tuščios dingsta.
// Todėl tą pačią vietą pažymėjus antrą kartą niekas nesikeičia ir neatsiranda naujas „atšaukti“ žingsnis.
function tidy(list) {
  const out = [];
  for (const m of [...list].sort((a, b) => a.p - b.p || a.s - b.s)) {
    if (m.e <= m.s) continue;
    const last = out[out.length - 1];
    if (last && last.p === m.p && last.c === m.c && m.s <= last.e) last.e = Math.max(last.e, m.e);
    else out.push({ ...m });
  }
  return out;
}
function paintText() {
  if (!tasks?.[course]) return;
  const paras = tasks[course].text;
  $("text").replaceChildren(...paras.map((txt, i) => {
    const color = new Array(txt.length).fill(null);
    for (const m of marks) if (m.p === i) for (let k = Math.max(0, m.s); k < Math.min(txt.length, m.e); k++) color[k] = m.c;
    const p = document.createElement("p"); p.dataset.i = i;
    let k = 0;
    while (k < txt.length) {
      let j = k; while (j < txt.length && color[j] === color[k]) j++;
      const part = txt.slice(k, j);
      if (color[k]) { const m = document.createElement("mark"); m.className = "m-" + color[k]; m.textContent = part; p.append(m); }
      else p.append(part);
      k = j;
    }
    return p;
  }));
}
// vieta pastraipoje: kiek simbolių iki (node, off)
function offsetIn(p, node, off) {
  const r = document.createRange(); r.selectNodeContents(p); r.setEnd(node, off);
  return r.toString().length;
}
function paraOf(node) { while (node && !(node.dataset && node.dataset.i != null)) node = node.parentNode; return node && $("text").contains(node) ? node : null; }
function setPen(c) {
  pen = pen === c ? null : c;
  document.querySelectorAll("#pens [data-pen]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.pen === pen)));
  $("text").classList.toggle("marking", !!pen);
}
document.querySelectorAll("#pens [data-pen]").forEach(b => b.onclick = () => setPen(b.dataset.pen));
// pažymėjimas, apkirptas iki #text pastraipų (gali prasidėti ar baigtis už teksto)
function penRange(any = false) {
  const sel = getSelection();
  if (!(pen || any) || !sel || sel.isCollapsed || !sel.rangeCount) return null;
  const r = sel.getRangeAt(0);
  const span = [...$("text").querySelectorAll("p[data-i]")].filter(p => r.intersectsNode(p)).map(p => ({
    p: +p.dataset.i,
    s: p.contains(r.startContainer) ? offsetIn(p, r.startContainer, r.startOffset) : 0,
    e: p.contains(r.endContainer) ? offsetIn(p, r.endContainer, r.endOffset) : p.textContent.length,
  }));
  return span.length ? span : null;
}
function applyPen(use = pen) {
  const span = penRange(use === "x");
  clearTimeout(touchTimer);
  if (!span) return;
  const before = snap();
  // naujas pažymėjimas nukerpa senus toje vietoje
  for (const n of span) {
    marks = marks.flatMap(m => m.p !== n.p || m.e <= n.s || m.s >= n.e ? [m]
      : [...(m.s < n.s ? [{ ...m, e: n.s }] : []), ...(m.e > n.e ? [{ ...m, s: n.e }] : [])]);
    if (use !== "x" && n.e > n.s) marks.push({ ...n, c: use });
    marks = tidy(marks);
  }
  getSelection().removeAllRanges();
  if (snap() !== before) { remember(before); historyButtons(); }
  paintText(); savePrep({ marks });
}
// pele: pažymima iškart atleidus. Telefone ir klaviatūra: mygtukas „Pažymėti“, kad spėtum patempti rankenėles.
document.addEventListener("pointerup", e => { if (e.pointerType === "mouse" && e.button === 0) setTimeout(applyPen, 0); });
// telefonas ir klaviatūra: pažymima pati, kai pažymėjimas nustoja keistis (spėji patempti rankenėles)
let lastInput = "", touchTimer = 0;
document.addEventListener("pointerdown", e => { lastInput = e.pointerType; }, true);
document.addEventListener("keydown", () => { lastInput = "key"; }, true);
document.addEventListener("selectionchange", () => {
  clearTimeout(touchTimer);
  if (lastInput !== "mouse" && penRange()) touchTimer = setTimeout(() => applyPen(), 900);
});
$("undo").addEventListener("click", undo);
$("redo").addEventListener("click", redo);
// Ctrl+Z / Ctrl+Y (ir Ctrl+Shift+Z), kai matomas tekstas ir nerašoma užrašuose
document.addEventListener("keydown", e => {
  if (!(e.ctrlKey || e.metaKey) || e.altKey || $("pens").offsetParent === null || e.target.closest?.("textarea, input, select, [contenteditable]")) return;
  const k = e.key.toLowerCase();
  if (k === "z" && !e.shiftKey) { e.preventDefault(); undo(); }
  else if (k === "y" || (k === "z" && e.shiftKey)) { e.preventDefault(); redo(); }
});
// trintukas: bakstelėjus į pažymėjimą jis ištrinamas
function eraseMark(el) {
  const p = paraOf(el), i = +p.dataset.i, at = offsetIn(p, el.firstChild, 0);
  remember();
  marks = marks.filter(m => !(m.p === i && m.s <= at && m.e > at));
  paintText(); savePrep({ marks }); historyButtons();
}
$("text").addEventListener("click", e => {
  if (pen !== "x" || e.target.tagName !== "MARK" || !getSelection().isCollapsed) return;
  eraseMark(e.target);
});
// dešinysis pelės mygtukas: tempiant juo pažymima vieta ir atleidus nuo jos nuimamos žymės (tik ta dalis).
// Paprastas paspaudimas: nuima žymes nuo pažymėtos vietos arba visą žymę po pele.
let rdrag = null;
function caretAt(x, y) {
  if (document.caretPositionFromPoint) { const c = document.caretPositionFromPoint(x, y); return c && [c.offsetNode, c.offset]; }
  const r = document.caretRangeFromPoint?.(x, y); return r && [r.startContainer, r.startOffset];
}
$("text").addEventListener("pointerdown", e => {
  if (e.pointerType !== "mouse" || e.button !== 2) return;
  const c = caretAt(e.clientX, e.clientY);
  rdrag = c && $("text").contains(c[0]) ? { a: c, x: e.clientX, y: e.clientY, moved: false } : null;
});
document.addEventListener("pointermove", e => {
  if (!rdrag || !(e.buttons & 2)) return;
  if (!rdrag.moved && Math.abs(e.clientX - rdrag.x) + Math.abs(e.clientY - rdrag.y) < 5) return;
  const c = caretAt(e.clientX, e.clientY);
  if (!c || !$("text").contains(c[0])) return;
  rdrag.moved = true;
  getSelection().setBaseAndExtent(rdrag.a[0], rdrag.a[1], c[0], c[1]);
});
document.addEventListener("contextmenu", e => {
  const dragged = rdrag?.moved; rdrag = null;
  if (!dragged && !$("text").contains(e.target)) return;
  if (dragged || penRange(true)) { e.preventDefault(); applyPen("x"); }
  else if (e.target.tagName === "MARK") { e.preventDefault(); eraseMark(e.target); }
});

// užrašai pasiruošimui: tik šioje naršyklėje, į serverį nesiunčiami
const planBoxes = () => [...document.querySelectorAll("#plan input")];
function prepState() { try { const p = JSON.parse(localStorage.getItem(PREP_KEY)); return p && typeof p === "object" ? p : null; } catch { return null; } }
function savePrep(part) { try { localStorage.setItem(PREP_KEY, JSON.stringify({ ...(part.course ? {} : prepState()), ...part })); } catch { /* privatus režimas */ } }
function fillPrep(p) {
  resetHistory();
  marks = Array.isArray(p?.marks) ? p.marks.filter(m => m && Number.isInteger(m.p) && Number.isInteger(m.s) && Number.isInteger(m.e) && PENS.includes(m.c)) : [];
  marks = tidy(marks);
  if (pen) setPen(pen); paintText();
  $("notes").value = typeof p?.notes === "string" ? p.notes : "";
  planBoxes().forEach((b, i) => b.checked = Array.isArray(p?.ticks) && p.ticks[i] === true);
  $("prep").open = true;
}
function notesMode(speaking) {
  $("notes").readOnly = speaking;
}
$("notes").addEventListener("input", () => { if (phase === "prep" || phase === "starting") savePrep({ notes: $("notes").value.slice(0, 20000) }); });
$("plan").addEventListener("change", () => savePrep({ ticks: planBoxes().map(b => b.checked) }));

async function beginSpeaking() {
  if (phase !== "prep") return;
  phase = "starting"; ticking = false;
  const mine = run;
  primary("Jungiamas mikrofonas…"); $("primary").disabled = true;
  if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
    phase = "prep";
    show("task", "talk");
    status("Mikrofonas veikia tik saugiu ryšiu (adresas prasideda https://) arba atidarius programą šiame kompiuteryje. Atidaryk programą tokiu adresu.");
    primary("Bandyti dar kartą", beginSpeaking);
    return;
  }
  try {
    const s = await navigator.mediaDevices.getUserMedia({ audio: true });
    if (mine !== run) return s.getTracks().forEach(t => t.stop());
    stream = s;
    s.getAudioTracks().forEach(t => t.onended = () => { if (stream === s) lostMic(); });
  } catch {
    phase = "prep";
    show("task", "talk");
    status("Nepavyko įjungti mikrofono. Leisk naršyklei jį naudoti ir bandyk dar kartą.");
    primary("Bandyti dar kartą", beginSpeaking);
    return;
  }
  phase = "speak"; pauseClock(); left = MONO_MS; clockLabel("Kalbėjimas");
  savePrep({ started: true }); notesMode(true);
  show("talk", "task"); $("stop").hidden = false;
  $("question").textContent = "Dabar tavo monologas (iki 5 min.). Teksto neskaityk balsu, o jį aptark.";
  record();
}

// formatas parenkamas sąmoningai: webm/opus kur galima, kitaip mp4 (iPhone); 48 kbps = ~3,6 MB per 10 min.
const MIME = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4"];
function newRecorder(s) {
  const type = MIME.find(m => MediaRecorder.isTypeSupported?.(m));
  try { return new MediaRecorder(s, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 48000 }); }
  catch { return new MediaRecorder(s); }
}

function record() {
  chunks = [];
  recorder = newRecorder(stream);
  recorder.ondataavailable = e => e.data.size && chunks.push(e.data);
  recorder.start(); // be dalių: visas įrašas vienu gabalu sustojus (Safari dalys būna sugadintos)
  status("● Įrašoma");
  if (Math.abs(shownMs - left) > 1500) { const ms = left; rollTo(ms, () => startClock(ms)); } else startClock(left);
  primary(question ? "Atsakiau" : "Baigiau monologą", finishAnswer);
}

function finishAnswer() {
  if (!recorder || recorder.state === "inactive") return;
  pauseClock(); primary("");
  recorder.onstop = () => {
    pending = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || "" }); pendingId = uploadId(); chunks = []; process();
  };
  recorder.stop();
}

async function process() {
  const mine = run;
  status("Kalba verčiama tekstu…"); primary("");
  try {
    if (pending) {
      // tas pats id ir bandant dar kartą: serveris neverčia to paties įrašo du kartus
      const { text, metrics } = await (await api("/api/transcribe", pending, true, { "X-Upload-Id": pendingId })).json();
      if (mine !== run) return;
      pending = null; pendingId = null; // garsas pašalinamas, lieka tik tekstas ir laikai
      turns.push({ q: question, a: text, m: metrics });
      save();
      // monologas baigtas: klausimams skiriamas atskiras 5 min. laikas
      if (turns.length === 1) { left = QA_MS; clockLabel("Klausimai"); rollTo(left); }
    }
    if (left <= 1000 || phase === "done") return end();
    status("Vertintojas galvoja…");
    const { question: q, cost } = await (await api("/api/followup", { course, turns })).json();
    if (typeof cost === "number" && cost > 0 && turns.length) { turns.at(-1).c = cost; save(); }
    if (mine !== run || phase === "done") return;
    question = q;
    $("question").textContent = q;
    status(turns.at(-1)?.a ? "" : "Praėjusiame įraše kalbos neišgirdau.");
    await say(q);
    if (mine !== run || phase === "done") return;
    record();
  } catch (e) {
    if (mine !== run) return;
    status((timedOut(e) ? "Per ilgai laukta atsakymo, bandyk dar kartą." : "Nepavyko susisiekti su programa.") +
      (pending ? " Įrašas dar laikinai atmintyje, todėl neperkrauk puslapio." : ""));
    primary("Bandyti dar kartą", process);
  }
}

async function say(text) {
  $("replay").hidden = true;
  if (!services.voice) return;
  const mine = run;
  try {
    const blob = await (await api("/api/tts", { text })).blob();
    if (mine !== run || phase === "done") return;
    const a = voice(), old = a.src;
    a.pause();
    a.onended = a.onerror = a.onpause = null;
    a.src = URL.createObjectURL(blob);
    if (old.startsWith("blob:")) URL.revokeObjectURL(old);
    $("replay").hidden = false;
    await new Promise(done => { a.onended = a.onerror = a.onpause = done; a.play().catch(done); });
  } catch { status("Balsas neveikia, klausimą perskaityk ekrane."); }
}
$("replay").onclick = () => { if (audio?.src.startsWith("blob:")) { audio.currentTime = 0; audio.play().catch(() => {}); } };
// iPhone groja garsą tik po paspaudimo: pirmu paspaudimu „atrakinamas“ vienas grotuvas, jis naudojamas visada
const SILENT = "data:audio/wav;base64,UklGRnQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YVAAAACAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgA==";
const voice = () => audio ||= new Audio();
function unlockAudio() {
  ["touchend", "click", "keydown"].forEach(t => removeEventListener(t, unlockAudio, true));
  const a = voice();
  if (a.src) return;
  a.src = SILENT;
  a.play().then(() => a.pause(), () => {});
}
["touchend", "click", "keydown"].forEach(t => addEventListener(t, unlockAudio, true));

function releaseMic() { const s = stream; stream = null; s?.getTracks().forEach(t => t.stop()); letSleep(); }

// mikrofonas dingo (užrakintas ekranas, ištrauktos ausinės): kalbėjimas baigiamas, kas pasakyta išsaugoma
function lostMic() {
  if (phase !== "speak") return;
  micLost = true;
  if (recorder?.state === "inactive" && chunks.length && !pending) {
    // naršyklė pati sustabdė įrašymą: nepamesti to, kas jau įrašyta
    $("stop").hidden = true; phase = "done"; pauseClock(); primary("");
    pending = new Blob(chunks, { type: recorder.mimeType || chunks[0]?.type || "" }); pendingId = uploadId(); chunks = [];
    return process();
  }
  stopSpeaking();
}

function end() {
  phase = "done"; ticking = false; releaseMic(); audio?.pause();
  $("clock").hidden = true; $("stop").hidden = true; $("replay").hidden = true;
  showTurns(turns); $("erase").hidden = false;
  if (micLost) $("turns").prepend(el("p", "Mikrofonas išsijungė (galbūt užsirakino ekranas), todėl kalbėjimas sustabdytas. Žemiau tai, ką spėjai pasakyti.", "warn"));
  primary("Nauja užduotis", () => location.reload());
  if (turns.length) grade();
}

// įvertinimas: vienas kvietimas po paskutinio atsakymo
async function grade() {
  const mine = run;
  try { localStorage.removeItem(CARD_KEY); } catch { /* privatus režimas */ }
  $("card").hidden = false; $("regrade").hidden = true;
  $("card-body").replaceChildren(el("p", "Vertinama… iki minutės.", "small"));
  try {
    const r = await call("/api/grade", { method: "POST", body: JSON.stringify({ course, turns }) });
    if (mine !== run) return;
    const d = await r.json().catch(e => { if (timedOut(e)) throw e; return {}; });
    if (!r.ok) throw Object.assign(new Error(d.error), { why: d.error });
    try { localStorage.setItem(CARD_KEY, JSON.stringify(d.card)); } catch { /* privatus režimas */ }
    showCard(d.card);
    store(d.card);
  } catch (e) {
    if (mine !== run) return;
    if (timedOut(e)) e.why = "timeout";
    const msg = {
      "timeout": "Per ilgai laukta įvertinimo, bandyk dar kartą. Tavo tekstas išsaugotas.",
      "too little speech": "Per mažai kalbos, kad būtų galima įvertinti. Pabandyk kalbėti ilgiau.",
      "no grade": "Nepavyko gauti įvertinimo. Pabandyk dar kartą.",
      "no key": "Vertinimas neįjungtas: trūksta „Claude“ rakto (.env faile ANTHROPIC_API_KEY).",
      "limit month": "Šio mėnesio vertinimų biudžetas išnaudotas, todėl vertinimas sustabdytas iki kito mėnesio. Tavo atsakymo tekstas lieka žemiau.",
      "limit day": "Šiandienos vertinimų riba pasiekta" + (services?.usage?.day_limit != null ? ` (${services.usage.day_limit})` : "") +
        ". Rytoj galėsi vertinti vėl. Tavo atsakymo tekstas lieka žemiau.",
    }[e.why] || "Nepavyko gauti įvertinimo. Tavo tekstas išsaugotas, gali bandyti dar kartą.";
    const final = ["too little speech", "no key", "limit month", "limit day"].includes(e.why);
    $("card-body").replaceChildren(el("p", msg, e.why?.startsWith("limit") ? "warn" : null));
    if (final && e.why !== "too little speech") store(null);
    $("regrade").hidden = final;
  }
}
$("regrade").onclick = () => grade();

function el(tag, text, cls) {
  const n = document.createElement(tag);
  if (text != null) n.textContent = text;
  if (cls) n.className = cls;
  return n;
}

function showCard(c) {
  $("card").hidden = false; $("regrade").hidden = true;
  const parts = [
    el("p", `${c.total} / ${c.max}`, "score"),
    el("p", `Tai būtų ${String(c.vbe).replace(".", ",")} iš 30 VBE taškų už kalbėjimo dalį.`, "small"),
  ];
  if (c.zero_rule) parts.push(el("p", "Taikyta nulio taisyklė: monologe tekstas tik skaitomas arba analizuojamas ne tas tekstas.", "warn"));
  if (c.summary) parts.push(el("p", c.summary));
  const list = el("ol", null, "crit");
  for (const r of c.criteria) {
    const li = el("li");
    const head = el("div", null, "crit-head");
    head.append(el("span", r.id === "H" ? r.name : `${r.id}. ${r.name}`), el("strong", `${r.points} / ${r.max}`));
    li.append(head, el("p", r.why, "small"));
    list.append(li);
  }
  parts.push(list);
  const listOf = items => { const u = el("ul"); u.append(...items.map(i => el("li", i))); parts.push(u); };
  if (c.strengths.length) { parts.push(el("h3", "Kas pavyko")); listOf(c.strengths); }
  if (c.fixes.length) { parts.push(el("h3", "Ką tobulinti")); listOf(c.fixes); }
  if (c.quotes.length) {
    parts.push(el("h3", "Vietos iš tavo kalbos"));
    for (const q of c.quotes) {
      const b = el("div", null, "quote");
      b.append(el("p", `„${q.quote}“`, "said"), el("p", q.problem, "small"), el("p", `Geriau: ${q.better}`));
      parts.push(b);
    }
  }
  const s = c.stats;
  parts.push(el("h3", "Sklandumas (iš garso)"), el("p",
    `Kalbėjai ${String(Math.round(s.speech_s / 6) / 10).replace(".", ",")} min., monologas ${Math.round(s.monologue_s)} s, ${s.words} žodžių` +
    (s.wpm ? `, ${s.wpm} žodžių per minutę` : "") + `. Ilgų pauzių (3 s ir daugiau): ${s.long_pauses}` +
    (s.long_pauses ? `, ilgiausia ${Math.round(s.longest_pause_s)} s` : "") + `. Parazitinių žodžių atpažinta: ${s.fillers}.`, "small"));
  if (c.cost) {
    const ct = usd => String(Math.round(usd * 1000) / 10).replace(".", ",");
    parts.push(el("p", `Kaina: apie ${ct(c.cost.total_usd)} JAV cento (vertinimas ${ct(c.cost.grade_usd)}, papildomi klausimai ${ct(c.cost.followups_usd)}).`, "small"));
  }
  parts.push(el("p", "Praktikos balas, ne tikras. DI negirdi kirčių ir tarties.", "small"));
  $("card-body").replaceChildren(...parts);
}

function stopSpeaking() {
  $("stop").hidden = true;
  const recording = recorder?.state === "recording";
  phase = "done"; audio?.pause();
  if (recording) finishAnswer(); else if (!pending) end();
}
$("stop").onclick = stopSpeaking;

function showTurns(list) {
  $("turns").replaceChildren(...list.flatMap(t => [
    Object.assign(document.createElement("h3"), { textContent: t.q || "Monologas" }),
    Object.assign(document.createElement("p"), { textContent: t.a || "(kalbos neišgirsta)" }),
  ]));
  show("log");
}

function save() { try { localStorage.setItem(KEY, JSON.stringify(turns)); } catch { /* privatus režimas */ } }
function saved() { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } }

$("erase").onclick = () => {
  if (!confirm("Ištrinti visus išsaugotus atsakymus ir visus rezultatus šiame kompiuteryje? To atšaukti nepavyks.")) return;
  run++; phase = "done"; ticking = false;
  if (recorder?.state === "recording") { recorder.onstop = null; recorder.stop(); }
  releaseMic(); audio?.pause();
  localStorage.removeItem(KEY); localStorage.removeItem(CARD_KEY); localStorage.removeItem(CONSENT_KEY); localStorage.removeItem(PREP_KEY); marks = []; resetHistory(); paintText();
  call("/api/attempts/delete", { method: "POST", body: JSON.stringify({ all: true }) })
    .then(r => { if (!r.ok) throw new Error(); location.reload(); })
    .catch(() => alert("Nepavyko ištrinti išsaugotų rezultatų. Uždaryk kitus šios programos langus ir bandyk dar kartą."));
};

$("last").onclick = () => {
  showTurns(saved() || []);
  let c = null; try { c = JSON.parse(localStorage.getItem(CARD_KEY)); } catch { /* sugadintas */ }
  if (c?.criteria) showCard(c);
  primary("Grįžti", () => location.reload());
};
// sutikimas ir rezultatų saugojimas
function consent() { try { return JSON.parse(localStorage.getItem(CONSENT_KEY)); } catch { return null; } }
function showConsent(back) {
  $("consent-save").checked = !!consent()?.save;
  show("consent"); $("erase").hidden = true;
  $("consent-ok").onclick = async () => {
    if (consent()?.save && !$("consent-save").checked
        && confirm("Išjungei saugojimą. Ištrinti ir jau išsaugotus rezultatus?")) {
      const r = await call("/api/attempts/delete", { method: "POST", body: JSON.stringify({ all: true }) }).catch(() => null);
      if (!r?.ok) { alert("Nepavyko ištrinti. Bandyk dar kartą."); return; }
    }
    try { localStorage.setItem(CONSENT_KEY, JSON.stringify({ ok: true, save: $("consent-save").checked, v: 1 })); } catch { /* privatus režimas */ }
    saveState(); show("start"); $("erase").hidden = false; if (back) scrollTo(0, 0);
  };
}
function saveState() {
  $("save-state").textContent = consent()?.save
    ? "Rezultatai saugomi šiame kompiuteryje."
    : "Rezultatai nesaugomi, tik paskutinis atsakymas lieka naršyklėje.";
}
let stored = -1;
async function store(card) {
  if (!consent()?.save || stored === run) return;
  stored = run;
  try {
    const r = await call("/api/attempts", { method: "POST", body: JSON.stringify({ course, turns, card }) });
    if (!r.ok) throw new Error();
  } catch { stored = -1; }
}

const LT_DATE = new Intl.DateTimeFormat("lt-LT", { dateStyle: "short", timeStyle: "short" });
async function showHistory() {
  show("history"); $("erase").hidden = true; scrollTo(0, 0);
  primary("Grįžti", () => { show("start"); $("erase").hidden = false; primary(); });
  const body = $("hist-body");
  if (!consent()?.save) {
    body.replaceChildren(el("p", "Rezultatai nesaugomi. Jei nori matyti savo pažangą, įjunk saugojimą skiltyje „Privatumas“."));
    return;
  }
  body.replaceChildren(el("p", "Kraunama…", "small"));
  let list = [];
  try { list = (await (await call("/api/attempts")).json()).attempts || []; }
  catch { body.replaceChildren(el("p", "Nepavyko įkelti rezultatų.")); return; }
  if (!list.length) { body.replaceChildren(el("p", "Dar nėra išsaugotų bandymų. Atlik pirmą egzaminą!")); return; }
  const graded = list.filter(a => typeof a.total === "number");
  const parts = [];
  if (graded.length) {
    const avg = graded.reduce((s, a) => s + a.total, 0) / graded.length;
    parts.push(el("p", `Bandymų: ${list.length}. Vidurkis: ${String(Math.round(avg * 10) / 10).replace(".", ",")} / 20. Geriausias: ${Math.max(...graded.map(a => a.total))} / 20.`));
    const sums = {};
    graded.forEach(a => Object.entries(a.criteria || {}).forEach(([id, c]) => {
      const s = sums[id] ||= { name: c.name, got: 0, max: 0 }; s.got += c.points; s.max += c.max;
    }));
    const weak = Object.values(sums).filter(s => s.max).sort((x, y) => x.got / x.max - y.got / y.max)[0];
    if (weak) parts.push(el("p", `Silpniausia vieta: ${weak.name} (vidutiniškai ${Math.round(weak.got / weak.max * 100)} % taškų).`, "warn"));
    const chart = el("div", null, "chart");
    chart.setAttribute("role", "img");
    const last = graded.slice(0, 12).reverse();
    chart.setAttribute("aria-label", "Balai nuo seniausio iki naujausio: " + last.map(a => a.total).join(", "));
    chart.append(...last.map(a => {
      const bar = el("div", null, "bar"); bar.style.height = `${Math.max(4, a.total / 20 * 100)}%`;
      const col = el("div", null, "col"); col.append(el("span", String(a.total), "small"), bar); return col;
    }));
    parts.push(el("h3", "Balai laikui bėgant"), chart);
  }
  const ul = el("ul", null, "hist");
  ul.append(...list.map(a => {
    const b = el("button", null, "plain");
    b.append(el("span", `${a.time ? LT_DATE.format(new Date(a.time)) : ""} · ${a.level || ""} kursas`, "small"), el("strong", a.title || ""),
      el("span", typeof a.total === "number" ? `${a.total} / ${a.max || 20}` : "neįvertinta"));
    b.onclick = () => openAttempt(a.id);
    const li = el("li"); li.append(b); return li;
  }));
  parts.push(el("h3", "Visi bandymai"), ul);
  body.replaceChildren(...parts);
}
async function openAttempt(id) {
  let a;
  try { a = (await (await call(`/api/attempts/${encodeURIComponent(id)}`)).json()).attempt; } catch { a = null; }
  if (!a) return;
  showTurns(a.turns || []);
  if (a.card?.criteria) showCard(a.card); else $("card").hidden = true;
  $("erase").hidden = true; scrollTo(0, 0);
  primary("Grįžti į rezultatus", showHistory);
}
$("hist-btn").onclick = showHistory;
$("privacy-btn").onclick = () => showConsent(true);

addEventListener("beforeunload", e => { if (phase === "speak") e.preventDefault(); });

// klasės kodas: per internetą be prisijungimo rodomas tik šis langas, šiame kompiuteryje jį atidaro /kalbejimas.html#join
function showJoin(must) {
  show("join"); $("erase").hidden = true; $("join-back").hidden = must;
  $("join-back").onclick = () => { history.replaceState(null, "", location.pathname); location.reload(); };
  const msg = t => { $("join-msg").textContent = t; $("join-msg").hidden = !t; };
  $("join-form").onsubmit = async e => {
    e.preventDefault();
    const code = $("join-code").value.replace(/\s+/g, "").toUpperCase(), name = $("join-name").value.trim();
    if (!code) { msg("Įrašyk klasės kodą."); return $("join-code").focus(); }
    if (!/[\p{L}\p{N}]/u.test(name)) { msg("Įrašyk savo vardą."); return $("join-name").focus(); }
    $("join-ok").disabled = true; msg("");
    try {
      const r = await call("/api/join", { method: "POST", body: JSON.stringify({ code, name }) });
      if (r.status === 404) return msg("Tokio klasės kodo nėra. Patikrink raides ir skaičius.");
      if (r.status === 429) return msg("Per daug bandymų. Palauk 10 minučių ir bandyk dar kartą.");
      if (!r.ok) throw new Error();
      for (const k of [KEY, CARD_KEY, CONSENT_KEY, PREP_KEY]) localStorage.removeItem(k);
      try { sessionStorage.setItem("kalbejimas_joined", "1"); } catch { /* privatus režimas */ }
      history.replaceState(null, "", location.pathname); location.reload();
    } catch { msg("Nepavyko prisijungti. Bandyk dar kartą."); }
    finally { $("join-ok").disabled = false; }
  };
  let joined = null;
  try { joined = sessionStorage.getItem("kalbejimas_joined"); sessionStorage.removeItem("kalbejimas_joined"); } catch { /* */ }
  // ką tik prisijungė, bet serveris vis dar nemato: naršyklė neišsaugojo slapuko (dažniausiai ne https adresas)
  if (joined && must) msg("Prisijungimas neišsisaugojo šioje naršyklėje. Atidaryk adresą su https:// ir bandyk dar kartą.");
  $("join-code").focus();
}
function showStudent(st) {
  $("who-text").textContent = `Prisijungęs: ${st.name}${st.class_name ? ", " + st.class_name : ""}.`;
  $("who").hidden = false; $("teacher-link").hidden = true;
  $("consent-who").textContent = "Pažymėjus žemiau, rezultatai saugomi. Juos matai tu ir tavo mokytojas.";
  $("leave").onclick = async () => {
    if (!confirm("Atsijungti? Tavo rezultatai liks pas mokytoją, bet šiame įrenginyje jų nebematysi.")) return;
    await call("/api/leave", { method: "POST", body: "{}" }).catch(() => null);
    for (const k of [KEY, CARD_KEY, CONSENT_KEY, PREP_KEY]) localStorage.removeItem(k);
    location.reload();
  };
}

(async () => {
  let me = null;
  try { me = await (await call("/api/me")).json(); } catch { /* senas serveris */ }
  if (me?.role === "guest" || (location.hash === "#join" && me?.role === "teacher")) return showJoin(me.role === "guest");
  if (me?.role === "student" && me.student) showStudent(me.student);
  let d = null;
  try { d = await (await call("/api/tasks")).json(); } catch { /* nėra serverio, pvz. Vercel */ }
  if (!d?.tasks) {
    for (const id of ["consent", "start", "erase", "history"]) $(id).hidden = true;
    $("offline").hidden = false;
    return;
  }
  tasks = d.tasks; services = d;
  $("svc").textContent =
    (d.voice ? "Klausimus skaito balsas. " : "Klausimai rodomi ekrane. ") +
    (d.claude ? "Vertina „Claude“." : "Vertinimas neįjungtas.");
  $("last").hidden = !saved();
  saveState(); showUsage(d.usage);
  if (!consent()?.ok) showConsent();
  const ids = Object.keys(tasks).filter(k => k.startsWith("nsa-"));
  const pickOf = c => {
    const pool = ids.filter(k => tasks[k].course === c);
    return pool.length ? pool[Math.floor(Math.random() * pool.length)] : c;
  };
  document.querySelectorAll("[data-course]").forEach(b => b.onclick = () => choose(pickOf(b.dataset.course)));
  $("pick").replaceChildren(...["A", "B"].map(c => {
    const g = document.createElement("optgroup"); g.label = `${c} kursas`;
    g.append(...Object.keys(tasks).filter(k => tasks[k].course === c).map(k =>
      Object.assign(document.createElement("option"), { value: k, textContent: `${k.startsWith("nsa-") ? k.split("-")[1] : "programos"}: ${tasks[k].title}` })));
    return g;
  }));
  $("go").onclick = () => choose($("pick").value);
  // perkrovus puslapį pasiruošimo metu tęsiama ta pati užduotis su tais pačiais užrašais
  const p = prepState();
  if (consent()?.ok && p && !p.started && tasks[p.course] && typeof p.deadline === "number" && p.deadline > Date.now() - 3600e3)
    enterPrep(p.course, Math.min(PREP_MS, p.deadline - Date.now()), p);
})();

// įspėjimas pradžios puslapyje, kai artėja išlaidų ar vertinimų riba
function showUsage(u) {
  const w = $("usage-warn"), msgs = [];
  if (services.claude && u && typeof u.month_usd === "number") {
    const usd = x => String(Math.round(x * 100) / 100).replace(".", ",");
    const month = u.month_usd >= u.month_limit;
    if (month) msgs.push(`Šio mėnesio vertinimų biudžetas išnaudotas (${usd(u.month_usd)} iš ${usd(u.month_limit)} JAV dolerių): vertinimas neveiks iki kito mėnesio, o papildomi klausimai bus iš anksto parašyti.`);
    else if (u.month_usd >= 0.8 * u.month_limit) msgs.push(`Šio mėnesio vertinimų biudžetas beveik išnaudotas: ${usd(u.month_usd)} iš ${usd(u.month_limit)} JAV dolerių.`);
    if (!month && u.today_grades >= u.day_limit) msgs.push(`Šiandienos vertinimų riba pasiekta (${u.today_grades} iš ${u.day_limit}). Kalbėti praktikuotis gali, o įvertinimą gausi rytoj.`);
  }
  w.textContent = msgs.join(" ");
  w.hidden = !msgs.length;
}

// žymeklių juosta prilimpa po Žiniuonio viršutine juosta ir laikrodžio juosta
{
  const bar = document.querySelector(".kbar"), top = document.querySelector(".tbar");
  const fit = () => {
    // plačiame ekrane Žiniuonio meniu yra šone (visas aukštis), tada laikrodis limpa prie pat viršaus
    const r = top ? top.getBoundingClientRect() : null;
    const t = r && r.width > innerWidth * 0.6 ? Math.ceil(r.height) : 0;
    document.documentElement.style.setProperty("--tbar", t + "px");
    document.documentElement.style.setProperty("--head", t + Math.ceil(bar.getBoundingClientRect().height) + "px");
  };
  const ro = new ResizeObserver(fit);
  ro.observe(bar); if (top) ro.observe(top);
  addEventListener("resize", fit);
}
