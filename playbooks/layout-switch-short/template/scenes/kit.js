/* Scene kit: shared helpers for scenes/*.html. build.py inlines it once, after `tl` exists.
   Everything is added to the paused GSAP timeline `tl` at absolute times (edited seconds), so seeking is exact. */
const FJ = (() => {
  const seen = new WeakSet();
  const els = (x) => (typeof x === "string" ? [...document.querySelectorAll(x)] : x instanceof Element ? [x] : [...x]);
  // Only the first fromTo on an element may render its "from" state up front; later ones wait for their time.
  const fromTo = (target, a, b, at) => {
    const list = els(target);
    const later = list.some((el) => seen.has(el));
    list.forEach((el) => seen.add(el));
    return tl.fromTo(list, a, later ? { ...b, immediateRender: false } : b, at);
  };
  const make = (parent, html) => {
    const t = document.createElement("template");
    t.innerHTML = html.trim();
    const el = t.content.firstElementChild;
    parent.appendChild(el);
    return el;
  };
  // Pixel mascot, 11 x 8 cells. Replace it for a whole video with edit.json "mascot": "assets/mascot.png".
  const PIX = [
    "...XXXXX...",
    "..XXXXXXX..",
    ".XXOXXXOXX.",
    "XXXXXXXXXXX",
    "XXXXXXXXXXX",
    ".XXXXXXXXX.",
    ".X.X...X.X.",
    ".X.X...X.X.",
  ];
  const bot = (size = 120, color = "var(--accent)") => {
    if (FJ.mascotSrc) return `<img class="fj-bot" src="${FJ.mascotSrc}" style="width:${size}px;height:auto;display:block" alt="">`;
    const c = size / 11;
    let r = "";
    PIX.forEach((row, y) => [...row].forEach((ch, x) => {
      if (ch === "X") r += `<rect x="${x}" y="${y}" width="1.02" height="1.02" style="fill:${color}"/>`;
      if (ch === "O") r += `<rect x="${x}" y="${y}" width="1.02" height="1.02" style="fill:var(--ink)"/>`;
    }));
    return `<svg class="fj-bot" width="${size}" height="${c * 8}" viewBox="0 0 11 8" shape-rendering="crispEdges" style="display:block;overflow:visible">${r}</svg>`;
  };
  const trophy = (size = 80) =>
    `<svg width="${size}" height="${size}" viewBox="0 0 40 40" style="display:block;overflow:visible"><path d="M11 5h18v9a9 9 0 0 1-18 0z" style="fill:var(--accent2)"/><path d="M11 8H5c0 6 3 9 7 9M29 8h6c0 6-3 9-7 9" style="fill:none;stroke:var(--accent2);stroke-width:2.6"/><rect x="17.5" y="22" width="5" height="7" style="fill:var(--accent2)"/><rect x="12" y="29" width="16" height="5" rx="1.5" style="fill:var(--ink)"/><path d="M15 8v6" style="stroke:#fff;stroke-width:2;opacity:.6;stroke-linecap:round"/></svg>`;
  const check = (size = 44, color = "#22A06B") =>
    `<span style="width:${size}px;height:${size}px;border-radius:50%;background:${color};color:#fff;display:inline-flex;align-items:center;justify-content:center;font-weight:800;font-size:${size * 0.58}px;flex:none">&#10003;</span>`;
  const pop = (target, at, o = {}) =>
    fromTo(target, { opacity: 0, scale: o.from ?? 0.4, y: o.y ?? 0, rotation: o.rot ?? 0 },
      { opacity: 1, scale: 1, y: 0, rotation: o.rotTo ?? 0, duration: o.d ?? 0.34, ease: o.ease ?? "back.out(2)", stagger: o.stagger ?? 0 }, at);
  const out = (target, at, o = {}) =>
    tl.to(els(target), { opacity: 0, scale: o.scale ?? 0.85, y: o.y ?? 0, duration: o.d ?? 0.18, ease: "power2.in", stagger: o.stagger ?? 0 }, at);
  const bob = (target, t0, t1, amp = 10, period = 1.4) => {
    const half = period / 2, n = Math.max(1, Math.floor((t1 - t0) / half));
    return fromTo(target, { y: 0 }, { y: -amp, duration: half, ease: "sine.inOut", yoyo: true, repeat: n - 1 }, t0);
  };
  const hop = (target, at, h = 26) =>
    fromTo(target, { y: 0 }, { y: -h, duration: 0.14, ease: "power2.out", yoyo: true, repeat: 1 }, at);
  const shake = (target, at, amp = 10, n = 5) =>
    fromTo(target, { x: 0 }, { x: amp, duration: 0.05, ease: "none", yoyo: true, repeat: n }, at);
  const type = (el, text, t0, t1) => {
    el.textContent = "";
    const spans = [...text].map((ch) => {
      const s = document.createElement("span");
      s.textContent = ch;
      el.appendChild(s);
      return s;
    });
    tl.fromTo(spans, { opacity: 0 }, { opacity: 1, duration: 0.001, stagger: Math.max(0.01, (t1 - t0) / spans.length) }, t0);
  };
  const count = (el, from, to, t0, t1, fmt = (v) => Math.round(v)) => {
    const o = { v: from };
    el.textContent = fmt(from);
    tl.fromTo(o, { v: from }, { v: to, duration: Math.max(0.01, t1 - t0), ease: "power1.out", onUpdate: () => (el.textContent = fmt(o.v)) }, t0);
  };
  return { fromTo, make, bot, trophy, check, pop, out, bob, hop, shake, type, count, mascotSrc: null };
})();
