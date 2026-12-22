// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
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
  {
    version: "1.66.0",
    slides: [{ title: "Account pages", body: "Tap an account to see its balance, Reconcile and Transfer, with its transactions below." }],
  },
  {
    version: "1.65.0",
    slides: [{ title: "Category page with tabs", body: "Tap a category to see what's left first, then tabs for this month's activity, history and settings." }],
  },
  {
    version: "1.64.0",
    slides: [{ title: "Quieter bell", body: "The bell turns red only for things to fix now; a grey dot means when you have time. Bank-linked accounts speak up only if they don't match the bank." }],
  },
  {
    version: "1.63.0",
    slides: [{ title: "Payee by location", body: "Type a purchase at a store once and next time you're there the payee fills in. Locations stay on this phone; a payee's sheet can forget them." }],
  },
  {
    version: "1.62.0",
    slides: [{ title: "Faster entry", body: "A new transaction opens straight to the keypad. Account, date and note are under More, and a suggested category you save counts as confirmed." }],
  },
  {
    version: "1.61.0",
    slides: [{ title: "See what changed", body: "After a change, a pill shows the category and its Available counting to the new amount. New entries stay in date order; only bank pending charges sit apart." }],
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
