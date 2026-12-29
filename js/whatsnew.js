// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
// A note about something only the full app has gets `full: true`, and the Guide leaves it out.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.58.0",
    slides: [
      { title: "Transfers and card payments stay whole", body: "Deleting or changing one side changes the other too. If the other side is reconciled, you're told to unlock it first." },
      { title: "Importing a bank file", body: "Money in on a card is read as a card payment or a return. Two equal purchases are two, and a row that may repeat one you have says so. Money in has a plus and spending a minus." },
      { title: "Goals by a month", body: "The month you pick counts too, so a $1,200 goal by March asks for $300 in December." },
      { title: "Archiving", body: "Money set aside for later months comes back too, and the message says how much. An overspent category is covered first." },
      { title: "Guide: overspending is one card", body: "Needs you shows every overspent category on one card, with how long and how much. Cover it takes care of them together." },
      { title: "Guide: the bubble after a change", body: "While it shows, a tap anywhere else only closes it. Undo still works." },
      { title: "Closing an account", body: "If the money is gone, pick the categories it comes out of. Every category with money is listed." },
      { title: "Pay a card from its page", body: "Pay is next to Reconcile, with the card filled in." },
      { title: "Small things", body: "You're asked before a split is replaced. Transactions can be filtered by Transfers. Search finds Café when you type cafe. Past months no longer show what was left unassigned." },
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
  {
    version: "2.54.5",
    slides: [{ title: "Guide: Auto-assign names the month", body: "The button says which month it will fill, notes the months already funded, and puts the month's name over the goals it adds." }],
  },
  {
    version: "2.54.4",
    slides: [{ title: "Move or assign money", body: "Move money is now called Move or assign money." }],
  },
  {
    version: "2.54.3",
    slides: [{ title: "Cover it starts empty", body: "Covering an overspent category starts at $0.00 with no source picked. It still shows how much each one is over." }],
  },
  {
    version: "2.54.2",
    slides: [{ title: "Cover it for a short card payment", body: "The button that said Go to budget is now Cover it. It opens the cover screen with nothing filled in, so you choose where the money comes from." }, { title: "Guide: Move money", body: "The switch says To or From again, and no category is picked for you." }],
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
