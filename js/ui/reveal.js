// Reconcile reveal.
import { fmt } from "../util.js";
import { friendlyDate } from "../friendly.js";

const INTRO = 3;
const LOOKS = {
  atelier: { bg: ["#efe8da", "#d9ceb6"], a: "#b89a5a", b: "#f0ddaa", face: "#24382f", ink: "#f4ead3", text: "#26221c", font: "Georgia,serif", shape: "seal", bits: ["#b89a5a", "#24382f", "#d9bd7c"] },
  bank: { bg: ["#1d1b18", "#0b0b0d"], a: "#c6a45c", b: "#fbeab0", face: "#141210", ink: "#e8cf8e", text: "#efe9dc", font: "Georgia,serif", shape: "coin", bits: ["#c6a45c", "#fbeab0"] },
  glass: { bg: ["#22304f", "#0f1424"], a: "#7f9fe0", b: "#eaf1ff", face: "#ffffff22", ink: "#ffffff", text: "#ffffff", font: "system-ui", shape: "orb", bits: ["#7f9fe0", "#b9cdfa", "#ffffff"] },
  instrument: { bg: ["#e6e7e9", "#cfd0d4"], a: "#ff5a1f", b: "#ffffff", face: "#1d211d", ink: "#c9f7c0", text: "#26272b", font: "ui-monospace,Menlo,monospace", shape: "dial", bits: ["#ff5a1f", "#7ee070", "#26272b"] },
  stack: { bg: ["#111111", "#000000"], a: "#2fbf8f", b: "#ffffff", ink: "#ffffff", text: "#ffffff", font: "system-ui", shape: "card", bits: ["#d9621c", "#c92f55", "#2fbf8f", "#4763d9"] },
};

/** The full app has no looks, so the badge takes the theme's colors. */
function themeLook(g) {
  const css = getComputedStyle(document.body);
  // The canvas turns any CSS color it accepts into #rrggbb, which the gradients below add alpha to.
  const v = (name, other) => { g.fillStyle = other; g.fillStyle = css.getPropertyValue(name).trim() || other; return g.fillStyle; };
  const bg = v("--bg", "#f4f4f6"), a = v("--accent", "#4763d9"), navy = v("--navy", "#1c2b4a"), on = v("--on-navy", "#ffffff");
  return { bg: [v("--surface", "#ffffff"), bg], a, b: v("--surface", "#ffffff"), face: navy, ink: on, text: v("--ink", "#1c1c1e"), font: css.fontFamily || "system-ui", shape: "coin", bits: [a, navy] };
}

const clamp = (x) => Math.max(0, Math.min(1, x));
const ease = (x) => 1 - (1 - clamp(x)) ** 3;
const rnd = (i) => { const s = Math.sin(i * 127.1) * 43758.5453; return s - Math.floor(s); };

function outline(g, shape, r) {
  g.beginPath();
  if (shape === "seal") {
    for (let i = 0; i <= 96; i++) {
      const a = (i / 96) * Math.PI * 2, q = r * (1 + 0.045 * Math.cos(a * 24));
      g.lineTo(Math.cos(a) * q, Math.sin(a) * q);
    }
  } else if (shape === "dial") g.roundRect(-r, -r, 2 * r, 2 * r, r * 0.28);
  else if (shape === "card") g.roundRect(-r * 0.86, -r * 1.15, r * 1.72, r * 2.3, r * 0.2);
  else g.arc(0, 0, r, 0, Math.PI * 2);
  g.closePath();
}

function badge(g, l, x, y, scale, turn, glint) {
  const r = 92;
  g.save();
  g.translate(x, y);
  g.scale(scale * turn, scale);
  g.shadowColor = "#0007"; g.shadowBlur = 30; g.shadowOffsetY = 12;
  outline(g, l.shape, r);
  const fill = g.createLinearGradient(-r, -r, r, r);
  const stops = l.shape === "card" ? ["#d9621c", "#c92f55", "#4763d9"]
    : l.shape === "orb" ? ["#dfe9ffcc", "#7f9fe066", "#3b4f86cc"]
    : l.shape === "dial" ? ["#fafafa", "#d8d9dd", "#b6b8be"]
    : [l.b, l.a, l.shape === "seal" || l.face === "#141210" ? "#7a5f2c" : l.a];
  stops.forEach((c, i) => fill.addColorStop(i / 2, c));
  g.fillStyle = fill; g.fill();
  g.shadowColor = "transparent";
  if (l.shape !== "card") {
    outline(g, l.shape === "seal" ? "coin" : l.shape, r * 0.76);
    g.fillStyle = l.face; g.fill();
    g.strokeStyle = l.a; g.lineWidth = 2; g.stroke();
  }
  if (l.shape === "dial") for (let i = 0; i < 4; i++) { g.fillStyle = "#7ee070"; g.beginPath(); g.arc(-27 + i * 18, -50, 4, 0, Math.PI * 2); g.fill(); }
  g.strokeStyle = l.ink; g.lineWidth = 9; g.lineCap = "round"; g.lineJoin = "round";
  g.beginPath(); g.moveTo(-28, -10); g.lineTo(-8, 10); g.lineTo(30, -28); g.stroke();
  g.fillStyle = l.ink; g.textAlign = "center"; g.font = `600 15px ${l.font}`;
  g.fillText("RECONCILED", 0, 36);
  if (glint >= 0 && glint <= 1) {
    outline(g, l.shape, r); g.clip();
    const p = -2 * r + 4 * r * glint;
    const s = g.createLinearGradient(p - 30, -30, p + 30, 30);
    s.addColorStop(0, "#fff0"); s.addColorStop(0.5, "#ffffffaa"); s.addColorStop(1, "#fff0");
    g.fillStyle = s; g.fillRect(-2 * r, -2 * r, 4 * r, 4 * r);
  }
  g.restore();
}

/** `t` is seconds since the start; past INTRO only the glint, a slow bob and faint rays move. */
function draw(g, l, W, H, t, what) {
  const x = W / 2, y = H * 0.4;
  const bg = g.createRadialGradient(x, y, 20, x, y, H * 0.8);
  bg.addColorStop(0, l.bg[0]); bg.addColorStop(1, l.bg[1]);
  g.fillStyle = bg; g.fillRect(0, 0, W, H);
  const idle = Math.max(0, t - INTRO);
  const drop = clamp(t / 1.1), hit = clamp((t - 1.1) / 0.9);
  const shake = t > 1.1 && t < 1.5 ? Math.sin(t * 90) * 8 * (1.5 - t) : 0;
  g.save();
  g.translate(shake, shake);

  g.save();
  g.translate(x, y); g.rotate(t * 0.12); g.globalAlpha = 0.16 * ease((t - 1.1) / 0.5);
  const reach = Math.max(W, H) * 0.6;
  const ray = g.createRadialGradient(0, 0, 40, 0, 0, reach);
  ray.addColorStop(0, l.a); ray.addColorStop(1, `${l.a}00`);
  g.fillStyle = ray;
  for (let i = 0; i < 14; i++) { g.rotate((Math.PI * 2) / 14); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, reach, -0.09, 0.09); g.fill(); }
  g.restore();

  if (t > 1.1 && hit < 1) {
    g.strokeStyle = l.a; g.lineWidth = 10 * (1 - hit); g.globalAlpha = 1 - hit;
    g.beginPath(); g.arc(x, y, 90 + ease(hit) * 230, 0, Math.PI * 2); g.stroke();
    g.globalAlpha = 1;
  }
  const p = (t - 1.1) / 1.5;
  if (p > 0 && p < 1) for (let i = 0; i < 90; i++) {
    const a = rnd(i) * Math.PI * 2, d = 60 + ease(p) * (90 + rnd(i + 9) * 190);
    g.save();
    g.globalAlpha = 1 - p;
    g.translate(x + Math.cos(a) * d, y + Math.sin(a) * d + p * p * 90);
    g.rotate(a + p * 6);
    g.fillStyle = l.bits[i % l.bits.length];
    g.fillRect(-4, -3, 4 + rnd(i + 3) * 8, 6);
    g.restore();
  }

  const scale = t < 1.1 ? 0.2 + 1.6 * Math.sin(drop * Math.PI) + 0.8 * drop * drop : 1 + 0.12 * Math.sin(hit * 9) * (1 - hit);
  const turn = t < 1.1 ? Math.cos((1 - drop) ** 2 * 18) : 1;
  const glint = idle ? (idle % 3.2) / 1.1 : (t - 2) / 0.8;
  badge(g, l, x, y - (1 - drop) * 260 + (idle ? Math.sin(idle * 1.6) * 5 : 0), scale, turn, glint);

  const max = W - 40;
  g.textAlign = "center"; g.fillStyle = l.text;
  g.globalAlpha = ease((t - 1.8) / 0.7);
  g.font = `600 30px ${l.font}`; g.fillText(what.name, x, y + 165, max);
  g.font = `400 22px ${l.font}`; g.fillText(fmt(what.balance * ease((t - 1.8) / 1)), x, y + 199, max);
  g.font = `14px ${l.font}`; g.fillText(`Reconciled through ${friendlyDate(what.date)}`, x, y + 225, max);
  g.globalAlpha = 0.6 * clamp((t - INTRO) / 0.4);
  g.font = `13px ${l.font}`; g.fillText("Tap to continue", x, H - 28 - what.foot, max);
  g.restore();
}

/** Covers the screen until a tap after the intro. `what` is { name, balance, date }. */
export function celebrate(what) {
  const canvas = document.createElement("canvas");
  const g = canvas.getContext("2d");
  if (!g) return;
  document.querySelector(".reveal")?.close?.();
  const still = !!globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const look = LOOKS[document.body.dataset.look] || themeLook(g);
  const over = document.createElement("button");
  over.type = "button";
  over.className = "reveal";
  over.setAttribute("aria-label", `${what.name} reconciled through ${friendlyDate(what.date)}. Tap to continue.`);
  over.style.cssText = "position:fixed;inset:0;z-index:99998;width:100%;height:100%;border:0;padding:0;margin:0;background:none;outline:none;touch-action:none;-webkit-tap-highlight-color:transparent";
  canvas.style.cssText = "display:block;width:100%;height:100%";
  over.append(canvas);
  document.body.append(over);
  const foot = parseFloat(getComputedStyle(document.body).paddingBottom) || 0;
  const start = performance.now();
  const seconds = () => (still ? INTRO + 0.4 : (performance.now() - start) / 1000);
  let frame = 0;
  const paint = () => {
    const W = over.clientWidth, H = over.clientHeight, d = globalThis.devicePixelRatio || 1;
    if (canvas.width !== Math.round(W * d) || canvas.height !== Math.round(H * d)) { canvas.width = Math.round(W * d); canvas.height = Math.round(H * d); }
    g.setTransform(d, 0, 0, d, 0, 0);
    draw(g, look, W, H, seconds(), { ...what, foot });
    if (!still) frame = requestAnimationFrame(paint);
  };
  over.close = () => { cancelAnimationFrame(frame); over.remove(); };
  over.addEventListener("click", () => { if (seconds() >= INTRO) over.close(); });
  over.focus({ preventScroll: true });
  paint();
}
