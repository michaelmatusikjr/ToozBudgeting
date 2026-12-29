// Guide looks.
import { deviceGet, deviceSet } from "../store.js";
import { PROPS, deriveCustom, enforceContrast } from "../theme.js";

const KEY = "guideLook";

/** `bg` must match the look's --bg. */
export const GUIDE_LOOKS = [
  { id: "atelier", name: "Atelier", hint: "Warm paper, gilt rules, deep green cards", bg: "#e9e2d4", swatch: "#24382f" },
  { id: "bank", name: "Private bank", hint: "Near black with gold hairlines", bg: "#0b0b0d", swatch: "#c6a45c" },
  { id: "glass", name: "Liquid glass", hint: "Frosted glass over soft navy spheres", bg: "#141a2b", swatch: "#7f9fe0" },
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

const six = (v) => v.trim().replace(/^#(.)(.)(.)$/, "#$1$1$2$2$3$3");

/** Sheets, pickers, search and toasts hang off <body>, so the look's colors go there too. */
function dressBody(on) {
  const body = document.body;
  for (const p of PROPS) body.style.removeProperty(p);
  if (!on) { delete body.dataset.look; return; }
  body.dataset.look = current.id;
  // Colors a look doesn't name; :where lets the stylesheet win.
  const cs = getComputedStyle(body);
  const [surface, ink, accent] = ["--surface", "--ink", "--accent"].map((p) => six(cs.getPropertyValue(p)));
  const { vars } = deriveCustom({ bg: current.bg, surface, ink, accent });
  let sheet = document.getElementById("guide-vars");
  if (!sheet) document.head.append(sheet = Object.assign(document.createElement("style"), { id: "guide-vars" }));
  sheet.textContent = `:where(body[data-look="${current.id}"]){${Object.entries(vars).map(([k, v]) => `${k}:${v}`).join(";")}}`;
  enforceContrast(body);
}

/** iOS colors the clock strip from a fixed top bar, read when one is added. */
function capTop(color) {
  const old = document.querySelector(".gd-cap");
  if (old?.dataset.c === color) return;
  old?.remove();
  if (!color) return;
  const cap = Object.assign(document.createElement("div"), { className: "gd-cap" });
  cap.dataset.c = cap.style.backgroundColor = color;
  document.body.append(cap);
}

let was = null;
export function paintChrome(on) {
  const root = globalThis.document?.documentElement;
  if (!root) return;
  const metas = [...document.querySelectorAll('meta[name="theme-color"]')];
  dressBody(on);
  capTop(on ? current.bg : "");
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
