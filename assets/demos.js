/* Interactive figures on the project pages. Each one is a function named after the
   data-demo attribute of its box, and draws at real pixel size so text stays readable
   on a phone. Numbers come from the project reports; anything interpolated or drawn
   only to explain says so beside the figure. */
(function () {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function el(tag, attrs, parent, text) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }

  /* an svg that is redrawn at the width of its container */
  function stage(host, height, draw) {
    const go = () => {
      const W = Math.round(host.clientWidth);
      if (W < 80 || W === host._w) return;                       // not laid out yet, or nothing changed
      host._w = W;
      host.textContent = "";
      const h = typeof height === "function" ? height(W) : height;
      draw(el("svg", { class: "dv", width: W, height: h, viewBox: `0 0 ${W} ${h}`, "aria-hidden": "true", focusable: "false" }, host), W, h);
    };
    new ResizeObserver(go).observe(host);
    go();
  }

  const outs = (box) => {
    const o = {};
    box.querySelectorAll("[data-o]").forEach((n) => { o[n.dataset.o] = n; });
    return o;
  };

  /* pressed state for a group of buttons */
  function choose(btns, on) {
    btns.forEach((b) => b.setAttribute("aria-pressed", b === on));
  }

  const demos = {};

  /* ------------------------------------------------ async FIFO: binary against gray */

  demos.gray = (box) => {
    const fig = box.querySelector(".demo-fig"), range = box.querySelector("input"), o = outs(box);
    /* counting from 7 to 8: [bit, value before, value after, instant it changes] */
    const BIN = [["b3", 0, 1, 34], ["b2", 1, 0, 53], ["b1", 1, 0, 43], ["b0", 1, 0, 63]];
    const GRAY = [["g3", 0, 1, 48], ["g2", 1, 1, 0], ["g1", 0, 0, 0], ["g0", 0, 0, 0]];
    const at = (rows, t) => rows.map((r) => (r[3] && t < r[3] ? r[1] : r[2])).join("");
    const ungray = (s) => { let b = 0, v = 0; for (const c of s) { b ^= +c; v = v * 2 + b; } return v; };
    let cur, bits = [], X;

    function show() {
      const t = +range.value, b = at(BIN, t), g = at(GRAY, t), nb = parseInt(b, 2), ng = ungray(g);
      const odd = nb !== 7 && nb !== 8;
      if (cur) {
        cur.setAttribute("transform", `translate(${X(t)} 0)`);
        bits.forEach((n, i) => { n.textContent = (b + g)[i]; });
      }
      o.bin.innerHTML = `${b}, read as ${nb}<small class="${odd ? "fail" : ""}">${odd ? "A count that never existed" : nb === 7 ? "The old count" : "The new count"}</small>`;
      o.gray.innerHTML = `${g}, read as ${ng}<small>${ng === 7 ? "The old count" : "The new count"}</small>`;
      range.setAttribute("aria-valuetext", `Binary reads ${nb}. Gray reads ${ng}.`);
    }

    stage(fig, 262, (svg, W) => {
      const L = 44, R = 30, H = 17, P = 27;
      X = (t) => L + (t / 100) * (W - L - R);
      bits = [];
      let y = 6;
      [["Binary counter, 7 to 8", BIN], ["Gray counter, 7 to 8", GRAY]].forEach(([name, rows]) => {
        el("text", { x: 0, y: y + 10, class: "i" }, svg, name);
        y += 20;
        rows.forEach(([n, a, b, t]) => {
          el("text", { x: 0, y: y + 14, class: "m" }, svg, n);
          const ya = a ? y : y + H, yb = b ? y : y + H;
          el("path", { class: "ln", d: a === b ? `M${L} ${ya}H${W - R}` : `M${L} ${ya}H${X(t) - 3}L${X(t) + 3} ${yb}H${W - R}` }, svg);
          bits.push(el("text", { x: W - 4, y: y + 14, class: "m i end" }, svg));
          y += P;
        });
        y += 8;
      });
      cur = el("g", {}, svg);
      el("line", { y1: 0, y2: 262, class: "cur" }, cur);
      show();
    });
    range.addEventListener("input", show);
  };

  /* ------------------------------------------------ droop monitor: the simulated transfer curve */

  demos.droop = (box) => {
    const fig = box.querySelector(".demo-fig"), range = box.querySelector("input"), o = outs(box);
    const D = JSON.parse(document.getElementById("droop_static").textContent), last = D.vdd.length - 1;
    const NAMES = ["5 %", "10 %", "15 %"], AT = NAMES.map((_, n) => D.flags.findIndex((f) => f > n));
    range.max = last;
    let d = null;

    function show() {
      const i = +range.value, v = D.vdd[i], c = D.code[i], f = D.flags[i];
      if (d) {
        d.dot.setAttribute("cx", d.X(i)); d.dot.setAttribute("cy", d.Y(c));
        d.cur.setAttribute("x1", d.X(i)); d.cur.setAttribute("x2", d.X(i));
        d.bars.forEach((b, k) => b.setAttribute("class", k < c ? "on" : "off"));
      }
      o.vdd.innerHTML = `${v.toFixed(4)} V<small>${((1 - v) * 100).toFixed(2).replace(/\.?0+$/, "")} % below nominal</small>`;
      o.code.innerHTML = `${c} of 32<small>before the latches close</small>`;
      o.flags.innerHTML = f ? `${NAMES.slice(0, f).join(", ")}<small>raised</small>` : "None<small>supply is close enough to nominal</small>";
      range.setAttribute("aria-valuetext", `${v.toFixed(4)} volts, ${c} stages, ${f} flags`);
    }

    stage(fig, 300, (svg, W) => {
      const L = 30, R = 8, T = 26, H = 176;
      const X = (i) => L + (i * (W - L - R)) / last, Y = (c) => T + ((21 - c) * H) / 14;
      d = { X, Y, bars: [] };
      [8, 12, 16, 20].forEach((c) => {
        el("line", { x1: L, x2: W - R, y1: Y(c), y2: Y(c), class: "gd" }, svg);
        el("text", { x: L - 8, y: Y(c) + 4, class: "end" }, svg, c);
      });
      [0, 20, 40, 60].forEach((i) => el("text", { x: X(i), y: T + H + 22, class: i === last ? "end" : i ? "mid" : "" }, svg, D.vdd[i].toFixed(2) + " V"));
      AT.forEach((i, n) => {
        el("line", { x1: X(i - 0.5), x2: X(i - 0.5), y1: T - 6, y2: T + H, class: "dash" }, svg);
        el("text", { x: X(i - 0.5), y: 12, class: "mid i" }, svg, (W > 520 ? "flag " : "") + NAMES[n]);
      });
      let p = `M${X(0)} ${Y(D.code[0])}`;
      for (let i = 1; i <= last; i++) if (D.code[i] !== D.code[i - 1]) p += `H${X(i - 0.5).toFixed(1)}V${Y(D.code[i])}`;
      el("path", { d: p + "H" + X(last), class: "cv" }, svg);
      d.cur = el("line", { y1: T, y2: T + H, class: "cur" }, svg);
      d.dot = el("circle", { r: 6, class: "dot" }, svg);
      const bw = (W - L - R) / 32;
      for (let k = 0; k < 32; k++) d.bars.push(el("rect", { x: L + k * bw, y: 258, width: Math.max(2, bw - 2), height: 26 }, svg));
      el("text", { x: L, y: 250 }, svg, "Stages passed, of 32");
      show();
    });
    range.addEventListener("input", show);
    show();
  };

  /* ------------------------------------------------ PCPI unit, bit for bit */

  demos.pcpi = (box) => {
    const fig = box.querySelector(".demo-fig"), range = box.querySelector("input"), btns = [...box.querySelectorAll("[data-fn]")], o = outs(box);
    const ONE = 65536n, TWO = 131072n;
    const unit = (fn, q) => {
      if (fn === "relu") return q > 0n ? q : 0n;
      if (fn === "leaky") return q > 0n ? q : q >> 3n;
      const sq = BigInt.asIntN(32, (q * q) >> 16n), cube = BigInt.asIntN(32, (sq * q) >> 16n);
      const lim = (v, a, b) => (v < a ? a : v > b ? b : v);
      if (fn === "sigmoid") return q <= -TWO ? 0n : q >= TWO ? ONE : lim(ONE / 2n + (q >> 2n) - (cube >> 6n), 0n, ONE);
      return q <= -TWO ? -ONE : q >= TWO ? ONE : lim(q - (q >> 3n) - (cube >> 3n), -ONE, ONE);
    };
    const exact = { relu: (x) => Math.max(0, x), leaky: (x) => (x > 0 ? x : x / 8), sigmoid: (x) => 1 / (1 + Math.exp(-x)), tanh: Math.tanh };
    const cycles = { relu: 2, leaky: 2, sigmoid: 4, tanh: 4 };
    const toQ = (x) => BigInt(Math.round(x * 65536)), num = (q) => Number(q) / 65536;
    const hex = (q) => "0x" + BigInt.asUintN(32, q).toString(16).padStart(8, "0");
    const minus = (s) => String(s).replace("-", "−");
    let fn = "sigmoid", d = null;

    function draw() {
      const x = +range.value, q = toQ(x), r = unit(fn, q), y = num(r), e = exact[fn](x);
      if (d) {
        const path = (f, n) => { let p = ""; for (let i = 0; i <= n; i++) { const t = -3 + (6 * i) / n; p += (i ? "L" : "M") + d.X(t).toFixed(1) + " " + d.Y(f(t)).toFixed(1); } return p; };
        d.exact.setAttribute("d", path(exact[fn], 120));
        d.hw.setAttribute("d", path((t) => num(unit(fn, toQ(t))), 720));
        d.dot.setAttribute("cx", d.X(x)); d.dot.setAttribute("cy", d.Y(clamp(y, -1.2, 1.7)));
        d.v.setAttribute("x1", d.X(x)); d.v.setAttribute("x2", d.X(x)); d.v.setAttribute("y2", d.Y(clamp(y, -1.2, 1.7)));
      }
      o.x.textContent = minus(x.toFixed(2));
      o.rs1.textContent = hex(q);
      o.rd.innerHTML = `${hex(r)}<small>${minus(y.toFixed(5))}</small>`;
      o.err.innerHTML = `${minus((y - e).toFixed(5))}<small>exact value ${minus(e.toFixed(5))}</small>`;
      o.lat.textContent = cycles[fn] + " clock cycles";
      range.setAttribute("aria-valuetext", `x ${x.toFixed(2)}, result ${y.toFixed(4)}`);
    }
    stage(fig, 286, (svg, W, H) => {
      const L = 30, R = 6, T = 8, B = 26, id = "pc" + Math.random().toString(36).slice(2, 7);
      d = { X: (x) => L + ((x + 3) * (W - L - R)) / 6, Y: (y) => T + ((1.75 - y) * (H - T - B)) / 3 };
      const cp = el("clipPath", { id }, el("defs", {}, svg));
      el("rect", { x: L, y: T, width: W - L - R, height: H - T - B }, cp);
      [-1, 0, 1].forEach((y) => {
        el("line", { x1: L, x2: W - R, y1: d.Y(y), y2: d.Y(y), class: y ? "gd" : "ax" }, svg);
        el("text", { x: L - 8, y: d.Y(y) + 4, class: "end" }, svg, minus(y));
      });
      [-3, -2, -1, 0, 1, 2, 3].forEach((x) => {
        el("line", { x1: d.X(x), x2: d.X(x), y1: T, y2: H - B, class: x ? "gd" : "ax" }, svg);
        el("text", { x: d.X(x), y: H - 6, class: "mid" }, svg, minus(x));
      });
      const g = el("g", { "clip-path": `url(#${id})` }, svg);
      d.exact = el("path", { class: "ex" }, g);
      d.hw = el("path", { class: "cv" }, g);
      d.v = el("line", { y1: d.Y(0), class: "cur" }, g);
      d.dot = el("circle", { r: 5.5, class: "dot" }, g);
      draw();
    });
    btns.forEach((b) => b.addEventListener("click", () => { fn = b.dataset.fn; choose(btns, b); draw(); }));
    range.addEventListener("input", draw);
    draw();
  };

  /* ------------------------------------------------ 11T SRAM: search the array */

  demos.cam = (box) => {
    const tbl = box.querySelector("table"), say = outs(box).say, reset = box.querySelector("[data-act=reset]");
    const MEM = ["00001111", "00000000", "10001111", "11101111", "00000000", "11101010", "11111011", "00000001"];
    const KEY = [1, 0, 1, 1, 0, 1, 1, 0];
    const PS = [0, 650, 325, 217, 163];                          // SS, 0.9 V, 27 °C: one to four cells on a line
    let key = KEY.slice();
    const row = (cls, name) => `<tr class="${cls}"><th scope="row">${name}</th>${"<td></td>".repeat(8)}</tr>`;
    tbl.innerHTML = `<caption class="vh">The key on the left, the stored bits by column, and below each column how many cells pull on its two lines and how long the search takes</caption>
      <thead><tr><th scope="col">Key</th>${[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `<th scope="col"><button type="button" data-col="${n - 1}" aria-label="Search for the contents of column ${n}">${n}</button></th>`).join("")}</tr></thead>
      <tbody>${MEM.map((r, i) => `<tr><th scope="row"><button type="button" data-row="${i}"></button></th>${[...r].map((b) => `<td>${b}</td>`).join("")}</tr>`).join("")}</tbody>
      <tfoot>${row("on1", "VBL")}${row("on0", "VRBL")}${row("ps", "ps")}</tfoot>`;
    const cellsOf = (r) => [...r.cells].slice(1), foot = (c) => cellsOf(tbl.querySelector("." + c));
    const keys = [...tbl.querySelectorAll("[data-row]")], cells = [...tbl.tBodies[0].rows].map(cellsOf);
    const on1 = foot("on1"), on0 = foot("on0"), ps = foot("ps"), heads = [...tbl.querySelectorAll("[data-col]")];
    function show() {
      keys.forEach((b, i) => { b.textContent = key[i]; b.setAttribute("aria-label", `Key bit ${i + 1} is ${key[i]}. Flip it.`); });
      const hits = [];
      for (let c = 0; c < 8; c++) {
        const n = [0, 0];                                        // cells pulling VRBL (key 0) and VBL (key 1)
        for (let r = 0; r < 8; r++) if (+MEM[r][c] !== key[r]) n[key[r]]++;
        const hit = !n[0] && !n[1], most = Math.max(n[0], n[1]);
        for (let r = 0; r < 8; r++) cells[r][c].className = +MEM[r][c] !== key[r] ? "miss" : hit ? "hit" : "";
        if (hit) hits.push(c + 1);
        on1[c].textContent = n[1] || "–";
        on0[c].textContent = n[0] || "–";
        ps[c].textContent = hit ? "match" : most <= 4 ? PS[most] : "<163";
        [on1[c], on0[c], ps[c], heads[c].parentNode].forEach((x) => x.classList.toggle("hit", hit));
      }
      say.textContent = hits.length > 1 ? `Columns ${hits.slice(0, -1).join(", ")} and ${hits[hits.length - 1]} hold the key. None of their cells pulls a line down, so both lines stay charged.`
        : hits.length ? `Column ${hits[0]} holds the key. None of its cells pulls a line down, so both lines stay charged.`
        : "No column holds this key, so every column has at least one cell pulling a line down.";
    }
    keys.forEach((b, i) => b.addEventListener("click", () => { key[i] ^= 1; show(); }));
    heads.forEach((b, c) => b.addEventListener("click", () => { key = MEM.map((r) => +r[c]); show(); }));
    reset.addEventListener("click", () => { key = KEY.slice(); show(); });
    show();
  };

  /* ------------------------------------------------ 6T2R: cut the power */

  demos.nvsram = (box) => {
    const svg = box.querySelector("svg"), btn = {}, o = outs(box);
    box.querySelectorAll("[data-op]").forEach((b) => { btn[b.dataset.op] = b; });
    const cell = el("g", { class: "cell" }, svg);
    const T = (x, y, s, c, g) => el("text", { x, y, class: c == null ? "mid" : c }, g || cell, s);
    el("path", { class: "ln", d: "M26 32V186M334 32V186M26 110H56M76 110H140M220 110H284M304 110H334" }, cell);
    T(26, 24, "BL"); T(334, 24, "BLB"); T(66, 95, "WL"); T(294, 95, "WL");
    el("path", { class: "ln", d: "M56 102L76 118V102L56 118ZM284 102L304 118V102L284 118Z" }, cell);
    el("path", { class: "ln", d: "M140 88V136M220 88V136M140 160V172M220 160V172M128 172H152M132 177H148M136 182H144M208 172H232M212 177H228M216 182H224M220 110L153 148M140 110L207 148" }, cell);
    [[128, "N1", 140], [208, "N2", 220]].forEach(([x, n, c]) => { el("rect", { x, y: 136, width: 24, height: 24, class: "nm" }, cell); T(c, 152, n, "mid i"); });
    const pl = el("path", { class: "ln", d: "M118 34H242M140 34V46M220 34V46" }, cell);
    T(112, 38, "PL", "end i");
    const plv = T(248, 38, "", ""), vq = T(108, 128, ""), vqb = T(252, 128, "");
    T(122, 104, "Q", "mid i"); T(238, 104, "QB", "mid i");
    const rram = (cx, n, side) => {
      const g = el("g", { class: "rr" }, svg);
      el("rect", { x: cx - 14, y: 46, width: 28, height: 42, class: "body" }, g);
      el("path", { d: `M${cx} 54V80`, class: "fil" }, g);
      el("rect", { x: cx - 6, y: 62, width: 12, height: 10, class: "gap" }, g);
      el("path", { d: `M${cx - 10} 52H${cx + 10}M${cx - 10} 82H${cx + 10}`, class: "pad" }, g);
      T(cx + side * 21, 63, n, (side < 0 ? "end" : "") + " i", g);
      return { g, v: T(cx + side * 21, 78, "", side < 0 ? "end" : "", g) };
    };
    const R1 = rram(140, "R1", -1), R2 = rram(220, "R2", 1);
    const dq = el("circle", { cx: 140, cy: 110, r: 4.5 }, svg), dqb = el("circle", { cx: 220, cy: 110, r: 4.5 }, svg);

    /* r1 and r2: 1 is the 100 ohm state, 0 the 13 kohm state both start in */
    const s = { on: true, q: 0, r1: 0, r2: 0, pl: 1, six: 0 };
    let busy = false;
    const raise = () => { if (s.q === 1) s.r2 = 0; else if (s.q === 0) s.r1 = 0; };
    function draw() {
      cell.setAttribute("class", s.on ? "cell" : "cell off");
      pl.setAttribute("class", s.pl ? "ln hi" : "ln");
      plv.textContent = s.pl ? "1.8 V" : "0 V";
      [[R1, s.r1], [R2, s.r2]].forEach(([r, v]) => { r.g.setAttribute("class", v ? "rr low" : "rr"); r.v.textContent = v ? "100 Ω" : "13 kΩ"; });
      dq.setAttribute("class", s.on && s.q === 1 ? "nd hi" : "nd");
      dqb.setAttribute("class", s.on && s.q === 0 ? "nd hi" : "nd");
      vq.textContent = !s.on ? "0 V" : s.q ? "1.8 V" : "48.7 mV";
      vqb.textContent = !s.on ? "0 V" : s.q ? "48.7 mV" : "1.8 V";
      o.latch.textContent = s.on ? "Q = " + s.q : "off";
      o.rr.textContent = s.r1 && !s.r2 ? "1" : !s.r1 && s.r2 ? "0" : "nothing yet";
      o.six.textContent = !s.on ? "off" : s.six === null ? "lost" : "Q = " + s.six;
      ["w1", "w0", "store", "off"].forEach((k) => { btn[k].disabled = busy || !s.on; });
      btn.on.disabled = busy || s.on;
      btn.seq.disabled = busy;
    }
    const write = (v) => () => {
      s.q = v; s.six = v; raise();
      return `Write ${v}. BL is at ${v ? "1.8" : "0"} V and BLB at ${v ? "0" : "1.8"} V, so Q = ${v}. PL is high, so ${v ? "R2 on QB" : "R1 on Q"} sees −1.8 V, passes −1 V and resets to 13 kΩ.`;
    };
    const ops = {
      w1: [write(1)],
      w0: [write(0)],
      store: [
        () => { s.pl = 0; return `Store, first half. PL drops to 0 V while the bitlines hold the data, so ${s.q ? "R1 on Q" : "R2 on QB"} now sees +1.8 V.`; },
        () => { if (s.q) s.r1 = 1; else s.r2 = 1; return `+1.8 V is past the +1.4 V threshold, so ${s.q ? "R1" : "R2"} sets to 100 Ω.`; },
        () => { s.pl = 1; return "Stored. PL is back at 1.8 V, and the bit now exists twice: in the latch, and as which RRAM is at 100 Ω."; }
      ],
      off: [() => { s.on = false; s.pl = 0; s.q = null; s.six = null; return "Power off. PL, WL and both bitlines are at 0 V. The latch forgets, and the RRAMs keep their resistance."; }],
      on: [() => {
        s.on = true; s.pl = 1; s.six = null;
        if (s.r1 !== s.r2) {
          s.q = s.r1; raise();
          return `Restore. PL rises with WL off. ${s.q ? "Q" : "QB"} charges through 100 Ω and ${s.q ? "QB" : "Q"} through 13 kΩ, so the latch settles at Q = ${s.q}. A 6T cell would come back random.`;
        }
        s.q = Math.random() < 0.5 ? 1 : 0; raise();
        return `Restore. Both RRAMs are at 13 kΩ, so neither node gets ahead and the latch lands on a random value, Q = ${s.q} this time. Store before switching off.`;
      }]
    };
    function run(list) {
      busy = true; draw();
      let i = 0;
      (function next() {
        o.log.textContent = list[i++]();
        busy = i < list.length;
        draw();
        if (busy) setTimeout(next, calm ? 1200 : 1700);
      })();
    }
    Object.keys(ops).forEach((k) => btn[k].addEventListener("click", () => { if (!busy) run(ops[k]); }));
    btn.seq.addEventListener("click", () => { if (!busy) run([...(s.on ? [] : ops.on), ...ops.w1, ...ops.store, ...ops.off, ...ops.on]); });
    o.log.textContent = "The cell holds Q = 0 and both RRAMs are in their initial 13 kΩ state. Switch off now and the bit is lost. Store first and it comes back.";
    draw();
  };

  /* ------------------------------------------------ FinFET: step through the flow */

  demos.process = (box) => {
    const range = box.querySelector("input"), o = outs(box), cuts = box.querySelector(".cuts"), view = [...box.querySelectorAll(".view button")];
    const steps = [...box.querySelectorAll(".steps-src li")].map((li) => ({ name: li.querySelector("b").textContent, text: li.querySelector("span").textContent, cut: li.dataset.view }));
    const parts = [...cuts.querySelectorAll("[data-s]")].map((g) => [g, ...g.dataset.s.split("-").map(Number)]);
    const [play, prev, next] = ["play", "prev", "next"].map((a) => box.querySelector(`[data-act=${a}]`));
    let timer = 0;

    /* the whole flow as a list, one button per step */
    const list = document.createElement("ol");
    list.className = "flow-list";
    const jumps = steps.map((s, i) => {
      const li = document.createElement("li"), b = document.createElement("button");
      b.type = "button";
      b.textContent = s.name;
      b.addEventListener("click", () => { stop(); go(i + 1); });
      li.appendChild(b);
      list.appendChild(li);
      return b;
    });
    box.querySelector(".flow-say").appendChild(list);

    const look = (c) => { cuts.dataset.cut = c; choose(view, view.find((b) => b.dataset.cut === c)); };
    const stop = () => { clearInterval(timer); timer = 0; play.textContent = "Build it"; };
    function show(quiet) {
      const n = +range.value, s = steps[n - 1];
      parts.forEach(([g, a, b]) => {
        g.classList.toggle("gone", n < a || n > b);
        g.classList.toggle("new", !quiet && n === a);
      });
      o.name.textContent = s.name;
      o.text.textContent = s.text;
      o.n.textContent = `Step ${n} of ${steps.length}`;
      prev.disabled = n === 1;
      next.disabled = n === steps.length;
      range.setAttribute("aria-valuetext", `Step ${n}, ${s.name}`);
      jumps.forEach((b, i) => { if (i === n - 1) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current"); });
      look(s.cut);
    }
    const go = (n) => { range.value = n; show(); };

    play.addEventListener("click", () => {
      if (timer) return stop();
      go(+range.value === steps.length ? 1 : +range.value + 1);
      play.textContent = "Pause";
      timer = setInterval(() => { go(+range.value + 1); if (+range.value === steps.length) stop(); }, 2600);
    });
    prev.addEventListener("click", () => { stop(); go(+range.value - 1); });
    next.addEventListener("click", () => { stop(); go(+range.value + 1); });
    range.addEventListener("input", () => { stop(); show(); });
    view.forEach((b) => b.addEventListener("click", () => look(b.dataset.cut)));
    show(true);
    look("a");
  };

  /* ------------------------------------------------ ordering system: the four firmwares, message by message */

  demos.order = (box) => {
    const o = outs(box), act = {}, tabs = [...box.querySelectorAll("[data-table]")], qty = { coffee: 2, tea: 0, biscuit: 1 };
    box.querySelectorAll("[data-act]").forEach((b) => { act[b.dataset.act] = b; });
    const sleep = (ms) => new Promise((r) => setTimeout(r, calm ? ms / 3 : ms));
    const kept = { 1: [0, 0, 0], 2: [0, 0, 0] };                  // the order each side remembers per table
    const kitchen = { 1: "Co:0 Te:0 Bi:0", 2: "Co:0 Te:0 Bi:0" };
    let table = 2;

    const hex = (...b) => b.map((v) => v.toString(16).toUpperCase().padStart(2, "0")).join(" ");
    const bill = (v) => v[0] * 20 + v[1] * 15 + v[2] * 5;
    const lcd = (n, a, b) => { o["l" + n].textContent = a + "\n" + b; };
    const idle = (n) => lcd(n, "System Ready", "Waiting Order..");
    const tag = (n) => { const v = kept[n]; return `tb${n} c${v[0]} t${v[1]} b${v[2]} ${bill(v)}`; };
    const cook = () => { o.lk.textContent = `Table No.1\n${kitchen[1]}\nTable No.2\n${kitchen[2]}`; };

    /* put a message on a link, and light the link while it travels */
    async function pass(k, text, up) {
      const l = box.querySelector(`[data-k=${k}]`);
      l.classList.toggle("up", !!up);
      l.classList.add("live");
      o[k].textContent = text;
      await sleep(650);
      l.classList.remove("live");
    }
    const steps = {
      async send() {
        const v = kept[table] = [qty.coffee, qty.tea, qty.biscuit], n = table;
        o.say.textContent = "The app sends four bytes: table, coffee, tea, biscuits. The ESP32 adds a start byte and a status byte, and the STM32 runs the dispensers and adds up the bill.";
        await pass("udp", hex(n, ...v));
        await pass("ua", hex(255, n, ...v, 0));
        lcd(n, "NEW ORDER:", "TABLE NO: " + n); await sleep(1000);
        for (const [i, name] of ["Coffee", "Tea", "Biscuit"].entries()) if (v[i]) { lcd(n, "Dispensing...", `${name} Qty: ${v[i]}`); await sleep(1000); }
        lcd(n, "ORDER COMPLETED", "Total: Rs. " + bill(v)); await sleep(1500);
        lcd(n, "TB C T B  Rs", `${n}  ${v[0]} ${v[1]} ${v[2]}  ${bill(v)}`);
        return "confirm";
      },
      async confirm() {
        const v = kept[table], n = table;
        o.say.textContent = "The table confirms, and only now does the order go to the kitchen. The ESP32 there turns it into a line of text for the Vega board, which beeps.";
        await Promise.all([pass("now", hex(n, ...v)), pass("ua", hex(255, n, ...v, n)).then(() => lcd(n, "ORDER SENT", tag(n)))]);
        await pass("uk", `${n},${v.join(",")}\\n`);
        kitchen[n] = `C:${v[0]} T:${v[1]} B:${v[2]}`; cook();
        o.buzz.textContent = "beep"; o.buzz.classList.add("on"); await sleep(700);
        o.buzz.textContent = "display, buzzer"; o.buzz.classList.remove("on");
        return "cook";
      },
      async cook() { await status(table + 2, "ORDER PROCESSING", `One byte comes back. ${table + 2} means that table ${table} is being prepared.`); return "done"; },
      async done() {
        const n = table;
        await status(n + 4, "ORDER DONE", `${n + 4} means that table ${n} is done. After a pause the display is ready for the next order.`);
        await sleep(2500); idle(n);
        return "clear";
      },
      async clear() { kitchen[table] = "Co:0 Te:0 Bi:0"; cook(); o.say.textContent = `The cook clears table ${table} from the kitchen display.`; return "send"; }
    };
    async function status(code, text, say) {
      const n = table;
      o.say.textContent = say;
      await pass("now", hex(code), true);
      await pass("ua", hex(255, 1, ...kept[1], code));            // the gateway always repeats table 1 here; the code names the table
      lcd(n, text, tag(n));
    }
    const hint = (k) => Object.keys(act).forEach((a) => act[a].classList.toggle("btn-1", a === k));
    const lock = (v) => box.querySelectorAll("button").forEach((b) => { b.disabled = v; });
    Object.keys(act).forEach((k) => act[k].addEventListener("click", async () => {
      lock(true); hint("");
      const next = await steps[k]();
      lock(false); hint(next);
    }));
    tabs.forEach((b) => b.addEventListener("click", () => { table = +b.dataset.table; choose(tabs, b); hint("send"); }));
    box.querySelectorAll("[data-q]").forEach((b) => b.addEventListener("click", () => {
      const k = b.dataset.q;
      qty[k] = clamp(qty[k] + +b.dataset.d, 0, 9);
      o[k].textContent = qty[k];
      hint("send");
    }));
    hint("send");
  };

  /* ------------------------------------------------ debris simulator: the recorded risk scores */

  demos.risk = (box) => {
    const d = JSON.parse(document.getElementById("debris").textContent), fig = box.querySelector(".demo-fig"), range = box.querySelector("input"), o = outs(box);
    const N = d.objects[0].p.length, LO = 6, HI = 1e5, lg = Math.log10;
    const score = (b, k) => b.p[k] / b.size, grade = (v) => (v < 100 ? "HIGH" : v < 1000 ? "WATCH" : "SAFE");
    const hot = (b) => b.p.some((v) => v < 100 * b.size);        // the objects that reach HIGH are drawn in colour
    const rows = d.objects.map((b) => {
      const tr = o.rows.insertRow(), th = document.createElement("th");
      th.scope = "row";
      th.textContent = `${b.id}, ${(b.size / 100).toFixed(2)} m`;
      tr.appendChild(th);
      const v = tr.insertCell(), c = tr.insertCell();
      v.className = "n";
      return [v, c];
    });
    let X, Y, cur, dots = [];

    function show() {
      const k = +range.value, s = k * d.step;
      o.t.textContent = `${Math.floor(s / 60)} min ${s % 60} s`;
      const target = d.burns.includes(s) ? d.objects.find((b) => score(b, k) < 100) : null;
      o.plan.textContent = target ? `Burn planned against object ${target.id}` : "No burn needed";
      o.plan.className = target ? "on" : "";
      d.objects.forEach((b, i) => {
        const v = score(b, k), g = grade(v);
        rows[i][0].textContent = Math.round(v).toLocaleString("en");
        rows[i][1].textContent = g;
        rows[i][1].className = "g-" + g.toLowerCase();
        if (dots[i]) { dots[i].setAttribute("cx", X(k)); dots[i].setAttribute("cy", Y(v)); }
      });
      if (cur) { cur.setAttribute("x1", X(k)); cur.setAttribute("x2", X(k)); }
      range.setAttribute("aria-valuetext", `${o.t.textContent}. ${o.plan.textContent}`);
    }

    stage(fig, (W) => (W < 520 ? 330 : 400), (svg, W, H) => {
      const L = 42, R = 62, T = 8, B = 40;
      range.style.marginLeft = L - 6 + "px";                     // the slider runs under the plot, half a thumb over each end
      range.style.width = W - L - R + 12 + "px";
      X = (k) => L + (W - L - R) * k / (N - 1);
      Y = (v) => T + (H - T - B) * (lg(HI) - lg(clamp(v, LO, HI))) / (lg(HI) - lg(LO));
      const w = W - L - R;
      el("rect", { class: "bh", x: L, y: Y(100), width: w, height: Y(LO) - Y(100) }, svg);
      el("rect", { class: "bw", x: L, y: Y(1000), width: w, height: Y(100) - Y(1000) }, svg);
      [[10, "10"], [100, "100"], [1000, "1k"], [10000, "10k"], [100000, "100k"]].forEach(([v, t]) => {
        el("line", { class: v === 100 || v === 1000 ? "lim" : "grid", x1: L, x2: W - R, y1: Y(v), y2: Y(v) }, svg);
        el("text", { x: L - 8, y: Y(v) + 4, class: "end" }, svg, t);
      });
      for (let k = 0; k < N; k += 12) el("text", { x: X(k), y: H - B + 20, class: "mid" }, svg, String(k * d.step / 60));
      el("text", { x: X((N - 1) / 2), y: H - 3, class: "mid" }, svg, "Minutes");
      el("text", { x: W - R - 8, y: Y(100) + 19, class: "end b" }, svg, "HIGH");
      el("text", { x: W - R - 8, y: Y(100) - 9, class: "end b" }, svg, "WATCH");
      d.burns.forEach((t) => { const x = X(t / d.step), y = Y(LO); el("path", { class: "burn", d: `M${x - 4} ${y}h8l-4 -9z` }, svg); });
      d.objects.slice().sort((a, b) => hot(a) - hot(b)).forEach((b) => el("path", { class: "ser" + (hot(b) ? " hi" : ""), d: b.p.map((v, k) => `${k ? "L" : "M"}${X(k).toFixed(1)} ${Y(v / b.size).toFixed(1)}`).join("") }, svg));
      let last = -99;                                            // names at the line ends, pushed apart where lines meet
      d.objects.map((b) => [Y(score(b, N - 1)), b]).sort((a, b) => a[0] - b[0]).forEach(([y, b]) => { last = Math.max(y, last + 16); el("text", { x: W - R + 8, y: last + 4, class: hot(b) ? "b" : "" }, svg, "Object " + b.id); });
      cur = el("line", { class: "cur", y1: T, y2: Y(LO) }, svg);
      dots = d.objects.map((b) => el("circle", { r: 4, class: "dot" + (hot(b) ? " hi" : "") }, svg));
      show();
    });
    fig.addEventListener("pointermove", (e) => {
      const r = fig.getBoundingClientRect(), k = Math.round((e.clientX - r.left - 42) / (r.width - 104) * (N - 1));
      if (k >= 0 && k < N && +range.value !== k) { range.value = k; show(); }
    });
    range.addEventListener("input", show);
    show();
  };

  /* ------------------------------------------------ ESP32 synthesiser: the firmware's sums, sample by sample */

  /* renderNoteVoice(), the fourteen drum functions and softclip() of esp32_multi_mode_instrument.ino */
  const firmware = () => {
    const SR = 44100, TAU = 6.2831853, sin = Math.sin, ms = (t) => Math.floor(SR * t / 1000);
    const TONES = [                                              // start level, decay per sample, wave
      [1.25, 0.999965, (p) => sin(p) + 0.12 * sin(2 * p)],
      [1.45, 0.99945, (p) => sin(p) + 0.36 * sin(2 * p) + 0.18 * sin(3 * p)],
      [1.35, 0.99935, (p) => sin(p) + 0.3 * sin(2 * p) + 0.1 * sin(4 * p)],
      [1.1, 0.99972, (p) => sin(p) + 0.55 * sin(2.42 * p) + 0.25 * sin(3.83 * p)]
    ];
    function note(mode, f) {
      const out = [], wave = TONES[mode][2], decay = TONES[mode][1];
      let amp = TONES[mode][0], p = 0;
      for (let n = 0; ; n++) {
        let s = wave(p);
        amp *= decay;
        if (amp < 0.001) return out;
        if (mode && n < 180) s *= n / 180;
        p += TAU * f / SR;
        if (p > TAU) p -= TAU;
        out.push(s * amp * 0.2);
      }
    }

    let seed = 0x12345678;
    const noise = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return ((seed >>> 9) & 0x7fffff) / 4194303 * 2 - 1; };
    const high = () => { let low = 0; return (a) => { const x = noise(); low += a * (x - low); return x - low; }; };
    const osc = () => { let p = 0; return (f) => { p += TAU * f / SR; if (p > TAU) p -= TAU; return p; }; };
    const sq = (p) => (sin(p) >= 0 ? 1 : -1), fall = (t, n) => Math.pow(1 - t, n);
    const tom = (a, b, lv) => (i, t, o, h) => sin(o[0](b + (a - b) * (1 - t) * (1 - t))) * fall(t, 3) * lv + (i < ms(5) ? h[0](0.42) * 0.08 : 0);
    const hat = (lv, n) => (i, t, o, h) => (h[0](0.72) * 0.75 + (sq(o[0](6200)) + sq(o[1](8100))) * 0.12) * fall(t, n) * lv;
    const cymbal = (lv, a, b) => (i, t, o, h) => (h[0](0.67) * 0.72 + sq(o[0](a)) * 0.2 + sq(o[1](b)) * 0.16) * fall(t, 2) * lv;
    const claps = (i) => [[0, 1], [13, 0.75], [27, 0.55]].reduce((e, [at, lv]) => { const k = i - ms(at); return k >= 0 && k < ms(38) ? e + lv - k / ms(38) * lv : e; }, 0);
    const DRUMS = [                                              // name, length in ms, one sample at step i, t from 0 to 1
      ["Kick", 240, (i, t, o, h) => sin(o[0](48 + 105 * (1 - t) * (1 - t))) * fall(t, 4) * 1.1 + h[0](0.55) * (i < ms(7) ? 1 - i / ms(7) : 0) * 0.16],
      ["Snare", 190, (i, t, o, h) => sin(o[0](185)) * fall(t, 3) * 0.32 + h[0](0.38) * fall(t, 2) * 0.85 + (i < ms(9) ? h[1](0.62) * 0.22 : 0)],
      ["Closed Hat", 95, hat(0.46, 5)],
      ["Clap", 170, (i, t, o, h) => h[0](0.45) * claps(i) * 0.62],
      ["Mid Tom", 260, tom(230, 92, 0.68)],
      ["Low Tom", 320, tom(170, 62, 0.76)],
      ["High Tom", 220, tom(330, 135, 0.62)],
      ["Rimshot", 80, (i, t, o, h) => (sq(o[0](920)) * 0.52 + h[0](0.58) * 0.34) * fall(t, 5)],
      ["Crash", 900, cymbal(0.52, 3400, 5300)],
      ["Ride", 520, cymbal(0.34, 2600, 4100)],
      ["Cowbell", 190, (i, t, o, h) => (sq(o[0](540)) * 0.46 + sq(o[1](800)) * 0.38 + (i < ms(5) ? h[0](0.52) * 0.12 : 0)) * fall(t, 3) * 0.62],
      ["Open Hat", 340, hat(0.42, 2)],
      ["Tambourine", 420, (i, t, o, h) => h[0](0.74) * fall(t, 2) * (0.45 + 0.55 * Math.abs(sin(i * 0.021))) * 0.46],
      ["Shaker", 230, (i, t, o, h) => h[0](0.78) * fall(t, 3) * 0.34]
    ];
    function drum(k) {
      const len = ms(DRUMS[k][1]), o = [osc(), osc()], h = [high(), high()], out = [];
      for (let i = 0; i < len; i++) out.push(DRUMS[k][2](i, i / len, o, h) * 0.82);
      return out;
    }
    const clip = (x) => { x = clamp(x, -1, 1); return x - x * x * x / 3; };
    return { SR, note, drum, clip, names: DRUMS.map((d) => d[0]) };
  };

  demos.synth = (box) => {
    const fw = firmware(), SR = fw.SR, FULL = 24500;
    const MODES = ["Flute", "Piano", "Guitar", "Bell", "Drums"];
    const NOTES = [["C4", 261.63], ["D4", 293.66], ["E4", 329.63], ["F4", 349.23], ["G4", 392], ["A4", 440], ["B4", 493.88], ["C5", 523.25], ["D5", 587.33], ["E5", 659.25], ["F5", 698.46], ["G5", 783.99], ["A5", 880], ["C6", 1046.5]];
    const KEYS = [..."ASDFGHJKL;ZXCV"];
    /* the songs of esp32_led_guide_v5.ino: a key, then its beats when it is not one. A beat is 700 ms, the last 60 of them dark */
    const BEAT = 700, GAP = 60, LETTERS = "CDEFGABc", SONGS = [
      ["Jingle Bells", "E E E2 E E E2 E G C D E4 F F F F F E E E E D D E D2 G2 E E E2 E E E2 E G C D E4 F F F F F E E E G G F D C4"],
      ["Happy Birthday", "C.75 C.25 D C F E2 C.75 C.25 D C G F2 C.75 C.25 c A F E D B.75 B.25 A F G F2"],
      ["Twinkle Twinkle", "C C G G A A G2 F F E E D D C2 G G F F E E D2 G G F F E E D2 C C G G A A G2 F F E E D D C2"],
      ["Mary Had a Little Lamb", "E D C D E E E2 D D D2 E G G2 E D C D E E E E D D E D C4"],
      ["Ode to Joy", "E E F G G F E D C C D E E1.5 D.5 D2 E E F G G F E D C C D E D1.5 C.5 C2 D D E C D E.5 F.5 E C D E.5 F.5 E D C D G2 E E F G G F E D C C D E D1.5 C.5 C2"]
    ];
    const bed = box.querySelector(".keys"), fig = box.querySelector(".demo-fig"), vol = box.querySelector("input"), song = box.querySelector("[data-act=song]"), pick = box.querySelector("select");
    const modes = [...box.querySelectorAll("[data-v]")], o = outs(box), cache = new Map(), live = [];
    let mode = 0, last = 0, ac = null, bus, level, timer = null, draw = null;

    /* one key press as the samples of that voice, before the voices are added up */
    function samples(i) {
      const id = mode * 14 + i;
      if (!cache.has(id)) cache.set(id, Float32Array.from(mode === 4 ? fw.drum(i) : fw.note(mode, NOTES[i][1])));
      return cache.get(id);
    }
    const loud = () => FULL * vol.value / 10;
    function ready() {
      if (!ac) {
        const C = window.AudioContext || window.webkitAudioContext;
        if (!C) return false;
        ac = new C();
        bus = ac.createGain(); level = ac.createGain();
        const shape = ac.createWaveShaper(), curve = new Float32Array(4097);
        curve.forEach((_, i) => { curve[i] = fw.clip(i / 2048 - 1); });
        shape.curve = curve;
        bus.connect(shape); shape.connect(level); level.connect(ac.destination);
      }
      if (ac.state === "suspended") ac.resume();
      level.gain.value = loud() / 32768;
      return true;
    }
    const mute = () => { live.forEach((n) => { try { n.stop(); } catch (e) { /* it had ended */ } }); live.length = 0; };
    function screen(text) {
      o.vol.textContent = `VOL ${vol.value}/10`;
      o.mode.textContent = MODES[mode];
      if (text) o.last.textContent = "Last: " + text;
      o.bar.style.width = vol.value * 10 + "%";
      vol.setAttribute("aria-valuetext", `${vol.value} of 10`);
    }
    function play(i) {
      const x = samples(i);
      last = i;
      if (ready()) {
        const b = ac.createBuffer(1, x.length, SR), n = ac.createBufferSource();
        b.copyToChannel(x, 0);
        if (live[i]) try { live[i].stop(); } catch (e) { /* it had ended */ }
        n.buffer = b; n.connect(bus); n.start(); live[i] = n;
      }
      screen(mode === 4 ? fw.names[i] : `Key ${i + 1}`);
      keys[i].classList.add("down");
      setTimeout(() => keys[i].classList.remove("down"), 150);
      if (draw) draw();
    }

    const keys = NOTES.map((_, i) => {
      const k = document.createElement("button");
      k.type = "button";
      k.className = "key-b";
      bed.appendChild(k);
      k.addEventListener("pointerdown", (e) => { if (!e.button) { k.focus({ preventScroll: true }); e.preventDefault(); play(i); } });
      k.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && !e.repeat) { e.preventDefault(); play(i); } });
      k.addEventListener("click", (e) => { if (!e.detail) play(i); });          // a screen reader's press
      return k;
    });
    function label() {
      keys.forEach((k, i) => {
        const n = mode === 4 ? fw.names[i] : NOTES[i][0];
        k.innerHTML = `<i></i><b>${n.replace("Rim", "Rim\u00ad").replace("Cow", "Cow\u00ad").replace("bour", "\u00adbour\u00ad")}</b><kbd>${KEYS[i]}</kbd>`;
        k.setAttribute("aria-label", n);
      });
      bed.classList.toggle("pads", mode === 4);
    }

    stage(fig, (W) => (W < 520 ? 236 : 292), (svg, W, H) => {
      const L = 14, w = W - 28, top = 34, h1 = 44, y2 = top + h1 + 44, h2 = H - y2 - 30, SPAN = Math.round(SR * 0.012);
      const t1 = el("text", { x: L, y: 21, class: "b" }, svg), len = el("text", { x: W - L, y: 21, class: "end" }, svg);
      el("text", { x: L, y: y2 - 13, class: "b" }, svg, "First 12 ms");
      const peak = el("text", { x: W - L, y: y2 - 13, class: "end" }, svg);
      el("line", { class: "zero", x1: L, x2: L + w, y1: top + h1 / 2, y2: top + h1 / 2 }, svg);
      for (let t = 0; t <= 12; t += 2) {
        const x = L + w * t / 12;
        el("line", { class: "grid", x1: x, x2: x, y1: y2, y2: y2 + h2 }, svg);
        el("text", { x, y: H - 9, class: t === 0 ? "" : t === 12 ? "end" : "mid" }, svg, t === 12 ? "12 ms" : String(t));
      }
      el("line", { class: "zero", x1: L, x2: L + w, y1: y2 + h2 / 2, y2: y2 + h2 / 2 }, svg);
      const all = el("path", { class: "env" }, svg), zoom = el("path", { class: "sig" }, svg);
      draw = () => {
        const x = samples(last), g = loud(), N = x.length, s = (v) => Math.trunc(fw.clip(v) * g);
        t1.textContent = `${MODES[mode]}, ${mode === 4 ? fw.names[last].toLowerCase() : NOTES[last][0]}`;
        len.textContent = `${(N / SR).toFixed(2)} s`;
        let up = "", dn = "", max = 0, full = 1;                 // the whole sound: highest and lowest sample behind each pixel
        for (let i = 0; i < N; i++) full = Math.max(full, Math.abs(fw.clip(x[i])) * FULL);     // each sound fills its lane at volume 10
        const cols = Math.floor(w), y1 = (v) => (top + h1 / 2 - v / full * h1 / 2).toFixed(1);
        for (let c = 0; c < cols; c++) {
          let hi = -1e9, lo = 1e9;
          for (let i = Math.floor(c * N / cols); i < Math.floor((c + 1) * N / cols); i++) { const v = s(x[i]); if (v > hi) hi = v; if (v < lo) lo = v; }
          max = Math.max(max, hi, -lo);
          up += `${c ? "L" : "M"}${L + c} ${y1(hi)}`; dn = `L${L + c} ${y1(lo)}` + dn;
        }
        all.setAttribute("d", up + dn + "z");
        let d = "";
        for (let i = 0; i <= SPAN && i < N; i++) d += `${i ? "L" : "M"}${(L + w * i / SPAN).toFixed(1)} ${(y2 + h2 / 2 - s(x[i]) / full * h2 / 2).toFixed(1)}`;
        zoom.setAttribute("d", d);
        peak.textContent = `Peak ${max.toLocaleString("en")}`;
      };
      draw();
    });

    modes.forEach((b, i) => b.addEventListener("click", () => { mute(); mode = i; choose(modes, b); label(); screen("Ready"); if (draw) draw(); }));
    vol.addEventListener("input", () => { if (level) level.gain.value = loud() / 32768; screen(); if (draw) draw(); });
    box.addEventListener("keydown", (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || e.target === pick) return;
      const i = KEYS.indexOf(e.key.toUpperCase());
      if (i >= 0) { e.preventDefault(); play(i); }
    });

    const lamp = (i) => keys.forEach((k, j) => k.classList.toggle("lit", j === i));
    const stop = () => { clearTimeout(timer); timer = null; lamp(-1); song.textContent = "Play the guide"; };
    SONGS.forEach(([n]) => pick.add(new Option(n)));
    pick.addEventListener("change", stop);
    song.addEventListener("click", () => {
      if (timer) { stop(); return; }
      const notes = SONGS[pick.selectedIndex][1].split(" ").map((s) => [LETTERS.indexOf(s[0]), +s.slice(1) || 1]);
      let n = 0;
      song.textContent = "Stop";
      (function next() {
        if (n >= notes.length) { stop(); return; }
        const [key, beats] = notes[n++];
        lamp(key); play(key);
        timer = setTimeout(() => { lamp(-1); timer = setTimeout(next, GAP); }, beats * BEAT - GAP);
      })();
    });
    label(); screen("Ready");
  };

  /* ------------------------------------------------ rock, paper, scissors: from hand landmarks to servo angles */

  demos.hand = (box) => {
    const NAMES = ["Thumb", "Index", "Middle", "Ring", "Little"], WIN = { ROCK: "PAPER", PAPER: "SCISSORS", SCISSORS: "ROCK" };
    const SHAPE = { ROCK: [0, 0, 0, 0, 0], PAPER: [1, 1, 1, 1, 1], SCISSORS: [0, 1, 1, 0, 0] };
    /* the 21 points in MediaPipe's order, four per finger after the wrist, for a stretched and a folded finger */
    const WRIST = [104, 232];
    const OPEN = [[[74, 210], [50, 180], [30, 152], [14, 128]], [[74, 134], [67, 95], [63, 70], [60, 47]], [[101, 128], [101, 84], [101, 56], [101, 31]], [[127, 134], [133, 94], [136, 69], [138, 45]], [[151, 148], [162, 118], [168, 99], [173, 82]]];
    const FOLD = [[[74, 210], [50, 180], [62, 160], [84, 162]], [[74, 134], [72, 102], [82, 111], [81, 121]], [[101, 128], [101, 93], [110, 103], [109, 114]], [[127, 134], [129, 102], [136, 111], [134, 121]], [[151, 148], [156, 121], [161, 129], [158, 137]]];
    const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), fig = box.querySelector(".demo-fig"), o = outs(box);
    const shapes = [...box.querySelectorAll("[data-shape]")];
    let you = SHAPE.ROCK.slice(), bot = SHAPE.PAPER.slice(), shown = [you.slice(), bot.slice()], hands = [], raf = 0;

    const points = (open) => [WRIST, ...NAMES.flatMap((_, f) => OPEN[f].map((p, j) => [0, 1].map((k) => FOLD[f][j][k] + (p[k] - FOLD[f][j][k]) * open[f])))];
    /* _is_finger_open() and _is_thumb_open() of gesture_detector.py */
    function read() {
      const p = points(you);
      return NAMES.map((_, f) => {
        const m = 1 + f * 4, r = f ? dist(p[m + 3], p[m + 1]) / dist(p[m + 1], p[m]) : dist(p[4], p[2]) / dist(p[2], p[0]);
        return { r, open: r > (f ? 0.75 : 0.8) };
      });
    }
    const LINKS = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];

    const rows = NAMES.map((n, f) => {
      const tr = o.rows.insertRow(), th = document.createElement("th"), b = document.createElement("button"), r = tr.insertCell(), c = tr.insertCell();
      th.scope = "row";
      b.type = "button"; b.className = "tog"; b.textContent = n;
      b.addEventListener("click", () => { you[f] = 1 - you[f]; update(); });
      th.appendChild(b); tr.prepend(th);
      r.className = "n";
      return [b, r, c];
    });

    function paint() {
      hands.forEach((g, h) => {
        const p = points(shown[h]);
        g.lines.forEach((l, i) => { const [a, b] = LINKS[i]; l.setAttribute("x1", p[a][0]); l.setAttribute("y1", p[a][1]); l.setAttribute("x2", p[b][0]); l.setAttribute("y2", p[b][1]); });
        g.dots.forEach((d, i) => { d.setAttribute(g.sq ? "x" : "cx", p[i][0] - (g.sq ? 4 : 0)); d.setAttribute(g.sq ? "y" : "cy", p[i][1] - (g.sq ? 4 : 0)); });
      });
    }
    function glide() {
      cancelAnimationFrame(raf);
      const goal = [you, bot];
      let moving = false;
      shown.forEach((s, h) => s.forEach((v, f) => { const d = goal[h][f] - v; if (calm || Math.abs(d) < 0.02) s[f] = goal[h][f]; else { s[f] = v + d * 0.2; moving = true; } }));
      paint();
      if (moving) raf = requestAnimationFrame(glide);
    }
    function update() {
      const f = read(), open = f.map((x) => +x.open), name = Object.keys(SHAPE).find((k) => SHAPE[k].every((v, i) => v === open[i]));
      f.forEach((x, i) => {
        rows[i][0].setAttribute("aria-pressed", x.open);
        rows[i][1].textContent = x.r.toFixed(2);
        rows[i][2].textContent = x.open ? "Open" : "Folded";
        rows[i][2].className = x.open ? "on" : "";
      });
      shapes.forEach((b) => b.setAttribute("aria-pressed", b.dataset.shape === name));
      if (name) bot = SHAPE[WIN[name]].slice();
      o.say.innerHTML = name ? `<b>${name}.</b> The Pi sends <code>${WIN[name]}</code>, and the ESP32 sets the five fingers and answers <code>OK</code>.` : "<b>No match.</b> The Pi sends nothing and looks at the next frame.";
      if (hands[1]) hands[1].deg.forEach((t, i) => { t.textContent = (bot[i] ? 40 : 120) + "°"; });
      glide();
    }

    stage(fig, (W) => Math.round(Math.min(W / 2, 250) * 1.36) + 6, (svg, W, H) => {
      const k = Math.min(W / 2, 250) / 200, at = [(W / 2 - 200 * k) / 2, W / 2 + (W / 2 - 200 * k) / 2];
      hands = at.map((x, h) => {
        const g = el("g", { transform: `translate(${x} 0) scale(${k})`, class: h ? "bot" : "you" }, svg);
        const lines = LINKS.map(() => el("line", {}, g)), dots = Array.from({ length: 21 }, () => (h ? el("rect", { width: 8, height: 8 }, g) : el("circle", { r: 4.2 }, g)));
        el("text", { x: 104, y: 262, class: "mid b", style: `font-size:${15 / k}px` }, g, h ? "Robot" : "Player");
        const deg = h ? OPEN.map((p, f) => el("text", { x: p[3][0] + (f ? 0 : 6), y: p[3][1] - 11, class: "mid", style: `font-size:${12.5 / k}px` }, g)) : [];
        return { lines, dots, deg, sq: h };
      });
      update();
    });
    shapes.forEach((b) => b.addEventListener("click", () => { you = SHAPE[b.dataset.shape].slice(); update(); }));
  };

  /* ------------------------------------------------ two-servo plotter: the arm of PenPlotterSquare.ino */

  demos.plotter = (box) => {
    const BASE = [-10, 10], ARM = 9, ROD = 10, STEP = 0.15, rad = Math.PI / 180, hyp = Math.hypot;
    const fig = box.querySelector(".demo-fig"), go = box.querySelector("[data-act=draw]"), modes = [...box.querySelectorAll("[data-m]")], o = outs(box);
    /* solveServoAngles(): the angle each servo needs for a pen position in centimetres */
    const solve = (x, y) => BASE.map((b, i) => {
      const r = hyp(x - b, y), a = Math.acos((ARM * ARM + r * r - ROD * ROD) / (2 * ARM * r)) / rad;
      return Math.atan2(y, x - b) / rad + (i ? -a : a);
    });
    /* and back: where the pen ends up for two servo angles */
    function pen(t) {
      const e = t.map((a, i) => [BASE[i] + ARM * Math.cos(a * rad), ARM * Math.sin(a * rad)]), dx = e[1][0] - e[0][0], dy = e[1][1] - e[0][1], d = hyp(dx, dy), h = Math.sqrt(ROD * ROD - d * d / 4);
      return { e, p: [(e[0][0] + e[1][0]) / 2 + dy / d * h, (e[0][1] + e[1][1]) / 2 - dx / d * h] };
    }
    const want = [[-1, 5]];                                      // drawSquare(): lines cut into steps of 1.5 mm
    [[1, 5], [1, 7], [-1, 7], [-1, 5]].forEach(([x, y]) => {
      const [a, b] = want[want.length - 1], n = Math.max(1, Math.trunc(hyp(x - a, y - b) / STEP));
      for (let i = 1; i <= n; i++) want.push([a + (x - a) * i / n, b + (y - b) * i / n]);
    });
    const runs = [true, false].map((whole) => want.map(([x, y]) => pen(solve(x, y).map((a) => (whole ? Math.round(a) : a)))));
    const off = runs.map((r) => r.map((q, i) => hyp(q.p[0] - want[i][0], q.p[1] - want[i][1]) * 10));
    let run = 0, at = want.length - 1, timer = 0, show = null;

    stage(fig, (W) => (W < 560 ? 258 + Math.min(W - 20, 280) : 330), (svg, W, H) => {
      const small = W < 560, w1 = small ? W : W * 0.56, k = Math.min(w1 / 23, 22), x0 = w1 / 2, y0 = small ? 176 : H - 74, X = (x) => x0 + x * k, Y = (y) => y0 - y * k;
      const s = small ? Math.min(W - 20, 280) : Math.min(W * 0.4, H - 46), z = s / 2.6, bx = small ? (W - s) / 2 : W - s, by = small ? 230 : 6, U = (x) => bx + s / 2 + x * z, V = (y) => by + s / 2 - (y - 6) * z;
      el("path", { class: "frame", d: `M${X(-11.2)} ${Y(0)}H${X(11.2)}` }, svg);
      const sq = (P, Q) => `M${P(-1)} ${Q(5)}H${P(1)}V${Q(7)}H${P(-1)}z`;
      if (!small) el("path", { class: "lens", d: `M${X(1.3)} ${Y(7.3)}L${bx} ${by}M${X(1.3)} ${Y(4.7)}L${bx} ${by + s}` }, svg);
      el("rect", { class: "win", x: X(-1.3), y: Y(7.3), width: 2.6 * k, height: 2.6 * k }, svg);
      el("rect", { class: "sheet", x: bx, y: by, width: s, height: s }, svg);
      el("path", { class: "want", d: sq(U, V) }, svg);
      const trail = el("path", { class: "trail" }, svg), mini = el("path", { class: "trail thin" }, svg);
      const rods = el("path", { class: "rod" }, svg), arms = el("path", { class: "arm" }, svg);
      BASE.forEach((b, i) => { el("rect", { class: "servo", x: X(b) - 13, y: Y(0) - 11, width: 26, height: 30 }, svg); el("text", { x: X(b) + (i ? 13 : -13), y: Y(0) + 38, class: i ? "end" : "" }, svg, i ? "Right servo" : "Left servo"); });
      const joints = [0, 1, 2, 3].map(() => el("circle", { r: 4, class: "joint" }, svg)), tip = el("circle", { r: 5, class: "tip-p" }, svg), tip2 = el("circle", { r: 6, class: "tip-p" }, svg);
      const deg = [0, 1].map(() => el("text", { class: "mid b" }, svg));
      el("text", { x: bx + s / 2, y: by + s + 20, class: "mid" }, svg, "2 cm square, enlarged");
      show = () => {
        const path = runs[run], q = path[at], line = (P, Q) => path.slice(0, at + 1).map((r, i) => `${i ? "L" : "M"}${P(r.p[0]).toFixed(1)} ${Q(r.p[1]).toFixed(1)}`).join("");
        trail.setAttribute("d", line(U, V)); mini.setAttribute("d", line(X, Y));
        arms.setAttribute("d", q.e.map((e, i) => `M${X(BASE[i])} ${Y(0)}L${X(e[0])} ${Y(e[1])}`).join(""));
        rods.setAttribute("d", q.e.map((e) => `M${X(e[0])} ${Y(e[1])}L${X(q.p[0])} ${Y(q.p[1])}`).join(""));
        [[BASE[0], 0], [BASE[1], 0], q.e[0], q.e[1]].forEach((e, i) => { joints[i].setAttribute("cx", X(e[0])); joints[i].setAttribute("cy", Y(e[1])); });
        tip.setAttribute("cx", X(q.p[0])); tip.setAttribute("cy", Y(q.p[1]));
        tip2.setAttribute("cx", U(q.p[0])); tip2.setAttribute("cy", V(q.p[1]));
        solve(...want[at]).forEach((a, i) => { deg[i].textContent = (run ? a.toFixed(1) : Math.round(a)) + "°"; deg[i].setAttribute("x", X(q.e[i][0])); deg[i].setAttribute("y", Y(q.e[i][1]) - 12); });
      };
      show();
    });
    const tell = () => { const e = off[run], w = Math.max(...e); o.say.innerHTML = run ? "<b>Exact angles.</b> The pen follows the square, so the geometry is right." : `<b>Whole degrees.</b> The pen ends up as much as ${w.toFixed(1)} mm off the line, ${(e.reduce((a, b) => a + b) / e.length).toFixed(1)} mm on average.`; };
    const halt = () => { clearInterval(timer); timer = 0; };
    modes.forEach((b, i) => b.addEventListener("click", () => { halt(); run = i; at = want.length - 1; choose(modes, b); tell(); if (show) show(); }));
    go.addEventListener("click", () => {
      halt();
      if (calm) { at = want.length - 1; show(); return; }
      at = 0; show();
      timer = setInterval(() => { at++; show(); if (at >= want.length - 1) halt(); }, 75);
    });
    tell();
  };

  document.querySelectorAll("[data-demo]").forEach((n) => demos[n.dataset.demo](n));
})();
