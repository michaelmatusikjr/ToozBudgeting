// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
// A note about something only the full app has gets `full: true`, and the Guide leaves it out.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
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
  {
    version: "2.54.1",
    slides: [{ title: "Guide: Look closer is back", body: "A category's card has Look closer again, with this month's transactions, its history and its settings in one place." }, { title: "Purchases start on the right account", body: "Once you enter the payee, a purchase starts on the account you use most there. With a tie or a new payee, it's the one you used most in the last 30 days." }, { title: "Undo a restore", body: "Undo works after you restore a backup. It asks first, then brings back the budget you had before." }],
  },
  {
    version: "2.54.0",
    slides: [{ title: "Suggestions wait for you", body: "A suggested category no longer counts against its amount left until you pick it, including on purchases already waiting. Those purchases show the same Suggested choice when you review them." }],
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
