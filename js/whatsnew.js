// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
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
  {
    version: "2.10.0",
    slides: [{ title: "More category drawings", body: "Many more drawings to pick from, including nail polish and the American flag. Search words like nails, flag, shoes or lessons." }],
  },
  {
    version: "2.9.0",
    slides: [{ title: "Guide: category pills", body: "A review card shows up to three categories you have used for that payee. Tap one to file it." }],
  },
  {
    version: "2.8.1",
    slides: [{ title: "Sync no longer covers the Guide", body: "On the Guide tab, the sync animation and its message now open their own space under the title instead of covering Search, the tabs or your card." }],
  },
  {
    version: "2.8.0",
    slides: [{ title: "Old devices drop off", body: "A device that hasn’t opened ToozBudget for 60 days stops getting notifications, after one last notice 3 days ahead. Opening the app there signs it back up if its switch is still on." }],
  },
  {
    version: "2.7.0",
    slides: [{ title: "Each Guide look syncs its own way", body: "Pulling down on the Guide now draws a gilt rule in Atelier, closing hairlines in Private bank, a filling glass tube in Liquid glass, meter lamps in Instrument and fanning cards in Card stack." }],
  },
  {
    version: "2.6.2",
    slides: [{ title: "Steadier sync line", body: "The gold sync line now stays attached to the header while you pull, on every screen. The Guide no longer bounces when pulled." }],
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
