// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
// A note about something only the full app has gets `full: true`, and the Guide leaves it out.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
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
  {
    version: "2.57.1",
    slides: [{ title: "Quick taps count", body: "A tap right after a screen opens now does what you meant. A double tap no longer goes through to the next screen." }],
  },
  {
    version: "2.57.0",
    slides: [
      { title: "Guide: a smaller days of buffer", body: "Start shows only your days of buffer and the next goal, so the rows are full size again. Tap it for Trends." },
      { title: "Guide: how to reach the next goal", body: "Trends shows how much more to save at what you spend now, how much less to spend with what you have now, and when you'd get there at your pace." },
    ],
  },
  {
    version: "2.56.1",
    slides: [{ title: "Guide: Full app and Settings stay put", body: "On Start, Full app and Settings are always at the bottom of the screen. The rest fits above them, and scrolls if it's longer." }],
  },
  {
    version: "2.56.0",
    slides: [{ title: "Guide: check any month", body: "Can I spend is now Check the budget, on a tab named Budget. Use the arrows to see what each category has in past and future months." }],
  },
  {
    version: "2.55.0",
    slides: [
      { title: "Messages stay out of the way", body: "Messages like Saved are a small pill in their own space above the bottom buttons, so they don't cover anything. The bubble that shows a category's money changing looks the same and stays 6 seconds." },
      { title: "Paying a card too much", body: "Before you save, one line says if a card payment is more than you owe. You can still save it." },
      { title: "Payees and overdrawn accounts", body: "The payee list no longer shows transfers. Reconcile in the full app keeps the minus sign on an overdrawn balance." },
      { title: "Guide: Recent activity", body: "Recent spending is now called Recent activity, because the list also shows paychecks and transfers." },
      { title: "Guide: the top of the screen", body: "On an iPhone, the strip behind the clock takes the color of the Guide look you use, and changes when you switch looks." },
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
