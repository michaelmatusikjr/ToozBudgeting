// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.3.0",
    slides: [{ title: "A new look for syncing", body: "Pulling down now draws a gold thread under the header. A glint runs along it while syncing, then it turns green, or red with what went wrong. The computer’s sync button shows it too." }],
  },
  {
    version: "2.2.4",
    slides: [{ title: "Guide: fewer bottom buttons", body: "The bottom of the Guide tab now has just Full app and Settings." }],
  },
  {
    version: "2.2.3",
    slides: [{ title: "Guide scrolling", body: "Scrolling up on a Guide card no longer starts a sync before you reach the top. The last 7 days has date headers that stay in view." }],
  },
  {
    version: "2.2.2",
    slides: [{ title: "Simpler category history", body: "A category's History tab now lists each month in a plain table with Assigned and Spent. Tapping a month no longer moves the budget." }],
  },
  {
    version: "2.2.1",
    slides: [{ title: "See a transaction before editing", body: "Tapping a transaction on a category’s sheet now shows its details first, with an Edit button." }],
  },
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
