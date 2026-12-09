// Shared motion: the nav bubble and a soft fade between sentences. Nothing moves on load (brand.md):
// no scroll reveals, no count-ups, no score ring, no confetti. Styles live in theme.css.
(() => {
  window.__motion = 1;
  // a function: the ⚙ "Mažiau animacijų" switch can flip mid-session
  const reduce = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.classList.contains("set-calm");
  const EASE = "cubic-bezier(0.23, 1, 0.32, 1)";

  // Nav: the white bubble slides to the link of the section you're looking at
  const links = document.querySelector(".links"), ind = links?.querySelector(".ind");
  if (ind) {
    const as = [...links.querySelectorAll("a")];
    let cur = as[0], lockUntil = 0;
    const move = a => {
      cur = a;
      ind.style.width = a.offsetWidth + "px";
      ind.style.transform = `translateX(${a.offsetLeft}px)`;
      as.forEach(x => x.classList.toggle("on", x === a));
    };
    move(cur);
    requestAnimationFrame(() => requestAnimationFrame(() => ind.classList.add("ready")));
    // a click moves it right away; ignore the sections scrolled past on the way
    as.forEach(a => a.addEventListener("click", () => { move(a); lockUntil = Date.now() + 2000; }));
    addEventListener("scrollend", () => { lockUntil = 0; });
    const bySec = new Map(as.map(a => [document.querySelector(a.getAttribute("href")), a]).filter(([s]) => s));
    if ("IntersectionObserver" in window) {
      const io = new IntersectionObserver(es => {
        if (Date.now() < lockUntil) return;
        const hit = es.find(e => e.isIntersecting);
        if (hit) move(bySec.get(hit.target));
      }, { rootMargin: "-45% 0px -50% 0px" });
      bySec.forEach((_, s) => io.observe(s));
    }
    addEventListener("resize", () => move(cur));
    document.fonts?.ready.then(() => move(cur));
  }

  // Practice pages: the next sentence fades in instead of popping (test.html rebuilds #sentence, so re-query it)
  if (!document.querySelector(".hero") && document.body.animate) {
    let lastText = document.getElementById("sentence")?.textContent;
    new MutationObserver(recs => {
      const sent = document.getElementById("sentence");
      // only a new sentence: #sentence itself replaced, or its children swapped (not inner edits after "Tikrinti")
      if (!sent || sent.textContent === lastText || !recs.some(r => r.target === sent || [...r.addedNodes].some(n => n.contains?.(sent)))) return;
      lastText = sent.textContent;
      sent.animate([{ opacity: 0, transform: reduce() ? "none" : "translateY(4px)" }, { opacity: 1, transform: "none" }], { duration: 180, easing: EASE });
    }).observe(document.querySelector("main") || document.body, { childList: true, subtree: true });
  }

})();
