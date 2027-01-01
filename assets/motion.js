/* Scroll scenes, for every page. No libraries, and the page keeps its own native scrolling.

   An element with data-scene has two numbers while it is near the screen:
     --p   0 when its pinned part sticks, 1 when it lets go (or, if nothing is pinned, as it crosses the middle)
     --e   0 when its top edge enters at the bottom of the screen, 1 when its bottom edge leaves at the top
   They are written only to the parts that move, which the scene names itself: data-p=".rows" or data-e="self".
   Neither inherits (see @property in site.css), so the browser never restyles a whole section for one moving
   part; a pseudo-element that needs one says "--p: inherit". CSS does most of the work from those two, and a
   script can follow a scene with Motion.on(name, fn).
   With reduced motion the class "motion" is never set, no scene runs and everything stands still; only the
   header's colours and the wire beside the contents still follow the page. */
(function () {
  "use strict";
  const root = document.documentElement;
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);

  const M = window.Motion = {
    still: calm.matches, vw: root.clientWidth, vh: innerHeight, y: scrollY, speed: 0, time: 0, gap: 0,      // gap: seconds since the frame before
    mx: .5, my: .5, px: .5, py: .5, touched: false,
    scenes: [], hooks: {}, clamp,
    /* where something in the normal flow is on the page: measured once per layout, not once per frame */
    box(el) { const b = { el, top: 0, left: 0, w: 0, h: 0 }; boxes.push(b); stale = true; return b; },
    span: (p, a, b) => clamp((p - a) / (b - a)),
    smooth: (t) => t * t * (3 - 2 * t),
    out: (t) => 1 - Math.pow(1 - t, 3),
    mix: (a, b, t) => a + (b - a) * t,
    on(name, fn) { (M.hooks[name] = M.hooks[name] || []).push(fn); M.scenes.forEach((s) => { s.p1 = NaN; }); M.wake(); },
    wake(ms = 1400) { until = Math.max(until, performance.now() + ms); if (!running) { running = true; last = performance.now(); requestAnimationFrame(frame); } }
  };
  const boxes = [];
  let Y = scrollY;                                   // read when it changes: asking for it in the middle of a frame costs a whole style pass
  let until = 0, running = false, last = 0, stale = true;

  root.classList.toggle("motion", !M.still);

  function measure() {
    stale = false; Y = scrollY;
    M.vw = root.clientWidth; M.vh = innerHeight;
    M.scenes.forEach((s) => {
      const r = s.el.getBoundingClientRect();
      s.top = r.top + scrollY; s.h = r.height;
      s.view = s.pin && getComputedStyle(s.pin).position === "sticky" ? s.pin.offsetHeight : 0;
    });
    boxes.forEach((b) => { const r = b.el.getBoundingClientRect(); b.top = r.top + scrollY; b.left = r.left; b.w = r.width; b.h = r.height; });
  }

  function frame(now) {
    M.gap = (now - last) / 1000; last = now; M.time = now / 1000;
    const dt = Math.min(.05, M.gap || .016);
    if (stale) measure();
    const y = Y, k = 1 - Math.exp(-dt * 11), kp = 1 - Math.exp(-dt * 5);
    M.speed += ((y - M.y) / dt - M.speed) * (1 - Math.exp(-dt * 8)); M.y = y;
    M.px += (M.mx - M.px) * kp; M.py += (M.my - M.py) * kp;
    let busy = Math.abs(M.mx - M.px) + Math.abs(M.my - M.py) > .002;
    for (const s of M.scenes) {
      const e = (y + M.vh - s.top) / (s.h + M.vh);
      const p = s.view && s.h > s.view + 1 ? (y - s.top) / (s.h - s.view) : (y + M.vh * .5 - s.top) / s.h;
      const near = e > -.12 && e < 1.12;
      const P = clamp(p), E = clamp(e);
      s.near = near;
      if (!near && !s.was) { s.sp = P; s.se = E; continue; }
      s.sp += (P - s.sp) * k; s.se += (E - s.se) * k;                    // a wheel moves in steps; the picture should not
      if (Math.abs(P - s.sp) < .0004) s.sp = P; else busy = true;
      if (Math.abs(E - s.se) < .0004) s.se = E; else busy = true;
      s.p = P; s.e = E; s.raw = p;
      if (s.sp !== s.p1) { s.p1 = s.sp; const v = s.sp.toFixed(4); for (const n of s.toP) n.style.setProperty("--p", v); }
      if (s.se !== s.e1) { s.e1 = s.se; const v = s.se.toFixed(4); for (const n of s.toE) n.style.setProperty("--e", v); }
      s.was = near; s.seen = e > 0 && e < 1;
      (M.hooks[s.name] || []).forEach((fn) => { if (fn(s, dt) === true) busy = true; });
    }
    (M.hooks["*"] || []).forEach((fn) => { if (fn(M, dt) === true) busy = true; });
    if (busy) until = Math.max(until, now + 200);
    if (now < until && !document.hidden) requestAnimationFrame(frame); else running = false;
  }

  function collect() {
    const parts = (el, q = "") => { const rest = q.replace(/^self,?\s*/, ""); return [...(rest === q ? [] : [el]), ...(rest ? el.querySelectorAll(rest) : [])]; };
    document.querySelectorAll("[data-scene]").forEach((el) => {
      M.scenes.push({ el, name: el.dataset.scene, pin: el.querySelector(":scope > .pin"), toP: parts(el, el.dataset.p), toE: parts(el, el.dataset.e), sp: 0, se: 0, p: 0, e: 0, was: false });
    });
    measure();
    M.scenes.forEach((s) => { s.sp = clamp(s.view ? (scrollY - s.top) / (s.h - s.view) : (scrollY + M.vh * .5 - s.top) / s.h); s.se = clamp((scrollY + M.vh - s.top) / (s.h + M.vh)); });
  }
  if (!M.still) collect();

  /* things that simply arrive: once, when they come into view */
  const arrive = new IntersectionObserver((es) => es.forEach((e) => {
    if (e.isIntersecting) { e.target.classList.add("in"); arrive.unobserve(e.target); }
  }), { rootMargin: "0px 0px -12% 0px", threshold: .08 });
  document.querySelectorAll(".doc h2, .filler .sub-h, .edus :is(.sec-h, .sub-h), .abt .sec-h, .replay h4, .zoom, .ch").forEach((n) => {
    n.dataset.in = "";
    if (n.matches(".ch")) {
      n.querySelectorAll(".curve").forEach((c) => c.setAttribute("pathLength", 1));
      const bars = [...n.querySelectorAll("rect.bar")];
      n.classList.toggle("up", bars.length > 1 && bars.some((b) => b.getAttribute("x") !== bars[0].getAttribute("x")));
    }
    arrive.observe(n);
  });

  /* a project page: its header block lies back while the sheet slides over it, and a wire runs down the contents */
  let q = 0, blk = document.querySelector(".blk");
  M.on("head", (s, dt) => {
    const v = Math.min(s.h, M.vh), to = clamp((M.y - (s.h - v)) / v), top = Math.min(0, M.vh - s.h) + "px";
    q += (to - q) * (1 - Math.exp(-dt * 12)); if (Math.abs(to - q) < .0005) q = to;
    if (s.stick !== top) s.el.style.top = s.stick = top;
    if (blk) blk.style.setProperty("--p", q.toFixed(4));
    return q !== to;
  });
  const toc = document.querySelector(".toc");
  if (toc) {
    const links = [...toc.querySelectorAll("a")], parts = links.map((a) => M.box(document.getElementById(a.hash.slice(1)))), side = M.box(toc), lk = links.map(M.box);
    let was = "";
    M.on("*", () => {
      if (!side.h) return;
      const at = M.y + M.vh * .34; let n = -1, f = 0;
      parts.forEach((h, i) => { if (h.top < at) { n = i; f = clamp((at - h.top) / h.h); } });
      const mid = (i) => lk[i].top - side.top + 18, y = (n < 0 ? 18 : n === links.length - 1 ? mid(n) : M.mix(mid(n), mid(n + 1), f)).toFixed(1) + "px";
      if (y !== was) { was = y; toc.style.setProperty("--w", y); links.forEach((a, i) => a.classList.toggle("done", i < n)); }
    });
  }

  /* where the browser can carry a picture from one page to the next, the block that was clicked grows into the header */
  const hush = (v) => { if (v) { v.ready.catch(() => {}); v.finished.catch(() => {}); } };      // one that the browser skips is no error
  addEventListener("pagereveal", (e) => hush(e.viewTransition));
  addEventListener("pageswap", (e) => {
    hush(e.viewTransition);
    if (!e.viewTransition || !e.activation) return;
    const to = new URL(e.activation.entry.url), same = (a) => a.pathname === to.pathname, seen = (a) => { const r = a.getBoundingClientRect(); return r.bottom > 0 && r.top < innerHeight && r.width > 0; };
    const old = document.querySelector(".blk"), all = [...document.querySelectorAll(".fp-b, .pn a, a.row")], a = all.find((n) => same(n) && seen(n));
    [old, ...all].forEach((n) => { if (n && n.style.viewTransitionName) n.style.viewTransitionName = ""; });      // left from an earlier visit
    if (a) { if (old) old.style.viewTransitionName = "none"; a.style.viewTransitionName = "block"; }
  });

  /* the header takes its ink from whatever is behind it, and steps aside while reading down */
  const tones = [...document.querySelectorAll("[data-tone]")].map(M.box), top = document.querySelector(".top");
  let seen = scrollY;
  M.on("*", () => {
    const at = M.y + 34;
    let tone = "";
    if (!root.classList.contains("menu")) for (const b of tones) if (b.top <= at && b.top + b.h > at) tone = b.el.dataset.tone;
    if (root.dataset.over !== tone) root.dataset.over = tone;
    if (top) {
      const d = M.y - seen;
      if (Math.abs(d) > 24) { top.classList.toggle("away", !M.still && d > 0 && M.y > M.vh * .4 && !top.querySelector(".nav.open")); seen = M.y; }
      top.classList.toggle("over", M.y > 8);
    }
  });

  /* on the home page the header says which part is on screen */
  const ways = [...document.querySelectorAll(".nav a")].filter((a) => a.hash && a.pathname === location.pathname && document.getElementById(a.hash.slice(1)));
  if (ways.length) {
    const parts = ways.map((a) => M.box(document.getElementById(a.hash.slice(1)))); let was = -1;
    M.on("*", () => {
      let n = -1; parts.forEach((b, i) => { if (b.top <= M.y + M.vh * .4) n = i; });
      if (n !== was) { if (ways[was]) ways[was].removeAttribute("aria-current"); if (ways[n]) ways[n].setAttribute("aria-current", "location"); was = n; }
    });
  }

  /* where the page is split into two inks, the items of the header need to know which half they are in */
  if (top && document.querySelector('[data-tone="split"]')) {
    const items = [...top.querySelectorAll("a, button")], halve = () => items.forEach((n) => { const r = n.getBoundingClientRect(), x = root.clientWidth / 2 - r.left; n.dataset.half = x <= 0 ? "r" : x >= r.width ? "l" : "x"; n.style.setProperty("--x", x.toFixed(1) + "px"); });
    new ResizeObserver(halve).observe(top); addEventListener("resize", halve);
  }

  addEventListener("scroll", () => { Y = scrollY; M.wake(); }, { passive: true });
  addEventListener("resize", () => { M.vw = root.clientWidth; M.vh = innerHeight; stale = true; M.wake(); });
  addEventListener("pointermove", (e) => { if (e.pointerType === "touch") return; M.mx = e.clientX / innerWidth; M.my = e.clientY / innerHeight; M.touched = true; M.wake(); }, { passive: true });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) M.wake(); });
  document.addEventListener("focusin", () => { if (top) top.classList.remove("away"); });
  new ResizeObserver(() => { stale = true; M.wake(300); }).observe(document.body);
  addEventListener("load", () => { stale = true; M.wake(); });
  /* paper does not move: it gets the layout that stands still */
  addEventListener("beforeprint", () => root.classList.remove("motion"));
  addEventListener("afterprint", () => { root.classList.toggle("motion", !M.still); stale = true; M.wake(); });
  fontsIn.then(() => { stale = true; M.wake(); });
  /* typefaces that turn up late change the layout as much as a resize does */
  if (document.fonts) document.fonts.addEventListener("loadingdone", () => dispatchEvent(new Event("resize")));
  M.wake();
})();
