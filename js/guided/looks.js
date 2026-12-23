// The Guide's looks: which one this device uses, and the phone's status bar color to match.
import { deviceGet, deviceSet } from "../store.js";

const KEY = "guideLook";

/** In the order they are offered. `bg` must match --bg in css/guide-looks/<id>.css. */
export const GUIDE_LOOKS = [
  { id: "atelier", name: "Atelier", hint: "Warm paper, gilt rules, deep green cards", bg: "#e9e2d4", swatch: "#24382f" },
  { id: "bank", name: "Private bank", hint: "Near black with gold hairlines", bg: "#0b0b0d", swatch: "#c6a45c" },
  { id: "glass", name: "Liquid glass", hint: "Frosted panels over drifting color", bg: "#0d1030", swatch: "#8d5cff" },
  { id: "instrument", name: "Instrument", hint: "A dark readout and physical keys", bg: "#dfe0e2", swatch: "#ff5a1f" },
  { id: "stack", name: "Card stack", hint: "Colored passes, like a wallet", bg: "#000000", swatch: "#2fbf8f" },
];

export const lookById = (id) => GUIDE_LOOKS.find((l) => l.id === id) || GUIDE_LOOKS[0];

let current = GUIDE_LOOKS[0];
export const currentLook = () => current;

export async function loadLook() {
  current = lookById(await deviceGet(KEY));
}

export async function setLook(id) {
  current = lookById(id);
  await deviceSet(KEY, current.id);
}

let was = null;
/** While the Guide is up, the status bar and overscroll take its background; leaving puts the theme's back. */
export function paintChrome(on) {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  const metas = [...document.querySelectorAll('meta[name="theme-color"]')];
  if (on) {
    was ||= metas.map((m) => m.content);
    for (const m of metas) m.content = current.bg;
    root.style.backgroundColor = document.body.style.backgroundColor = current.bg;
  } else if (was) {
    metas.forEach((m, i) => { m.content = was[i]; });
    root.style.backgroundColor = document.body.style.backgroundColor = "";
    was = null;
  }
}
