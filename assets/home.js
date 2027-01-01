/* The home page: what each section draws as it scrolls. The movement of ordinary elements is in
   home.css; this file has the 3-D camera and the canvases. Everything is driven by the scroll
   position through motion.js, so scrolling back runs it all in reverse. */
(function () {
  "use strict";
  const M = window.Motion, root = document.documentElement;
  if (!M) return;
  const $ = (s, n) => (n || document).querySelector(s), $$ = (s, n) => [...(n || document).querySelectorAll(s)];
  const { clamp, span, smooth, mix } = M, rad = Math.PI / 180, desk = matchMedia("(min-width: 1081px) and (min-height: 561px), (min-width: 901px) and (min-height: 671px)"), wide = () => desk.matches;

  /* a path through key frames: each number follows a monotone cubic, so it eases and never overshoots */
  function track(keys) {
    const full = [], chan = [];
    keys.forEach((k, i) => full.push({ ...(full[i - 1] || {}), ...k }));
    const P = full.map((k) => k.p), n = P.length;
    for (const name of Object.keys(full[0])) {
      if (name === "p") continue;
      const arr = Array.isArray(full[0][name]);
      (arr ? full[0][name].map((_, j) => j) : [-1]).forEach((j) => {
        const v = full.map((k) => (j < 0 ? k[name] : k[name][j])), m = new Array(n).fill(0);
        for (let i = 1; i < n - 1; i++) {
          const a = (v[i] - v[i - 1]) / (P[i] - P[i - 1]), b = (v[i + 1] - v[i]) / (P[i + 1] - P[i]);
          if (a * b > 0) { const h0 = P[i] - P[i - 1], h1 = P[i + 1] - P[i], w0 = 2 * h1 + h0, w1 = h1 + 2 * h0; m[i] = (w0 + w1) / (w0 / a + w1 / b); }
        }
        chan.push([name, j, v, m]);
      });
    }
    return (p) => {
      let i = 0; while (i < n - 2 && p > P[i + 1]) i++;
      const h = P[i + 1] - P[i], t = clamp((p - P[i]) / h), t2 = t * t, t3 = t2 * t, o = {};
      for (const [name, j, v, m] of chan) {
        const x = (2 * t3 - 3 * t2 + 1) * v[i] + (t3 - 2 * t2 + t) * h * m[i] + (3 * t2 - 2 * t3) * v[i + 1] + (t3 - t2) * h * m[i + 1];
        if (j < 0) o[name] = x; else (o[name] = o[name] || [])[j] = x;
      }
      return o;
    };
  }

  /* ---------------------------------------------------------------- the 3-D chip */

  const canvas = document.createElement("canvas"), W = { chip: null, res: 1, born: 0, w: 0, h: 0 };
  canvas.id = "world"; canvas.setAttribute("aria-hidden", "true");
  const REST = window.Chip ? window.Chip.REST : {};
  const eyeFrom = (at, yaw, pitch, d) => [at[0] + Math.sin(yaw * rad) * Math.cos(pitch * rad) * d, at[1] - Math.cos(yaw * rad) * Math.cos(pitch * rad) * d, at[2] + Math.sin(pitch * rad) * d];
  const shape = () => { W.w = canvas.clientWidth; W.h = canvas.clientHeight; if (W.chip) W.chip.css = [W.w, W.h]; };
  new ResizeObserver(() => { shape(); M.wake(); }).observe(canvas);

  /* the distance at which all these points fit inside the frame */
  function reach(shot, pts, limX, limY) {
    let a = .6, b = 60;
    for (let i = 0; i < 22; i++) {
      const d = (a + b) / 2, m = window.Chip.matrix({ ...REST, ...shot, shift: [0, 0], eye: eyeFrom(shot.at, shot.yaw, shot.pitch, d) }, W.w / W.h);
      const fits = pts.every(([x, y, z]) => { const w = m[3] * x + m[7] * y + m[11] * z + m[15]; return w > .05 && Math.abs((m[0] * x + m[4] * y + m[8] * z + m[12]) / w) < limX && Math.abs((m[1] * x + m[5] * y + m[9] * z + m[13]) / w) < limY; });
      if (fits) b = d; else a = d;
    }
    return b;
  }

  /* one canvas serves every 3-D scene: it moves to the one that is coming, and gets back a step of any sharpness it lost */
  function seat(host) { if (canvas.parentNode === host) return false; host.prepend(canvas); shape(); if (!pc.done) W.res = Math.min(1, W.res / .84); return true; }

  function show(s, on) {
    const c = W.chip;
    if (!c || c.dead || !W.w) return false;
    const k = Math.min(devicePixelRatio || 1, Math.sqrt(1.15e6 / (W.w * W.h))) * W.res, cw = Math.round(W.w * k), ch = Math.round(W.h * k);
    if (canvas.width !== cw || canvas.height !== ch) { canvas.width = cw; canvas.height = ch; }
    if (!on) return false;
    Object.assign(c.scene, REST, s);
    if (s.focus == null) c.scene.focus = Math.hypot(...s.eye.map((x, i) => x - s.at[i]));
    c.draw(M.time);
    return true;
  }
  /* A slower machine gets a smaller picture rather than a slower one. But if three smaller ones in a row are no faster, the machine is
     not what holds it back: the browser is saving battery and draws 30 a second whatever the size. Then the full size is tried once
     more, and stays unless it costs time. */
  const pc = { slow: 0, avg: 0, was: Infinity, good: 1, vain: 0, n: 0, done: false };
  function pace() {
    if (pc.done) return;
    pc.n++; pc.slow += ((M.gap > .024) - pc.slow) * .05; pc.avg += (M.gap - pc.avg) * .12;
    if (pc.vain > 2) { if (pc.avg > pc.was * 1.2) { W.res = pc.good; pc.done = true; } else if (pc.n > 24) pc.done = true; return; }
    if (pc.n > 90 && pc.slow < .2) { pc.good = W.res; pc.was = Infinity; pc.vain = pc.n = 0; }      // fast enough at this size
    if (pc.slow < .6) return;
    if (pc.avg < pc.was * .9) { pc.good = W.res; pc.vain = 0; } else pc.vain++;
    pc.was = pc.avg; pc.slow = pc.n = 0;
    W.res = pc.vain > 2 ? 1 : W.res > .55 ? W.res * .84 : W.res;
  }

  /* the opening: the name on the chip, then down between the letters and through the wiring */
  const NAME = [[-2.78, -1, .565], [2.78, -1, .565], [-2.78, 1, .565], [2.78, 1, .565]];
  let heroPath = null, heroShape = "";
  function heroTrack() {
    const a = W.w / W.h, wide = a > 1.15, at = [0, wide ? .1 : 0, .2];
    const shot = { at, yaw: 0, pitch: wide ? 28 : 44, fov: wide ? 36 : 40 };
    /* the letters stand in the part of the screen that the words leave free */
    const words = $(".hero-grid > :first-child"), floor = words.offsetTop + words.offsetHeight, H = W.h, low = Math.min(.7, (H - floor - 30) / H);
    const d = reach(shot, NAME, wide ? .9 : .93, low), eye = eyeFrom(at, shot.yaw, shot.pitch, d), m = window.Chip.matrix({ ...REST, ...shot, shift: [0, 0], eye }, a);
    const ys = NAME.map(([x, y, z]) => (m[1] * x + m[5] * y + m[9] * z + m[13]) / (m[3] * x + m[7] * y + m[11] * z + m[15])), sink = Math.max(Math.min(wide ? -.32 : -.3, 1 - 2 * (floor + 18) / H - Math.max(...ys)), 24 / H - 1 - Math.min(...ys));
    $(".hero").style.setProperty("--floor", floor + "px");
    return track([
      { p: 0, eye, at, fov: shot.fov, shift: [0, sink], gap: 0, blur: .3, fog: d * 1.75, dim: 0, light: wide ? [-.35, .78, .6] : [-.2, .8, .55], sweep: wide ? .3 : -.1, glow: 1, pulse: 1 },
      { p: .15, eye: [-1.0, -3.2, 1.5], at: [.1, -.05, .4], fov: 40, shift: [0, -.14], fog: 8, light: [-.2, .8, .55], sweep: -.1 },
      { p: .3, eye: [-1.5, -1.95, .92], at: [.55, -.3, .5], fov: 46, shift: [0, 0], blur: .7, light: [.2, .8, .5], sweep: -.5 },
      { p: .42, eye: [-.72, -2.2, 1.0], at: [.2, .1, .5], fov: 54, gap: .06, blur: .45, fog: 8 },
      { p: .56, eye: [-.1, -2.75, 1.16], at: [.05, 0, .92], fov: 64, gap: .3, blur: .16, light: [-.3, .62, .72], sweep: .2, fog: 7 },
      { p: .84, eye: [.16, -.35, .87], at: [.1, 2.6, .84], fov: 70, gap: .3, dim: 0, fog: 6, light: [.1, .7, .7], sweep: -.2 },
      { p: 1, eye: [.12, .95, .5], at: [.1, 3.2, .02], fov: 70, gap: .3, dim: 1 }
    ]);
  }
  M.on("hero", (s, dt) => {
    s.el.classList.toggle("dived", s.sp > .13);
    if (!W.chip || !s.near) return false;
    const key = W.w + "x" + W.h;
    if (seat(s.pin)) heroPath = null;
    if (!heroPath || heroShape !== key) { heroPath = heroTrack(); heroShape = W.w + "x" + W.h; }
    const o = heroPath(s.sp), age = M.time - W.born, still = 1 - s.sp;
    const mx = (M.px - .5) * still, my = (M.py - .5) * still, drift = Math.sin(M.time * .22) * .5;
    o.eye[0] += mx * .9 + drift * .06; o.eye[2] += -my * .5;
    o.light = [o.light[0] + mx * 1.5 + drift * .22, o.light[1] - my * .5, o.light[2]];
    o.sweep += mx * 1.6 + drift * .5;
    o.grow = clamp(age / 1.7); o.name = clamp((age - .7) / 1.5);
    if (s.seen) pace();
    return show(o, s.seen);
  });

  /* RV32I: as drawn, tilted, taken apart, turned to metal, put back */
  const PARTS = [4, 3, 2, 1, 0, 5], names = $$(".rv-names li"), stage = $(".rv-stage");
  let rvPath = null, rvShape = "";
  function rvTrack() {
    const wide = desk.matches, at = [0, 0, 0], q = 3.9;
    /* on a wide screen the chip has the space between the end of the text and the edge, less the labels while it is apart */
    const words = $(".rv-in .txt"), end = wide ? words.getBoundingClientRect().left + Math.min(words.offsetWidth, 440) : 0, tags = 150, mid = (a, b) => (a + b) / W.w - 1;
    const die = [[-q, -q, 0], [q, -q, 0], [-q, q, 0], [q, q, 0]], sh = wide ? [mid(end + 30, W.w), -.03] : [0, 0], room = wide ? .9 * (W.w - end - 30) / W.w : .9, sh1 = wide ? [mid(end, W.w - tags), 0] : sh;
    const d0 = reach({ at, yaw: 0, pitch: 89.9, fov: 30 }, die, room, wide ? .84 : .94);
    const d1 = reach({ at: [0, 0, 1.2], yaw: -40, pitch: 30, fov: 30 }, [...die, [-2.7, -2.7, 2.9], [2.7, 2.7, 2.9], [2.7, -2.7, 2.9], [-2.7, 2.7, 2.9]], wide ? (W.w - tags - end) / W.w : .9, wide ? .84 : .88);
    const base = { fov: 30, shift: sh, blur: 0, fog: 90, light: [-.4, .5, .76], sweep: -.3, name: 0, glow: .7, pulse: 1, dim: 0, alone: 1 };
    return track([
      { ...base, p: 0, at, yaw: 0, pitch: 89.9, d: d0, gap: 0, drawn: 1 },
      { p: .1 },
      { p: .27, at: [0, 0, .3], yaw: -26, pitch: 46, d: mix(d0, d1, .6), gap: .1, shift: wide ? [mix(sh[0], sh1[0], .6), 0] : sh },
      { p: .42, at: [0, 0, 1.2], yaw: -40, pitch: 30, d: d1, gap: .6, drawn: .86, shift: sh1 },
      { p: .56, yaw: -28, drawn: .9 },
      { p: .8, at: [0, 0, 1.25], yaw: 24, pitch: 24, gap: .64, drawn: .86, sweep: .5 },
      { p: .92, at: [0, 0, .3], yaw: 8, pitch: 48, gap: .08, d: d0 * .85, drawn: 0, sweep: .1, shift: sh },
      { p: 1, at: [0, 0, 0], yaw: 0, pitch: 60, gap: 0, d: d0 * .56, shift: wide ? [sh[0] + .05, 0] : sh }
    ]);
  }
  M.on("layers", (s, dt) => {
    if (!W.chip || !s.near) return false;
    const host = desk.matches ? s.pin : $(".shot", s.el);
    if (seat(host)) { host.append(names[0].parentNode); rvPath = null; }
    const key = W.w + "x" + W.h;
    if (!rvPath || rvShape !== key) { rvPath = rvTrack(); rvShape = key; }
    const o = rvPath(s.sp), free = span(s.sp, .2, .4) * (1 - span(s.sp, .84, .95));
    o.yaw += (M.px - .5) * 16 * free; o.pitch += (M.py - .5) * 8 * free;
    o.eye = eyeFrom(o.at, o.yaw, o.pitch, o.d);
    const pick = Math.floor(span(s.sp, .46, .82) * 6.999) - 1;
    o.hot = pick >= 0 && pick < 6 && s.sp < .82 ? PARTS[pick] : -1;
    if (!s.seen) return false;
    pace();
    const done = show(o, true), c = W.chip;
    names.forEach((n, i) => {
      if (host !== s.pin) { n.style.transform = ""; n.style.opacity = o.hot === PARTS[i] ? 1 : 0; return; }
      const part = PARTS[i], e = part === 5 ? 3.7 : 2.62, z = c.height(part);
      let best = null;
      for (const [x, y] of [[e, -e], [e, e], [-e, -e], [-e, e]]) { const q = c.project(x, y, z); if (!best || (part === 5 ? q[1] > best[1] : q[0] > best[0])) best = q; }
      n.style.transform = `translate(${best[0].toFixed(1)}px, ${(best[1] - 8).toFixed(1)}px)`;
      n.style.opacity = (span(o.gap, .3 + i * .03, .5 + i * .02) * (o.hot < 0 || o.hot === part ? 1 : .4)).toFixed(2);
    });
    return done;
  });

  if (window.Chip && !M.still) {
    window.Chip.start(canvas, ["GOVINDU", "VIGNESH"]).then((c) => {
      if (!c) { root.classList.add("nogl"); return; }
      W.chip = c; W.born = performance.now() / 1000;
      c.theme(0, [7 / 255, 8 / 255, 12 / 255]);
      root.classList.add("gl"); shape();
      M.scenes.forEach((s) => { s.p1 = NaN; }); dispatchEvent(new Event("resize"));
    });
  } else root.classList.add("nogl");

  /* ---------------------------------------------------------------- floorplan */

  const place = $(".place"), die = $(".fp-die");
  if (place && !M.still) {
    const fit = () => {
      const pin = $(".pin", place), h = die.offsetHeight, room = innerHeight - 34 - 62 - 20;
      place.style.setProperty("--fit", Math.min(1, room / h).toFixed(4)); place.style.setProperty("--dieh", h + "px");
      void pin;
    };
    fit(); addEventListener("resize", fit); fontsIn.then(fit);
    /* a number is written only where it changed, so a block costs nothing before and after its own fall */
    const put = (n, k, v) => { v = v.toFixed(3); if (n[k] !== v) { n[k] = v; n.style.setProperty(k, v); } };
    const blocks = $$(".fp li", place).map((n) => [n, +getComputedStyle(n).getPropertyValue("--a")]), wires = $$(".fp-w", place).map((n) => [n, +getComputedStyle(n).getPropertyValue("--i")]), turn = [die, $(".fp-rows", place), ...$$(".fp ul", place)];
    M.on("place", (s) => {
      const p = s.sp, flat = smooth(span(p, .56, .86)), live = s.seen && (flat > .5 || !wide());
      if (live !== place.live) { place.live = live; place.classList.toggle("live", live); }
      if (!s.near) return;
      turn.forEach((n) => put(n, "--off", 1 - flat));
      blocks.forEach(([n, a]) => {
        const f = 1 - span(p, a, a + .13), pe = f > .02 && M.vw > 960 && wide() ? "none" : "";
        put(n, "--fall", f);
        if (n.style.pointerEvents !== pe) n.style.pointerEvents = pe;      // one still in the air must not catch a click meant for the one below it
      });
      wires.forEach(([n, i]) => put(n, "--run", span(p, .44 + i * .003, .58 + i * .003)));
      if (M.touched) { put(die, "--tx", M.px - .5); put(die, "--ty", .5 - M.py); }
    });
    const io = new IntersectionObserver((es) => es.forEach((e) => { if (e.isIntersecting) { e.target.classList.add("in"); io.unobserve(e.target); } }), { rootMargin: "0px 0px -8% 0px" });
    $$(".fp li").forEach((li) => io.observe(li));
  }

  /* ---------------------------------------------------------------- 2-D canvases */

  const MONO = '"Martian Mono", Consolas, monospace', SANS = '"Hubot Sans", Arial, sans-serif';
  const data = (id) => JSON.parse(document.getElementById(id).textContent);
  const lerp = (a, b, t) => a + (b - a) * t;
  /* a canvas at screen resolution; its size is read only when it changes */
  const boards = [];
  function board(c) {
    const b = { c, g: c.getContext("2d"), w: 0, h: 0, k: 1, dirty: true };
    boards.push(b);
    const size = () => { const w = c.clientWidth, h = c.clientHeight; if (!w) return; b.k = Math.min(devicePixelRatio || 1, 2); b.w = w; b.h = h; c.width = Math.round(w * b.k); c.height = Math.round(h * b.k); b.dirty = true; if (b.redraw) b.redraw(); M.scenes.forEach((s) => { s.p1 = NaN; }); M.wake(200); };
    new ResizeObserver(size).observe(c); size();
    return b;
  }
  /* wrap each letter so it can move on its own, keeping the words readable to a screen reader */
  function letters(el) {
    const text = el.textContent, out = [];
    el.setAttribute("aria-label", text); el.textContent = "";
    text.split(/(\s+)/).forEach((word) => {
      if (!word.trim()) { el.append(word); return; }
      const w = document.createElement("span"); w.className = "nb"; w.setAttribute("aria-hidden", "true");
      for (const ch of word) { const i = document.createElement("span"); i.textContent = ch; w.append(i); out.push(i); }
      el.append(w);
    });
    return out;
  }
  /* draw only when something changed */
  fontsIn.then(() => { boards.forEach((b) => { b.dirty = true; }); M.scenes.forEach((s) => { s.p1 = NaN; }); M.wake(); });
  const fresh = (s, b, key) => { if (!b.w || (!b.dirty && b.key === key)) return false; b.key = key; b.dirty = false; return true; };

  /* ---------------------------------------------------------------- FIFO: eight slots, two pointers, two clocks */

  const fifoEl = $(".fifo-stage");
  if (fifoEl && !M.still) {
    const at = (w, t) => { let v = w[0][1]; for (const [a, b] of w) { if (a <= t + 1e-6) v = b; else break; } return v; };
    const SIMS = [["fifo_normal", "Normal flow", 0, .4], ["fifo_overfill", "Overfill", .4, .68], ["fifo_overread", "Over-read", .68, 1]].map(([id, name, a, b]) => {
      const d = data(id), row = Object.fromEntries(d.rows.map((r) => [r.n, r.w]));
      return { name, a, b, t0: d.t0, t1: d.t1, row, wr: row.writePtr.slice(1).map(([t]) => ({ t, v: at(row.dataIn, t - .5) })), rd: row.readPtr.slice(1).map(([t]) => t) };
    });
    const b = board($("canvas", fifoEl));
    /* one half is the negative of the other: yellow data reads blue on the write side */
    const PAPER = "#f1f2f4", DARK = "#07080c", rgb = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)), seen = {};
    const ink = (c, left) => seen[c + left] || (seen[c + left] = `rgb(${rgb(c).map((v, i) => Math.abs(rgb(left ? PAPER : DARK)[i] - v)).join(",")})`);
    /* so is the title. A letter on the line between them gets both inks */
    const tick = letters($("h3 a", fifoEl)); tick.forEach((i) => i.classList.add("tk"));
    let halves = [], last = "";
    const split = () => { const m = root.clientWidth / 2; halves = tick.map((i) => { const r = i.getBoundingClientRect(), x = m - r.left; i.dataset.half = x <= 0 ? "r" : x >= r.width ? "l" : "x"; i.style.setProperty("--x", x.toFixed(1) + "px"); return x > r.width / 2; }); };
    split(); addEventListener("resize", split); fontsIn.then(split);

    const E = 50 * rad, SE = Math.sin(E), CE = Math.cos(E);
    function ring(g, cx, cy, R, sim, t, live) {
      const slots = Array.from({ length: 8 }, () => ({ h: 0, v: "" }));
      sim.wr.forEach(({ t: tw, v }, k) => {
        const up = smooth(span(t, tw, tw + 5)), tr = sim.rd[k], down = tr == null ? 0 : smooth(span(t, tr, tr + 8)), s = slots[k % 8];
        if (up > 0 && down < 1) { s.h = (up - down) * live; s.v = v; }
      });
      const P = (r, a, z) => [cx + Math.cos(a) * r, cy + Math.sin(a) * r * SE - z * CE];
      const poly = (pts, fill, line) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); g.fillStyle = fill; g.fill(); g.strokeStyle = line; g.stroke(); };
      const r0 = R * .54, r1 = R, step = Math.PI / 4, half = step / 2 - .035, n = 9;
      g.lineJoin = "round"; g.lineWidth = Math.max(1.2, R / 190);
      const order = [...slots.keys()].map((i) => ({ i, a: -Math.PI / 2 + (i + .5) * step })).sort((p, q) => Math.sin(p.a) - Math.sin(q.a));
      for (const { i, a } of order) {
        const s = slots[i], H = R * (.055 + .36 * s.h), on = s.h > .02, left = Math.cos(a) < 0, arc = [...Array(n + 1).keys()].map((k) => a - half + (2 * half * k) / n), back = arc.slice().reverse();
        const top = ink(on ? "#ffd02e" : "#161a24", left), side = ink(on ? "#9c7500" : "#0b0d13", left), dark = ink(on ? "#6b5000" : "#07090e", left), line = ink(on ? "#0e1118" : "#7d8799", left);
        /* the curved wall that faces the reader (outside in front, inside at the back), then the flat end, then the top */
        const front = Math.sin(a) > 0, r = front ? r1 : r0, wall = front ? side : dark; poly([...arc.map((q) => P(r, q, 0)), ...back.map((q) => P(r, q, H))], wall, wall);
        [[arc[0], -1], [arc[n], 1]].forEach(([q, dir]) => { if (Math.cos(q) * dir > 0) poly([P(r0, q, 0), P(r1, q, 0), P(r1, q, H), P(r0, q, H)], dark, line); });
        poly([...arc.map((q) => P(r1, q, H)), ...back.map((q) => P(r0, q, H))], top, line);
        const c = P((r0 + r1) / 2, a, H);
        g.save(); g.translate(c[0], c[1]); g.scale(1, SE); g.textAlign = "center"; g.textBaseline = "middle";
        g.font = on ? `700 ${R * .2}px ${MONO}` : `500 ${R * .075}px ${MONO}`; g.fillStyle = ink(on ? "#0e1118" : "#7d8799", left);
        g.globalAlpha = on ? clamp(s.h * 2) : 1; g.fillText(on ? s.v : i, 0, R * .012); g.restore();
      }
      const turn = (list, len) => list.reduce((q, x) => q + smooth(span(t, x, x + len)), 0) * live;
      const w = -Math.PI / 2 + (turn(sim.wr.map((x) => x.t), 6) + .5) * step, r = -Math.PI / 2 + (turn(sim.rd, 10) + .5) * step;
      /* at the back a raised block would stand in front of the arrow, so the arrow rises with it */
      const f = (w + Math.PI / 2) / step - .5, f0 = Math.floor(f), lift = Math.max(0, -Math.sin(w)) * R * .36 * lerp(slots[((f0 % 8) + 8) % 8].h, slots[(((f0 + 1) % 8) + 8) % 8].h, f - f0);
      const arrow = (ang, from, to, word, out, z = 0) => {
        const p = P(from, ang, z), q = P(to, ang, z), dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy) || 1, ux = dx / l, uy = dy / l, hd = R * .06;
        g.lineWidth = Math.max(2, R / 80);
        g.beginPath(); g.moveTo(...p); g.lineTo(q[0] - ux * hd, q[1] - uy * hd); g.stroke();
        g.beginPath(); g.moveTo(...q); g.lineTo(q[0] - ux * hd * 1.5 - uy * hd * .8, q[1] - uy * hd * 1.5 + ux * hd * .8); g.lineTo(q[0] - ux * hd * 1.5 + uy * hd * .8, q[1] - uy * hd * 1.5 - ux * hd * .8); g.fill();
        const fs = Math.max(wide() ? 12 : 11, R * .062), c = P(out ? from + R * .07 : from - R * .08, ang, z), q0 = Math.cos(ang) * (out ? 1 : -1);
        g.font = `600 ${fs}px ${MONO}`; g.textAlign = q0 > .25 ? "left" : q0 < -.25 ? "right" : "center"; g.textBaseline = "middle";
        if (out && Math.sin(ang) > .5) { const e = P(from, ang, 0), d = Math.cos(ang) < 0 ? -1 : 1; g.textAlign = d < 0 ? "right" : "left"; g.fillText(word, e[0] + d * R * .05, e[1]); return; }   // below the ring the clocks need the room
        if (z > R * .1) { const d = Math.cos(ang) < 0 ? -1 : 1; g.textAlign = d < 0 ? "right" : "left"; g.fillText(word, p[0] + d * R * .05, p[1] + fs * .3); return; }
        g.fillText(word, c[0], c[1] + (Math.abs(q0) > .25 ? 0 : Math.sin(ang) * (out ? 1 : -1) * fs * .6));
      };
      /* the pointers go all the way round, so they are drawn once for each side of the line */
      for (const left of [true, false]) {
        g.save(); g.beginPath(); g.rect(left ? 0 : cx, 0, cx, b.h); g.clip(); g.strokeStyle = g.fillStyle = ink("#ffffff", left);
        arrow(w, R * ((wide() ? 1.24 : 1.19) - lift / R * .2), R * (1.06 - lift / R * .06), "write", true, lift); arrow(r, R * .26, R * .5, "read", false); g.restore();
      }
    }

    M.on("fifo", (s) => {
      if (!s.near) return;
      const sim = SIMS.find((x) => s.sp <= x.b) || SIMS[2], q = span(s.sp, sim.a, sim.b), t = lerp(sim.t0, sim.t1, span(q, .02, .92)), live = 1 - smooth(span(q, .94, 1)) * (sim === SIMS[2] ? 0 : 1);
      const lw = Math.floor(t / 5) % 2, lr = Math.floor(t / 10) % 2, key = lw + "" + lr;
      if (key !== last) { last = key; tick.forEach((i, n) => i.classList.toggle("up", !!(halves[n] ? lw : lr))); }
      if (!fresh(s, b, s.sp.toFixed(5))) return;
      const { g, w, h, k } = b, W2 = w / 2, big = wide(), PALE = ink("#ffffff", false), DEEP = ink("#ffffff", true), HOT = ink("#ffd02e", false);
      g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = PAPER; g.fillRect(0, 0, W2, h); g.fillStyle = DARK; g.fillRect(W2, 0, W2, h);
      const R = big ? Math.min(w * .168, h * .306) : Math.min(w * .315, h * .3), cy = big ? h * .62 : h * .47;
      /* both clocks run outwards from the line between the domains, one at twice the rate of the other */
      const ns = big ? 7 : 4.4, y1 = h - (big ? 26 : 18), y0 = y1 - (big ? 38 : 26);
      g.lineWidth = big ? 3 : 2.4; g.lineJoin = "miter";
      [[-1, 5], [1, 10]].forEach(([dir, half]) => {
        g.strokeStyle = dir < 0 ? DEEP : PALE; g.beginPath(); let x = 0, e = Math.floor(t / half);
        g.moveTo(W2, e % 2 ? y0 : y1);
        for (;;) { x = (t - e * half) * ns; const X = W2 + dir * Math.min(x, W2 + 9); g.lineTo(X, e % 2 ? y0 : y1); if (x > W2 + 8) break; g.lineTo(X, e % 2 ? y1 : y0); e--; }
        g.stroke();
      });
      ring(g, W2, cy, R, sim, t, live);
      /* what the recording says at this instant */
      const v = (n) => at(sim.row[n], t), full = +v("fifoFullOut"), empty = +v("fifoEmptyOut");
      if (big) {
        const x = W2 + R * 1.56, X = w - Math.max(18, (w - Math.min(1640, w - 2 * Math.min(56, w * .042))) / 2), gap = Math.min(34, h * .047);
        let y = Math.max(h * .37, h * .5 - gap * 2.6);
        g.textBaseline = "alphabetic"; g.textAlign = "left"; g.fillStyle = PALE;
        if ("fontStretch" in g) g.fontStretch = "expanded";
        g.font = `760 ${Math.min(34, w * .022)}px ${SANS}`; g.fillText(sim.name, x, y);
        if ("fontStretch" in g) g.fontStretch = "normal";
        g.font = `500 ${w < 1180 ? 11.5 : 13}px ${MONO}`; y += gap * .88; g.fillText(t.toFixed(0) + " ns", x, y); y += gap * .6;
        [["fifoFullOut", full, 1], ["fifoEmptyOut", empty, 1], ["writePtr", v("writePtr")], ["syncedWritePtr", v("syncedWritePtr")], ["readPtr", v("readPtr")], ["syncedReadPtr", v("syncedReadPtr")]].forEach(([n, val, flag]) => {
          g.globalAlpha = .3; g.fillStyle = PALE; g.fillRect(x, y, X - x, 1); g.globalAlpha = 1; y += gap * .7;
          g.textAlign = "left"; g.fillText(n, x, y); g.textAlign = "right";
          if (flag) { g.fillText(val, X - 26, y); g.strokeStyle = PALE; g.lineWidth = 1.5; if (val) { g.fillStyle = HOT; g.fillRect(X - 14, y - 12, 14, 14); } else g.strokeRect(X - 13, y - 11, 12, 12); } else g.fillText(val, X, y);
          y += gap * .3;
        });
      } else {
        g.textBaseline = "alphabetic"; g.font = `600 11px ${MONO}`;
        g.fillStyle = DEEP; g.textAlign = "left"; g.fillText(sim.name, 18, 78); g.fillStyle = PALE; g.textAlign = "right"; g.fillText(t.toFixed(0) + " ns", w - 18, 78);
        [["fifoFullOut", full, 18, "left"], ["fifoEmptyOut", empty, w - 18, "right"]].forEach(([n, val, x, al]) => {
          const y = y0 - 16, left = al === "left", X = left ? x : x - 11; g.textAlign = al; g.fillStyle = g.strokeStyle = left ? DEEP : PALE; g.fillText(n, left ? x + 18 : x - 18, y);
          g.lineWidth = 1.5; if (val) { g.fillStyle = ink("#ffd02e", left); g.fillRect(X, y - 10, 11, 11); } else g.strokeRect(X + .5, y - 9.5, 10, 10);
        });
      }
    });
  }

  /* ---------------------------------------------------------------- 11T SRAM: out from one cell to the array, then a search each way */

  const sramEl = $(".sram");
  if (sramEl && !M.still) {
    const MEM = ["00001111", "00000000", "10001111", "11101111", "00000000", "11101010", "11111011", "00000001"], KEY = [1, 0, 1, 1, 0, 1, 1, 0], ROW = [...MEM[3]].map(Number);
    const b = board($("canvas", sramEl)), pic = $(".shot img", sramEl), sizes = [], words = M.box($(".txt", sramEl));
    pic.loading = "eager";
    const ready = () => { let c = pic, w = pic.naturalWidth, h = pic.naturalHeight; sizes.push(c); while (w > 90) { w = Math.round(w / 2); h = Math.round(h / 2); const n = document.createElement("canvas"); n.width = w; n.height = h; const q = n.getContext("2d"); q.imageSmoothingQuality = "high"; q.drawImage(c, 0, 0, w, h); sizes.push(n); c = n; } b.dirty = true; M.wake(300); };
    if (pic.complete && pic.naturalWidth) ready(); else pic.addEventListener("load", ready);
    M.on("sram", (s) => {
      if (!s.near || !sizes.length || !fresh(s, b, s.sp.toFixed(5))) return;
      const { g, w, h, k } = b, big = wide(), p = s.sp, A = 1.222, edge = words.left + Math.min(words.w, 432);                    // a cell is a little wider than tall
      g.setTransform(k, 0, 0, k, 0, 0); g.fillStyle = "#000"; g.fillRect(0, 0, w, h);
      const zone = big ? [Math.max(w * .41, edge + 46), w - 24] : [0, w], zw = zone[1] - zone[0], cx = (zone[0] + zone[1]) / 2, cy = big ? h * .53 : h * .55;
      const z = smooth(span(p, .06, .46)), s0 = Math.min(zw / A * .98, h * .9), s1 = Math.min((zw - (big ? 90 : 56)) / (8 * A), (h - (big ? 190 : 116)) / 8);
      const S = Math.exp(lerp(Math.log(s0), Math.log(s1), z)), f = (S / s1 - 1) / (s0 / s1 - 1);   // the view slides at the pace of the zoom
      const ox = cx - lerp(4, 4.5, f) * S * A, oy = cy - lerp(4, 3.5, f) * S;
      const X = (c) => ox + c * S * A, Y = (r) => oy + r * S;
      const img = sizes.find((_, i) => !sizes[i + 1] || (sizes[i + 1].width || 0) < S * A * k) || sizes[0];
      const bits = smooth(span(p, .44, .54)), col = span(p, .56, .74), row = span(p, .78, .95), mode = p < .765 ? 0 : 1;
      const run = mode ? row : col, asked = smooth(span(run, 0, .3)), told = smooth(span(run, .35, .7)), key = mode ? ROW : KEY;
      const lineOk = [...Array(8).keys()].map((n) => key.every((v, i) => +(mode ? MEM[n][i] : MEM[i][n]) === v));
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
        const x = X(c), y = Y(r); if (x > w || y > h || x + S * A < 0 || y + S < 0) continue;
        g.globalAlpha = 1 - .7 * bits; g.drawImage(img, x, y, S * A, S); if (S < 260) { g.globalCompositeOperation = "lighter"; g.drawImage(img, x, y, S * A, S); if (S < 130) g.drawImage(img, x, y, S * A, S); g.globalCompositeOperation = "source-over"; } g.globalAlpha = 1;
        if (!bits) continue;
        const v = MEM[r][c], i = mode ? c : r, n = mode ? r : c, miss = +v !== key[i], ok = lineOk[n], pad = S * .07;
        if (miss) { g.globalAlpha = asked * bits; g.fillStyle = "#ffd02e"; g.fillRect(x + pad, y + pad, S * A - 2 * pad, S - 2 * pad); }
        else if (ok) { g.globalAlpha = told * bits; g.fillStyle = "#1c3fe6"; g.fillRect(x + pad, y + pad, S * A - 2 * pad, S - 2 * pad); }
        g.globalAlpha = bits; g.fillStyle = miss && asked > .5 ? "#0e1118" : "#fff"; g.font = `600 ${S * .4}px ${MONO}`; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(v, x + S * A / 2, y + S * .53); g.globalAlpha = 1;
      }
      /* the key waits outside, enters every line at once, and the lines without a mismatch stay charged */
      if (bits > 0) {
        const kx = mode ? null : X(0) - 14, ky = mode ? Y(0) - 14 : null, fs = Math.max(11, S * .3);
        g.font = `600 ${fs}px ${MONO}`; g.textBaseline = "middle"; g.globalAlpha = bits * asked; g.fillStyle = "#fff";
        key.forEach((v, i) => { g.textAlign = mode ? "center" : "right"; g.fillText(v, mode ? X(i) + S * A / 2 : kx, mode ? ky : Y(i) + S / 2); });
        lineOk.forEach((ok, n) => {
          const fall = ok ? 0 : told; g.lineWidth = 2.5; g.strokeStyle = ok ? "#7f97ff" : "#ffd02e"; g.globalAlpha = asked * (ok ? 1 : 1 - .72 * told);
          g.beginPath();
          if (mode) { const y = Y(n) + S / 2, a = X(8) + 8, e = a + (big ? 44 : 26); g.moveTo(a, y - S * .2); g.lineTo(lerp(a, e, .4), y - S * .2); g.lineTo(lerp(a, e, .6), y - S * .2 + fall * S * .4); g.lineTo(e, y - S * .2 + fall * S * .4); }
          else { const x = X(n) + S * A * .16, e = x + S * A * .68, y = Y(8) + 12; g.moveTo(x, y); g.lineTo(lerp(x, e, .35), y); g.lineTo(lerp(x, e, .55), y + fall * (big ? 22 : 14)); g.lineTo(e, y + fall * (big ? 22 : 14)); }
          g.stroke();
        });
        g.globalAlpha = 1;
      }
      if (big) { const q = g.createLinearGradient(w * .3, 0, w * .47, 0); q.addColorStop(0, "#000"); q.addColorStop(1, "rgba(0,0,0,0)"); g.fillStyle = q; g.fillRect(0, 0, w * .47, h); }
    });
  }

  /* ---------------------------------------------------------------- droop: the recorded supply pulls the letters down with it */

  const droopEl = $(".droop");
  if (droopEl && !M.still) {
    const d = data("droop15"), find = (q) => d.rows.find((r) => q.test(r.n)), vdd = find(/VDD/).w, code = find(/stages/).w;
    const flags = d.rows.filter((r) => /%/.test(r.n)).map((r) => r.w), V = (t) => { const i = clamp((t - vdd[0][0]) / .1, 0, vdd.length - 1), n = Math.floor(i); return lerp(vdd[n][1], (vdd[n + 1] || vdd[n])[1], i - n); };
    const at = (w, t) => { let v = w[0][1]; for (const [a, q] of w) { if (a <= t) v = q; else break; } return v; };
    const b = board($("canvas", droopEl)), pin = $(".pin", droopEl), base = M.box(pin), above = M.box($(".who", droopEl)), lt = letters($("h3 a", droopEl)); lt.forEach((i) => i.classList.add("lt"));
    let mid = [];
    const measure = () => { mid = lt.map((i) => { const r = i.getBoundingClientRect(); return (r.left + r.width / 2) / M.vw; }); };
    const plain = () => { lt.forEach((i) => { i.q = -1; i.style.fontVariationSettings = ""; i.style.transform = ""; }); measure(); b.dirty = true; };
    plain(); addEventListener("resize", plain); fontsIn.then(plain);
    M.on("droop", (s) => {
      if (!s.near) return;
      const big = wide(), p = big ? s.sp : span(s.se, .12, .8), SPAN = 30, now = lerp(-26, 34, p);               // time at the left edge of the screen
      const cut = now + SPAN * .5, sag = (1 - V(cut)) / .15;
      if (!fresh(s, b, p.toFixed(5))) return;
      pin.style.setProperty("--sag", sag.toFixed(3));
      lt.forEach((i, n) => {
        const f = clamp((1 - V(now + mid[n] * SPAN)) / .15), q = Math.round(f * 24) / 24;                          // in steps: the browser meets the same few weights again
        if (i.q !== q) { i.q = q; i.style.fontVariationSettings = `"wght" ${Math.round(860 - 620 * q)}, "wdth" ${Math.round(125 - 34 * q)}`; }
        i.style.transform = f ? `translateY(${(f * .26).toFixed(3)}em)` : "";
      });
      const { g, w, h, k } = b; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
      const y0 = big ? h * .4 : above.top + above.h - base.top + 62, H = big ? h * .16 : 84, gut = big ? Math.max(18, (w - Math.min(1240, w - 2 * Math.min(56, w * .042))) / 2) : 18, ink = "#0e1118";
      const Y = (v) => y0 + (1 - v) / .15 * H;
      g.lineWidth = 1; g.strokeStyle = "rgba(14,17,24,.42)"; g.setLineDash([4, 5]);
      [.95, .9, .85].forEach((v) => { g.beginPath(); g.moveTo(0, Y(v)); g.lineTo(w, Y(v)); g.stroke(); });
      g.setLineDash([]); g.lineWidth = big ? 7 : 5; g.strokeStyle = ink; g.lineJoin = "round"; g.beginPath();
      for (let x = -4; x <= w + 4; x += 3) { const y = Y(V(now + x / w * SPAN)); if (x < 0) g.moveTo(x, y); else g.lineTo(x, y); }
      g.stroke();
      /* one reading at the middle of the screen: the voltage, the stages the edge passed, the flags */
      const mx = w / 2, my = Y(V(cut)), c = at(code, cut);
      g.fillStyle = ink; g.fillRect(mx - 8, my - 8, 16, 16); g.fillStyle = "#ffd02e"; g.fillRect(mx - 4, my - 4, 8, 8);
      g.fillStyle = ink; g.font = `600 ${big ? 15 : 12}px ${MONO}`; g.textAlign = "center"; g.textBaseline = "alphabetic"; g.fillText(V(cut).toFixed(3) + " V", mx, my - 20);
      const by = Y(.85) + (big ? 30 : 24), bh = big ? 30 : 20, n = 32, bw = (w - 2 * gut - (big ? 250 : 0)) / n;
      for (let i = 0; i < n; i++) { g.globalAlpha = i < c ? 1 : .2; g.fillRect(gut + i * bw, by, bw - (big ? 6 : 3), bh); } g.globalAlpha = 1;
      g.textAlign = "left"; g.textBaseline = "middle"; g.font = `600 ${big ? 13 : 11}px ${MONO}`;
      const fx = big ? w - gut - 236 : gut, fy = big ? by + bh / 2 : by + bh + 24;
      ["5 %", "10 %", "15 %"].forEach((n, i) => { const x = fx + i * (big ? 84 : 74), on = at(flags[i], cut), z = big ? 20 : 16; g.lineWidth = 2; g.strokeStyle = ink; g.strokeRect(x, fy - z / 2, z, z); if (+on) g.fillRect(x, fy - z / 2, z, z); g.fillText(n, x + z + 8, fy + 1); });
      if (!big) { g.textAlign = "right"; g.fillText("code " + c, w - gut, fy + 1); }
    });
  }

  /* ---------------------------------------------------------------- sigmoid: the edge of the section, as the hardware computes it */

  const sig = $(".sig");
  if (sig) {
    const ONE = 65536, hw = (x) => { const q = Math.round(x * ONE); if (q <= -2 * ONE) return 0; if (q >= 2 * ONE) return 1; const c = Math.floor(Math.floor(q * q / ONE) * q / ONE); return clamp((ONE / 2 + (q >> 2) - (c >> 6)) / ONE); };
    const line = (f, gain) => { let p = ""; for (let i = 0; i <= 200; i++) { const x = (i / 200 - .5) * 9 * gain; p += (i ? "L" : "M") + i * 5 + " " + (290 - 280 * f(x)).toFixed(1); } return p; };
    const paint = (gain) => { const a = line(hw, gain); $(".sig-f", sig).setAttribute("d", a + "L1000 300L0 300Z"); $(".sig-x", sig).setAttribute("d", line((x) => 1 / (1 + Math.exp(-x)), gain)); };
    paint(1);
    if (!M.still) M.on("pcpi", (s) => { if (s.near) paint(smooth(span(s.se, .06, .42))); });
  }

  /* ---------------------------------------------------------------- the other projects: one small scene in each cell of the row */

  const HOT = "#ffd02e", RED = "#ff5a42", GRN = "#2fc48d", line = (g, pts, close) => { g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); if (close) g.closePath(); };
  const text = (g, s, x, y, size, o = {}) => { g.font = `${o.w || 600} ${size}px ${o.sans ? SANS : MONO}`; if ("fontStretch" in g) g.fontStretch = o.sans ? "expanded" : "normal"; g.textAlign = o.a || "left"; g.textBaseline = o.b || "alphabetic"; g.fillStyle = o.c || "#fff"; g.fillText(s, x, y); };

  const CELLS = [
    /* 6T2R: write, store, cut the power, restore. Values as on the project's page */
    (g, w, h, q) => {
      const set = smooth(span(q, .2, .34)), pw = 1 - smooth(span(q, .42, .5)) + smooth(span(q, .62, .7)), xs = [w * .34, w * .66], top = h * .1, y0 = h * .24, y1 = h * .6, yn = h * .78, a = .2 + .8 * pw;
      const live = (on) => (on ? HOT : "#fff");
      g.lineWidth = 3; g.lineJoin = "round"; g.globalAlpha = a; g.strokeStyle = "#fff";
      line(g, [[xs[0], y0], [xs[0], top], [xs[1], top], [xs[1], y0]]); g.stroke();
      xs.forEach((x, i) => { g.strokeStyle = live(!i); line(g, [[x, y1], [x, yn]]); g.stroke(); });
      g.strokeStyle = "#fff"; g.lineWidth = 2;
      line(g, [[xs[0], yn - 14], [xs[1] - 26, yn + 26]]); g.stroke(); line(g, [[xs[1], yn - 14], [xs[0] + 26, yn + 26]]); g.stroke();
      g.globalAlpha = 1;
      xs.forEach((x, i) => {
        const bw = Math.min(70, w * .13), low = i ? 0 : set;
        g.fillStyle = "#0c0f16"; g.strokeStyle = low > .5 ? HOT : "#8b96a8"; g.lineWidth = 2; g.fillRect(x - bw / 2, y0, bw, y1 - y0); g.strokeRect(x - bw / 2, y0, bw, y1 - y0);
        g.fillStyle = "#cfd6e2"; g.fillRect(x - bw / 2, y0, bw, 9); g.fillRect(x - bw / 2, y1 - 9, bw, 9);
        /* the filament is what remembers */
        const n = 9, d = (y1 - y0 - 18) / n; for (let k = 0; k < n; k++) { const on = clamp((low * (n + 1) - (n - k)) + (k > n - 4 ? 1 : 0)); g.globalAlpha = on; g.fillStyle = low > .02 && !i ? HOT : "#8b96a8"; const z = d * .9, jx = Math.sin(k * 2.4) * bw * .1; g.fillRect(x + jx - z / 2, y0 + 9 + k * d + (d - z) / 2, z, z); } g.globalAlpha = 1;
        text(g, low > .5 ? "100 Ω" : "13 kΩ", x + (i ? 1 : -1) * (bw / 2 + 14), (y0 + y1) / 2 + 5, 15, { a: i ? "left" : "right" });
        g.globalAlpha = a; g.fillStyle = i ? "#0c0f16" : pw > .5 ? HOT : "#0c0f16"; g.strokeStyle = "#fff"; g.lineWidth = 2; g.fillRect(x - 13, yn - 13, 26, 26); g.strokeRect(x - 13, yn - 13, 26, 26); g.globalAlpha = 1;
        text(g, pw < .05 ? "0 V" : i ? "48.7 mV" : (1.8 * pw).toFixed(1) + " V", x + (i ? 1 : -1) * 26, yn + 5, 15, { a: i ? "left" : "right" });
      });
      text(g, "PL " + (q > .2 && q < .34 ? "0" : (1.8 * pw).toFixed(1)) + " V", w / 2, top - 10, 14, { a: "center" });
    },
    /* voltage reference: the two slopes cancel, so the output does not care about the temperature */
    (g, w, h, q) => {
      const t = lerp(-20, 80, span(q, .16, .84)), x0 = 6, x1 = w - 6, y0 = h * .42, y1 = h * .94, X = (v) => lerp(x0, x1, (v + 20) / 100), mid = (y0 + y1) / 2, x = X(t), amp = (y1 - y0) * .46;
      const big = Math.min(84, w * .118);
      text(g, "754.8 mV", 0, big * .86, big, { sans: 1, w: 800, c: "#fff" });
      text(g, `${t < 0 ? "−" : ""}${Math.abs(t).toFixed(0)} °C`, w - 4, big * .86, big * .42, { sans: 1, w: 700, a: "right", c: RED });
      g.lineWidth = 1; g.strokeStyle = "rgba(255,255,255,.22)"; for (let v = -20; v <= 80; v += 10) { line(g, [[X(v), y0], [X(v), y1]]); g.stroke(); }
      const P = (k) => [[x0, mid + k * amp], [x1, mid - k * amp]];
      g.lineWidth = 2; g.strokeStyle = "#8b96a8"; g.setLineDash([6, 6]); [1, -1].forEach((k) => { line(g, P(k)); g.stroke(); }); g.setLineDash([]);
      const f = (t - 30) / 50; g.strokeStyle = "#fff"; g.lineWidth = 2; line(g, [[x, mid - f * amp], [x, mid + f * amp]]); g.stroke();
      [1, -1].forEach((k) => { g.fillStyle = "#fff"; g.fillRect(x - 5, mid - k * f * amp - 5, 10, 10); });
      g.strokeStyle = RED; g.lineWidth = 7; line(g, [[x0, mid], [x, mid]]); g.stroke(); g.fillStyle = HOT; g.fillRect(x - 10, mid - 10, 20, 20);
    },
    /* FinFET: a few of the fifteen steps, in their order */
    (g, w, h, q) => {
      const k = Math.min(w / 390, h / 344), ox = w * .5, oy = (h - 334 * k) / 2 + 204 * k, I = (x, y, z) => [ox + (x - y) * .82 * k, oy + (x + y) * .4 * k - z * k];
      const box = (x, y, z, dx, dy, dz, c, a = 1) => { if (dz <= .2) return; const s = [c, .74, .5]; g.globalAlpha = a; [[[x, y, z + dz], [x + dx, y, z + dz], [x + dx, y + dy, z + dz], [x, y + dy, z + dz], 1], [[x, y + dy, z], [x + dx, y + dy, z], [x + dx, y + dy, z + dz], [x, y + dy, z + dz], .72], [[x + dx, y, z], [x + dx, y + dy, z], [x + dx, y + dy, z + dz], [x + dx, y, z + dz], .5]].forEach((f) => { line(g, f.slice(0, 4).map((p) => I(...p)), 1); g.fillStyle = shade(s[0], f[4]); g.fill(); g.strokeStyle = "rgba(7,8,12,.8)"; g.lineWidth = 1; g.stroke(); }); g.globalAlpha = 1; };
      const shade = (c, m) => `rgb(${c.map((v) => Math.round(v * m)).join(",")})`, SI = [150, 160, 180], OX = [222, 230, 244], DG = [220, 203, 166], MG = [64, 98, 240], EP = [238, 154, 85];
      const etch = smooth(span(q, .1, .26)), fill = smooth(span(q, .28, .38)) * 80 - smooth(span(q, .4, .48)) * 46, dummy = smooth(span(q, .5, .58)) * (1 - smooth(span(q, .7, .76))), epi = smooth(span(q, .6, .68)), metal = smooth(span(q, .78, .88));
      const fins = [-90, -34, 22, 78], L = 200, deep = 80 * etch;
      box(-124, -L / 2, -40, 248, L, 40, SI);
      const H = 80;                                               // before the etch the wafer is one flat slab up to the fin tops
      if (etch < 1) box(-124, -L / 2, 0, 248, L, H - deep, SI, 1);
      const gate = (c, a, grow) => { if (a > 0) box(-124, -26, Math.max(0, fill), 248, 52, (H - fill + 34) * grow, c, 1); };
      const parts = [[-L / 2, L / 2 - 26], [-26, 52], [26, L / 2 - 26]];
      parts.forEach(([y, dy], n) => {
        fins.forEach((x) => { box(x - 8, y, H - deep, 16, dy, deep, SI); });
        if (fill > 1) { let from = -124; [...fins, 132].forEach((x) => { box(from, y, 0, x - 8 - from, dy, fill, OX); from = x + 8; }); fins.forEach((x) => box(x - 8, y, fill, 16, dy, H - fill, SI)); }
        if (n !== 1 && epi) fins.forEach((x) => box(x - 8 - 9 * epi, y + (n ? 6 : 0), fill, 16 + 18 * epi, dy - 6, (H - fill + 8) * epi, EP));
        if (n === 1) { if (dummy > 0) gate(DG, 1, dummy); if (metal > 0) gate(MG, 1, metal); }
      });
    },
    /* one order, four boards: the bytes are the ones the firmware sends */
    (g, w, h, q) => {
      const nar = w < 480, B = { app: [w * (nar ? .005 : .02), h * .5], tab: [w * .3, h * .5], stm: [w * (nar ? .8 : .72), h * (nar ? .27 : .2)], kit: [w * .56, h * .82], veg: [w * (nar ? .9 : .93), h * .82] };
      const NAME = { tab: "ESP32", stm: "STM32", kit: "ESP32", veg: "Vega Aries V3" }, S = Math.min(64, h * .22);
      const hops = [["app", "tab", "Wi-Fi", "01 02 00 01", .06, .24], ["tab", "stm", "UART", "FF 01 02 00 01 00", .26, .44], ["tab", "kit", "ESP-NOW", "01 02 00 01", .46, .62], ["kit", "veg", "UART", "", .64, .76], ["kit", "tab", "ESP-NOW", "03", .78, .86], ["tab", "stm", "UART", "FF 01 02 00 01 03", .87, .97]];
      const path = (a, b) => { const p = B[a], r = B[b], m = lerp(p[0], r[0], .5); return [p, [m, p[1]], [m, r[1]], r]; };
      const along = (pts, t) => { const L = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1])), T = L.reduce((x, y) => x + y, 0) * t; let c = 0; for (let i = 0; i < L.length; i++) { if (T <= c + L[i] || i === L.length - 1) { const f = L[i] ? (T - c) / L[i] : 0; return [lerp(pts[i][0], pts[i + 1][0], f), lerp(pts[i][1], pts[i + 1][1], f)]; } c += L[i]; } };
      g.lineJoin = "miter";
      hops.slice(0, 4).forEach(([a, b, name]) => { const radio = name !== "UART"; g.setLineDash(radio ? [3, 8] : []); g.strokeStyle = GRN; g.globalAlpha = .75; g.lineWidth = radio ? 3 : 2; line(g, path(a, b)); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; const p = B[a], r = B[b], m = lerp(p[0], r[0], .5); const [lx, ly, al] = b === "veg" ? [m, r[1] + 26, "center"] : b === "tab" ? [(p[0] + S * .5 + r[0] - S / 2) / 2, p[1] + 26, "center"] : b === "kit" ? [m - 10, lerp(p[1] + S / 2, r[1], .55) + 5, "right"] : [m + 10, lerp(p[1], r[1], .5) + 5, "left"]; text(g, name, lx, ly, 13, { c: "#b2bbca", a: al }); });
      Object.keys(NAME).forEach((n) => { const [x, y] = B[n], got = hops.some((o) => o[1] === n && q > o[5]); g.fillStyle = got ? GRN : "#0c0f16"; g.strokeStyle = GRN; g.lineWidth = 2; g.fillRect(x - S / 2, y - S / 2, S, S); g.strokeRect(x - S / 2, y - S / 2, S, S); for (let k = 0; k < 6; k++) { g.fillStyle = GRN; g.fillRect(x - S / 2 + 6 + k * (S - 16) / 5, y - S / 2 - 7, 4, 5); g.fillRect(x - S / 2 + 6 + k * (S - 16) / 5, y + S / 2 + 2, 4, 5); } text(g, NAME[n], n === "veg" ? x + S / 2 : x, y - S / 2 - 16, 13, { a: n === "veg" ? "right" : "center" }); });
      { const [x, y] = B.app, pw = S * .5, ph = S * .92; g.fillStyle = q > .05 ? GRN : "#0c0f16"; g.strokeStyle = GRN; g.lineWidth = 2; g.beginPath(); if (g.roundRect) g.roundRect(x, y - ph / 2, pw, ph, 5); else g.rect(x, y - ph / 2, pw, ph); g.fill(); g.stroke(); text(g, "App", x, y - ph / 2 - 12, 13); }
      hops.forEach(([a, b, , bytes, t0, t1]) => { const t = span(q, t0, t1); if (t <= 0 || t >= 1) return; const p = along(path(a, b), smooth(t)); g.fillStyle = HOT; g.fillRect(p[0] - 9, p[1] - 9, 18, 18); if (bytes) { g.font = `600 13px ${MONO}`; const m = g.measureText(bytes).width + 16, x = clamp(p[0] - m / 2, 0, w - m); g.fillRect(x, p[1] - 44, m, 26); text(g, bytes, x + 8, p[1] - 26, 13, { c: "#0e1118" }); } });
    },
    /* debris: a schematic of the orbit, and one burn that leaves the old path before something else crosses it */
    (g, w, h, q) => {
      const R = Math.max(w * .95, h * 1.5), cx = w / 2, cy = h * .7 + R, A = (r, a) => [cx + Math.sin(a) * r, cy - Math.cos(a) * r], r0 = R + h * .17, L = Math.asin(Math.min(1, w * .56 / R));
      const up = (t) => smooth(span(t, .3, .66)) * h * .17, ang = (t) => lerp(-.92 * L, .62 * L, t);
      g.save(); g.beginPath(); g.rect(-30, 0, w + 60, h); g.clip();
      g.fillStyle = "#0d2a20"; g.beginPath(); g.arc(cx, cy, R, 0, 7); g.fill(); g.strokeStyle = GRN; g.lineWidth = 2.5; g.stroke(); g.restore();
      const arc = (r, a, b, c, lw) => { g.setLineDash([2, 9]); g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.arc(cx, cy, r, a - Math.PI / 2, b - Math.PI / 2); g.stroke(); g.setLineDash([]); };
      [.17, .34, .5, .62].forEach((k) => arc(R + h * k, -L, L, "rgba(255,255,255,.34)", 1.5));
      const tr = []; for (let t = 0; t <= q + .001; t += .01) tr.push(A(r0 + up(t), ang(t))); if (tr.length > 1) { g.strokeStyle = "#fff"; g.lineWidth = 3; line(g, tr); g.stroke(); }
      [[.34, .9, -1.3, 7], [.5, -.8, 1.1, 9], [.62, .5, -.9, 6], [.17, 1.0, -1.7, 13], [.5, .2, .9, 5]].forEach(([k, a0, v, z], i) => { const a = (a0 + v * q) * L, p = A(R + h * k, a), hot = i === 3 && q > .1 && q < .62; if (Math.abs(a) > L) return; g.fillStyle = hot ? HOT : i === 3 ? "#fff" : "#8b96a8"; g.save(); g.translate(...p); g.rotate(q * 9 + i); g.fillRect(-z / 2, -z / 2, z, z); g.restore(); if (hot) { g.strokeStyle = HOT; g.lineWidth = 2; g.beginPath(); g.arc(p[0], p[1], 20, 0, 7); g.stroke(); } });
      const p = A(r0 + up(q), ang(q)); g.save(); g.translate(...p); g.rotate(ang(q));
      if (q > .28 && q < .46) { g.fillStyle = HOT; line(g, [[-6, 12], [6, 12], [0, 34 + 8 * Math.sin(q * 300)]], 1); g.fill(); }
      g.fillStyle = "#07080c"; g.strokeStyle = GRN; g.lineWidth = 3; g.fillRect(-12, -12, 24, 24); g.strokeRect(-12, -12, 24, 24); [-1, 1].forEach((d) => { g.strokeRect(d * 16 - (d < 0 ? 34 : 0), -8, 34, 16); }); g.restore();
    }
  ];

  const cellsEl = $(".cells");
  if (cellsEl) {
    const row = $(".rows", cellsEl), items = $$("li", row).map((li, i) => { const c = document.createElement("canvas"); c.setAttribute("aria-hidden", "true"); $(".row", li).prepend(c); return { li, b: board(c), i, q: -1 }; });
    const side = desk, paint = (it, q) => { const { g, w, h, k } = it.b; if (!w || (it.q === q && !it.b.dirty)) return; it.q = q; it.b.dirty = false; g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); CELLS[it.i](g, w, h, q); };
    if (M.still) items.forEach((it) => { it.b.redraw = () => { it.b.dirty = true; paint(it, [.4, .5, 1, .55, .45][it.i]); }; it.b.redraw(); fontsIn.then(it.b.redraw); });
    else {
      let boxes = [], go = 0; const spots = items.map((it) => M.box(it.li));
      const size = () => { if (!side.matches) { row.style.removeProperty("--go"); return; } go = Math.max(0, row.scrollWidth - M.vw); row.style.setProperty("--go", go + "px"); boxes = items.map((it) => { const x = it.li.offsetLeft, n = it.li.offsetWidth; return [x, n, clamp((x - M.vw * .8) / (go || 1)), clamp((x + n / 2 - M.vw * .2) / (go || 1))]; }); };
      size(); addEventListener("resize", size); addEventListener("load", size); fontsIn.then(size);
      M.on("cells", (s) => {
        if (!s.near) return;
        if (side.matches) { const mid = s.sp * go + M.vw / 2, i = boxes.findIndex(([x, n]) => x <= mid && x + n > mid); W.cell = Math.max(0, i); }   // for the little floorplan
        items.forEach((it, i) => {
          let q;
          if (side.matches) { const [x0, n, a, z] = boxes[i], x = x0 - s.sp * go; if (x > M.vw || x + n < 0) return; q = span(s.sp, a, Math.max(z, a + .1)); }
          else { const r = spots[i], y = r.top - M.y; if (y > M.vh || y + r.h < 0) return; q = span(1 - (y + r.h * .4) / M.vh, .1, .85); }
          paint(it, clamp(q));
        });
      });
      /* a link reached with the keyboard brings its cell into view */
      row.addEventListener("focusin", (e) => { const i = items.findIndex((it) => it.li.contains(e.target)), s = M.scenes.find((x) => x.name === "cells"); if (i < 0 || !side.matches || !s || !e.target.matches(":focus-visible")) return; const p = clamp((boxes[i][0] + boxes[i][1] / 2 - M.vw / 2) / (go || 1)); scrollTo({ top: s.top + p * (s.h - s.view), behavior: "instant" }); });
    }
  }

  /* ---------------------------------------------------------------- experience: the plotter draws the four builds, with the real arm's geometry */

  const expEl = $(".exp");
  if (expEl && !M.still) {
    const BASE = [-10, 10], ARM = 9, ROD = 10, b = board($("canvas", expEl)), cols = $$(".builds li", expEl);
    const arc = (x, y, rx, ry, a, z, n = 18) => [...Array(n + 1).keys()].map((i) => { const t = (a + (z - a) * i / n) * rad; return [x + Math.cos(t) * rx, y + Math.sin(t) * ry]; });
    const rect = (x, y, w, h) => [[x, y], [x + w, y], [x + w, y + h], [x, y + h], [x, y]];
    const finger = (x0, y0, x1, y1, r) => { const a = Math.atan2(y1 - y0, x1 - x0) / rad; return [[x0 + Math.cos((a - 90) * rad) * r, y0 + Math.sin((a - 90) * rad) * r], ...arc(x1, y1, r, r, a - 90, a + 90, 10), [x0 + Math.cos((a + 90) * rad) * r, y0 + Math.sin((a + 90) * rad) * r]]; };
    const wave = [...Array(91).keys()].map((i) => [10 + i, 24 - Math.sin(i * .42) * 17 * Math.exp(-i / 34)]);
    const ART = [
      [wave, rect(4, 44, 102, 48), rect(10, 48, 22, 8), arc(95, 52, 4, 4, -90, 270), [[4, 60], [106, 60]], ...[...Array(13).keys()].map((i) => { const x = 4 + (i + 1) * 102 / 14; return i % 2 ? [[x, 92], [x, 60]] : [[x, 60], [x, 92]]; })],
      [finger(44, 54, 31, 16, 6), finger(59, 52, 67, 10, 6), [[38, 95], [36, 60], [42, 53], [72, 53], [78, 60], [75, 95], [38, 95]], arc(64, 58, 6.5, 8, 180, 360), arc(75, 62, 5.5, 8, 180, 330), finger(37, 78, 58, 70, 6), arc(37, 35, 2, 2, 0, 360, 10), arc(63.5, 31, 2, 2, 0, 360, 10)],
      [rect(3, 86, 104, 6), rect(6, 56, 22, 30), arc(17, 71, 6, 6, 0, 360), [[28, 71], ...[...Array(17).keys()].map((i) => [30 + i * 2, i % 2 ? 74.5 : 67.5]), [64, 71]], rect(56, 50, 8, 36), [[64, 61], [80, 61], [80, 53], [80, 69], [80, 61]], [[72, 51], [98, 51], [98, 71], [72, 71], [72, 51]], [[98, 58], [104, 58], [104, 64], [98, 64]], [[104, 61], [109, 61]], [[85, 51], [85, 56]], [[89, 51], [89, 56]], [[93, 51], [93, 56]]],
      [rect(33, 6, 44, 40), rect(46, 16, 18, 18), rect(6, 80, 16, 12), rect(88, 80, 16, 12), arc(14, 78, 4, 4, 0, 360, 12), arc(96, 78, 4, 4, 0, 360, 12), [[14, 78], [4, 48], [46, 34], [102, 52], [96, 78]], arc(4, 48, 2.4, 2.4, 0, 360, 10), arc(102, 52, 2.4, 2.4, 0, 360, 10), arc(46, 34, 2.4, 2.4, 0, 360, 10)]
    ];
    const len = (p) => p.slice(1).reduce((s, q, i) => s + Math.hypot(q[0] - p[i][0], q[1] - p[i][1]), 0);
    let total = 0, prev = null; const strokes = [];
    ART.forEach((art, n) => art.forEach((pts) => { const a = [pts[0][0] + n * 120, pts[0][1]], air = prev ? Math.min(60, Math.hypot(a[0] - prev[0], a[1] - prev[1])) * .35 : 0, l = len(pts); strokes.push({ n, pts, a: total + air, z: total + air + l, l }); total += air + l; const e = pts[pts.length - 1]; prev = [e[0] + n * 120, e[1]]; }));
    let frames = [];
    const sheet = $(".pin", expEl), place = () => {
      sheet.style.transform = "none";                                             // measured flat, whatever the scroll has done to it
      const pin = sheet.getBoundingClientRect(), big = wide();
      if (big) { const top = $(".xp .txt", expEl).getBoundingClientRect().bottom - pin.top + 14; frames = cols.map((li) => { const r = li.getBoundingClientRect(), hh = Math.max(120, r.top - pin.top - top - 26), ww = Math.min(r.width - 28, hh * 1.16); return { x: r.left - pin.left, y: r.top - pin.top - 26 - ww / 1.1, w: ww, h: ww / 1.1, s: r.width / 3.6 }; }); }
      else { const W0 = b.w, H0 = b.h, ww = Math.min(W0 * .4, (H0 - 90) * .5 * 1.1), hh = ww / 1.1, gx = (W0 - 2 * ww) / 3, y0 = 64 + (H0 - 64 - 2 * hh - 26) / 2; frames = [0, 1, 2, 3].map((i) => ({ x: gx + (i % 2) * (ww + gx), y: y0 + (i > 1 ? hh + 18 : 0), w: ww, h: hh, s: ww / 3.3 })); }
      sheet.style.transform = ""; b.dirty = true;
    };
    place(); addEventListener("resize", () => { place(); M.wake(); }); addEventListener("load", place); fontsIn.then(() => { place(); M.wake(); });
    M.on("exp", (s) => {
      if (!s.near || !b.w) return;
      const big = wide(), q = big ? span(s.sp, .05, .93) : span(s.sp, .02, .86); if (!fresh(s, b, q.toFixed(5))) return;
      if (!big && Math.abs(frames[0].w - Math.min(b.w * .4, (b.h - 90) * .55)) > 2) place();
      const { g, w, h, k } = b, at = q * total, P = (st, p) => { const f = frames[st.n]; return [f.x + p[0] / 110 * f.w, f.y + p[1] / 100 * f.h]; };
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h); g.lineCap = "round"; g.lineJoin = "round";
      g.strokeStyle = "#1238d8"; g.lineWidth = big ? 3.2 : 2;
      let pen = P(strokes[0], strokes[0].pts[0]), down = false;
      for (let i = 0; i < strokes.length; i++) {
        const st = strokes[i];
        if (at < st.a) { const p = i ? strokes[i - 1] : st, from = P(p, p.pts[p.pts.length - 1]), to = P(st, st.pts[0]), t = i ? (at - p.z) / (st.a - p.z || 1) : 1; if (i) pen = [lerp(from[0], to[0], t), lerp(from[1], to[1], t)]; break; }
        const part = Math.min(1, (at - st.a) / st.l) * st.l; let c = 0; g.beginPath(); g.moveTo(...P(st, st.pts[0])); pen = P(st, st.pts[0]);
        for (let j = 1; j < st.pts.length; j++) { const p = st.pts[j - 1], r = st.pts[j], l = Math.hypot(r[0] - p[0], r[1] - p[1]); if (c + l > part) { const t = (part - c) / l; pen = P(st, [lerp(p[0], r[0], t), lerp(p[1], r[1], t)]); g.lineTo(...pen); break; } c += l; pen = P(st, r); g.lineTo(...pen); }
        g.stroke(); down = at < st.z;
        if (down) break;
      }
      /* two servos 20 cm apart, 9 cm arms, 10 cm rods; the page is wide enough for only part of it */
      const sc = big ? frames[0].s : (frames[1].x - frames[0].x) / 3.6, cx = big ? (frames[0].x + frames[3].x + frames[3].w) / 2 : w / 2, by = (big ? frames[0].y + frames[0].h : frames[2].y + frames[2].h) + (big ? 5 : 3.4) * sc;
      const x = (pen[0] - cx) / sc, y = (by - pen[1]) / sc, tube = (a, c, tw) => { g.strokeStyle = "#0e1118"; g.lineWidth = tw; line(g, [a, c]); g.stroke(); g.strokeStyle = "#f8f9fb"; g.lineWidth = tw - 4; line(g, [a, c]); g.stroke(); };
      const away = smooth(span(q, .97, 1)) * h;
      BASE.forEach((bx, i) => {
        const r = Math.hypot(x - bx, y), a = Math.acos(clamp((ARM * ARM + r * r - ROD * ROD) / (2 * ARM * r), -1, 1)), t = Math.atan2(y, x - bx) + (i ? -a : a), e = [bx + ARM * Math.cos(t), ARM * Math.sin(t)], E = [cx + e[0] * sc, by - e[1] * sc + away], B = [cx + bx * sc, by + away], tip = [pen[0], pen[1] + away];
        g.globalAlpha = .93; tube(B, E, big ? 26 : 15); tube(E, tip, big ? 18 : 11); g.globalAlpha = 1;
        [E, B].forEach((p) => { g.fillStyle = "#0e1118"; g.beginPath(); g.arc(p[0], p[1], big ? 9 : 5, 0, 7); g.fill(); });
      });
      if (away < h) { g.fillStyle = "#0e1118"; g.beginPath(); g.arc(pen[0], pen[1] + away, big ? 14 : 9, 0, 7); g.fill(); g.fillStyle = down ? HOT : "#f1f2f4"; g.beginPath(); g.arc(pen[0], pen[1] + away, big ? 7 : 4.5, 0, 7); g.fill(); }
    });
  }

  /* ---------------------------------------------------------------- skills: six layers, one drawing each */

  const sklEl = $(".skl");
  if (sklEl && !M.still) {
    const rows = $$(".skills tbody tr", sklEl), stack = document.createElement("div"), inner = document.createElement("div"), N = 480, tones = ["#7089ff", "#7089ff", "#7089ff", "#ff5a42", "#cfd6e2", "#2fc48d"];
    stack.className = "stack"; stack.setAttribute("aria-hidden", "true"); inner.className = "stack-in"; stack.append(inner);
    let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    const photo = (sel, crop, flip) => (g) => { const im = $(sel); if (!im) return; im.loading = "eager"; const go = () => { const iw = im.naturalWidth, ih = im.naturalHeight, z = Math.min(iw, ih) * crop, x = (iw - z) / 2, y = (ih - z) / 2; g.drawImage(im, x, y, z, z, 0, 0, N, N); if (flip) { g.globalCompositeOperation = "difference"; g.fillStyle = "#fff"; g.fillRect(0, 0, N, N); g.globalCompositeOperation = "source-over"; } }; if (im.complete && im.naturalWidth) go(); else im.addEventListener("load", go); };
    const DRAW = [
      (g, c) => { g.strokeStyle = c; g.lineWidth = 3; for (let r = 0; r < 9; r++) { const y = 34 + r * 50; let x = 18, v = rnd() > .5; g.beginPath(); g.moveTo(x, y + (v ? 0 : 26)); while (x < N - 18) { x = Math.min(N - 18, x + (r < 2 ? 22 : 22 * (1 + Math.floor(rnd() * 4)))); g.lineTo(x, y + (v ? 0 : 26)); if (x < N - 18) { v = !v; g.lineTo(x, y + (v ? 0 : 26)); } } g.globalAlpha = r % 4 === 3 ? 1 : .75; g.stroke(); } g.globalAlpha = 1; },
      (g, c) => { const z = 52; g.lineWidth = 1.5; for (let i = 0; i < 9; i++) for (let j = 0; j < 9; j++) { const x = 10 + i * z, y = 10 + j * z; g.strokeStyle = c; g.globalAlpha = .55; g.strokeRect(x, y, 30, 30); g.globalAlpha = .4; g.beginPath(); g.moveTo(x + 30, y + 10); g.lineTo(x + z, y + 10); g.moveTo(x + 30, y + 20); g.lineTo(x + z, y + 20); g.moveTo(x + 10, y + 30); g.lineTo(x + 10, y + z); g.moveTo(x + 20, y + 30); g.lineTo(x + 20, y + z); g.stroke(); if (rnd() > .52) { g.globalAlpha = .9; g.fillStyle = c; g.fillRect(x + 4, y + 4, 22, 10); } if (rnd() > .6) { g.globalAlpha = 1; g.fillStyle = HOT; g.fillRect(x + 4, y + 18, 9, 8); } } g.globalAlpha = 1; },
      photo(".rv-in .shot img", 1, false),
      photo(".droop .shot img", .8, true),
      (g, c) => { let ind = 0; for (let r = 0; r < 19; r++) { const y = 20 + r * 24; let x = 18 + ind * 30; const n = 1 + Math.floor(rnd() * 4); for (let k = 0; k < n && x < N - 60; k++) { const w = 24 + rnd() * 84; g.globalAlpha = k ? .5 : .95; g.fillStyle = k === 1 && rnd() > .5 ? HOT : c; g.fillRect(x, y, Math.min(w, N - 20 - x), 10); x += w + 10; } ind = clamp(ind + (rnd() > .5 ? 1 : -1), 0, 4); } g.globalAlpha = 1; },
      (g, c) => { g.lineWidth = 6; g.lineCap = "round"; g.strokeStyle = c; for (let i = 0; i < 13; i++) { const y = 22 + i * 36, a = 90 + rnd() * 90, d = (rnd() > .5 ? 1 : -1) * 36; g.globalAlpha = .7; g.beginPath(); g.moveTo(16, y); g.lineTo(a, y); g.lineTo(a + 36, clamp(y + d, 10, N - 10)); g.lineTo(N - 16, clamp(y + d, 10, N - 10)); g.stroke(); g.globalAlpha = 1; g.fillStyle = "#0a0c12"; [[16, y], [N - 16, clamp(y + d, 10, N - 10)]].forEach(([x, q]) => { g.lineWidth = 5; g.beginPath(); g.arc(x, q, 9, 0, 7); g.fill(); g.stroke(); g.lineWidth = 6; }); } [[200, 90, 120, 120], [230, 290, 90, 110]].forEach(([x, y, w, h]) => { g.fillStyle = "#0a0c12"; g.fillRect(x, y, w, h); g.lineWidth = 3; g.strokeRect(x, y, w, h); }); }
    ];
    const slabs = DRAW.map((f, i) => { const c = document.createElement("canvas"); c.width = c.height = N; c.style.setProperty("--i", i); c.style.setProperty("--c", tones[i]); c.setAttribute("aria-hidden", "true"); f(c.getContext("2d"), tones[i]); return c; });
    $(".skl-in", sklEl).append(stack);
    const roomy = matchMedia("(min-width: 1081px) and (min-height: 561px), (min-width: 1000px) and (min-height: 671px)"), seat = () => slabs.forEach((c, i) => (roomy.matches ? inner : $("th", rows[i]))[roomy.matches ? "append" : "prepend"](c));
    seat(); roomy.addEventListener("change", seat);
    /* a window too low for the whole table gets it in the ordinary way */
    const fit = () => { sklEl.classList.remove("loose"); if (roomy.matches && $(".skills", sklEl).offsetHeight > innerHeight - 92) sklEl.classList.add("loose"); };
    fit(); addEventListener("resize", fit); fontsIn.then(fit);
    let now = -1;
    const pick = (n) => { if (n === now) return; now = n; rows.forEach((r, i) => r.classList.toggle("on", i === n)); };
    M.on("skills", (s) => {
      if (!s.near) return;
      const x = span(s.sp, .03, .97) * 6, i = Math.min(5, Math.floor(x)), n = i ? i - 1 + smooth(Math.min(1, (x - i) / .42)) : 0, e = roomy.matches ? smooth(span(s.se, .12, .3)) : s.se;
      inner.style.setProperty("--tx", ((M.px - .5) + (s.sp - .5) * 1.6).toFixed(3)); inner.style.setProperty("--n", n.toFixed(3));
      slabs.forEach((c) => { c.style.setProperty("--n", n.toFixed(3)); c.style.setProperty("--e", e.toFixed(3)); }); pick(Math.round(n));
    });
  }

  /* ---------------------------------------------------------------- about: one portrait, the pitch halving each time */

  const face = $(".about .face");
  if (face && !M.still) {
    const img = $("img", face), c = document.createElement("canvas"); c.setAttribute("aria-hidden", "true"); face.append(c);
    const b = board(c), STEPS = [10, 20, 40, 80], maps = [], spot = M.box(face);
    img.loading = "eager";
    const ready = () => { STEPS.forEach((n) => { const t = document.createElement("canvas"); t.width = t.height = n; const g = t.getContext("2d", { willReadFrequently: true }); g.imageSmoothingQuality = "high"; let src = img, z = img.naturalWidth; while (z / 2 > n) { z = Math.round(z / 2); const m = document.createElement("canvas"); m.width = m.height = z; const q = m.getContext("2d"); q.drawImage(src, 0, 0, z, z); src = m; } g.drawImage(src, 0, 0, n, n); const d = g.getImageData(0, 0, n, n).data, v = new Float32Array(n * n); for (let i = 0; i < n * n; i++) v[i] = Math.pow(1 - (d[i * 4] * .3 + d[i * 4 + 1] * .59 + d[i * 4 + 2] * .11) / 255, .8); maps.push(v); }); b.dirty = true; M.wake(300); };
    if (img.complete && img.naturalWidth) ready(); else img.addEventListener("load", ready);
    M.on("about", (s) => {
      if (!s.near || !maps.length || !b.w) return;
      const p = span(s.se, .12, .47) * 5, mx = M.touched ? M.px * M.vw : -1e4, my = M.touched ? M.py * innerHeight : -1e4, r = { left: spot.left, top: spot.top - M.y }, over = mx > r.left - 90 && mx < r.left + spot.w + 90 && my > r.top - 90 && my < r.top + spot.h + 90;
      if (!fresh(s, b, p.toFixed(3) + (over ? mx.toFixed(0) + my.toFixed(0) : ""))) return;
      const { g, w, h, k } = b, lv = Math.min(3, Math.floor(p)), done = smooth(span(p, 4, 5));
      g.setTransform(k, 0, 0, k, 0, 0); g.clearRect(0, 0, w, h);
      const put = (x, y, z, v, a) => { const q = z * Math.sqrt(clamp(v)) * a; if (q > .3) g.fillRect(x + (z - q) / 2, y + (z - q) / 2, q, q); };
      const paint = (l, a, test) => { const n = STEPS[l], z = w / n, m = maps[l]; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (!test || test((i + .5) * z, (j + .5) * z)) put(i * z, j * z, z, m[j * n + i], a); };
      if (done < 1) { g.fillStyle = "#fff"; g.fillRect(0, 0, w, h); g.fillStyle = "#0e1118"; const f = smooth(p - lv), y = f * (h * 1.02); if (lv < 3 && p < 4) { paint(lv, 1, (x, q) => q > y); paint(lv + 1, 1, (x, q) => q <= y); g.fillStyle = HOT; if (f > .01 && f < .99) g.fillRect(0, y - 2, w, 4); } else paint(3, 1); if (done > 0) { g.globalAlpha = done; g.drawImage(img, 0, 0, w, h); g.globalAlpha = 1; } }
      if (done > .5 && over) { const X = mx - r.left, Y = my - r.top, R = w * .2, n = 40, z = w / n; g.fillStyle = "#fff"; for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) if (Math.hypot((i + .5) * z - X, (j + .5) * z - Y) < R) g.fillRect(i * z - .3, j * z - .3, z + .6, z + .6); g.fillStyle = "#1238d8"; paint(2, 1, (x, q) => Math.hypot(x - X, q - Y) < R); }
    });
  }

  /* ---------------------------------------------------------------- contact: back out to the wafer */

  let waferPath = null, waferShape = "";
  M.on("contact", (s, dt) => {
    if (!W.chip || !s.near) return false;
    if (seat(s.el)) waferPath = null;
    const key = W.w + "x" + W.h;
    if (!waferPath || waferShape !== key) {
      const a = W.w / W.h, far = a > 1 ? 1 : 1.35; waferShape = key;
      waferPath = track([
        { p: 0, eye: [0, -11, 7], at: [0, 1, 0], fov: 34, shift: [0, .1], near: 1, wafer: .35, fog: 70, light: [-.3, .6, .74], sweep: .2, dim: .5 },
        { p: .35, eye: [3, -32, 24], at: [0, 2, 0], near: 0, wafer: 1, fog: 220, dim: 0 },
        { p: 1, eye: [0, -208 * far, 128 * far], at: [0, 0, 0], shift: [0, .26], fog: 900 }
      ]);
    }
    const o = waferPath(clamp(s.se / .5)); o.name = 0; o.blur = 0; o.glow = .5; o.pulse = 0; o.focus = 100;
    o.light = [o.light[0] + (M.px - .5) * 1.3 + Math.sin(M.time * .16) * .2, o.light[1] - (M.py - .5) * .8, o.light[2]];
    W.chip.radius = 98; if (s.seen) pace();
    return show(o, s.seen);
  });

  /* ---------------------------------------------------------------- where you are on the die: the floorplan again, thumb-sized */

  if (place && !M.still) {
    const map = document.createElement("div"), tag = document.createElement("span"), lis = $$(".fp li", place), cellAt = (i) => { const s = M.scenes.find((x) => x.name === "cells"), r = $(".cells .rows"), li = r.children[i], go = Math.max(1, r.scrollWidth - M.vw); return s.top + clamp((li.offsetLeft + li.offsetWidth / 2 - M.vw / 2) / go) * (s.h - s.view); };
    const home = { "rv32i-processor": ".rv", "async-fifo": ".fifo", "11t-sram": ".sram", "droop-monitor": ".droop", "activation-coprocessor": ".pcpi", "rram-nvsram": 0, "voltage-reference": 1, "finfet-process": 2, "ordering-system": 3, "debris-avoidance": 4, invengic: ".exp" };
    map.className = "mini"; map.setAttribute("aria-hidden", "true"); tag.className = "mini-t";
    const blocks = lis.map((li) => {
      const a = $("a", li), n = document.createElement("i"), to = home[a.pathname.split("/").filter(Boolean).pop()];
      n.className = li.parentNode.className.split(" ").find((c) => c.startsWith("fp-")).replace("fp-", "k-"); n.dataset.n = $("b", a).textContent;
      n.addEventListener("click", () => scrollTo({ top: typeof to === "number" ? cellAt(to) : $(to).getBoundingClientRect().top + scrollY, behavior: "smooth" }));
      n.addEventListener("pointerenter", () => { tag.textContent = n.dataset.n; }); n.addEventListener("pointerleave", () => { tag.textContent = ""; });
      map.append(n); return { n, li, to };
    });
    map.append(tag); document.body.append(map);
    const lay = () => { const W0 = die.offsetWidth, H0 = die.offsetHeight; map.style.setProperty("--ar", W0 / H0); blocks.forEach(({ n, li }) => { let x = 0, y = 0, e = li; while (e && e !== die) { x += e.offsetLeft; y += e.offsetTop; e = e.offsetParent; } n.style.cssText = `left:${x / W0 * 100}%;top:${y / H0 * 100}%;width:${li.offsetWidth / W0 * 100}%;height:${li.offsetHeight / H0 * 100}%`; }); };
    lay(); addEventListener("resize", lay); fontsIn.then(lay);
    const parts = blocks.filter((b) => typeof b.to === "string").map((b) => [b, M.box($(b.to))]), cellsIn = M.box($(".cells")), bar = $(".top");
    let was;
    M.on("*", () => {
      const mid = M.y + M.vh / 2, hit = (b) => b.top <= mid && b.top + b.h > mid, far = bar.classList.contains("away");
      let now = null; for (const [b, el] of parts) if (hit(el)) { now = b; break; }
      if (!now && hit(cellsIn)) now = blocks.find((b) => b.to === (W.cell || 0));
      const key = now && far ? now.n.dataset.n : "";
      if (key !== was) { was = key; map.classList.toggle("on", !!key); if (key) blocks.forEach((b) => b.n.classList.toggle("now", b === now)); }
    });
  }

  /* links reached with the keyboard bring their scene to where they can be seen */
  const rest = (name, p) => { const s = M.scenes.find((x) => x.name === name); if (s && s.view) scrollTo({ top: s.top + p * (s.h - s.view), behavior: "instant" }); };
  document.addEventListener("focusin", (e) => {
    if (!e.target.matches(":focus-visible")) return;
    if (e.target.closest(".hero-grid") && scrollY > 4) scrollTo({ top: 0, behavior: "instant" });
    else if (e.target.closest(".place .fp") && wide()) { const s = M.scenes.find((x) => x.name === "place"); if (s && (s.p < .86 || s.raw > 1)) rest("place", .94); }
  });

  window.HomeWorld = W;
})();
