// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.20.0",
    slides: [{ title: "Locations are saved only when you turn it on", body: "A new purchase no longer saves where you are. Turn on Save this location, in the Guide or the full app, to keep it. Saved locations stay; remove them under Settings, Saved locations. In the Guide, Split or transfer now opens the form without the keypad over it." }],
  },
  {
    version: "2.19.1",
    slides: [{ title: "Busiest accounts first in dropdowns", body: "Account dropdowns list your busiest accounts first, in the Guide and the full app." }],
  },
  {
    version: "2.19.0",
    slides: [{ title: "Guide: a shorter check card", body: "Check and save is now one line each for amount, category, account, date and note, and fits without scrolling. Tap a line to change it. Money in or out is the +/− button on the amount keypad." }],
  },
  {
    version: "2.18.1",
    slides: [{ title: "Easier to read buttons", body: "In the darker Guide looks, the picked Out or In button and category now have dark lettering." }],
  },
  {
    version: "2.18.0",
    slides: [{ title: "Guide: moving money, and a way out", body: "Move money, Put money here, Take money out, Cover it and Fund the goal now ask from where, to where and how much, then show one card with the new balances. Split between several opens the full sheet. Purchases and money moves have Back and Cancel on every step; Cancel saves nothing." }],
  },
  {
    version: "2.17.0",
    slides: [{ title: "Stores on Start", body: "Stores near you show as pin buttons on the Guide\u2019s Start card. On a store\u2019s card, tap a category to enter the amount with the store and category filled in." }],
  },
  {
    version: "2.16.1",
    slides: [{ title: "Card stack scrolling", body: "Scrolling no longer brings the card under your finger to the front. It comes up when you tap it." }],
  },
  {
    version: "2.16.0",
    slides: [{ title: "Name your store locations", body: "You're asked to name each new location. Open one from its payee or from Saved locations in Settings to rename it, see it in Maps or remove it." }],
  },
  {
    version: "2.15.0",
    slides: [{ title: "Guide: one question at a time", body: "I bought something now asks how much, then where, then shows one card to check and save. Edit on a spending or income card opens the same card. Splits and transfers still use the full form." }],
  },
  {
    version: "2.14.0",
    slides: [{ title: "Payees with a location", body: "Payees has a Has location filter for spots saved on this phone. A payee with more than one spot shows how many." }],
  },
];

function versionCmp(a, b) {
  const pa = String(a || "0").split(".").map((n) => Number(n) || 0);
  const pb = String(b || "0").split(".").map((n) => Number(n) || 0);
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] || 0) - (pb[i] || 0);
    if (d) return d;
  }
  return 0;
}

function taggedSlides() {
  return RELEASES.flatMap((r) => r.slides.map((s) => ({ ...s, version: r.version })));
}

/** The notes as plain text, newest release first. With no slides given: every release. */
export function openWhatsNew(slides) {
  const all = slides?.length ? slides : taggedSlides();
  if (!all.length) return null;
  const partial = all.length < taggedSlides().length;
  let sheet = null;
  sheet = openSheet({
    title: "What's new",
    body: (host) => {
      host.append(h("div", { class: "wn-notes" }, ...notesList(all)));
      if (partial) host.append(h("button", { type: "button", class: "btn ghost wn-all", text: "All updates", onclick: () => { sheet?.close(); openWhatsNew(); } }));
    },
  });
  sheet.content.parentElement.classList.add("wn-sheet");
  return sheet;
}

/** Updates as plain text, newest first, grouped by version. */
function notesList(slides) {
  const byVersion = new Map();
  for (const s of slides) {
    if (!byVersion.has(s.version)) byVersion.set(s.version, []);
    byVersion.get(s.version).push(s);
  }
  return [...byVersion.entries()].sort((a, b) => versionCmp(b[0], a[0])).map(([v, items]) => h("section", { class: "wn-ver" },
    h("p", { class: "kicker", text: `Version ${v}` }),
    h("ul", {}, ...items.map((it) => h("li", {}, h("strong", { text: it.title }), " ", h("span", { text: it.body })))),
  ));
}
