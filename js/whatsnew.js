// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.5.0",
    slides: [{ title: "Alerts tab", body: "Settings has a new Alerts tab. Turn bank syncs and household requests on or off separately, pause everything, or choose budgets. The Guide’s Alerts card matches." }],
  },
  {
    version: "2.4.2",
    slides: [{ title: "Guide: tidier cards", body: "Cards now join their tabs like a folder and stay put while their contents scroll. Date rows are easier to see." }],
  },
  {
    version: "2.4.1",
    slides: [{ title: "Guide: alerts", body: "The alert switches are now right on the Guide’s Alerts card." }],
  },
  {
    version: "2.4.0",
    slides: [{ title: "Guide: settings", body: "Settings on the Guide tab is now six topic cards, with About at the bottom." }],
  },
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
