/* Behaviour shared by every page: menu, theme, tabs, figure zoom, table of contents,
   copy button and chart tooltips. Everything here is an enhancement; pages read and
   link correctly without it. */
(function () {
  "use strict";
  const root = document.documentElement;
  const $ = (s, n) => (n || document).querySelector(s);
  const $$ = (s, n) => [...(n || document).querySelectorAll(s)];

  /* menu on small screens */
  const menu = $(".menu-btn"), nav = $(".nav");
  if (menu && nav) {
    const set = (open) => {
      nav.classList.toggle("open", open); root.classList.toggle("menu", open);
      menu.setAttribute("aria-expanded", open); menu.textContent = open ? "Close" : "Menu";
      if (window.Motion) Motion.wake();                // the header takes the page's own colours back
    };
    menu.addEventListener("click", () => set(!nav.classList.contains("open")));
    nav.addEventListener("click", (e) => { if (e.target.closest("a")) set(false); });
    nav.addEventListener("focusout", (e) => { if (root.classList.contains("menu") && e.relatedTarget && !e.relatedTarget.closest(".top")) set(false); });
    matchMedia("(min-width: 761px)").addEventListener("change", (e) => { if (e.matches) set(false); });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && nav.classList.contains("open")) { set(false); menu.focus(); }
    });
  }

  /* theme: dark until the visitor chooses (base.html sets it; without it the system would decide) */
  const theme = $(".theme");
  if (theme) {
    const dark = () => (root.dataset.theme ? root.dataset.theme === "dark" : matchMedia("(prefers-color-scheme: dark)").matches);
    const name = () => theme.setAttribute("aria-label", dark() ? "Switch to light theme" : "Switch to dark theme");
    theme.addEventListener("click", () => {
      root.dataset.theme = dark() ? "light" : "dark";
      try { localStorage.setItem("gv-theme", root.dataset.theme); } catch (e) { /* private mode */ }
      name();
      document.dispatchEvent(new Event("gv-theme"));
    });
    name();
  }

  /* tabs */
  $$("[data-tabs]").forEach((box) => {
    const tabs = $$('[role="tab"]', box), panels = tabs.map((t) => document.getElementById(t.getAttribute("aria-controls")));
    const pick = (n, focus) => {
      tabs.forEach((t, i) => { t.setAttribute("aria-selected", i === n); t.tabIndex = i === n ? 0 : -1; panels[i].hidden = i !== n; });
      if (focus) tabs[n].focus();
    };
    tabs.forEach((t, i) => {
      t.addEventListener("click", () => pick(i));
      t.addEventListener("keydown", (e) => {
        const to = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
        if (to == null) return;
        e.preventDefault();
        pick((to + tabs.length) % tabs.length, true);
      });
    });
    pick(0);
  });

  /* figure zoom */
  const zooms = $$(".zoom");
  if (zooms.length && window.HTMLDialogElement) {
    const box = document.createElement("dialog");
    box.className = "lb";
    box.innerHTML = '<img alt=""><p></p><button type="button" class="btn btn-s">Close</button>';
    document.body.appendChild(box);
    const img = $("img", box), cap = $("p", box);
    zooms.forEach((z) => z.addEventListener("click", () => {
      const src = $("img", z), fc = $("figcaption", z.closest("figure"));
      img.src = z.dataset.full || src.currentSrc || src.src;
      img.alt = src.alt;
      cap.textContent = fc ? fc.textContent : "";
      box.setAttribute("aria-label", src.alt);
      box.showModal();
    }));
    box.addEventListener("click", (e) => { if (e.target !== cap) box.close(); });
  }

  /* table of contents: mark the section being read */
  const links = $$(".toc a");
  if (links.length && "IntersectionObserver" in window) {
    const heads = links.map((a) => document.getElementById(a.hash.slice(1)));
    const mark = () => {
      let n = 0;
      heads.forEach((h, i) => { if (h && h.getBoundingClientRect().top < innerHeight * 0.34) n = i; });
      if (innerHeight + scrollY > document.documentElement.scrollHeight - 4) n = heads.length - 1;
      links.forEach((a, i) => (i === n ? a.setAttribute("aria-current", "true") : a.removeAttribute("aria-current")));
    };
    let queued = false;
    addEventListener("scroll", () => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => { queued = false; mark(); });
    }, { passive: true });
    mark();
  }

  /* the résumé page */
  $$("[data-print]").forEach((b) => b.addEventListener("click", () => window.print()));

  /* copy email */
  $$("[data-copy]").forEach((b) => b.addEventListener("click", async () => {
    const was = b.textContent;
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      b.textContent = "Copied";
    } catch (e) {
      const a = $(b.dataset.from), r = document.createRange();
      r.selectNodeContents(a);
      getSelection().removeAllRanges();
      getSelection().addRange(r);
      b.textContent = "Selected, press Ctrl+C";
    }
    setTimeout(() => { b.textContent = was; }, 2200);
  }));

  /* chart tooltips: any element with data-tip, by pointer or keyboard */
  if ($("[data-tip]")) {
    const tip = document.createElement("div");
    tip.className = "tip";
    tip.hidden = true;
    document.body.appendChild(tip);
    const place = (x, y) => {
      const w = tip.offsetWidth, h = tip.offsetHeight;
      tip.style.left = Math.min(innerWidth - w - 8, Math.max(8, x + 14)) + "px";
      tip.style.top = (y + h + 22 > innerHeight ? y - h - 12 : y + 16) + "px";
    };
    const show = (n, x, y) => { tip.textContent = n.dataset.tip; tip.hidden = false; place(x, y); };
    document.addEventListener("pointermove", (e) => {
      const n = e.target.closest && e.target.closest("[data-tip]");
      if (n) show(n, e.clientX, e.clientY); else tip.hidden = true;
    });
    document.addEventListener("focusin", (e) => {
      const n = e.target.closest("[data-tip]");
      if (n) { const r = n.getBoundingClientRect(); show(n, r.left + r.width / 2, r.bottom - 10); } else tip.hidden = true;
    });
    document.addEventListener("focusout", () => { tip.hidden = true; });
  }
})();
