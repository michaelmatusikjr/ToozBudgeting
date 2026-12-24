// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.35.0",
    slides: [{ title: "Guide: every screen stays in the Guide", body: "Cover it, Fund my goals, category details, full transactions, saved locations and the other remaining screens now show as Guide cards in your chosen look." }],
  },
  {
    version: "2.34.0",
    slides: [{ title: "Urgent alerts in red", body: "When something needs fixing, + turns red. Tap it to see what, above the rest of the menu. On a computer the sidebar list turns red." }],
  },
  {
    version: "2.33.0",
    slides: [{ title: "Guide: the last few screens", body: "Restore, erase, the server address, payee reset lists and words to strip, and archiving or deleting an account with money in it are now Guide cards." }],
  },
  {
    version: "2.32.3",
    slides: [{ title: "Sent requests", body: "The person you ask now gets a notification. In the Guide, what you sent stays on your list, marked with who has it, until it is done." }],
  },
  {
    version: "2.32.2",
    slides: [{ title: "Pop-ups follow your theme", body: "The Saved, Undo and changed-amount pop-ups now use your theme colors. The Guide keeps its own looks." }],
  },
  {
    version: "2.32.1",
    slides: [{ title: "One notice per request", body: "A repeat of the same household request now replaces the earlier notification instead of adding a second one." }],
  },
  {
    version: "2.32.0",
    slides: [{ title: "Guide: payee list", body: "Your payees are Guide cards: search and filter them, and merge look-alike names one card at a time." }],
  },
  {
    version: "2.31.1",
    slides: [{ title: "Guide: Cancel and Back on transactions", body: "Filtering, picking several, changing them, duplicates and matching now use the same bottom buttons as the rest of the Guide." }],
  },
  {
    version: "2.31.0",
    slides: [{ title: "Guide: categories and goals", body: "Add, edit, reorder and archive categories and groups without leaving the Guide, and set each one's goal. Find it under Plan my money, Categories and goals." }],
  },
  {
    version: "2.30.0",
    slides: [{ title: "Guide: how am I doing?", body: "Under Plan my money, How am I doing? now tells it in dates: how far your money reaches, when the money you are spending came in, and what spending less would add." }],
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
