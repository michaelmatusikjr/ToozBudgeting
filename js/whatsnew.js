// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.23.0",
    slides: [{ title: "Guide: looking back", body: "Past months, a category's or group's history month by month, and who changed what, with filters and export, now open as Guide cards." }],
  },
  {
    version: "2.22.0",
    slides: [{ title: "Guide: splits, transfers and payees", body: "Split a purchase a line per category, or make it a transfer, without leaving the Guide. A payee's Edit now changes its name, category and locations, and merges it, there too." },
      { title: "One location switch", body: "A new transaction has one Save this location switch, off until you turn it on." }],
  },
  {
    version: "2.21.0",
    slides: [{ title: "Locations are saved only when you turn it on", body: "A new purchase no longer saves where you are. Turn on Save this location, in the Guide or the full app, to keep it. Saved locations stay; remove them under Settings, Saved locations. In the Guide, Split or transfer now opens the form without the keypad over it." }],
  },
  {
    version: "2.20.1",
    slides: [{ title: "Guide: matching pop-ups", body: "On the Guide tab, the Saved, Undo and changed-amount pop-ups now match your chosen look, each with its own entrance." }],
  },
  {
    version: "2.20.0",
    slides: [{ title: "Same place?", body: "Saving a location where another payee already has one now asks if it\u2019s the same place. Say yes to share its name, or name it separately." }],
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
