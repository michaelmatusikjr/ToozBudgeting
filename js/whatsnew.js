// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.29.0",
    slides: [{ title: "Guide: categories and goals", body: "Add, edit, reorder and archive categories and groups without leaving the Guide, and set each one's goal. Find it under Plan my money, Categories and goals." }],
  },
  {
    version: "2.28.0",
    slides: [{ title: "Guide: settings and a smarter bottom bar", body: "Budgets, bank sync and bank file import are now Guide cards. While you edit something, the bottom shows Cancel, and Settings screens no longer show a Settings button." }],
  },
  {
    version: "2.27.0",
    slides: [{ title: "Split with sliders", body: "Drag a bar under each category to split a purchase, in the Guide and the full app. Tap an amount to type it exactly; a typed amount stays put." }],
  },
  {
    version: "2.26.0",
    slides: [{ title: "Guide: looking back", body: "Past months, a category's or group's history month by month, and who changed what, with filters and export, now open as Guide cards." }],
  },
  {
    version: "2.25.0",
    slides: [{ title: "Guide: your accounts", body: "Add, rename, archive, delete and restore accounts on the Guide tab, and move money between them from an account's card." }],
  },
  {
    version: "2.24.0",
    slides: [{ title: "Guide: your transactions", body: "Open What happened?, then All transactions. Filter the list, change several at once, sort out duplicates and match card payments without leaving the Guide." }],
  },
  {
    version: "2.23.0",
    slides: [{ title: "Guide: your household", body: "People is now all Guide cards: your name, household members, roles, invites, removing someone and signing out." }],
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
