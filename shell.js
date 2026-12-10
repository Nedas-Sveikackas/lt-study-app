// App shell: a white top bar with the nav (above 900px) or a slim top bar + bottom tab bar (up to 900px), around the page's <main>.
// Runs before auth.js (deferred), so the login button lands in the top bar's #authSlot.
// Retired with the sidebar: the ☰ sburger button (tests/hooks.mjs still lists it; drop it there and in theme.css together).
(() => {
  const main = document.querySelector("main");
  if (!main || document.querySelector(".shell")) return;
  const page = location.pathname.split("/").pop() || "index.html";
  const count = k => { try { return Object.keys(JSON.parse(localStorage.getItem(k)) || {}).length; } catch { return 0; } };
  const n = count("rasyba-mistakes") + count("skyryba-mistakes");
  const I = {
    home: '<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="3" width="8" height="8" rx="2"/><rect x="3" y="13" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>',
    clock: '<circle cx="12" cy="14" r="7.5"/><path d="M10 2.5h4M12 14l3-3M19 6l1.5-1.5"/>',
    chat: '<path d="M4 5h16v11H9l-5 4z"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0M12 18v3"/>',
    camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    chev: '<path d="M6 9l6 6 6-6"/>',
  };
  const items = [
    ["app.html", "Pradžia"], ["rasyba.html", "Rašyba"], ["skyryba.html", "Skyryba"],
    ["test.html", "Testas"], ["kalbejimas.html", "Kalbėjimas"], ["klaidos.html", "Klaidos"], ["nuotrauka.html", "Nuotrauka"],
    ["pratimai.html#kartu", "Kartu ar atskirai"], ["pratimai.html#rusis", "Sakinio rūšis"],
    ["pratimai.html#kultura", "Kalbos kultūra"],
  ];
  // pratimai.html is 3 sections, told apart by #kartu / #rusis / #kultura
  const here = () => page === "pratimai.html" ? "pratimai.html#" + (location.hash.slice(1) || "kartu") : page;
  const cur = items.find(i => i[0] === here()) || ["", "Žiniuonis"];
  // <html data-topic> follows #kartu / #rusis / #kultura (head.js sets it before first paint). It maps to no colour now.
  const TOPIC = { "rasyba.html": "rasyba", "skyryba.html": "skyryba", "test.html": "test", "pratimai.html#kartu": "kartu", "pratimai.html#rusis": "rusis", "pratimai.html#kultura": "kultura" };
  const setTopic = () => { const t = TOPIC[here()]; t ? document.documentElement.dataset.topic = t : delete document.documentElement.dataset.topic; };
  setTopic();
  // top bar nav: Pradžia, the "Pratimai" dropdown, Klaidos, Nuotrauka
  const isPr = i => !["app.html", "kalbejimas.html", "klaidos.html", "nuotrauka.html"].includes(i[0]);
  const svg = k => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  const on = href => href === cur[0] ? ' class="on" aria-current="page"' : "";
  const badge = href => href === "klaidos.html" && n ? `<b>${n > 99 ? "99+" : n}</b>` : "";
  const link = ([href, label]) => `<a href="${href}"${on(href)}><span class="sl">${label}</span>${badge(href)}</a>`;
  const top = items.filter(i => !isPr(i));
  const prOn = isPr(cur) && cur[0] !== "";

  const shell = document.createElement("div");
  shell.className = "shell";
  shell.innerHTML = `
    <div class="sdim" id="sdim"></div>
    <div class="smain">
      <header class="tbar">
        <div class="rail">
          <div class="shead"><a class="slogo" href="app.html" aria-label="Žiniuonis, pradžia"><span><svg class="mark" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48" fill="var(--accent)" stroke="var(--seal-ink)" stroke-width="2.5"/><circle cx="50" cy="50" r="41" fill="none" stroke="var(--seal-ink)" stroke-width="1"/><g stroke="var(--seal-ink)" stroke-linejoin="round" stroke-linecap="round"><path d="M22 70 C31 67 42 68 50 73 C58 68 69 67 78 70" fill="none" stroke-width="2"/><path d="M50 37 C42 32 31 31 24 34 V67 C31 64 42 65 50 70 Z M50 37 C58 32 69 31 76 34 V67 C69 64 58 65 50 70 Z" fill="var(--seal-page)" stroke-width="2"/><path d="M29 41 C35 39 41 39 45 41 M29 47 C35 45 41 45 45 47 M29 53 C35 51 41 51 45 53 M29 59 C35 57 41 57 45 59 M55 41 C59 39 65 39 71 41 M55 47 C59 45 65 45 71 47 M55 53 C59 51 65 51 71 53 M55 59 C59 57 65 57 71 59" fill="none" stroke-width="1"/></g></svg></span><em class="sl">Žiniuonis</em></a></div>
          ${page === "app.html" ? "" : `<a class="sback" href="app.html" aria-label="Pradžia"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 18l-6-6 6-6"/></svg><span>Pradžia</span></a>`}
          <div class="crumb"><b>${cur[1]}</b></div>
          <nav class="sbar" id="sbar" aria-label="Meniu">
            ${link(top[0])}
            <div class="sgrp" id="sgrp">
              <button class="sgbtn${prOn ? " on" : ""}" type="button" aria-expanded="false" aria-controls="sgl"><span class="sl">Pratimai</span><span class="schev">${svg("chev")}</span></button>
              <div class="sgl" id="sgl">${items.filter(isPr).map(link).join("")}</div>
            </div>
            ${top.slice(1).map(link).join("")}
          </nav>
          <div class="srail">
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
            <a class="btn primary sgo" id="sgo" href="app.html">Tęsti</a>
          </div>
        </div>
      </header>
    </div>`;
  main.before(shell);
  shell.querySelector(".smain").appendChild(main);
  // phone: a bottom tab bar replaces the top bar nav (topics are picked from the list on Pradžia)
  const tabs = [["app.html", "Pradžia", "home"], ["klaidos.html", "Klaidos", "chat"], ["test.html", "Testas", "clock"], ["kalbejimas.html", "Kalbėjimas", "mic"], ["nuotrauka.html", "Nuotrauka", "camera"]];
  const tabbar = document.createElement("nav");
  tabbar.className = "tabbar";
  tabbar.setAttribute("aria-label", "Meniu");
  const tabNow = new URLSearchParams(location.search).has("klaidos") ? "klaidos.html" : page;
  tabbar.innerHTML = tabs.map(([href, label, ic]) => `<a href="${href}"${href === tabNow || (href === "app.html" && tabNow === page && prOn && page !== "test.html") ? ' class="on"' : ""}${href === tabNow ? ' aria-current="page"' : ""}>${svg(ic)}<span>${label}</span>${badge(href)}</a>`).join("");
  shell.after(tabbar);

  // Tęsti: on the home it is the same button as the dark card's (same href, same click logic); elsewhere it goes home
  const sgo = shell.querySelector("#sgo"), homeGo = page === "app.html" && document.getElementById("go");
  if (homeGo) {
    const follow = () => { sgo.href = homeGo.getAttribute("href") || "app.html"; };
    follow();
    new MutationObserver(follow).observe(homeGo, { attributes: true, attributeFilter: ["href"] });
    sgo.addEventListener("click", e => { if (e.ctrlKey || e.metaKey || e.shiftKey || e.button) return; e.preventDefault(); homeGo.click(); });
  }

  // ⚙ settings: each switch is a class on <html> (set-big = larger text, set-calm = less motion; head.js applies them before first paint), remembered per device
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
  // on document (runs before the window Escape handler below): closes only the menu, not the dropdown too
  document.addEventListener("keydown", e => {
    if (e.key !== "Escape" || !sset.open) return;
    const had = sset.contains(document.activeElement);
    sset.open = false;
    if (had) sset.querySelector("summary").focus();
    e.stopPropagation();
  });

  // phone: a page h1 that says the same as the top bar title is hidden visually (css .dup), kept for screen readers.
  // test.html rebuilds its h1 (Testas / Rezultatas), so this re-checks when <main> changes. Above 900px the h1 always shows.
  const crumbB = shell.querySelector(".crumb b");
  const markDup = () => document.querySelectorAll(".smain h1").forEach(h => h.classList.toggle("dup", h.textContent.trim() === crumbB.textContent.trim()));
  markDup();
  new MutationObserver(markDup).observe(shell.querySelector(".smain"), { childList: true, subtree: true, characterData: true });

  // the Klaidos badge: game.js calls this with the pruned count once the data files are in
  window.shellBadge = k => {
    k = Math.max(0, Math.floor(Number(k)) || 0);
    document.querySelectorAll('.sbar a[href="klaidos.html"], nav.tabbar a[href="klaidos.html"]').forEach(a => {
      let b = a.querySelector("b");
      if (!k) { b?.remove(); return; }
      if (!b) { b = document.createElement("b"); a.appendChild(b); }
      b.textContent = k > 99 ? "99+" : k;
    });
  };
  // the last topic page you were on: the home's Tęsti goes back there once today's set is done
  const remember = () => { const t = here(); if (TOPIC[t]) try { localStorage.setItem("last-topic", t); } catch {} };
  remember();

  // "Pratimai" dropdown: click or Enter / Space / ↓ opens it, ↑ ↓ Home End move, Escape / a click outside / tabbing away closes it.
  // .fly = open; .sdim behind it catches the outside click so it doesn't also press what is under it.
  const grp = shell.querySelector("#sgrp"), gBtn = grp.querySelector(".sgbtn"), gList = grp.querySelector(".sgl");
  const rows = () => [...gList.querySelectorAll("a")];
  // above 900px the Naktis sidebar shows the list always open (css/looks.css), so it must never be inert there
  const side = matchMedia("(min-width:901px)");
  const inSide = () => side.matches && document.documentElement.classList.contains("look-naktis");
  const setFly = (open, focus) => {
    grp.classList.toggle("fly", open);
    shell.classList.toggle("open", open);
    gBtn.setAttribute("aria-expanded", open);
    gList.inert = !open && !inSide();
    if (open && focus) (rows().find(a => a.classList.contains("on")) || rows()[0]).focus();
  };
  setFly(false);
  gBtn.addEventListener("click", e => setFly(!grp.classList.contains("fly"), e.detail === 0));
  gBtn.addEventListener("keydown", e => { if (e.key === "ArrowDown") { e.preventDefault(); setFly(true, true); } });
  gList.addEventListener("keydown", e => {
    const r = rows(), i = r.indexOf(document.activeElement);
    const to = { ArrowDown: i + 1, ArrowUp: i - 1, Home: 0, End: r.length - 1 }[e.key];
    if (to === undefined) return;
    e.preventDefault();
    r[(to + r.length) % r.length].focus();
  });
  grp.addEventListener("focusout", e => { if (grp.classList.contains("fly") && e.relatedTarget && !grp.contains(e.relatedTarget)) setFly(false); });
  document.addEventListener("click", e => { if (grp.classList.contains("fly") && !grp.contains(e.target)) setFly(false); });
  addEventListener("keydown", e => {
    if (e.key !== "Escape" || !grp.classList.contains("fly")) return;
    setFly(false);
    gBtn.focus();
  });
  // the phone layout has no top bar nav: close it when the window narrows past 900px
  side.addEventListener("change", () => setFly(false));

  addEventListener("hashchange", () => {
    remember();
    const now = items.find(i => i[0] === here());
    if (!now) return;
    setTopic();
    shell.querySelectorAll(".sbar a").forEach(a => { const on = a.getAttribute("href") === now[0]; a.classList.toggle("on", on); on ? a.setAttribute("aria-current", "page") : a.removeAttribute("aria-current"); });
    gBtn.classList.toggle("on", isPr(now));
    crumbB.textContent = now[1];
    // a same-page link: close the dropdown
    setFly(false);
  });
})();
