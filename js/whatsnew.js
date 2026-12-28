// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
// A note about something only the full app has gets `full: true`, and the Guide leaves it out.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.44.0",
    slides: [{ title: "Guide: shortcuts", body: "Full app, Settings and I'm at a store are shortcuts under the tiles on Start, and the bottom buttons for Full app and Settings are gone. The Categories page buttons are shortcuts too. Plan no longer lists Assign by hand or How am I doing." }],
  },
  {
    version: "2.43.1",
    slides: [{ title: "Activity shows category choices", body: "A purchase someone categorized could show as a payee change. It now shows as the category choice. Bank sync lines no longer say which app applied them." }],
  },
  {
    version: "2.43.0",
    slides: [{ title: "Guide: a tighter review card", body: "Likely categories are now tiles that show what's left in each. All categories opens the full list, and Details, Ask someone and Later sit along the bottom." }],
  },
  {
    version: "2.42.0",
    slides: [{ title: "No more default categories", body: "A payee's category is now only a suggestion, and your old defaults became suggestions. Bank and imported transactions wait for you to confirm the category." }],
  },
  {
    version: "2.41.2",
    slides: [{ title: "Bank sync message stays up", body: "After you tap a bank sync notification, the message stays until you close it with ✕ or swipe it away." }],
  },
  {
    version: "2.41.1",
    slides: [{ title: "Guide: a shorter buffer card", body: "The buffer card on Start no longer mentions purchases that are left out." }],
  },
  {
    version: "2.41.0",
    slides: [{ title: "Days of buffer: tidier choices", body: "An answered large purchase leaves the list, and you can change it on the transaction itself. There is a new list of everything left out, and you can mark categories that always count." }],
  },
  {
    version: "2.40.1",
    slides: [{ title: "Calmer Liquid glass", body: "The Guide Liquid glass look is now clear navy over soft spheres, with frosted tiles and a matching sync animation." }],
  },
  {
    version: "2.40.0",
    slides: [{ title: "Days of buffer: large purchases", body: "Purchases over $300 are now listed under Trends in the Guide and under Insights. Leave out the one-time ones and they stop counting against your days of buffer, for everyone who shares the budget." }],
  },
  {
    version: "2.39.4",
    slides: [{ title: "Guide: a smaller trends label", body: "On Start's buffer card, See trends is now a small Trends label beside the title, which leaves the card shorter. Tapping the card still opens your trends." }],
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
