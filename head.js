// Runs in <head> before first paint (loaded without defer): settings switches become html.set-* classes,
// and topic pages get <html data-topic> (shell.js keeps it in step with #kartu / #rusis / #kultura).
try { const s = JSON.parse(localStorage.getItem("settings")) || {}; for (const k in s) if (s[k]) document.documentElement.classList.add("set-" + k); } catch {}
try { const f = location.pathname.split("/").pop(), h = location.hash.slice(1), t = { "rasyba.html": "rasyba", "skyryba.html": "skyryba", "test.html": "test" }[f] || (f === "pratimai.html" ? (["rusis", "kultura"].includes(h) ? h : "kartu") : ""); if (t) document.documentElement.dataset.topic = t; } catch {}
// Naktis look (picked 2026-12-08): css/looks.css is linked in each page's <head>, scoped to html.look-naktis.
document.documentElement.classList.add("look-naktis");
