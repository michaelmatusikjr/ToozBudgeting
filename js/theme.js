/** Named themes plus one custom palette. Device-only; never part of a budget export. */

export const THEMES = {
  standard: {
    id: "standard", name: "Standard", hint: "The default look",
    bg: "#f0eee9", surface: "#ffffff", ink: "#1a2035", accent: "#1a2b4a", band: "#eae7e1",
  },
  paper: {
    id: "paper", name: "Paper", hint: "Warm daylight",
    bg: "#f3efe6", surface: "#fffdf8", ink: "#1c1915", accent: "#1f6b56", band: "#e4d9c6",
  },
  ink: {
    id: "ink", name: "Ink", hint: "Warm night",
    bg: "#141210", surface: "#1c1916", ink: "#f4eee6", accent: "#8fcebb", band: "#322b24",
  },
  dusk: {
    id: "dusk", name: "Dusk", hint: "Cool copper",
    bg: "#0e141c", surface: "#15202b", ink: "#e8eef6", accent: "#e3a45c", band: "#243446",
  },
};

const CUSTOM_KEYS = ["bg", "surface", "ink", "accent"];

export function resolveTheme(name) {
  if (name === "light") return "paper";
  if (name === "dark") return "ink";
  if (name === "standard" || name === "paper" || name === "ink" || name === "dusk" || name === "custom") return name;
  return "system";
}

function hex(v, fallback) {
  const s = String(v || "").trim();
  return /^#[0-9a-fA-F]{6}$/.test(s) ? s.toLowerCase() : fallback;
}

function rgb(h) {
  const n = h.slice(1);
  return [parseInt(n.slice(0, 2), 16), parseInt(n.slice(2, 4), 16), parseInt(n.slice(4, 6), 16)];
}

function hexOf(ch) {
  return `#${ch.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("")}`;
}

function mix(a, b, t) {
  const pa = rgb(a);
  const pb = rgb(b);
  return hexOf(pa.map((v, i) => v + (pb[i] - v) * t));
}

function relLum(h) {
  const lin = (c) => {
    const x = c / 255;
    return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
  };
  const [r, g, b] = rgb(h);
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

export function contrast(a, b) {
  const la = relLum(a), lb = relLum(b);
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** Text that reads on `bg`: white or near-black, whichever contrasts more. */
export function textOn(bg) {
  return contrast("#ffffff", bg) >= contrast(DARK_TEXT, bg) ? "#ffffff" : DARK_TEXT;
}
const DARK_TEXT = "#0d0b09";

/** Move fg toward black or white (away from bg) just far enough to reach `min` contrast. */
export function ensureContrast(fg, bg, min) {
  if (contrast(fg, bg) >= min) return fg;
  const to = contrast("#000000", bg) >= contrast("#ffffff", bg) ? "#000000" : "#ffffff";
  if (contrast(to, bg) < min) return to;
  let lo = 0, hi = 1;
  for (let i = 0; i < 18; i++) {
    const mid = (lo + hi) / 2;
    if (contrast(mix(fg, to, mid), bg) >= min) hi = mid; else lo = mid;
  }
  return mix(fg, to, hi);
}

/** Text colors checked against the surfaces they sit on: [text, [backgrounds], minimum ratio]. */
const TEXT_PAIRS = [
  ["--ink", ["--bg", "--surface", "--bg-2", "--band", "--group-bg", "--input-bg", "--soft"], 7],
  ["--ink-2", ["--surface", "--bg", "--bg-2", "--band", "--group-bg", "--soft"], 4.5],
  ["--muted", ["--surface", "--bg", "--bg-2", "--band", "--group-bg", "--input-bg", "--soft"], 4.5],
  ["--accent", ["--surface", "--bg"], 4.5],
  ["--good", ["--surface", "--bg", "--good-soft", "--green-bg"], 4.5],
  ["--danger", ["--surface", "--bg", "--danger-soft", "--red-bg"], 4.5],
  ["--purple", ["--surface", "--bg"], 4.5],
  ["--amber", ["--surface", "--bg", "--amber-bg"], 4.5],
  ["--gold", ["--surface", "--bg"], 4.5],
  ["--brass", ["--surface", "--bg"], 4.5],
  ["--green-ink", ["--green-bg", "--surface"], 4.5],
  ["--amber-ink", ["--amber-bg", "--surface"], 4.5],
  ["--zero", ["--surface", "--bg", "--soft"], 4.5],
  ["--zero-group", ["--group-bg", "--bg-2"], 4.5],
  ["--navy-ink", ["--surface", "--bg", "--bg-2", "--soft", "--input-bg"], 4.5],
  ["--on-navy", ["--navy"], 4.5],
  ["--good-on-navy", ["--navy"], 4.5],
  ["--rta-neg", ["--navy"], 4.5],
  ["--activity-neg-on-navy", ["--navy"], 4.5],
];
/** Filled backgrounds that carry text: --on-X is white or near-black, whichever reads better (always about 4.5:1 or more). */
const FILLS = ["accent", "good", "danger", "purple", "amber", "gold"];

/**
 * Fix a theme's colors so every text/background pair is readable. Takes and returns a map of
 * CSS variable → color; only #rrggbb values are adjusted, anything else is left alone.
 */
export function fixContrast(vars) {
  const out = { ...vars };
  const isHex = (v) => /^#[0-9a-f]{6}$/i.test(String(v || "").trim());
  const norm = (v) => {
    const s = String(v || "").trim();
    if (/^#[0-9a-f]{3}$/i.test(s)) return `#${[...s.slice(1)].map((c) => c + c).join("")}`.toLowerCase();
    return isHex(s) ? s.toLowerCase() : s;
  };
  for (const k of Object.keys(out)) out[k] = norm(out[k]);
  // The header color doubles as a text color (links, quiet buttons, the selected tab): give text its own readable copy.
  if (isHex(out["--navy"])) {
    if (!isHex(out["--navy-ink"])) out["--navy-ink"] = out["--navy"];
  }
  for (const [fg, bgs, min] of TEXT_PAIRS) {
    if (!isHex(out[fg])) continue;
    // Two passes, so a fix for one background can't undo another.
    for (let pass = 0; pass < 2; pass++) {
      for (const b of bgs) if (isHex(out[b])) out[fg] = ensureContrast(out[fg], out[b], min);
    }
  }
  // Secondary header text (budget name, "Ready to Assign"): softer than --on-navy but still readable.
  if (isHex(out["--navy"]) && isHex(out["--on-navy"])) {
    if (!isHex(out["--on-navy-soft"])) out["--on-navy-soft"] = mix(out["--on-navy"], out["--navy"], 0.3);
    out["--on-navy-soft"] = ensureContrast(out["--on-navy-soft"], out["--navy"], 4.5);
  }
  for (const f of FILLS) {
    const bg = out[`--${f}`];
    if (!isHex(bg)) continue;
    const key = f === "accent" ? "--accent-ink" : `--on-${f}`;
    if (!isHex(out[key]) || contrast(out[key], bg) < 4.5) out[key] = textOn(bg);
  }
  return out;
}

export function deriveCustom(input = {}) {
  const bg = hex(input.bg, THEMES.paper.bg);
  const surface = hex(input.surface, THEMES.paper.surface);
  let ink = hex(input.ink, THEMES.paper.ink);
  ink = ensureContrast(ensureContrast(ink, bg, 10), surface, 10);
  const accent = hex(input.accent, THEMES.paper.accent);
  const dark = relLum(bg) < 0.42;
  const band = mix(surface, ink, dark ? 0.16 : 0.07);
  const good = dark ? "#8ed4ae" : "#1b7a4a";
  const navy = dark ? band : accent;
  const vars = {
    "--bg": bg,
    "--bg-2": mix(bg, ink, dark ? 0.1 : 0.06),
    "--surface": surface,
    "--ink": ink,
    "--muted": mix(ink, bg, 0.38),
    "--line": mix(bg, ink, dark ? 0.22 : 0.14),
    "--band": band,
    "--accent": accent,
    "--accent-ink": relLum(accent) > 0.4 ? "#1c1915" : "#f7f4ee",
    "--brass": mix(accent, dark ? "#f4eee6" : "#6a4a28", 0.35),
    "--brass-ink": dark ? "#1c1915" : "#3d3426",
    "--danger": dark ? "#f0a097" : "#a33b32",
    "--danger-soft": dark ? mix(bg, "#a33b32", 0.42) : "#f8e8e5",
    "--good": good,
    "--good-soft": dark ? mix(bg, "#1b7a4a", 0.45) : "#e5f3eb",
    "--btn-shadow": dark ? "0 0 0 1px rgba(255,255,255,0.06)" : "0 1px 0 rgba(28,25,21,0.05), 0 1px 2px rgba(28,25,21,0.06)",
    "--card-shadow": dark ? "none" : "0 1px 2px rgba(28,25,21,0.05)",
    "--navy": navy,
    "--good-on-navy": mix(good, "#ffffff", 0.45),
    "--gold": mix(accent, dark ? "#f4eee6" : "#6a4a28", 0.35),
    "--purple": dark ? "#b3a1f5" : "#7B5EE8",
    "--amber": dark ? "#f5b14a" : "#F39C12",
    "--ink-2": mix(ink, bg, 0.25),
    "--input-bg": mix(surface, bg, 0.5),
    "--on-navy": dark ? ink : "#FFFFFF",
    "--group-bg": dark ? mix(surface, ink, 0.08) : "#EAE7E1",
    "--group-bg-reorder": dark ? mix(surface, "#b3a1f5", 0.22) : "#E4DDF5",
    "--row-reorder": dark ? mix(surface, "#b3a1f5", 0.12) : "#F3F0FA",
    "--row-divider": dark ? mix(surface, ink, 0.08) : "#F4F1EB",
    "--soft": dark ? mix(surface, ink, 0.06) : "#F8F6F2",
    "--green-bg": dark ? mix(surface, "#27AE60", 0.2) : "#EAF6F0",
    "--green-border": dark ? mix(surface, "#27AE60", 0.45) : "#A8DFBF",
    "--green-ink": dark ? good : "#1A5C36",
    "--amber-bg": dark ? mix(surface, "#F39C12", 0.2) : "#FFF8E7",
    "--amber-ink": dark ? "#f5b14a" : "#7A5800",
    "--red-bg": dark ? mix(surface, "#E74C3C", 0.22) : "#FDEDEC",
    "--zero": dark ? mix(ink, bg, 0.4) : "#6a6a78",
    "--zero-group": dark ? mix(ink, bg, 0.36) : "#686774",
    "--rta-neg": "#FF6B6B",
    "--activity-neg-on-navy": "#FF9999",
    "--disabled": dark ? "#555" : "#ccc",
    "--scrim": "rgba(0,0,0,0.45)",
    "--scrim-light": "rgba(0,0,0,0.25)",
    "--scrim-select": "rgba(0,0,0,0.35)",
  };
  const fixed = fixContrast(vars);
  return { bg, surface, ink: fixed["--ink"], accent, band, dark, vars: fixed, picked: { bg, surface, ink: hex(input.ink, THEMES.paper.ink), accent } };
}

const PROPS = [
  "--bg", "--bg-2", "--surface", "--ink", "--muted", "--line", "--band",
  "--accent", "--accent-ink", "--brass", "--brass-ink",
  "--danger", "--danger-soft", "--good", "--good-soft",
  "--btn-shadow", "--card-shadow",
  "--navy", "--good-on-navy", "--gold", "--purple", "--amber", "--ink-2", "--input-bg", "--on-navy",
  "--group-bg", "--group-bg-reorder", "--row-reorder", "--row-divider", "--soft",
  "--green-bg", "--green-border", "--green-ink", "--amber-bg", "--amber-ink", "--red-bg",
  "--zero", "--zero-group", "--rta-neg", "--activity-neg-on-navy", "--disabled",
  "--scrim", "--scrim-light", "--scrim-select",
  "--on-good", "--on-danger", "--on-purple", "--on-amber", "--on-gold", "--navy-ink", "--on-navy-soft",
];

function clearProps(root) {
  for (const p of PROPS) root.style.removeProperty(p);
  root.style.removeProperty("color-scheme");
}

function paintMeta(color) {
  for (const m of document.querySelectorAll('meta[name="theme-color"]')) {
    m.removeAttribute("media");
    m.setAttribute("content", color);
  }
}

/** Read the theme's colors as the stylesheet set them, fix any pair that doesn't read, and write back only the fixes. */
function enforceContrast(root) {
  const cs = getComputedStyle(root);
  const vars = {};
  for (const p of PROPS) vars[p] = cs.getPropertyValue(p).trim();
  const fixed = fixContrast(vars);
  for (const p of PROPS) if (fixed[p] && fixed[p] !== vars[p].toLowerCase()) root.style.setProperty(p, fixed[p]);
}

let fadeTimer = 0;
function fadeIn(root) {
  if (!root.dataset.theme) return;
  root.classList.add("theme-fade");
  clearTimeout(fadeTimer);
  fadeTimer = setTimeout(() => root.classList.remove("theme-fade"), 500);
}

export function withFade(change) {
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!document.startViewTransition || reduce) return change();
  return document.startViewTransition(async () => { await change(); await new Promise((r) => setTimeout(r, 140)); }).updateCallbackDone;
}

/** Paint one concrete theme (standard, paper, ink, dusk or custom). */
export function paintTheme(name, custom) {
  const root = document.documentElement;
  let key = resolveTheme(name);
  if (key === "system") key = prefersDark() ? "ink" : "standard";
  fadeIn(root);
  clearProps(root);
  if (key === "custom") {
    const d = deriveCustom(custom || {});
    root.dataset.theme = "custom";
    for (const [k, v] of Object.entries(d.vars)) root.style.setProperty(k, v);
    root.style.setProperty("color-scheme", d.dark ? "dark" : "light");
    paintMeta(d.bg);
    return key;
  }
  root.dataset.theme = key;
  enforceContrast(root);
  paintMeta(THEMES[key].bg);
  return key;
}

export function customFrom(input) {
  const d = deriveCustom(input);
  const out = {};
  for (const k of CUSTOM_KEYS) out[k] = d.picked[k];
  return out;
}

function prefersDark() {
  try { return matchMedia("(prefers-color-scheme: dark)").matches; } catch { return false; }
}

/** Themes a person can pick for a slot (light, dark, night). */
export const PICKABLE = ["standard", "paper", "ink", "dusk", "custom"];
const pickable = (v, fallback) => (PICKABLE.includes(resolveTheme(v)) ? resolveTheme(v) : fallback);

/** "HH:MM" → minutes after midnight, or null. */
export function minutesOf(hhmm) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || "").trim());
  if (!m) return null;
  const hh = Number(m[1]), mm = Number(m[2]);
  return hh < 24 && mm < 60 ? hh * 60 + mm : null;
}

/** Is `now` inside the night window? The window may cross midnight (21:00 → 07:00). */
export function inNightWindow(now, start, end) {
  const s = minutesOf(start), e = minutesOf(end);
  if (s == null || e == null || s === e) return false;
  const m = now.getHours() * 60 + now.getMinutes();
  return s < e ? m >= s && m < e : m >= s || m < e;
}

export const NIGHT_DEFAULT = { on: false, start: "21:00", end: "07:00", theme: "ink" };

/** Fill in defaults for the stored theme settings. */
export function normalizeThemeSettings(raw = {}) {
  const n = raw.night && typeof raw.night === "object" ? raw.night : {};
  return {
    theme: resolveTheme(raw.theme || "system"),
    light: pickable(raw.light, "standard"),
    dark: pickable(raw.dark, "ink"),
    night: {
      on: !!n.on,
      start: minutesOf(n.start) == null ? NIGHT_DEFAULT.start : n.start,
      end: minutesOf(n.end) == null ? NIGHT_DEFAULT.end : n.end,
      theme: pickable(n.theme, NIGHT_DEFAULT.theme),
    },
  };
}

/** The concrete theme to show right now: the night theme inside its window, else the phone's light/dark pick, else the chosen theme. */
export function effectiveTheme(settings, { now = new Date(), dark = false } = {}) {
  const s = normalizeThemeSettings(settings);
  if (s.night.on && inNightWindow(now, s.night.start, s.night.end)) return s.night.theme;
  if (s.theme === "system") return dark ? s.dark : s.light;
  return s.theme;
}

/**
 * Keep the screen on the right theme: call with a loader that returns { theme, light, dark, night, custom }.
 * Re-checks every 30 s (night window), when the app comes back, and when the phone switches light/dark.
 */
export function startThemeClock(load) {
  let last = "";
  const tick = async () => {
    const raw = (await load()) || {};
    const key = effectiveTheme(raw, { dark: prefersDark() });
    const sig = `${key}|${key === "custom" ? JSON.stringify(raw.custom || {}) : ""}`;
    if (sig === last) return key;
    last = sig;
    paintTheme(key, raw.custom);
    return key;
  };
  setInterval(tick, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) tick(); });
  try { matchMedia("(prefers-color-scheme: dark)").addEventListener("change", tick); } catch { /* old browsers */ }
  const api = { refresh: () => { last = ""; return tick(); } };
  return api;
}
