// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.17.0",
    slides: [{ title: "Guide: moving money, and a way out", body: "Move money, Put money here, Take money out, Cover it and Fund the goal now ask from where, to where and how much, then show one card with the new balances. Split between several opens the full sheet. Purchases and money moves have Back and Cancel on every step; Cancel saves nothing." }],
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
  {
    version: "2.13.2",
    slides: [{ title: "Guide: matching keypad", body: "The number keypad on the Guide tab now matches your chosen look." }],
  },
  {
    version: "2.13.1",
    slides: [{ title: "Names on Reconcile", body: "Card payments and transfers on the Reconcile screen now say what they are instead of showing a dash." }],
  },
  {
    version: "2.13.0",
    slides: [{ title: "Guide: Reconcile on the account", body: "An account card on the Guide now has a Reconcile button beside Edit." }],
  },
  {
    version: "2.12.0",
    slides: [{ title: "Add a store on the spot", body: "On the Guide, \u201cI\u2019m at a store\u201d now has A new store: type its name and this spot is saved for it. A payee with no transactions can be removed from its payee sheet." }],
  },
  {
    version: "2.11.1",
    slides: [{ title: "Activity says what changed", body: "Each entry names the item and shows what it changed from and to, including drawings. Bank syncs list what came in, and entries where nothing visible changed are gone." }],
  },
  {
    version: "2.11.0",
    slides: [{ title: "Busiest accounts first", body: "Accounts, on the Accounts screen and the Guide, are listed by how many transactions they had in the last 90 days." }],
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
