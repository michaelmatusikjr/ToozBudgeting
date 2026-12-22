// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "1.74.1",
    slides: [{ title: "A quieter month header", body: "The count of goals still short is gone from under the month. Money assigned in future months stays." }],
  },
  {
    version: "1.74.0",
    slides: [{ title: "One screen for funding goals", body: "Auto-Assign and the goal rings now open the same screen. It picks where the money comes from, and you can change it. The Fund link under the month is gone." }],
  },
  {
    version: "1.73.1",
    slides: [{ title: "Alerts always reachable", body: "All alerts stays in the computer sidebar, and under + whenever there is any alert." }],
  },
  {
    version: "1.73.0",
    slides: [{ title: "Alerts moved to the +", body: "The bell is gone. A count on + shows what needs fixing; tap it to see the list. On a computer the list and the sync button are in the sidebar." }],
  },
  {
    version: "1.72.1",
    slides: [{ title: "Fix categories from the alert", body: "Review transactions in Alerts now opens Fix transactions, where you can pick each missing category." }],
  },
  {
    version: "1.72.0",
    slides: [{ title: "Edit categories", body: "A new screen for moving categories and groups, and adding either one. Find it under + on the Budget, or hold a category. Cancel puts the order back." }],
  },
  {
    version: "1.71.0",
    slides: [{ title: "The budget holds still", body: "Goals short and money assigned ahead now share one line under the month. Changing month keeps your place." }],
  },
  {
    version: "1.70.4",
    slides: [{ title: "Even budget rows", body: "Every category row is now the same height. On a phone, the goal and the amount spent share the second line." }],
  },
  {
    version: "1.70.3",
    slides: [{ title: "Goals on their own line", body: "Every goal ring now sits under the category name. Met goals say Fully funded, and savings goals show how far along they are." }],
  },
  {
    version: "1.70.2",
    slides: [{ title: "Gold rings line up", body: "The gold goal ring and its amount now sit on their own line under every category name, long or short." }],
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
