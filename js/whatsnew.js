// What's new, text only, listed under Settings. To add a release, add it at the top of RELEASES; keep the last 10.
// A note about something only the full app has gets `full: true`, and the Guide leaves it out.
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";

const RELEASES = [
  {
    version: "2.82.0",
    slides: [{ title: "Your buffer over time", body: "Tap the days of buffer panel to see a chart of the last 30 days or the last year. The panel also shows the date your money reaches. Buffer is now measured as of 1 a.m." }],
  },
  {
    version: "2.81.0",
    slides: [{ title: "You decide when changes disagree", body: "If two devices change the same thing in ways that contradict, a budget owner now picks which one stays, and sees what happens to the money first." }],
  },
  {
    version: "2.80.6",
    slides: [{ title: "Back to your accounts", body: "Dismissing the reconcile badge now takes you to the list of all your accounts." }],
  },
  {
    version: "2.80.5",
    slides: [{ title: "Bank files with Debit and Credit", body: "A bank file that marks each row Debit or Credit in words now imports purchases as spending and deposits as money in." }],
  },
  {
    version: "2.80.4",
    slides: [{ title: "Card paid more than set aside", body: "When a card owes nothing, the alert now says it was paid more than was set aside, instead of calling its payment short." }],
  },
  {
    version: "2.80.3",
    slides: [{ title: "New month fixes", body: "A goal whose date has passed now asks for a new date in the Guide, and Auto-assign leaves it alone until then. Overspending you have already made up this month isn't asked about again. A paid card that is missing set-aside money shows as short." }],
  },
  {
    version: "2.80.2",
    slides: [{ title: "Short bills, long lines and store locations", body: "A short bill in an overspent category now asks for enough to clear that too. Long lines on a Guide button wrap. A Spender sees rename and remove only on store locations they added." }],
  },
  {
    version: "2.80.1",
    slides: [{ title: "Guide: assign another month", body: "After an auto-assign, if money is left in Ready to Assign, the month list opens again so you can pick another month." }],
  },
  {
    version: "2.80.0",
    slides: [{ title: "Guide: pick the month to auto-assign", body: "Auto-assign goals now lists the months with what each still needs. Move or assign money also groups savings goals after the underfunded ones." }],
  },
  {
    version: "2.79.0",
    slides: [
      { title: "Store locations are shared", body: "A saved store location now shows for everyone on the budget, on all their devices. Ones saved earlier are shared too. Where you are right now stays on your device." },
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
