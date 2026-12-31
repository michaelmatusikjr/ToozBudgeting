// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
// A note about something only the full app has gets `full: true`, and the Guide leaves it out.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.74.1",
    slides: [
      { title: "Tidier reconcile marks", body: "Each Guide look now places and styles the reconcile marks its own way, and the accounts list gives them their own column." },
      ],
    },
    {
    version: "2.74.0",
    slides: [
      { title: "A layout for each look", body: "Start is now a ledger page in Atelier, a statement in Private bank, a mosaic in Liquid glass and a wallet pocket in Card stack. Instrument is unchanged." },
    ],
  },
  {
    version: "2.73.0",
    slides: [
      { title: "See what needs reconciling", body: "Each account now has a mark: a filled check for reconciled today, an outlined check for the past week, and an amber ! for over a week or never." },
    ],
  },
  {
    version: "2.72.4",
    slides: [
      { title: "One bank sync notice", body: "Banks that sync close together now share one notification with the combined totals. It arrives a few minutes after the sync, and tapping it shows what every bank changed." },
    ],
  },
  {
    version: "2.72.3",
    slides: [
      { title: "History shows the category", body: "Picking a suggested category now reads as No category to that category, in Activity and History. Approval status is no longer shown." },
    ],
  },
  {
    version: "2.72.2",
    slides: [
      { title: "A better fit for the Start page", body: "Tighter tiles and rows in every Guide look, so words don't break oddly and the page sits above the bottom buttons." },
    ],
  },
  {
    version: "2.72.1",
    slides: [
      { title: "History button", body: "Change history is now just History. Side-by-side buttons are the same size, and outlined ones show their outline in every look." },
    ],
  },
  {
    version: "2.72.0",
    slides: [
      { title: "A Start page you can scan", body: "I bought something and Money came in are now two big buttons. The rest sit under Look and Plan, each with its own icon and color, in every Guide look." },
    ],
  },
  {
    version: "2.71.1",
    slides: [
      { title: "Calmer screen changes", body: "The big background entrance now plays only when the app first opens. Moving between screens keeps the gentle motion." },
    ],
  },
  {
    version: "2.71.0",
    slides: [
      { title: "A bigger entrance for each look", body: "Every time you move to a screen, the Guide look's background makes a bigger move, then settles. The settled motion is easier to see too." },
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
