// The small drawings on the start card's choices; only some looks show them.
import { h } from "../ui.js";

const PATHS = {
  bag: '<path d="M6 8h12l-1 12H7zM9 8a3 3 0 0 1 6 0"/>',
  money: '<circle cx="12" cy="12" r="8"/><path d="M12 8v8M10 10h3a1.5 1.5 0 0 1 0 3h-2"/>',
  bell: '<path d="M6 17h12c-2-2-1-8-6-8s-4 6-6 8zM10 20h4M12 6v3"/>',
  pie: '<path d="M12 4a8 8 0 1 0 8 8h-8zM15 3.5a7 7 0 0 1 5.5 5.5H15z"/>',
  card: '<rect x="4" y="6" width="16" height="12" rx="2"/><path d="M4 10h16"/>',
  clock: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4l3 2"/>',
};

export function pickIcon(name) {
  if (!PATHS[name]) return null;
  const el = h("span", { class: "gd-ico", "aria-hidden": "true" });
  el.innerHTML = `<svg viewBox="0 0 24 24">${PATHS[name]}</svg>`;
  return el;
}
