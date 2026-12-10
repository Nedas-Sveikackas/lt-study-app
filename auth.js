// Optional login (Supabase, email + password on index.html). Logged in = mistakes sync between devices; logged out = only this browser.
// Needs auth-config.js and supabase-js loaded first. Pages with #authSlot get the button.
(() => {
  const cfg = window.AUTH_CONFIG;
  if (!cfg?.url || !cfg?.anonKey || !window.supabase) return;
  // keepalive so the last save still goes out when the page is closed
  const sb = supabase.createClient(cfg.url, cfg.anonKey, { global: { fetch: (u, o) => fetch(u, { ...o, keepalive: true }) } });
  window.sbAuth = sb; // login.js (index.html) uses the same client
  const GC = window.GameCore; // game-core.js: merges + normalize for the game keys (absent = old behaviour)
  const OLD_KEYS = ["rasyba-mistakes", "rasyba-fixed", "skyryba-mistakes", "skyryba-fixed", "pratimai-mistakes"];
  const NEW_KEYS = ["mistakes2", "reviews", "tests", "exams"];
  const KEYS = [...OLD_KEYS, "game", ...NEW_KEYS];
  const DIRTY = "sync-dirty", OWNER = "sync-owner";
  const read = k => { try { return JSON.parse(localStorage.getItem(k)) || (k === "tests" ? [] : {}); } catch { return k === "tests" ? [] : {}; } };
  const write = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v ?? (k === "tests" ? [] : {}))); } catch {} };
  const snapshot = () => Object.fromEntries(KEYS.map(k => [k, read(k)]));
  // anything a reload would show differently (game keys compared after normalize, so shape-only changes don't reload)
  const norm = o => GC ? GC.normalize(o) : o;
  const sig = o => { const n = norm(o); return OLD_KEYS.map(k => Object.keys(o[k] || {}).sort().join()).join("|") + "|" + JSON.stringify([n.game?.xp || 0, n.game?.days?.length || 0, ...NEW_KEYS.map(k => n[k] || null)]); };
  // XP and streak days from two devices: keep the most XP, all practised days and everything solved on either side
  const mergeGame = (a = {}, b = {}) => {
    const done = { ...(a.done || {}) };
    for (const t in b.done || {}) done[t] = { ...(done[t] || {}), ...b.done[t] };
    return { ...a, ...b, xp: Math.max(a.xp || 0, b.xp || 0), days: [...new Set([...(a.days || []), ...(b.days || [])])].sort().slice(-400), done };
  };
  let user = null, timer = null;

  async function push() {
    timer = null;
    if (!user) return;
    const { error } = await sb.from("progress").upsert({ user_id: user.id, data: snapshot(), updated_at: new Date().toISOString() });
    if (!error) try { localStorage.removeItem(DIRTY); } catch {}
  }
  // data.js / skyryba-data.js call this after every save
  window.onProgressSaved = () => { try { localStorage.setItem(DIRTY, "1"); } catch {} clearTimeout(timer); timer = setTimeout(push, 800); };
  addEventListener("pagehide", () => { if (timer) { clearTimeout(timer); push(); } });

  // First login in this browser: join both sides. Unsaved local changes: this browser wins. Otherwise: the account wins.
  async function pull() {
    const { data, error } = await sb.from("progress").select("data").eq("user_id", user.id).maybeSingle();
    if (error) return;
    const cloud = data?.data, local = snapshot();
    let owner = null; try { owner = localStorage.getItem(OWNER); } catch {}
    let dirty = false; try { dirty = !!localStorage.getItem(DIRTY); } catch {}
    if (owner === user.id && !cloud) return push();
    // first login here = join both sides; another account's leftovers = drop them;
    // unsaved local changes win the old lists, otherwise the account does; game keys are always joined
    const mode = owner !== user.id ? (owner ? "other" : "first") : dirty ? "dirty" : "clean";
    let out;
    if (GC) out = GC.pullMerge(cloud || {}, local, mode);
    else {
      // game-core.js not on this page: the old merge, game keys passed through
      out = {};
      for (const k of OLD_KEYS) out[k] = mode === "other" ? { ...(cloud?.[k] || {}) } : mode === "first" ? { ...(cloud?.[k] || {}), ...local[k] } : { ...((mode === "dirty" ? local : cloud)[k] || {}) };
      if (mode === "first" || mode === "other")
        for (const [m, f] of [["rasyba-mistakes", "rasyba-fixed"], ["skyryba-mistakes", "skyryba-fixed"]])
          for (const id in out[m]) if (out[f][id]) (mode === "other" || !(id in local[f]) || id in local[m]) ? delete out[f][id] : delete out[m][id];
      out.game = mode === "other" ? cloud?.game || {} : mergeGame(cloud?.game, local.game);
      for (const k of NEW_KEYS) out[k] = mode === "other" ? cloud?.[k] : (mode === "dirty" ? local : cloud?.[k] ? cloud : local)[k];
    }
    if (owner !== user.id) try { localStorage.setItem(OWNER, user.id); } catch {}
    KEYS.forEach(k => write(k, out[k]));
    await push();
    // not on the login page: a reload there would drop a password-reset link before login.js reads it
    if (sig(out) !== sig(local) && !document.getElementById("lForm") && !document.querySelector(".kalb")) location.reload();
  }

  const slot = document.getElementById("authSlot");
  const esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
  function render() {
    if (!slot) return;
    slot.parentElement.classList.add("has-auth");
    if (!user) {
      slot.innerHTML = `<a class="pill light auth-btn" href="index.html">Prisijungti</a>`;
      return;
    }
    const m = user.user_metadata || {}, name = m.full_name || user.email || "?";
    const pic = m.avatar_url ? `<img src="${esc(m.avatar_url)}" alt="" referrerpolicy="no-referrer">` : `<i>${esc(name[0].toUpperCase())}</i>`;
    slot.innerHTML = `<details class="auth-me"><summary title="${esc(user.email)}">${pic}<span>${esc(name.split(" ")[0])}</span></summary>` +
      `<div><small>${esc(user.email)}</small><p>Klaidos sinchronizuojamos tarp įrenginių.</p><button type="button">Atsijungti</button></div></details>`;
    // the only way back to the start page: log out from the profile menu (replace = Back can't return here)
    slot.querySelector("button").onclick = async () => { clearTimeout(timer); await push(); await sb.auth.signOut({ scope: "local" }); location.replace("index.html"); };
  }
  // ⚙ menu "Profilis" (shell.js #sprof): logged in = change name (it's the "Labas, …!" greeting), reset password by email
  function renderProfile() {
    const box = document.getElementById("sprof");
    if (!box) return;
    if (!user) { box.innerHTML = `<p>Prisijunk, kad galėtum keisti profilį.</p><a href="index.html">Prisijungti</a>`; return; }
    const name = user.user_metadata?.full_name || "";
    box.innerHTML = `<small>${esc(user.email)}</small>` +
      `<form><label for="spName">Vardas</label><div><input id="spName" name="n" value="${esc(name)}" autocomplete="given-name" maxlength="60"><button type="submit">Išsaugoti</button></div></form>` +
      `<button type="button" class="sp-pass">Keisti slaptažodį</button><button type="button" class="sp-out">Atsijungti</button><p class="sp-msg" role="status"></p>`;
    box.querySelector(".sp-out").onclick = async () => { clearTimeout(timer); await push(); await sb.auth.signOut({ scope: "local" }); location.replace("index.html"); };
    const msg = box.querySelector(".sp-msg"), say = (t, ok) => { msg.textContent = t; msg.classList.toggle("bad", !ok); };
    box.querySelector("form").onsubmit = async e => {
      e.preventDefault();
      const nm = e.target.n.value.trim().replace(/\s+/g, " "), b = e.target.querySelector("button");
      if (nm.length < 2) return say("Įrašyk savo vardą.", false);
      if (b.ariaDisabled === "true") return;
      b.ariaDisabled = "true"; // not .disabled: that would drop keyboard focus
      const { error } = await sb.auth.updateUser({ data: { full_name: nm } });
      b.ariaDisabled = null;
      say(error ? "Nepavyko. Pabandyk dar kartą." : "Išsaugota.", !error);
    };
    // same flow as "Pamiršai slaptažodį?" on index.html: the email link opens the new-password form there
    box.querySelector(".sp-pass").onclick = async e => {
      const b = e.currentTarget;
      if (b.ariaDisabled === "true") return;
      b.ariaDisabled = "true";
      const back = location.origin + location.pathname.replace(/[^/]*$/, "");
      const { error } = await sb.auth.resetPasswordForEmail(user.email, { redirectTo: back + "index.html" });
      b.ariaDisabled = null;
      say(error ? (/rate limit/i.test(error.message) ? "Per daug bandymų. Pabandyk po kelių minučių." : "Nepavyko. Pabandyk dar kartą.") : "Nuoroda išsiųsta į " + user.email + ".", !error);
    };
  }

  // close the account menu on a click outside it
  document.addEventListener("click", e => { const d = slot?.querySelector(".auth-me[open]"); if (d && !d.contains(e.target)) d.open = false; });

  // "Labas, Nedai!" on app.html: first name from sign-up (or Google), put into the vocative (šauksmininkas)
  const vocative = n => n.replace(/us$/, "au").replace(/jas$/, "jau").replace(/as$/, "ai").replace(/ys$/, "y").replace(/is$/, "i").replace(/ė$/, "e");
  function greet() {
    const h = document.getElementById("hello"); if (!h) return;
    const first = (user?.user_metadata?.full_name || "").trim().split(/\s+/)[0];
    h.textContent = first ? `Labas, ${vocative(first[0].toUpperCase() + first.slice(1).toLowerCase())}!` : "Labas!";
  }
  sb.auth.onAuthStateChange((event, session) => {
    const was = user?.id;
    user = session?.user || null;
    render();
    if (user?.id !== was) renderProfile(); // not on every event: a token refresh would wipe a half-typed name
    greet();
    // not inside the callback: Supabase calls here can deadlock the auth lock
    if (user && user.id !== was) setTimeout(pull, 0);
  });
  // Back after logging out can bring an app page out of the browser cache with the old profile menu: reload it
  // not on Kalbėjimas: a reload there would drop a typed class code or a running exam
  addEventListener("pageshow", e => { if (e.persisted && !document.querySelector(".kalb")) location.reload(); });
})();
