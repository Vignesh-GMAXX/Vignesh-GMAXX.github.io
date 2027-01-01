/* Waveform viewer. Reads the JSON that src/traces/make_traces.py extracts from
   simulator output. Two kinds of trace share one cursor and one set of controls:

   pipe   the five stages of the RV32I core, one column per clock. The column under
          the cursor is filled, and pointing at an instruction follows it through
          every stage.
   wave   bits, buses and voltages against time, with the value at the cursor beside each name.

   Markup: <figure class="trace" data-trace="NAME"> with .trace-port, .trace-ctl and
   either .trace-read (pipe) or .trace-note (wave). Data: <script id="trace-NAME">. */
(function () {
  "use strict";

  const NS = "http://www.w3.org/2000/svg";
  const calm = window.matchMedia("(prefers-reduced-motion: reduce)");
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

  function el(tag, attrs, parent, text) {
    const n = document.createElementNS(NS, tag);
    for (const k in attrs) n.setAttribute(k, attrs[k]);
    if (text != null) n.textContent = text;
    if (parent) parent.appendChild(n);
    return n;
  }

  /* one bus segment, with the pointed ends of a waveform window */
  function hex(x0, x1, y0, y1, s) {
    const m = (y0 + y1) / 2;
    s = Math.min(s, (x1 - x0) / 2);
    return `M${x0} ${m}L${x0 + s} ${y0}H${x1 - s}L${x1} ${m}L${x1 - s} ${y1}H${x0 + s}Z`;
  }

  /* one single-bit row, drawn as levels with vertical edges */
  function level(segs, x, y0, y1) {
    let p = "";
    segs.forEach(([a, b, v], i) => {
      const y = v === 1 ? y0 : v === 0 ? y1 : (y0 + y1) / 2;
      p += (i ? "V" + y : "M" + x(a) + " " + y) + "H" + x(b);
    });
    return p;
  }

  class Trace {
    constructor(root) {
      this.root = root;
      this.d = JSON.parse(document.getElementById("trace-" + root.dataset.trace).textContent);
      this.pipe = "stages" in this.d;
      this.port = root.querySelector(".trace-port");
      this.range = root.querySelector("input[type=range]");
      this.playBtn = root.querySelector("[data-act=play]");
      this.out = {};
      root.querySelectorAll("[data-out]").forEach((n) => { this.out[n.dataset.out] = n; });
      this.last = this.pipe ? this.d.cycles - 1 : Math.round((this.d.t1 - this.d.t0) / this.d.step) - (this.d.unit === "cycle" ? 1 : 0);
      this.c = clamp(+(root.dataset.at || 0), 0, this.last);
      this.follow = null;
      this.timer = null;
      this.W = 0;                                                // nothing drawn yet; a viewer in a closed tab waits for its width
      this.range.max = this.last;
      if (this.pipe) this.registers();
      this.phases();
      this.controls();
      this.layout();
      new ResizeObserver(() => { if (Math.abs(this.port.clientWidth - this.W) > 1) this.layout(); }).observe(this.port);
      fontsIn.then(() => this.layout());
      if (this.playBtn && root.hasAttribute("data-autoplay") && !calm.matches) this.autoplay();
    }

    /* ---------------------------------------------------------- drawing */

    layout() {
      const W = this.port.clientWidth;
      if (!W) return;
      this.W = W;
      this.port.textContent = "";
      this.svg = el("svg", { width: W, "aria-hidden": "true", focusable: "false" }, this.port);
      this.scroll = el("g", { class: "t-scroll instant" }, this.svg);
      const probe = el("text", { class: "t-bus", x: -999 }, this.svg, "0000000000");
      this.cw = probe.getComputedTextLength() / 10 || 6.4;
      probe.remove();
      if (this.pipe) this.drawPipe(W); else this.drawWave(W);
      this.go(this.c, true);
      requestAnimationFrame(() => requestAnimationFrame(() => this.scroll.classList.remove("instant")));
    }

    drawPipe(W) {
      const d = this.d, small = W < 620;
      const LW = small ? 44 : 64, H = 42, G = 7;
      const U = (W - LW) / Math.max(3, Math.round((W - LW) / (small ? 86 : 98)));   // whole columns only
      const total = d.cycles * U;
      Object.assign(this, { LW, U, vis: W - LW, total });
      this.anchor = Math.floor(((W - LW) * (small ? 0.24 : 0.36)) / U) * U;
      const X = (c) => LW + c * U, names = [];
      const fit = (s) => (s.length * this.cw > U - 14 ? s.replace(/, /g, ",") : s);   // x6,x0,+16 in a narrow column
      let y = 18;

      for (let c = 0; c < d.cycles; c++) {
        el("text", { x: X(c) + U / 2, y: 10, class: "t-num" }, this.scroll, c);
        el("line", { x1: X(c), x2: X(c), y1: y, y2: 9999, class: "t-tick" }, this.scroll);
      }

      const clk = [];
      for (let c = 0; c < d.cycles; c++) clk.push([c, c + 0.5, 1], [c + 0.5, c + 1, 0]);
      el("path", { d: level(clk, X, y + 3, y + 17), class: "t-line" }, this.scroll);
      names.push(["clk", y + 14]);
      y += 20 + G;

      this.at = {};
      this.byId = new Map();
      for (const stage in d.stages) {
        const seq = d.stages[stage];
        this.at[stage] = [];
        for (let c = 0; c < seq.length;) {
          let e = c + 1;
          while (e < seq.length && seq[e] === seq[c]) e++;
          if (seq[c] < 0) e = c + 1;
          const id = seq[c], g = el("g", { class: "t-cell", "data-c": c }, this.scroll);
          el("path", { d: hex(X(c), X(e), y, y + H, 6), class: "t-hex" }, g);
          const cx = (X(c) + X(e)) / 2;
          if (id < 0) {
            g.classList.add("bubble");
            el("text", { x: cx, y: y + H / 2 + 4, class: "t-arg" }, g, "bubble");
          } else {
            const [op, ...rest] = d.ins[id].split(" ");
            el("text", { x: cx, y: y + 17, class: "t-op" }, g, op);
            el("text", { x: cx, y: y + 32, class: "t-arg" }, g, fit(rest.join(" ")));
            g.dataset.id = id;
            if (!this.byId.has(id)) this.byId.set(id, []);
            this.byId.get(id).push(g);
          }
          for (let k = c; k < e; k++) this.at[stage][k] = g;
          c = e;
        }
        names.push([stage, y + H / 2 + 4]);
        y += H + G;
      }

      let run = 0;
      const flat = (a, b, yy) => { if (b > a) el("line", { x1: X(a), x2: X(b), y1: yy, y2: yy, class: "t-dim" }, this.scroll); };
      d.fwd.forEach((f, c) => {
        if (!f) return;
        flat(run, c, y + 12);
        run = c + 1;
        const g = el("g", { class: "t-fwd" }, this.scroll);
        el("path", { d: hex(X(c), X(c + 1), y, y + 24, 5), class: "t-hex" }, g);
        el("text", { x: X(c) + U / 2, y: y + 16, class: "t-bus" }, g, f.map(([r, s]) => `x${r} ← ${s}`).join(", "));
      });
      flat(run, d.cycles, y + 12);
      names.push(["forward", y + 16]);
      y += 24 + G + 2;

      const bits = (list) => d.stages.IF.map((_, c) => [c, c + 1, list.includes(c) ? 1 : 0]);
      if (d.stall.length) {
        el("path", { d: level(bits(d.stall), X, y, y + 16), class: "t-line" }, this.scroll);
        names.push(["stall", y + 13]);
        y += 16 + G + 2;
      }
      el("path", { d: level(bits(d.flush), X, y, y + 16), class: "t-line" }, this.scroll);
      names.push(["flush", y + 13]);
      y += 18;

      this.svg.setAttribute("height", y);
      this.scroll.querySelectorAll(".t-tick").forEach((n) => n.setAttribute("y2", y));
      el("rect", { x: 0, y: 0, width: LW - 6, height: y, class: "t-mask" }, this.svg);
      names.forEach(([t, yy]) => el("text", { x: 0, y: yy, class: "t-name" }, this.svg, small && t === "forward" ? "fwd" : t));
    }

    drawWave(W) {
      const d = this.d, small = W < 620, cyc = d.unit === "cycle";
      const LW = small ? 124 : 196, steps = (d.t1 - d.t0) / d.step;
      const U = Math.max((W - LW - 2) / steps, cyc ? 66 : (small ? 17 : 21) * (d.step / 5));
      const total = steps * U;
      Object.assign(this, { LW, U, vis: W - LW, total, anchor: (W - LW) * 0.45 });
      const X = (t) => LW + ((t - d.t0) / d.step) * U;
      let y = 16, group = null;
      this.vals = [];
      this.words = [];

      let every = d.tick || (cyc ? 1 : d.step * (U / d.step * 20 < 44 ? 8 : 4));
      while (!cyc && (every / d.step) * U < 44) every *= 2;                          // room for "14 ns"
      const grid = el("g", {}, this.scroll);
      for (let t = d.t0; t <= d.t1 - (cyc ? 1 : 0); t += every) {
        el("text", { x: X(t) + (cyc ? U / 2 : 0), y: 9, class: "t-num", style: cyc ? "" : t === d.t0 ? "text-anchor:start" : X(t) + 20 > LW + total ? "text-anchor:end" : "" }, grid, cyc ? t : t + " ns");
        el("line", { x1: X(t), x2: X(t), y1: 15, y2: 9999, class: "t-tick" }, grid);
      }

      const fixed = [];
      d.rows.forEach((r) => {
        if (r.g !== group) {
          group = r.g;
          y += 14;
          fixed.push(["t-group", group, 0, y + 5]);
          y += 16;
        }
        const segs = r.w.map(([t, v], i) => [t, i + 1 < r.w.length ? r.w[i + 1][0] : d.t1, v]);
        const h = r.k === "bit" ? 18 : r.k === "ana" ? 64 : 24;
        if (r.k === "bit") {
          el("path", { d: level(segs, X, y, y + h), class: "t-line" }, this.scroll);
        } else if (r.k === "ana") {
          const Y = (v) => y + (h * (r.hi - v)) / (r.hi - r.lo);
          (r.ref || []).forEach((v) => el("line", { x1: LW, x2: LW + total, y1: Y(v), y2: Y(v), class: "t-tick", "stroke-dasharray": "3 4" }, this.scroll));
          el("path", { d: r.w.map(([t, v], i) => (i ? "L" : "M") + X(t).toFixed(1) + " " + Y(v).toFixed(1)).join(""), class: "t-line" }, this.scroll);
        } else {
          segs.forEach(([a, b, v]) => {
            const x0 = X(a), x1 = X(b);
            if (v === "x") {
              el("line", { x1: x0, x2: x1, y1: y + h / 2, y2: y + h / 2, class: "t-dim" }, this.scroll);
              return;
            }
            el("path", { d: hex(x0, x1, y, y + h, 5), class: "t-hex" }, this.scroll);
            const w = v.length * this.cw + 9;
            if (w < x1 - x0) this.words.push({ x0, x1, w, n: el("text", { y: y + h / 2 + 4, class: "t-bus" }, this.scroll, v) });
          });
        }
        fixed.push(["t-name", r.n, 0, y + h / 2 + 4]);
        this.vals.push({ r, y: y + h / 2 + 4 });
        y += h + 9;
      });
      y += 2;
      this.svg.setAttribute("height", y);
      grid.querySelectorAll(".t-tick").forEach((n) => n.setAttribute("y2", y));
      const cur = el("g", { class: "t-cur" }, this.scroll);
      el("line", { y1: 14, y2: y, class: "t-cursor" }, cur);
      this.cur = cur;
      el("rect", { x: 0, y: 0, width: LW - 8, height: y, class: "t-mask" }, this.svg);
      fixed.forEach(([cls, t, x, yy]) => el("text", { x, y: yy, class: cls, style: small && cls === "t-name" ? "font-size:9.5px" : "" }, this.svg, t));
      this.vals.forEach((v) => { v.n = el("text", { x: LW - 16, y: v.y, class: "t-val", style: small ? "font-size:9.5px" : "" }, this.svg, ""); });
    }

    /* ---------------------------------------------------------- cursor */

    go(c, instant) {
      this.c = c = clamp(Math.round(c), 0, this.last);
      if (this.range.value !== String(c)) this.range.value = c;
      if (!this.svg) return;
      const off = clamp(c * this.U - this.anchor, 0, Math.max(0, this.total - this.vis));
      if (instant) this.scroll.classList.add("instant");
      this.scroll.setAttribute("style", `transform:translateX(${-off}px)`);
      if (this.pipe) this.readPipe(c); else this.readWave(c, off);
    }

    readPipe(c) {
      const d = this.d;
      this.scroll.querySelectorAll(".t-cell.now").forEach((n) => n.classList.remove("now"));
      for (const s in this.at) this.at[s][c].classList.add("now");
      const f = d.fwd[c], w = d.wb[c];
      const hazard = d.stall.includes(c) ? "load-use, one-cycle stall"
        : d.taken.includes(c) ? "branch taken, two flushed"
        : d.flush.includes(c) ? "jump, two flushed" : "none";
      const fwd = f ? f.map(([r, s]) => `x${r}, from ${s}`).join("; ") : "none";
      const wb = w ? `x${w[0]} = ${w[1]}` : "none";
      this.say({ cycle: `${c} of ${this.last}`, fwd, wb, hazard });
      const names = Object.keys(d.stages).map((s) => `${s} ${d.stages[s][c] < 0 ? "bubble" : d.ins[d.stages[s][c]]}`);
      this.range.setAttribute("aria-valuetext", `Cycle ${c}: ${names.join(", ")}. Forwarding: ${fwd}. Written back: ${wb}. Hazard: ${hazard}.`);
      if (this.bars) {
        this.bars.forEach((b, i) => {
          const v = this.regs[c][i];
          b.li.style.setProperty("--v", v == null ? 0 : v / this.max);
          b.b.textContent = v == null ? "–" : v;
          b.li.classList.toggle("hit", !!w && w[0] === i + 1);
        });
      }
    }

    readWave(c, off) {
      const d = this.d, cyc = d.unit === "cycle", t = d.t0 + c * d.step;
      this.words.forEach(({ x0, x1, w, n }) => {                 // a bus value sits in the middle of the part that shows
        const a = Math.max(x0, off + this.LW), b = Math.min(x1, off + this.LW + this.vis);
        n.setAttribute("x", (b - a > w ? a + b : x0 + x1) / 2);
      });
      this.cur.setAttribute("transform", `translate(${this.LW + (c + (cyc ? 0.25 : 0)) * this.U} 0)`);
      this.vals.forEach(({ r, n }) => {
        let v = r.w[0][1], i = 0;
        while (i + 1 < r.w.length && r.w[i + 1][0] <= t + (cyc ? 0.25 : 1e-6)) i++;
        v = r.w[i][1];
        if (r.k === "ana") {
          const next = r.w[i + 1];
          if (next) v += ((next[1] - v) * (t - r.w[i][0])) / (next[0] - r.w[i][0]);
          v = v.toFixed(3);
        }
        n.textContent = v == null ? "x" : v;
      });
      let note = d.notes[0];
      for (const k of d.notes) if (k[0] <= t + 1e-6) note = k;
      const when = cyc ? `Cycle ${t}` : `${+t.toFixed(2)} ns`;
      if (this.out.when) this.out.when.textContent = when;
      if (this.out.note) this.out.note.textContent = note[1];
      this.range.setAttribute("aria-valuetext", `${when}. ${note[1]}`);
      this.root.querySelectorAll("[data-act=prev]").forEach((b) => { b.disabled = c === 0; });
      this.root.querySelectorAll("[data-act=next]").forEach((b) => { b.disabled = t + d.step / 2 > d.notes[d.notes.length - 1][0]; });
    }

    say(o) { for (const k in o) if (this.out[k]) this.out[k].textContent = o[k]; }

    /* values of x1 to x5 after each clock, from the write-back port */
    registers() {
      const box = this.root.querySelector(".regs");
      if (!box) return;
      const now = [null, null, null, null, null];
      this.regs = this.d.wb.map((w) => { if (w && w[0] <= 5) now[w[0] - 1] = w[1]; return now.slice(); });
      this.max = Math.max(...this.regs.flat().filter((v) => v != null));
      this.bars = [...box.children].map((li) => ({ li, b: li.querySelector("b") }));
    }

    phases() {
      const box = this.root.querySelector(".t-phases");
      if (!box || !this.d.phases) return;
      this.d.phases.forEach(([c, t]) => {
        const s = document.createElement("span");
        s.textContent = t;
        s.style.left = (100 * c) / this.last + "%";
        box.appendChild(s);
      });
    }

    /* ---------------------------------------------------------- controls */

    controls() {
      const act = {
        play: () => (this.timer ? this.pause() : this.play()),
        prev: () => { this.pause(); this.go(this.pipe ? this.c - 1 : this.event(-1)); },
        next: () => { this.pause(); this.go(this.pipe ? this.c + 1 : this.event(1)); }
      };
      this.root.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", act[b.dataset.act]));
      this.range.addEventListener("input", () => { this.pause(); this.go(+this.range.value); });

      let from = null;
      const p = this.port;
      p.addEventListener("pointerdown", (e) => {
        if (e.button) return;
        from = { x: e.clientX, c: this.c, moved: false, cell: e.target.closest(".t-cell") };
      });
      p.addEventListener("pointermove", (e) => {
        if (from) {
          const dx = e.clientX - from.x;
          if (!from.moved && Math.abs(dx) > 5) { from.moved = true; p.setPointerCapture(e.pointerId); p.classList.add("drag"); this.pause(); }
          if (from.moved) this.go(from.c - dx / this.U);
        } else if (this.pipe && e.pointerType === "mouse") {
          const g = e.target.closest(".t-cell");
          this.mark(g && g.dataset.id ? +g.dataset.id : null);
        }
      });
      const up = (e) => {
        if (from && !from.moved && e.type === "pointerup") {
          this.pause();
          if (from.cell) { this.go(+from.cell.dataset.c); this.mark(from.cell.dataset.id ? +from.cell.dataset.id : null); }
          else if (!this.pipe) {
            const off = clamp(this.c * this.U - this.anchor, 0, Math.max(0, this.total - this.vis));
            const x = e.clientX - p.getBoundingClientRect().left - this.LW + off;
            if (x > 0) this.go(x / this.U - (this.d.unit === "cycle" ? 0.5 : 0));
          }
        }
        from = null; p.classList.remove("drag");
      };
      p.addEventListener("pointerup", up);
      p.addEventListener("pointercancel", up);
      p.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse" && !from) this.mark(null); });
    }

    /* jump to the previous or next described event */
    event(dir) {
      const d = this.d, t = d.t0 + this.c * d.step, at = d.notes.map((n) => n[0]);
      const near = d.step / 2, to = dir > 0 ? at.find((a) => a > t + near) : [...at].reverse().find((a) => a < t - near);
      return to == null ? this.c : (to - d.t0) / d.step;
    }

    mark(id) {
      if (id === this.follow) return;
      if (this.follow != null) (this.byId.get(this.follow) || []).forEach((n) => n.classList.remove("same"));
      this.follow = id;
      if (id != null) (this.byId.get(id) || []).forEach((n) => n.classList.add("same"));
    }

    label(state) {
      if (!this.playBtn) return;
      this.playBtn.dataset.state = state;
      this.playBtn.querySelector("span").textContent = { pause: "Pause", play: "Play", again: "Replay" }[state];
      this.playBtn.querySelector("path").setAttribute("d", state === "pause" ? "M4 3h3v10H4zM9 3h3v10H9z" : "M4 2.5v11l9-5.5z");
    }

    play() {
      if (this.c >= this.last) this.go(0, true);
      this.label("pause");
      this.mark(null);
      this.scroll.classList.remove("instant");
      this.timer = setInterval(() => {
        if (document.hidden || this.offscreen) return;
        this.go(this.c + 1);
        if (this.c >= this.last) { clearInterval(this.timer); this.timer = null; this.label("again"); }
      }, 950);
    }

    pause() {
      if (!this.timer) return;
      clearInterval(this.timer);
      this.timer = null;
      this.label("play");
    }

    autoplay() {
      let started = false;
      new IntersectionObserver((es) => {
        this.offscreen = !es[es.length - 1].isIntersecting;
        if (!this.offscreen && !started) { started = true; this.play(); }
      }, { threshold: 0.3 }).observe(this.port);
    }
  }

  document.querySelectorAll(".trace[data-trace]").forEach((n) => { n.trace = new Trace(n); });
})();
