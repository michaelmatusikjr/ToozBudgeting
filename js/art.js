/**
 * The app's illustrations ("Soft duotone", picked Dec 10): ink outlines over a soft wash of the theme accent, with
 * one solid accent detail. Drawn only from the theme's colors (currentColor and --accent), so they follow every
 * theme, custom ones included. Each drawing: f = the wash, s = the outline, a = the accent detail (24-unit grid).
 */
import { hasIcon, iconSvg } from "./icons/library.js";

const G = {
  accounts: { s: '<path d="M3.5 9.5 12 4.5l8.5 5"/><path d="M4 20h16M5 17.5h14"/><path d="M6.5 11.5v4M10.5 11.5v4M13.5 11.5v4M17.5 11.5v4"/>', f: '<path d="M4 9.6 12 4.9l8 4.7z"/>', a: '<circle cx="12" cy="7.9" r="1.25"/>' },
  budget: { s: '<rect x="3" y="8" width="18" height="12" rx="2.5"/><path d="M3.6 9.2 12 14.6l8.4-5.4"/><path d="M7 8V4.5h10V8"/>', f: '<rect x="3" y="8" width="18" height="12" rx="2.5"/>', a: '<path d="M10.3 5.6h3.4v1.4h-3.4z"/>' },
  tx: { s: '<path d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3z"/><path d="M9 8h6M9 11.5h6"/>', f: '<path d="M6 3.5h12v17l-2-1.3-2 1.3-2-1.3-2 1.3-2-1.3-2 1.3z"/>', a: '<rect x="12.2" y="14.2" width="3.3" height="2.2" rx="1"/>' },
  payees: { s: '<path d="M4 9 5.4 4.5h13.2L20 9"/><path d="M4 9a2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0 2 2 0 0 0 4 0"/><path d="M5.2 11.6V20h13.6v-8.4"/>', f: '<path d="M4 9 5.4 4.5h13.2L20 9a2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0 2 2 0 0 1-4 0z"/>', a: '<rect x="10.2" y="14.6" width="3.6" height="5.4" rx=".8"/>' },
  insights: { s: '<path d="M4 19.5h16"/><path d="M5 15.5 9.5 10l3.5 3 5.5-7"/>', f: '<path d="M4 19h16v1.5H4z"/>', a: '<circle cx="18.5" cy="6" r="1.4"/>' },
  settings: { s: '<path d="M4 7h16M4 12h16M4 17h16"/>', f: '<circle cx="8.5" cy="7" r="2.3"/><circle cx="9" cy="17" r="2.3"/>', a: '<circle cx="15.5" cy="12" r="2.4"/>' },
  bell: { s: '<path d="M6.5 16v-5a5.5 5.5 0 0 1 11 0v5l1.5 2h-14z"/>', f: '<path d="M6.5 16v-5a5.5 5.5 0 0 1 11 0v5l1.5 2h-14z"/>', a: '<path d="M10 19.6a2 2 0 0 0 4 0z"/>' },
  goal: { s: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="4.5"/>', f: '<circle cx="12" cy="12" r="8"/>', a: '<circle cx="12" cy="12" r="1.7"/>' },
  note: { s: '<path d="M6 3.5h8.5L19 8v12.5H6z"/><path d="M14.5 3.5V8H19M9 12.5h6M9 16h4"/>', f: '<path d="M6 3.5h8.5L19 8v12.5H6z"/>', a: '<path d="M14.5 3.5 19 8h-4.5z"/>' },
  split: { s: '<path d="M12 21v-6.5c0-2-1.5-3.2-3.5-4.5L5 7.5M12 14.5c0-2 1.5-3.2 3.5-4.5L19 7.5"/><path d="M4.5 4v4h4M19.5 4v4h-4"/>', f: "", a: '<circle cx="12" cy="20.5" r="1.6"/>' },
  search: { s: '<circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/>', f: '<circle cx="10.5" cy="10.5" r="6"/>', a: '<path d="M7.8 9.2a3 3 0 0 1 2.6-1.9v1.2a1.8 1.8 0 0 0-1.5 1.1z"/>' },
  lock: { s: '<rect x="5" y="10.5" width="14" height="10" rx="2.4"/><path d="M8 10.5V8a4 4 0 0 1 8 0v2.5"/>', f: '<rect x="5" y="10.5" width="14" height="10" rx="2.4"/>', a: '<circle cx="12" cy="15.5" r="1.6"/>' },
  unlock: { s: '<rect x="5" y="10.5" width="14" height="10" rx="2.4"/><path d="M8 10.5V8a4 4 0 0 1 7.6-1.7"/>', f: '<rect x="5" y="10.5" width="14" height="10" rx="2.4"/>', a: '<circle cx="12" cy="15.5" r="1.6"/>' },
  calendar: { s: '<rect x="3.5" y="5.5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3.5v4M16 3.5v4"/>', f: '<path d="M3.5 8a2.5 2.5 0 0 1 2.5-2.5h12A2.5 2.5 0 0 1 20.5 8v2h-17z"/>', a: '<rect x="13.5" y="13.5" width="3.5" height="3.5" rx=".9"/>' },
  edit: { s: '<path d="M4 20l1-4.2L15.6 5.2a2 2 0 0 1 2.9 0l.3.3a2 2 0 0 1 0 2.9L8.2 19z"/><path d="M13.8 7l3.2 3.2"/>', f: '<path d="M5 15.8 15.6 5.2a2 2 0 0 1 2.9 0l.3.3a2 2 0 0 1 0 2.9L8.2 19z"/>', a: '<path d="M4 20l1-4.2 3.2 3.2z"/>' },
  import: { s: '<path d="M4 14v4.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V14"/><path d="M12 3.5v11M7.5 10.5 12 15l4.5-4.5"/>', f: '<path d="M4 14h16v4.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z"/>', a: '<circle cx="12" cy="17.6" r="1.1"/>' },
  export: { s: '<path d="M4 14v4.5A1.5 1.5 0 0 0 5.5 20h13a1.5 1.5 0 0 0 1.5-1.5V14"/><path d="M12 15V4M7.5 8.5 12 4l4.5 4.5"/>', f: '<path d="M4 14h16v4.5a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 18.5z"/>', a: '<circle cx="12" cy="17.6" r="1.1"/>' },
  trash: { s: '<path d="M4 6.5h16M9.5 6.5V4h5v2.5M6.5 6.5l1 13.5h9l1-13.5"/><path d="M10.5 10.5v6M13.5 10.5v6"/>', f: '<path d="M6.5 6.5h11l-1 13.5h-9z"/>', a: '<path d="M9.5 4h5v2.5h-5z"/>' },
  assign: { s: '<path d="M12 3.5l1.9 5.1L19 10.5l-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/>', f: '<path d="M12 3.5l1.9 5.1L19 10.5l-5.1 1.9L12 17.5l-1.9-5.1L5 10.5l5.1-1.9z"/>', a: '<path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>' },
  history: { s: '<path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9"/><path d="M4.5 4.5V9H9M12 8v4.5l3 2"/>', f: '<circle cx="12" cy="12" r="7.5"/>', a: '<circle cx="12" cy="12.5" r="1.3"/>' },
  tag: { s: '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-6.4 6.4a1.5 1.5 0 0 1-2.1 0z"/>', f: '<path d="M3.5 12.2V4.5a1 1 0 0 1 1-1h7.7l8.3 8.3a1.5 1.5 0 0 1 0 2.1l-6.4 6.4a1.5 1.5 0 0 1-2.1 0z"/>', a: '<circle cx="8" cy="8" r="1.7"/>' },
  group: { s: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2v8.3a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>', f: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2.2h7a2 2 0 0 1 2 2v8.3a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2z"/>', a: '<rect x="7" y="12" width="6" height="2" rx="1"/>' },
  archive: { s: '<rect x="3.5" y="4.5" width="17" height="4.5" rx="1.5"/><path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9"/>', f: '<path d="M5 9h14v9.5a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 5 18.5z"/>', a: '<rect x="9.5" y="12" width="5" height="1.8" rx=".9"/>' },
  info: { s: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5.5"/>', f: '<circle cx="12" cy="12" r="8.5"/>', a: '<circle cx="12" cy="7.8" r="1.2"/>' },
  person: { s: '<circle cx="12" cy="8.5" r="3.5"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6"/>', f: '<path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6z"/>', a: '<circle cx="12" cy="8.5" r="1.3"/>' },
  people: { s: '<circle cx="9" cy="8.5" r="3.2"/><path d="M3 19.5c.6-3.2 3-5 6-5s5.4 1.8 6 5"/><path d="M15.5 5.6a3 3 0 0 1 0 5.8M17.5 14.8c1.8.6 3 2.2 3.5 4.7"/>', f: '<path d="M3 19.5c.6-3.2 3-5 6-5s5.4 1.8 6 5z"/>', a: '<circle cx="9" cy="8.5" r="1.2"/>' },
  coins: { s: '<ellipse cx="12" cy="6.5" rx="7" ry="2.7"/><path d="M5 6.5v5c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7v-5M5 11.5v5c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7v-5"/>', f: '<path d="M5 6.5v10c0 1.5 3.1 2.7 7 2.7s7-1.2 7-2.7v-10z"/>', a: '<ellipse cx="12" cy="6.5" rx="3" ry="1"/>' },
  data: { s: '<ellipse cx="12" cy="6" rx="7" ry="2.6"/><path d="M5 6v12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6M5 12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6"/>', f: '<path d="M5 6v12c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6z"/>', a: '<circle cx="15.5" cy="17.2" r="1.1"/>' },
  check: { s: '<circle cx="12" cy="12" r="8.5"/><path d="m8.2 12.3 2.6 2.6 5-5.2"/>', f: '<circle cx="12" cy="12" r="8.5"/>', a: "" },
  tip: { s: '<path d="M9 17.5h6M10 20.5h4"/><path d="M8.3 14.6A6 6 0 1 1 15.7 14.6c-.7.6-1 1.4-1 2.2v.7H9.3v-.7c0-.8-.3-1.6-1-2.2z"/>', f: '<path d="M8.3 14.6A6 6 0 1 1 15.7 14.6c-.7.6-1 1.4-1 2.2v.7H9.3v-.7c0-.8-.3-1.6-1-2.2z"/>', a: '<circle cx="12" cy="9.5" r="1.4"/>' },
  warning: { s: '<path d="M12 4 21 19.5H3z"/><path d="M12 10v4.5"/>', f: '<path d="M12 4 21 19.5H3z"/>', a: '<circle cx="12" cy="17" r="1.1"/>' },
  flag: { s: '<path d="M5.5 21V4"/><path d="M5.5 4.5h12l-2.5 4 2.5 4h-12"/>', f: '<path d="M5.5 4.5h12l-2.5 4 2.5 4h-12z"/>', a: '<rect x="8" y="6.5" width="3" height="2.4"/>' },
  refresh: { s: '<path d="M19 12a7 7 0 0 1-12.2 4.7M5 12a7 7 0 0 1 12.2-4.7"/><path d="M17.5 3.5v4h-4M6.5 20.5v-4h4"/>', f: "", a: '<circle cx="12" cy="12" r="1.6"/>' },
  card: { s: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/><path d="M3 10h18"/>', f: '<rect x="3" y="5.5" width="18" height="13" rx="2.5"/>', a: '<rect x="6" y="14" width="4" height="2" rx=".8"/>' },
  scale: { s: '<path d="M12 4v16M7 20h10M5 7h14"/><path d="M5 7l-2.5 6a2.5 2.5 0 0 0 5 0zM19 7l-2.5 6a2.5 2.5 0 0 0 5 0z"/>', f: '<path d="M2.5 13a2.5 2.5 0 0 0 5 0zM16.5 13a2.5 2.5 0 0 0 5 0z"/>', a: '<circle cx="12" cy="4.5" r="1.4"/>' },
  link: { s: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>', f: "", a: "" },
  chart: { s: '<path d="M4 4v16h16"/><path d="M7.5 15l3.5-4 3 2.5 5-6"/>', f: '<path d="M7.5 15l3.5-4 3 2.5 5-6V20H7.5z"/>', a: '<circle cx="19" cy="7.5" r="1.5"/>' },
  pin: { s: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/>', f: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/>', a: '<circle cx="12" cy="10" r="2.2"/>' },
  question: { s: '<circle cx="12" cy="12" r="8.5"/><path d="M9.6 9.5a2.5 2.5 0 1 1 3.4 2.3c-.7.3-1 .8-1 1.5v.5"/>', f: '<circle cx="12" cy="12" r="8.5"/>', a: '<circle cx="12" cy="16.8" r="1.1"/>' },
  block: { s: '<circle cx="12" cy="12" r="8.5"/><path d="M6 6l12 12"/>', f: '<circle cx="12" cy="12" r="8.5"/>', a: "" },
  swap: { s: '<path d="M4 8.5h15M15.5 5l3.5 3.5-3.5 3.5M20 15.5H5M8.5 12 5 15.5 8.5 19"/>', f: "", a: '<circle cx="12" cy="12" r="1.3"/>' },
  plus: { s: '<path d="M12 5v14M5 12h14"/>', f: '<circle cx="12" cy="12" r="8.5"/>', a: "" },
  close: { s: '<path d="M7 7l10 10M17 7 7 17"/>', f: "", a: "" },
  tick: { s: '<path d="m5.5 12.5 4.2 4.2L18.5 7.5"/>', f: "", a: "" },
  ring: { s: '<circle cx="12" cy="12" r="6.5"/>', f: "", a: "" },
  chevD: { s: '<path d="m6 9 6 6 6-6"/>', f: "", a: "" },
  chevR: { s: '<path d="m9 6 6 6-6 6"/>', f: "", a: "" },
  chevU: { s: '<path d="m6 15 6-6 6 6"/>', f: "", a: "" },
  back: { s: '<path d="M19 12H5M11 6l-6 6 6 6"/>', f: "", a: "" },
  next: { s: '<path d="M5 12h14M13 6l6 6-6 6"/>', f: "", a: "" },
  undo: { s: '<path d="M9 14 4.5 9.5 9 5"/><path d="M4.5 9.5H14a5.5 5.5 0 0 1 0 11h-3"/>', f: "", a: "" },
  redo: { s: '<path d="m15 14 4.5-4.5L15 5"/><path d="M19.5 9.5H10a5.5 5.5 0 0 0 0 11h3"/>', f: "", a: "" },
  reorder: { s: '<path d="M12 3.5v17M8 7.5l4-4 4 4M8 16.5l4 4 4-4"/>', f: "", a: "" },
  grip: { s: '<path d="M6 8h12M6 12h12M6 16h12"/>', f: "", a: "" },
  pending: { s: '<path d="M7 3.5h10M7 20.5h10"/><path d="M8.5 3.5c0 4.2 3.5 5.3 3.5 8.5s-3.5 4.3-3.5 8.5M15.5 3.5c0 4.2-3.5 5.3-3.5 8.5s3.5 4.3 3.5 8.5"/>', f: '<path d="M9 20.5c.3-2.6 1.8-3.6 3-4.5 1.2.9 2.7 1.9 3 4.5z"/>', a: '<circle cx="12" cy="13.8" r=".9"/>' },
  backspace: { s: '<path d="M8.5 5.5H20v13H8.5L3 12z"/><path d="m11 9.5 5 5M16 9.5l-5 5"/>', f: '<path d="M8.5 5.5H20v13H8.5L3 12z"/>', a: "" },
};
export const ART_NAMES = Object.keys(G);

const NS = "http://www.w3.org/2000/svg";
/** One illustration as an <svg class="art">. size: CSS length (default 1.25em, sized to the text around it). */
export function art(name, { size, label } = {}) {
  const g = G[name] || G.info;
  const svg = document.createElementNS(NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", `art art-${name}`);
  if (size) { svg.style.width = size; svg.style.height = size; }
  if (label) { svg.setAttribute("role", "img"); svg.setAttribute("aria-label", label); } else svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = (g.f ? `<g class="art-f">${g.f}</g>` : "") + `<g class="art-s">${g.s}</g>` + (g.a ? `<g class="art-a">${g.a}</g>` : ""); // static markup only
  return svg;
}

/** Which drawing replaces which emoji. Some depend on the words after them (🗂 Archive vs 🗂 Group). */
const EMOJI = {
  "🏦": "accounts", "📊": "chart", "💸": "tx", "👥": "people", "⚙": "settings", "🔧": "settings", "🔔": "bell",
  "🎯": "goal", "📝": "note", "🔀": "split", "🔍": "search", "🔒": "lock", "🔓": "unlock", "📅": "calendar",
  "✏": "edit", "📥": "import", "📤": "export", "🗑": "trash", "✨": "assign", "🎉": "assign", "🚀": "assign",
  "💎": "assign", "📜": "history", "📋": "history", "🏷": "tag", "🗂": "group", "📂": "group", "💰": "coins",
  "💾": "data", "👤": "person", "✅": "check", "💡": "tip", "⚠": "warning", "💥": "warning", "🔴": "warning",
  "🏁": "flag", "🔄": "refresh", "↻": "refresh", "💳": "card", "⚖": "scale", "🧮": "scale", "🔗": "link",
  "⛓": "link", "📈": "chart", "📍": "pin", "❓": "question", "🤔": "question", "🛟": "question", "🚫": "block",
  "⏳": "pending", "➕": "plus", "＋": "plus", "↔": "swap",
  "✓": "tick", "✔": "tick", "✕": "close", "✖": "close", "○": "ring", "▼": "chevD", "▶": "chevR", "▲": "chevU",
  "←": "back", "→": "next", "↩": "undo", "↪": "redo", "↕": "reorder", "⌫": "backspace", "≡": "grip",
};
const LEAD = new RegExp(`^\\s*(${Object.keys(EMOJI).map((k) => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})\\uFE0F?\\s*`, "u");

// Names the user typed keep their own emoji; only the app's labels are drawn. Matched by prefix because a title or
// line often starts with a name and goes on ("🔧 Repairs history").
let ownNames = [];
let drawn = []; // [category name, drawing], longest name first so "Car Wash" wins over "Car"
const LEAD_EMOJI = /^(?:[\p{Extended_Pictographic}\p{Regional_Indicator}\p{Emoji_Modifier}\uFE0F\u200D\u20E3]\s*)+/u;
// What may follow a category's name in a label that still means that category.
const AFTER = /^($| ?[(·:—?]| history\b)/;

/** A label naming a category with a chosen drawing: [drawing, name without its emoji]; otherwise [label]. */
export function nameArt(label) {
  const s = String(label ?? "");
  const hit = drawn.find(([n]) => s.startsWith(n) && AFTER.test(s.slice(n.length)));
  return hit ? [iconSvg(hit[1]), s.replace(LEAD_EMOJI, "") || s] : [s];
}

/** Where an emoji-named category sits after other words ("Approve 🎁 Gifts"): [index, name], or null. */
export function findInside(s, names) {
  for (const n of names) {
    if (!LEAD_EMOJI.test(n)) continue;
    const at = s.indexOf(` ${n}`);
    if (at >= 0 && !/^[\p{L}\p{N}]/u.test(s.slice(at + 1 + n.length))) return [at + 1, n];
  }
  return null;
}

export function insideArt(label) {
  const s = String(label ?? "");
  const hit = findInside(s, drawn.map(([n]) => n));
  if (!hit) return null;
  const [at, n] = hit;
  return [s.slice(0, at), iconSvg(drawn.find(([x]) => x === n)[1]), n.replace(LEAD_EMOJI, "") + s.slice(at + n.length)];
}

export function keepOwnNames(state) {
  const found = new Set();
  const icons = new Map();
  // The open budget goes last so its choice wins when two budgets share a category name.
  const budgets = [...(state?.budgets || [])].sort((x) => (x.id === state.activeBudgetId ? 1 : -1));
  for (const b of budgets) {
    for (const c of b.categories || []) {
      const n = String(c.name || "").trim();
      if (hasIcon(c.icon)) icons.set(n, c.icon); else icons.delete(n);
    }
  }
  drawn = [...icons].sort((x, y) => y[0].length - x[0].length);
  const add = (v) => {
    const s = String(v || "").trim();
    const m = LEAD.exec(s);
    if (m && m[0].length < s.length) found.add(s);
  };
  for (const b of state?.budgets || []) {
    add(b.name);
    for (const list of [b.categoryGroups, b.categories, b.accounts]) for (const x of list || []) add(x.name);
    for (const p of b.payees || []) { add(p.name); add(p.canonicalName); add(p.displayName); }
    for (const t of b.transactions || []) { add(t.payee); add(t.originalPayee); }
  }
  ownNames = [...found];
}

/** A label with its leading emoji taken off (for places that can only hold text, like <option>). */
export function stripEmoji(label) {
  const [a, t] = emojiLabel(label);
  return t === undefined ? a : t;
}

/** The drawing for an emoji, or null. */
export function artForEmoji(e, rest = "") {
  const k = String(e || "").replace(/️/g, "").trim();
  let name = EMOJI[k];
  if (!name) return null;
  if (k === "🗂" && /archiv|restore/i.test(rest)) name = "archive";
  if (k === "👥" && /payee/i.test(rest)) name = "payees";
  return name;
}

/**
 * A label that may start with an emoji ("✏️ Rename"): returns [drawing, "Rename"], or [label] unchanged.
 * Use it wherever a label is rendered, so emoji in older labels become illustrations.
 */
export function artLabel(label) {
  const named = nameArt(label);
  return named.length > 1 ? named : emojiLabel(label);
}

function emojiLabel(label) {
  const s = String(label ?? "").replace(/\u26D3\uFE0F?\u200D\u{1F4A5}/u, "\u{1F4A5}"); // ⛓️‍💥 broken link
  const m = LEAD.exec(s);
  if (!m || ownNames.some((n) => s.trimStart().startsWith(n))) return [s];
  const rest = s.slice(m[0].length);
  const name = artForEmoji(m[1], rest);
  return name ? [art(name), rest] : [s];
}
