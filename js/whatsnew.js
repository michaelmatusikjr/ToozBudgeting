// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "1.70.0",
    slides: [{ title: "A new Move money", body: "The money you are moving from stays at the top. Tick one or more categories below it, then slide or type how much each gets." }],
  },
  {
    version: "1.69.2",
    slides: [{ title: "Tidier bubble", body: "It fits long category names, stays twice as long and swipes away. New bank transactions don't raise it; approving one does." }],
  },
  {
    version: "1.69.1",
    slides: [{ title: "Category lists without the keyboard", body: "Every category list now opens without the keyboard. Tap Search when you want to type." }],
  },
  {
    version: "1.69.0",
    slides: [{ title: "A new look for Saved", body: "When money moves, a bubble rises from the + button with the new balance, the change and Undo, also after an undo or redo. Long messages no longer crowd the rounded corners." }],
  },
  {
    version: "1.68.2",
    slides: [{ title: "Tidier card rows", body: "A card row no longer repeats what you owe under its name; the balance on the right shows it." }],
  },
  {
    version: "1.68.1",
    slides: [{ title: "No more bank balance alerts", body: "Banks report balances before transactions, so the alert is gone. Linked accounts get the 30-day reconcile reminder again." }],
  },
  {
    version: "1.68.0",
    slides: [{ title: "+ is in the bottom bar", body: "It sits in the middle and no longer covers anything. On Budget it opens the same menu; on other screens it adds a transaction." }],
  },
  {
    version: "1.67.2",
    slides: [{ title: "No more guessed categories", body: "A bank purchase from a payee with no default or suggested category now comes in with no category." }],
  },
  {
    version: "1.67.1",
    slides: [{ title: "Keypad and location", body: "A sheet now sits above the keypad. A new transaction has \"Don't use location\" for purchases you type away from the store." }],
  },
  {
    version: "1.67.0",
    slides: [{ title: "A shorter app", body: "Insights is under the Budget month title, CSV import is in Settings, payee resets are under Advanced, and one Theme colors button replaces the theme cards." }],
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
