// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
// A note about something only the full app has gets `full: true`, and the Guide leaves it out.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.54.1",
    slides: [{ title: "Guide: Look closer is back", body: "A category's card has Look closer again, with this month's transactions, its history and its settings in one place." }, { title: "Purchases start on the right account", body: "Once you enter the payee, a purchase starts on the account you use most there. With a tie or a new payee, it's the one you used most in the last 30 days." }, { title: "Undo a restore", body: "Undo works after you restore a backup. It asks first, then brings back the budget you had before." }],
  },
  {
    version: "2.54.0",
    slides: [{ title: "Suggestions wait for you", body: "A suggested category no longer counts against its amount left until you pick it, including on purchases already waiting. Those purchases show the same Suggested choice when you review them." }],
  },
  {
    version: "2.53.0",
    slides: [{ title: "Guide: cover all overspending at once", body: "One card lists every overspent category with its own slider. Add where the money comes from, and search the category list by name. Move money and Cover are also more compact, and money you can take from lists this month before later months." }],
  },
  {
    version: "2.52.6",
    slides: [{ title: "Drawn icons after other words", body: "A category's drawn icon now shows in labels like Approve Gifts too, where the emoji used to appear." }],
  },
  {
    version: "2.52.5",
    slides: [{ title: "Guide: simpler covering", body: "Cover it works on just the one overspent category, and where the money comes from is on the same screen with its sliders." }],
  },
  {
    version: "2.52.4",
    slides: [
      { title: "Reconcile starts empty", body: "Your bank's balance is no longer filled in for you. Enter it, and Finish turns on. If the balance is zero, type 0." },
      { title: "Guide: no Skip for the payee", body: "Every purchase, return and paycheck needs a payee to save, so the payee card no longer offers to skip it." },
    ],
  },
  {
    version: "2.52.3",
    slides: [
      { title: "Guide: fewer trips to the full app", body: "Editing a transfer or card payment, Details in a review, picking a missing account and covering an earlier month all have their own Guide cards. Look closer is gone from a category's card, since History and Edit category do the same." },
      { title: "Category lists open at the top", body: "With nothing chosen yet, the list starts on your most used categories instead of the end." },
      { title: "Guide: fewer dead ends", body: "An account, payee or archived category has a See all button under its newest transactions. A transaction opened from Reconcile is the only one shown, then you're back at Reconcile. Save on a split says which line needs an amount and goes there." },
      { title: "Guide: Move money", body: "The switch says Goes to or Comes from. When only one category can give or get the money, it's already picked. A short card payment opens with the missing amount filled in." },
      { title: "Guide: small fixes", body: "Creating a category is now called New category everywhere, and the check mark in Select several is round again." },
    ],
  },
  {
    version: "2.52.2",
    slides: [{ title: "Guide: one month, one move", body: "Auto-assign goals now fills one month. After you tap Move, it asks about the next month if money is left, as a separate move with its own Undo." }],
  },
  {
    version: "2.52.1",
    slides: [
      { title: "Transfers show which way money went", body: "The account that received the money shows a plus, and the one it left shows a minus. On a card, a plus means it owes less." },
      { title: "Clearer words", body: "Paychecks say Ready to Assign in their details, goal dates name the month, and Clear is now Mark cleared. The sign-in screen says when you're offline and brings the button back once you're online." },
      { title: "Guide: totals that agree", body: "A past month's categories add up to its total, with a line for purchases that have no category. This month shows the same Ready to assign as Plan my money. Needs you counts the same on Start and in the review." },
      { title: "Guide: labels that say what's true", body: "Cards say owed or credit, money that came in says Into, date rows always show the date, and cards put off say saved for later. Covering a category shows Ready to Assign apart from money in other categories. Trends explains its two day counts, and Erase everything is red." },
    ],
  },
  {
    version: "2.52.0",
    slides: [
      { title: "Purchases start on the store's account", body: "Once you enter the payee, a new transaction switches to the account you last used there. An account you pick yourself stays." },
      { title: "Restoring a backup clears Undo", body: "Undo and Redo no longer reach back past a restored backup, where they could put the old budget back over it." },
      { title: "Guide: pick up where you left off", body: "A purchase, split or transfer you didn't finish is kept on this phone, and Start offers it until you save or cancel it." },
      { title: "Guide: splits aren't lost", body: "Going back from a split keeps it. The check card shows the split and saves it." },
    ],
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
export function openWhatsNew(slides, keep = () => true) {
  const every = taggedSlides().filter(keep);
  const all = slides?.length ? slides : every;
  if (!all.length) return null;
  const partial = all.length < every.length;
  let sheet = null;
  sheet = openSheet({
    title: "What's new",
    body: (host) => {
      host.append(h("div", { class: "wn-notes" }, ...notesList(all)));
      if (partial) host.append(h("button", { type: "button", class: "btn ghost wn-all", text: "All updates", onclick: () => { sheet?.close(); openWhatsNew(undefined, keep); } }));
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
