// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
// A note about something only the full app has gets `full: true`, and the Guide leaves it out.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.62.0",
    slides: [
      { title: "Cover it: the sliders move together", body: "Slide what a category gives, and the overspent ones fill by the same amount, from the top down. Slide an overspent one, and the categories paying for it follow. Both sides always match, and a slider stops once everything is covered." },
      { title: "The same for bills and card payments", body: "Covering an upcoming bill that is short, or a card payment, works the same way. Other short bills are on the same card, under the one you tapped." },
    ],
  },
  {
    version: "2.61.1",
    slides: [
      { title: "Changing a payee merges its old name", body: "Change a payee on a transaction, and the bank's name for it joins the payee you picked, shows in that payee's list of names, and stays there when you edit the transaction again." },
      { title: "Only one purchase, or all of them", body: "If the old payee is one you use on other transactions, the app asks before changing those, too." },
    ],
  },
  {
    version: "2.61.0",
    slides: [
      { title: "Overspending comes last", body: "In the Guide's review, every transaction comes before anything about overspending, and one card with everything overspent is the last one. If a transaction still isn't approved, that card says so." },
      { title: "One card, not two", body: "When a credit card's payment is short only because a category is overspent, the review no longer adds a card for it. Covering the overspending fixes both." },
    ],
  },
  {
    version: "2.60.1",
    slides: [
      { title: "Extra money on a card", body: "A payment dated next month, or a refund waiting for its category, no longer makes a card look like it has extra." },
    ],
  },
  {
    version: "2.60.0",
    slides: [
      { title: "Extra money on a card", body: "When a card has more set aside than you owe, its page says how much, and Move it opens Move money from that card. Your account list shows the extra, too." },
      { title: "What's set aside for a card", body: "A card's page now shows it under what you owe.", full: true },
    ],
  },
  {
    version: "2.59.1",
    slides: [
      { title: "A card payment that isn't really short", body: "A card purchase waiting for its category no longer makes the card's payment show as short. It still shows under what needs a category." },
    ],
  },
  {
    version: "2.59.0",
    slides: [
      { title: "Coming up", body: "See the bills due in the next 14 days, from what you usually pay, and whether each one's category has the money. In the Guide it's on Start; in the full app it's at the top of Insights." },
      { title: "Move what's missing, or mark it paid", body: "Tap a bill for what you paid before. If it's short, you can move money to it. Not a bill hides a wrong guess." },
      { title: "Your whole year", body: "Every month's money in and out, and what each category cost over the year. In the Guide: Plan my money, Past months, Your whole year. In the full app: Insights." },
      { title: "Save the year as a spreadsheet", body: "The button is under the category list in Insights.", full: true },
    ],
  },
  {
    version: "2.58.2",
    slides: [
      { title: "Importing a bank file", body: "Purchases another phone or the bank adds while the import is open stay.", full: true },
      { title: "Leftover money limits", body: "Changing what a category keeps at month end counts from that month on. Earlier months keep what they had." },
      { title: "A card's payment category", body: "It stays as long as its card and goes when you archive the card. A purchase on a card can't be filed under it." },
      { title: "Reconcile keeps your ticks", body: "Typing or correcting your bank's balance no longer changes what you ticked yourself." },
      { title: "A new month", body: "Left open overnight, the app moves to the new month. The month in review shows once, and leaves card payments out of Spent.", full: true },
      { title: "Asks before you lose something", body: "Category settings and month notes ask before closing on something you typed.", full: true },
      { title: "Archiving an overdrawn account", body: "Cancel closes the sheet, and so does saving the transfer.", full: true },
      { title: "Possible duplicates", body: "Keep both is remembered until the amount, date or account changes." },
      { title: "For a Spender", body: "The Guide has I bought something and Money came in. Undo takes back their own purchase, and alerts are only ones they can act on." },
      { title: "Setting up a budget", body: "A sync no longer starts it over, and a goal or limit asks for its amount." },
    ],
  },
  {
    version: "2.58.1",
    slides: [{ title: "Archived categories and History Undo", body: "New purchases no longer go to a category you archived or deleted. History won't undo a move when its category is gone or the money has been used." }],
  },
  {
    version: "2.58.0",
    slides: [
      { title: "Transfers and card payments stay whole", body: "Deleting or changing one side changes the other too, and a payment you enter here joins the bank's own record of it. If the other side is reconciled, you're told to unlock it first." },
      { title: "Pay a card from its page", body: "Pay is next to Reconcile. It says what you owe, and one tap fills that in." },
      { title: "Two phones at once", body: "When two phones change the same thing before they sync, both changes stay: money moves, names, bank links and notes." },
      { title: "Importing a bank file", body: "A payment or transfer you already have starts skipped, and the row says which one it matches. Files with a summary on top or no headings work too. Money in has a plus and spending a minus." },
      { title: "Accounts with history are archived", body: "Past months are built on them, so Delete is only for accounts you never used. If money is left, pick the categories it comes out of." },
      { title: "A wrong year is caught", body: "A date more than two years back is asked about before it saves." },
      { title: "A card that owes you", body: "Type a minus when you reconcile or add a card with a credit." },
      { title: "Goals and archiving", body: "A goal's last month counts too, so $1,200 by March asks for $300 in December. Archiving a category gives back money set aside for later months." },
      { title: "Guide: Needs you", body: "What can't wait comes first, and overspending is one card. While the bubble after a change shows, a tap anywhere else only closes it." },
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
