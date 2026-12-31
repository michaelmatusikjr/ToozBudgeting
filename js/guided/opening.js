// Start's opening.
// Start is already in place underneath: a cut-off loses nothing.

// ---------- playing ----------
const still = () => globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
let played = "", run = null;

export const replayOpening = () => { played = ""; };

function end() {
  if (!run) return;
  clearTimeout(run.timer);
  cancelAnimationFrame(run.frame);
  run.undo.forEach((f) => f());
  removeEventListener("pointerdown", skip, true);
  run = null;
}

// A tap ends it, and does nothing else: the tile under the finger may still be moving.
function skip() {
  end();
  const eat = (e) => { e.preventDefault(); e.stopPropagation(); };
  addEventListener("click", eat, { capture: true, once: true });
  addEventListener("pointerup", () => setTimeout(() => removeEventListener("click", eat, true), 60), { capture: true, once: true });
}

// Called on every paint; `how` is null for a repaint.
export function opening(page, scene, look, how, onStart) {
  if (!onStart || (run && how)) { end(); if (!onStart) return false; }
  let at = 0, began = performance.now();
  if (run) {
    began = run.began;
    at = performance.now() - began;
    end();
  } else if (!how || played === look || still() || !page.animate) return false;
  played = look;
  const state = run = { began, undo: [], frame: 0, timer: 0 };
  const ticks = [];
  const total = (PLAY[look] || PLAY.atelier)(stageFor(page, scene, state, at, ticks));
  const tick = () => {
    const t = performance.now() - began;
    ticks.forEach((f) => f(t));
    if (run === state) state.frame = requestAnimationFrame(tick);
  };
  tick();
  state.timer = setTimeout(end, Math.max(0, total - at));
  addEventListener("pointerdown", skip, true);
  return true;
}

function stageFor(page, scene, state, at, ticks) {
  const all = (sel, root = scene) => [...root.querySelectorAll(sel)];
  const box = (el) => el.getBoundingClientRect();
  const picks = all(".gd-pick");
  const animate = (el, frames, o) => {
    if (!el) return;
    const a = el.animate(frames, { fill: "backwards", easing: "cubic-bezier(.2,.8,.2,1)", ...o, id: "opening" });
    a.currentTime = at;
    state.undo.push(() => a.cancel());
  };
  const style = (el, css) => {
    const was = el.getAttribute("style");
    Object.assign(el.style, css);
    state.undo.push(() => (was == null ? el.removeAttribute("style") : el.setAttribute("style", was)));
  };
  const add = (css, under, html = "") => {
    const el = document.createElement("div");
    el.className = "gd-open";
    el.setAttribute("aria-hidden", "true");
    el.innerHTML = html;
    Object.assign(el.style, { position: "fixed", pointerEvents: "none", zIndex: under ? "-1" : "60" }, css);
    page.append(el);
    state.undo.push(() => el.remove());
    return el;
  };
  const fade = (el, delay, duration = 350, from = "translateY(10px)") => animate(el, [{ opacity: 0, transform: from }, { opacity: 1, transform: "none" }], { delay, duration });
  const line = (x1, y1, x2, y2, color, delay, duration, width = 1.5) => {
    const el = add({ inset: 0 }, false, `<svg width="100%" height="100%"><line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-width="${width}" pathLength="1" stroke-dasharray="1"/></svg>`);
    animate(el.querySelector("line"), [{ strokeDashoffset: 1, opacity: 0 }, { opacity: 1, offset: 0.05 }, { strokeDashoffset: 0, opacity: 1 }], { delay, duration, fill: "both" });
    animate(el, [{ opacity: 1 }, { opacity: 0 }], { delay: delay + duration + 700, duration: 500, fill: "forwards" });
  };
  const count = (delay, duration) => {
    const h1 = scene.querySelector(".gd-lead h1");
    if (!h1) return;
    const walk = document.createTreeWalker(h1, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walk.nextNode()) && !/\d/.test(node.data));
    if (!node) return;
    const text = node.data, days = Number(text.match(/\d[\d,]*/)[0].replace(/,/g, ""));
    state.undo.push(() => { node.data = text; });
    ticks.push((t) => {
      const k = Math.min(1, Math.max(0, (t - delay) / duration));
      node.data = k < 1 ? text.replace(/\d[\d,]*/, Math.round(days * (1 - (1 - k) ** 2)).toLocaleString("en-US")) : text;
    });
  };
  return {
    scene, box, animate, style, add, fade, line, count,
    lead: scene.querySelector(".gd-lead"),
    top: page.querySelector(".gd-top"),
    hero: picks.filter((p) => p.closest(".gd-hero")),
    rows: picks.filter((p) => !p.closest(".gd-hero")),
    pocket: scene.querySelector(".gd-hero"),
    heads: all(".gd-grp"),
    lists: all(".gd-list"),
    shorts: all(".gd-short", page),
  };
}

// ---------- the looks: each returns its length in ms ----------
const SPRING = "cubic-bezier(.3,1.35,.5,1)";
const GOLD = { atelier: "#a8863d", bank: "#c6a45c" };

/** Cards fly in, stack, fan out, then drop into the pocket. */
function stack({ box, animate, style, fade, lead, top, hero, rows, heads, pocket, shorts }) {
  const cards = [...rows, ...hero];
  const cx = innerWidth / 2, cy = innerHeight * 0.48, n = cards.length;
  // Measured before anything moves.
  const moves = cards.map((el, i) => {
    const r = box(el), big = hero.includes(el);
    const x = cx - (r.left + r.width / 2), y = cy - (r.top + r.height / 2);
    const size = big ? "scale(1.25, 1.3)" : "scale(.72, 1.4)";
    const spread = i - (n - 1) / 2;
    return {
      from: `translate(${x + (i % 2 ? 420 : -420)}px, ${y - 200 + i * 60}px) rotate(${i % 2 ? 70 : -70}deg) ${size}`,
      heap: `translate(${x}px, ${y}px) rotate(${((i % 3) - 1) * 3}deg) ${size}`,
      fan: `translate(${x + spread * 26}px, ${y + Math.abs(spread) * 16}px) rotate(${spread * 13}deg) ${size}`,
    };
  });
  cards.forEach((el, i) => {
    style(el, { position: "relative" });
    const z = 10 + i, m = moves[i];
    animate(el, [
      { transform: m.from, zIndex: z, offset: 0 }, { transform: m.heap, zIndex: z, offset: 0.24 }, { transform: m.heap, zIndex: z, offset: 0.32 },
      { transform: m.fan, zIndex: z, offset: 0.52 }, { transform: m.fan, zIndex: z, offset: 0.66 }, { transform: "none", zIndex: z },
    ], { delay: i * 55, duration: 2300, easing: "ease-in-out" });
  });
  const gone = { backgroundColor: "transparent", borderTopColor: "transparent", boxShadow: "none" };
  animate(pocket, [gone, { offset: 0.99 }], { delay: 1500, duration: 800 });
  fade(lead, 2300, 500);
  heads.forEach((el) => fade(el, 2500, 500, "none"));
  fade(top, 2300, 500, "translateY(-10px)");
  shorts.forEach((el, i) => fade(el, 2500 + i * 70));
  return 3200;
}

/** One drop falls, wobbles and splits into the tiles. */
function glass({ box, animate, add, fade, lead, top, hero, rows, shorts }) {
  const cx = innerWidth / 2, cy = innerHeight * 0.5;
  const tiles = [...hero, ...rows];
  const rects = tiles.map(box);
  const drop = add({ left: `${cx - 120}px`, top: `${cy - 120}px`, width: "240px", height: "240px", borderRadius: "50%", border: "1px solid #ffffff88",
    background: "radial-gradient(circle at 34% 28%, #ffffffaa, #9db8ff55 28%, #7f9fe033 60%, #ffffff55)", boxShadow: "0 20px 60px #0008, inset 0 -18px 40px #ffffff33" });
  animate(drop, [
    { transform: "translateY(-520px) scale(.5, .8)", opacity: 1 }, { transform: "translateY(0) scale(1.18, .82)", offset: 0.3 },
    { transform: "scale(.9, 1.1)", offset: 0.42 }, { transform: "scale(1.05, .95)", offset: 0.55 }, { transform: "scale(1)", offset: 0.7 }, { transform: "scale(1.3)", opacity: 0 },
  ], { duration: 1500, easing: "ease-in-out", fill: "both" });
  tiles.forEach((el, i) => {
    const r = rects[i], size = Math.min(r.width, r.height, 104);
    const o = { delay: 1050 + i * 70, duration: 1100, easing: SPRING };
    animate(el, [
      { transform: `translate(${cx - r.left - r.width / 2}px, ${cy - r.top - r.height / 2}px) scale(${size / r.width}, ${size / r.height})`, borderRadius: "50%", opacity: 0, boxShadow: "inset 0 0 0 2px #ffffff88, inset 0 -14px 28px #ffffff55" },
      { opacity: 1, offset: 0.12 }, { transform: "none", opacity: 1 },
    ], o);
    for (const part of el.children) animate(part, [{ opacity: 0 }, { opacity: 0, offset: 0.45 }, { opacity: 1 }], o);
  });
  fade(lead, 2200, 500, "scale(.9)");
  fade(top, 2200, 500, "translateY(-10px)");
  shorts.forEach((el, i) => fade(el, 2400 + i * 70));
  return 3200;
}

/** The panel powers on, the readout counts, and the keys light in order. */
function instrument({ box, animate, add, fade, count, lead, top, hero, rows, heads, shorts }) {
  const dark = add({ inset: "0", background: "#0d0e0f" }, true);
  animate(dark, [{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: 1300, fill: "both" });
  if (lead) {
    const r = box(lead);
    const beam = add({ left: "0", right: "0", top: `${r.top + r.height / 2}px`, height: "3px", background: "#d9ffd0", boxShadow: "0 0 18px 4px #9dff8a" });
    animate(beam, [{ transform: "scaleX(0)", opacity: 1 }, { transform: "scaleX(1)", opacity: 1, offset: 0.5 }, { transform: "scaleY(14)", opacity: 0 }], { duration: 650, fill: "both" });
  }
  animate(lead, [{ clipPath: "inset(50% 0 50% 0)" }, { clipPath: "inset(0 0 0 0)" }], { delay: 400, duration: 350 });
  count(750, 1900);
  fade(top, 600, 300, "none");
  const keys = [...heads, ...hero, ...rows].map((el) => [el, box(el)]).sort(([, a], [, b]) => a.top - b.top || a.left - b.left);
  keys.forEach(([el], i) => animate(el, [
    { opacity: 0, filter: "brightness(.15)" }, { opacity: 1, filter: "brightness(.15)", offset: 0.2 },
    { filter: "brightness(1.9)", offset: 0.5 }, { filter: "brightness(.7)", offset: 0.65 }, { opacity: 1, filter: "brightness(1)" },
  ], { delay: 1100 + i * 150, duration: 380, easing: "linear" }));
  shorts.forEach((el, i) => animate(el, [{ opacity: 0, transform: "translateY(70px)" }, { opacity: 1, transform: "none" }], { delay: 2500 + i * 90, duration: 350, easing: SPRING }));
  return Math.max(3200, 1500 + keys.length * 150);
}

/** A gold pen rules the page, then each dotted line runs out to its amount. */
function atelier({ box, animate, add, fade, line, lead, top, hero, rows, heads, lists, shorts }) {
  const gold = GOLD.atelier, e = lead && box(lead), rects = rows.map(box);
  fade(top, 0, 500, "none");
  if (e) {
    line(e.left, e.top, e.right, e.top, gold, 100, 500);
    line(e.right, e.top, e.right, e.bottom, gold, 500, 300);
    line(e.right, e.bottom, e.left, e.bottom, gold, 750, 500);
    line(e.left, e.bottom, e.left, e.top, gold, 1200, 300);
  }
  const wipe = [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }];
  animate(lead, wipe, { delay: 700, duration: 900, easing: "ease-in-out" });
  hero.forEach((el, i) => animate(el, [{ clipPath: "circle(0% at 50% 30%)" }, { clipPath: "circle(120% at 50% 30%)" }], { delay: 1100 + i * 180, duration: 800 }));
  // The paper under each heading and its rows arrives before the ink.
  [...heads, ...lists].forEach((el) => animate(el, [{ opacity: 0 }, { opacity: 1 }], { delay: 1400, duration: 300 }));
  rows.forEach((el, i) => {
    const r = rects[i], delay = 1700 + i * 260, o = { delay, duration: 650, easing: "cubic-bezier(.5,0,.3,1)" };
    line(r.left, r.top + 1, r.right, r.top + 1, gold, delay - 150, 380, 1);
    animate(el, wipe, o);
    const nib = add({ left: `${r.left}px`, top: `${r.top + r.height / 2 - 4}px`, width: "8px", height: "8px", borderRadius: "50%", background: gold, boxShadow: `0 0 8px ${gold}`, opacity: "0" });
    animate(nib, [{ opacity: 0 }, { opacity: 1, offset: 0.05 }, { opacity: 1, offset: 0.95 }, { transform: `translateX(${r.width}px)`, opacity: 0 }], o);
  });
  const done = 1700 + rows.length * 260;
  shorts.forEach((el, i) => fade(el, done + 300 + i * 80, 400, "none"));
  return Math.max(3200, done + 900);
}

/** The statement unfolds and the buffer counts up. Nothing changes shape. */
function bank({ box, animate, add, fade, line, count, lead, top, hero, rows, shorts }) {
  const gold = GOLD.bank, rects = rows.map(box);
  const sweep = add({ top: "-20%", left: "0", width: "180px", height: "140%", background: "linear-gradient(90deg, #0000, #ffe7ad33, #0000)" });
  animate(sweep, [{ transform: "translateX(-260px) rotate(14deg)" }, { transform: `translateX(${innerWidth + 140}px) rotate(14deg)` }], { duration: 1800, easing: "ease-in-out", fill: "both" });
  fade(top, 0, 600, "none");
  fade(lead, 200, 700);
  count(400, 2100);
  const unfold = (el, delay) => animate(el, [{ opacity: 0, transform: "perspective(900px) rotateX(-92deg)", transformOrigin: "top center" }, { opacity: 1, transform: "none", transformOrigin: "top center" }], { delay, duration: 700 });
  rows.forEach((el, i) => {
    const r = rects[i];
    // A gold rule opens above each new band of the statement.
    if (!i || Math.abs(r.top - rects[i - 1].top) > 20) for (const x of [16, innerWidth - 16]) line(innerWidth / 2, r.top - 4, x, r.top - 4, gold, 900 + i * 200, 550, 1);
    unfold(el, 1300 + i * 140);
  });
  hero.forEach((el, i) => unfold(el, 2300 + i * 150));
  shorts.forEach((el, i) => fade(el, 2900 + i * 80, 500, "none"));
  return 3600;
}

const PLAY = { stack, glass, instrument, atelier, bank };
