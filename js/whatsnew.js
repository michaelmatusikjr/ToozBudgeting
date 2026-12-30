// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
// A note about something only the full app has gets `full: true`, and the Guide leaves it out.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.68.0",
    slides: [
      { title: "Know when others change your budget", body: "Turn on Change alerts for a budget you own, under Budgets in Settings. You'll be told who made changes, with a button to review them. It's off until you turn it on." },
      { title: "New since you looked", body: "Activity marks what others changed that you haven't seen yet, on all your devices." },
    ],
  },
  {
    version: "2.67.0",
    slides: [
      { title: "Activity is grouped", body: "In the Guide, changes made together by one person now sit in one box, with each amount on its own line. Tap a line to see the details in place." },
    ],
  },
  {
    version: "2.66.0",
    slides: [
      { title: "Why a card has extra money", body: "An alert now says why a card has more set aside than it owes, like cash back or money it didn't need, with the fix under it. It stays quiet while anything on the card still needs a category." },
    ],
  },
  {
    version: "2.65.0",
    slides: [
      { title: "Move it stops at the extra", body: "On a card with extra money, Move it now works like Cover it: slide what the card gives, and the categories you add get the same amount. It never takes what the card needs. To move more, use Move or assign money." },
      { title: "My accounts says when a card has extra", body: "Start in the Guide shows how many cards have extra money set aside." },
    ],
  },
  {
    version: "2.64.0",
    slides: [
      { title: "Walmart purchase history", body: "In the Guide, tap a Walmart purchase's name on its review card or its details to open your Walmart orders, as with Amazon." },
    ],
  },
  {
    version: "2.63.1",
    slides: [
      { title: "Cover it: two containers", body: "In the Guide, what is short sits in a red container, and the categories paying for it in their own, in your look's color." },
    ],
  },
  {
    version: "2.63.0",
    slides: [
      { title: "Cover it: change the order", body: "Drag the dots beside a category to move it up or down, on either side. Its list fills from the top again with the same total. This phone keeps your order for overspent categories." },
    ],
  },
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
