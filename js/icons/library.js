// Looks up category drawings.
import a from "./set1.js";
import b from "./set2.js";
import c from "./set3.js";
import d from "./set4.js";
import e from "./set5.js";
import f from "./set6.js";
import g from "./set7.js";
import h from "./set8.js";
import i from "./set9.js";
import j from "./set10.js";
import own from "./custom.js";

const ALL = { ...a, ...b, ...c, ...d, ...e, ...f, ...g, ...h, ...i, ...j, ...own };

export const hasIcon = (name) => Object.hasOwn(ALL, name || "");

export function searchIcons(q) {
  const s = String(q || "").trim().toLowerCase();
  return Object.keys(ALL).filter((n) => !s || `${n.replace(/-/g, " ")} ${ALL[n][0]}`.includes(s));
}

export function iconSvg(name) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 256 256");
  svg.setAttribute("class", "art art-lib");
  svg.setAttribute("aria-hidden", "true");
  svg.innerHTML = ALL[name][1]; // static markup only
  return svg;
}
