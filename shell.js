// App shell: plain sidebar (above 900px) or bottom tab bar (up to 900px) + top bar around the page's <main>.
// Landing page: wraps .wrap instead and puts ☰ into its own nav (no top bar, it already has one).
// Runs before auth.js (deferred), so the login button lands in the top bar's #authSlot.
(() => {
  const landing = document.querySelector(".hero .nav");
  const main = landing ? document.querySelector(".wrap") : document.querySelector("main");
  if (!main || document.querySelector(".shell")) return;
  const page = location.pathname.split("/").pop() || "index.html";
  const count = k => { try { return Object.keys(JSON.parse(localStorage.getItem(k)) || {}).length; } catch { return 0; } };
  const n = count("rasyba-mistakes") + count("skyryba-mistakes");
  const I = {
    home: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
    pen: '<path d="M17 3.5a2.1 2.1 0 0 1 3 3L8 18.5l-4.5 1 1-4.5z"/><path d="M14.5 6l3 3"/>',
    comma: '<circle cx="8" cy="9" r="2.8" fill="currentColor" stroke="none"/><path d="M10.7 9.5c0 4.4-2 7.4-5.2 9" stroke-width="2.2"/><circle cx="17.5" cy="7.5" r="1.8" fill="currentColor" stroke="none"/><circle cx="17.5" cy="15.5" r="1.8" fill="currentColor" stroke="none"/>',
    clock: '<circle cx="12" cy="14" r="7.5"/><path d="M10 2.5h4M12 14l3-3M19 6l1.5-1.5"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    list: '<circle cx="12" cy="18.5" r="2.5"/><circle cx="6" cy="5.5" r="2.5"/><circle cx="18" cy="5.5" r="2.5"/><path d="M6 8v2a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V8M12 12v4"/>',
    join: '<path d="M16 3h5v5M8 3H3v5"/><path d="M12 22v-8.3a4 4 0 0 0-1.2-2.9L3 3M15 9l6-6"/>',
    check: '<path d="M5 15.5l5.5-11 5.5 11M7.2 11.5h6.6"/><path d="M15 19l2 2 4-4"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    stack: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    chev: '<path d="M6 9l6 6 6-6"/>',
    panel: '<rect x="3" y="4" width="18" height="16" rx="3"/><path d="M9 4v16"/>',
    arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
    ask: '<path d="M7.9 20A9 9 0 1 0 4 16.1L2.5 21.5z"/><path d="M9.3 9a2.8 2.8 0 0 1 5.4 1c0 1.9-2.7 2.6-2.7 2.6M12 16.5h.01"/>',
  };
  const items = [
    ["app.html", "Pradžia", "home"], ["rasyba.html", "Rašyba", "pen"], ["skyryba.html", "Skyryba", "comma"],
    ["test.html", "Testas", "clock"], ["klaidos.html", "Klaidos", "chat"], ["nuotrauka.html", "Nuotrauka", "camera"],
    ["pratimai.html#kartu", "Kartu ar atskirai", "join"], ["pratimai.html#rusis", "Sakinio rūšis", "list"],
    ["pratimai.html#kultura", "Kalbos kultūra", "check"],
  ];
  // pratimai.html is 3 sections, told apart by #kartu / #rusis / #kultura
  const here = () => page === "pratimai.html" ? "pratimai.html#" + (location.hash.slice(1) || "kartu") : page;
  const cur = items.find(i => i[0] === here()) || ["", "Treniruoklis"];
  // <html data-topic> follows #kartu / #rusis / #kultura (the <head> sets it before first paint). It maps to no colour now.
  const TOPIC = { "rasyba.html": "rasyba", "skyryba.html": "skyryba", "test.html": "test", "pratimai.html#kartu": "kartu", "pratimai.html#rusis": "rusis", "pratimai.html#kultura": "kultura" };
  const setTopic = () => { const t = TOPIC[here()]; t ? document.documentElement.dataset.topic = t : delete document.documentElement.dataset.topic; };
  setTopic();
  // sidebar: Apžvalga, the "Pratimai" group (folds open; in the icon rail it's a flyout), then Klaidos + Nuotrauka
  const isPr = i => !["app.html", "klaidos.html", "nuotrauka.html"].includes(i[0]);
  const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  const on = href => href === cur[0] ? ' class="on" aria-current="page"' : "";
  const link = ([href, label, ic]) => `<a href="${href}"${on(href)} data-label="${label}">${svg(ic)}<span class="sl">${label}</span>${href === "klaidos.html" && n ? `<b>${n > 99 ? "99+" : n}</b>` : ""}</a>`;
  // exercise rows: indented under Pratimai, text only
  const sub = ([href, label]) => `<a href="${href}"${on(href)}><span class="sl">${label}</span></a>`;
  const top = items.filter(i => !isPr(i));
  const GKEY = "sidebar-pratimai";
  let gOpen = isPr(cur) && cur[0] !== "";
  if (!gOpen) try { gOpen = localStorage.getItem(GKEY) !== "0"; } catch { gOpen = true; }

  const shell = document.createElement("div");
  shell.className = "shell";
  shell.innerHTML = `
    <aside class="sbar" id="sbar">
      <div class="shead">
        <a class="slogo" href="app.html" data-label="Treniruoklis"><span aria-hidden="true">Ą</span><em class="sl">Treniruoklis</em></a>
        <button class="srail" id="srail" type="button">${svg("panel")}${svg("arrow")}</button>
      </div>
      <nav>
        ${link(top[0])}
        <div class="sgrp${gOpen ? " open" : ""}" id="sgrp">
          <button class="sgbtn" type="button" aria-expanded="${gOpen}" aria-controls="sgl" data-label="Pratimai">${svg("stack")}<span class="sl">Pratimai</span><span class="schev">${svg("chev")}</span></button>
          <div class="sgl" id="sgl"><div>${items.filter(isPr).map(sub).join("")}</div></div>
        </div>
        ${top.slice(1).map(link).join("")}
      </nav>
    </aside>
    <div class="sdim" id="sdim"></div>
    <div class="smain">
      <header class="tbar">
        <button class="sburger" id="sburger" type="button" aria-label="Rodyti arba slėpti meniu" aria-controls="sbar" aria-expanded="false"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M4 7h16M4 12h16M4 17h16"/></svg></button>
        ${page === "app.html" ? "" : `<a class="sback" href="app.html" aria-label="Pradžia"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span>Pradžia</span></a>`}
        <div class="crumb"><a href="app.html">Treniruoklis</a><span>/</span><b>${cur[1]}</b></div>
        <details class="sset" id="sset">
          <summary aria-label="Nustatymai" title="Nustatymai"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12.2 2h-.4a2 2 0 0 0-2 2v.2a2 2 0 0 1-1 1.7l-.4.3a2 2 0 0 1-2 0l-.2-.1a2 2 0 0 0-2.7.7l-.2.4a2 2 0 0 0 .7 2.7l.2.1a2 2 0 0 1 1 1.7v.5a2 2 0 0 1-1 1.7l-.2.1a2 2 0 0 0-.7 2.7l.2.4a2 2 0 0 0 2.7.7l.2-.1a2 2 0 0 1 2 0l.4.3a2 2 0 0 1 1 1.7v.2a2 2 0 0 0 2 2h.4a2 2 0 0 0 2-2v-.2a2 2 0 0 1 1-1.7l.4-.3a2 2 0 0 1 2 0l.2.1a2 2 0 0 0 2.7-.7l.2-.4a2 2 0 0 0-.7-2.7l-.2-.1a2 2 0 0 1-1-1.7v-.5a2 2 0 0 1 1-1.7l.2-.1a2 2 0 0 0 .7-2.7l-.2-.4a2 2 0 0 0-2.7-.7l-.2.1a2 2 0 0 1-2 0l-.4-.3a2 2 0 0 1-1-1.7V4a2 2 0 0 0-2-2z"/><circle cx="12" cy="12" r="3"/></svg></summary>
          <div>
            <b>Profilis</b>
            <div class="sprof" id="sprof"><p>Prisijunk, kad galėtum keisti profilį.</p><a href="index.html">Prisijungti</a></div>
            <b>Nustatymai</b>
            <label><span>Didesnis tekstas</span><input type="checkbox" role="switch" data-set="big"></label>
            <label><span>Mažiau animacijų</span><input type="checkbox" role="switch" data-set="calm"></label>
            <b>Egzaminai</b>
            <label class="sexam"><span>VBE I dalis</span><input type="date" id="sexam" min="2026-01-01" max="2030-12-31"></label>
            <div class="sexam"><span>PUPP</span><span>2027-05-06</span></div>
          </div>
        </details>
        <div id="authSlot"></div>
      </header>
    </div>`;
  main.before(shell);
  shell.querySelector(".smain").appendChild(main);
  // phone: a bottom tab bar replaces the side menu (topics are picked from the tiles on Pradžia)
  if (!landing) {
    const tabs = [["app.html", "Pradžia", "home"], ["klaidos.html", "Klaidos", "chat"], ["test.html", "Testas", "clock"], ["nuotrauka.html", "Nuotrauka", "camera"]];
    const nav = document.createElement("nav");
    nav.className = "tabbar";
    nav.setAttribute("aria-label", "Meniu");
    const tabNow = new URLSearchParams(location.search).has("klaidos") ? "klaidos.html" : page;
    nav.innerHTML = tabs.map(([href, label, ic]) => `<a href="${href}"${href === tabNow || (href === "app.html" && tabNow === page && cur[0] && isPr(cur) && page !== "test.html") ? ' class="on"' : ""}${href === tabNow ? ' aria-current="page"' : ""}>${svg(ic)}<span>${label}</span>${href === "klaidos.html" && n ? `<b>${n > 99 ? "99+" : n}</b>` : ""}</a>`).join("");
    shell.after(nav);
  }
  // ⚙ settings: each switch is a class on <html> (set-big = larger text, set-calm = less motion; the <head> line applies them before first paint), remembered per device
  const SET = "settings";
  let set = {};
  try { set = JSON.parse(localStorage.getItem(SET)) || {}; } catch {}
  const sset = shell.querySelector("#sset");
  sset.querySelectorAll("[data-set]").forEach(box => {
    const k = box.dataset.set;
    box.checked = !!set[k];
    document.documentElement.classList.toggle("set-" + k, box.checked);
    box.addEventListener("change", () => {
      set[k] = box.checked;
      document.documentElement.classList.toggle("set-" + k, box.checked);
      try { localStorage.setItem(SET, JSON.stringify(set)); } catch {}
    });
  });
  // VBE part 1 date (blank until NŠA publishes it): game.js keeps it in the "exams" key, the home counts down to the nearest one
  const exam = shell.querySelector("#sexam");
  try { const ex = JSON.parse(localStorage.getItem("exams")) || {}; if (/^\d{4}-\d{2}-\d{2}$/.test(ex.vbe1 || "")) exam.value = ex.vbe1; } catch {}
  exam.addEventListener("change", () => { if (exam.value === "" || exam.validity.valid) window.Game?.setExam("vbe1", exam.value || ""); });
  document.addEventListener("click", e => { if (sset.open && !sset.contains(e.target)) sset.open = false; });
  // on document (runs before the window Escape handler below): closes only the menu, not the sidebar too
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !sset.open) return;
    const had = sset.contains(document.activeElement);
    sset.open = false;
    if (had) sset.querySelector("summary").focus();
    e.stopPropagation();
  });
  if (landing) {
    // keep ☰ next to the logo in the hero nav, drop the extra top bar
    const tbar = shell.querySelector(".tbar"), left = document.createElement("div");
    left.className = "nav-l";
    landing.querySelector(".logo").before(left);
    left.append(tbar.querySelector("#sburger"), landing.querySelector(".logo"));
    tbar.remove();
  }

  // the Klaidos badge: game.js calls this with the pruned count once the data files are in
  window.shellBadge = k => {
    k = Math.max(0, Math.floor(Number(k)) || 0);
    document.querySelectorAll('.sbar nav a[href="klaidos.html"], nav.tabbar a[href="klaidos.html"]').forEach(a => {
      let b = a.querySelector("b");
      if (!k) { b?.remove(); return; }
      if (!b) { b = document.createElement("b"); a.appendChild(b); }
      b.textContent = k > 99 ? "99+" : k;
    });
  };
  // the last topic page you were on: the home's Tęsti goes back there once today's set is done
  const remember = () => { const t = here(); if (TOPIC[t]) try { localStorage.setItem("last-topic", t); } catch {} };
  remember();

  addEventListener("hashchange", () => {
    remember();
    const now = items.find(i => i[0] === here());
    if (!now) return;
    setTopic();
    shell.querySelectorAll(".sbar nav a").forEach(a => { const on = a.getAttribute("href") === now[0]; a.classList.toggle("on", on); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
    const crumb = shell.querySelector(".crumb b"); if (crumb) crumb.textContent = now[1];
    // a same-page link: close the drawer / flyout, keep the current row visible
    shell.classList.remove("open");
    grp.classList.remove("fly");
    if (isPr(now)) grp.classList.add("open");
    sync();
  });

  // Desktop: the button next to the logo switches full sidebar <-> icon rail (remembered). Phone: ☰ opens it as a drawer.
  const btn = shell.querySelector("#sburger"), sbar = shell.querySelector("#sbar");
  const railBtn = shell.querySelector("#srail"), grp = shell.querySelector("#sgrp"), gBtn = grp.querySelector(".sgbtn"), gList = grp.querySelector(".sgl");
  const phone = matchMedia("(max-width:900px)"), KEY = "sidebar-rail";
  let rail = false;
  try { rail = localStorage.getItem(KEY) === "1"; } catch {}
  const sync = () => {
    const open = shell.classList.contains("open"), r = rail && !phone.matches;
    shell.classList.toggle("rail", r);
    if (!r) grp.classList.remove("fly");
    btn.setAttribute("aria-expanded", open);
    sbar.inert = phone.matches && !open; // off-screen = out of the tab order
    railBtn.setAttribute("aria-label", r ? "Išskleisti meniu" : "Suskleisti meniu");
    // icon rail: names come back as hover tooltips; the folded group's links stay reachable through the flyout
    sbar.querySelectorAll("[data-label]").forEach(el => r ? el.title = el.dataset.label : el.removeAttribute("title"));
    gBtn.setAttribute("aria-expanded", r ? grp.classList.contains("fly") : grp.classList.contains("open"));
    gList.inert = !r && !grp.classList.contains("open");
  };
  const setOpen = open => {
    shell.classList.toggle("open", open);
    sync();
    if (open) sbar.querySelector("nav a")?.focus();
  };
  sync();
  phone.addEventListener("change", () => { shell.classList.remove("open"); sync(); });
  btn.addEventListener("click", () => setOpen(!shell.classList.contains("open")));
  railBtn.addEventListener("click", () => {
    rail = !rail;
    try { localStorage.setItem(KEY, rail ? "1" : "0"); } catch {}
    sync();
  });
  gBtn.addEventListener("click", () => {
    if (shell.classList.contains("rail")) grp.classList.toggle("fly");
    else {
      grp.classList.toggle("open");
      try { localStorage.setItem(GKEY, grp.classList.contains("open") ? "1" : "0"); } catch {}
    }
    sync();
  });
  grp.addEventListener("focusout", e => { if (grp.classList.contains("fly") && !grp.contains(e.relatedTarget)) { grp.classList.remove("fly"); sync(); } });
  document.addEventListener("click", e => { if (grp.classList.contains("fly") && !grp.contains(e.target)) { grp.classList.remove("fly"); sync(); } });
  shell.querySelector("#sdim").addEventListener("click", () => setOpen(false));
  addEventListener("keydown", e => {
    if (e.key !== "Escape") return;
    if (grp.classList.contains("fly")) { grp.classList.remove("fly"); sync(); gBtn.focus(); }
    else if (shell.classList.contains("open")) { shell.classList.remove("open"); sync(); btn.focus(); }
  });
})();
