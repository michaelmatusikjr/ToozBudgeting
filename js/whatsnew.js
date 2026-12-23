// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.2.0",
    slides: [{ title: "Guide: detail cards", body: "Tapping a transaction, account, payee, group or search result on the Guide tab now opens a Guide card with its details and one Edit button." }],
  },
  {
    version: "2.1.0",
    slides: [{ title: "Guide: search and the last week", body: "Searching from the Guide tab opens a category or your accounts as Guide cards. What happened? now shows the last 7 days." }],
  },
  {
    version: "2.0.2",
    slides: [{ title: "Now called ToozBudget", body: "The app has a shorter name. The name under the Home Screen icon changes only if you remove the app and add it again." }],
  },
  {
    version: "2.0.1",
    slides: [{ title: "One name everywhere", body: "The short name Tooz was replaced with the full app name." }],
  },
  {
    version: "2.0.0",
    slides: [{ title: "Version 2", body: "The Guide tab, a test screen you can turn on in Settings, then Device, is a big enough change to start version 2." }],
  },
  {
    version: "1.80.1",
    slides: [{ title: "Your frequent categories", body: "Can I spend? now lists the categories you use more than twice a month, most used first, up to 12." }],
  },
  {
    version: "1.80.0",
    slides: [{ title: "Can I spend?", body: "In the Guide tab, your six most used categories are listed right away, with Show all categories underneath." }],
  },
  {
    version: "1.79.0",
    slides: [{ title: "Ask someone", body: "Hand a fix-now item to someone in your household: a category, overspending, a payment and more. They get a notification, and it waits in their alerts until it is done." }],
  },
  {
    version: "1.78.0",
    slides: [{ title: "Guide tab: one at a time", body: "Needs you now deals one card at a time. Fix it or swipe it away for later. Tapped notifications open there, and Plan my money can fund later months." }],
  },
  {
    version: "1.77.4",
    slides: [{ title: "Save closes Fix transactions", body: "Tapping Save now closes the card. The check mark only approves a suggested category and never clears one. Money sent to Ready to Assign now shows its new amount." }],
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
