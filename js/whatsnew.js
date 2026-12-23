// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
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
  {
    version: "1.77.3",
    slides: [{ title: "One tap to close", body: "With the keypad open, tapping the close button now closes the whole card. Cards that use the keypad stay at the top of the screen." }],
  },
  {
    version: "1.77.2",
    slides: [{ title: "Guide tab colors", body: "The Guide tab now uses your selected theme colors." }],
  },
  {
    version: "1.77.1",
    slides: [{ title: "Undo brings waiting payments back", body: "If you undo a match you made under Waiting for match, the payment now reappears in that list right away." }],
  },
  {
    version: "1.77.0",
    slides: [{ title: "Try the Guide tab", body: "A test screen of big cards that gets you where you need to go, and shows what is left at a store you have saved. Turn it on in Settings, then Device." }],
  },
  {
    version: "1.76.1",
    slides: [{ title: "Readable waiting payments", body: "Rows under Waiting for match now use the full width, so the payee and details are no longer squeezed into a narrow column." }],
  },
  {
    version: "1.76.0",
    slides: [{ title: "Review, then save", body: "In Fix transactions, nothing changes until you tap Save. Category lists now start with what you usually pick for that payee, then what you use most." }],
  },
  {
    version: "1.75.0",
    slides: [{ title: "Drawings for categories", body: "Open a category, go to Settings and tap Choose a drawing. Search words like car or gift. Your emoji comes back if you remove the drawing." }],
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
