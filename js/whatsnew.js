/**
 * What's new, text only: after an update a banner shows once at the top (tap = the unseen releases' notes, swipe or ✕ =
 * dismiss); Settings › What's new lists every release. To add a release, append { version, slides: [{ title, body }] };
 * keep the last 10 (drop the oldest).
 */
import { h, openSheet } from "./ui.js";
import { APP_VERSION } from "./util.js";
import { deviceGet, deviceSet } from "./store.js";

const RELEASES = [
  {
    version: "1.43.3",
    slides: [
      {
        title: "Rename bank payees once.",
        body: "Editing the payee on a bank-imported transaction now changes that payee's merge name, so every matching transaction and future imports use the new name.",
      },
    ],
  },
  {
    version: "1.43.4",
    slides: [
      {
        title: "Bank payee renames now stick.",
        body: "Renaming the payee on a bank-imported transaction now shows up under Combined payee names in Settings, and later imports from that merchant use the new name.",
      },
    ],
  },
  {
    version: "1.43.5",
    slides: [
      {
        title: "Edit a combined payee from Settings.",
        body: "In Settings, tap a name under Combined payee names to open its display name sheet, where you can rename it or unmerge its bank names.",
      },
    ],
  },
  {
    version: "1.44.0",
    slides: [
      {
        title: "Merge names right in the transaction.",
        body: "When you edit a transaction, a Merge name link under the payee opens the display name sheet. If similar payee names could be merged, a hint offers them too. Your other edits stay as you left them.",
      },
    ],
  },
  {
    version: "1.44.1",
    slides: [
      {
        title: "Edited bank charges stay pending.",
        body: "Editing a pending bank transaction no longer drops its bank link. It stays pending until the bank clears it.",
      },
    ],
  },
  {
    version: "1.45.0",
    slides: [
      {
        title: "Budget headers stay put.",
        body: "On Budget, the column names and the current group's name stay at the top as you scroll, and the next group takes over as it arrives. The Settings tabs stay put too.",
      },
      {
        title: "Empty categories fade.",
        body: "Categories with no money are lighter. Tap one and Tooz asks if you want to fund it first.",
      },
      {
        title: "Goal badge under the name.",
        body: "Long category names are no longer cut off by the goal badge, which now sits on its own line below.",
      },
      {
        title: "Buttons stay visible.",
        body: "In sheets, the Save and Cancel buttons stay at the bottom while the middle scrolls, and the faint scroll bar is gone. Accounts' Add buttons are smaller, Settings labels wrap instead of cutting off, Dusk's header matches the page, and with a mouse the row actions float above the row.",
      },
    ],
  },
  {
    version: "1.46.0",
    slides: [
      {
        title: "Transactions grouped by day.",
        body: "The list now has a header for each day with that day's net, and the two halves of a transfer sit together with a line joining them. On a wide screen with a mouse the list is a table with columns for date, payee, category, account and amount.",
      },
      {
        title: "No more pop-in motion.",
        body: "Screens and their rows no longer pop in every time you open them. Sheets, messages and menus keep a short rise.",
      },
      {
        title: "Alerts are grouped.",
        body: "The alerts panel groups items by what they are about, with a count on each group that you can collapse.",
      },
      {
        title: "A look at last month.",
        body: "In the first five days of a month, Budget shows a card with last month's assigned, spent and top categories. Hide it with the x.",
      },
      {
        title: "Also new.",
        body: "Theme choices show a miniature Budget. A new empty budget shows First steps with an Add an account step. Finishing a reconcile says Reconciled through the date. Sign-in and setup sit on one calm card.",
      },
    ],
  },
  {
    version: "1.46.1",
    slides: [
      {
        title: "New transactions start on your most-used account.",
        body: "When you add a transaction, the account is the one you've used most in your last 100 transactions, instead of just the last one you picked.",
      },
    ],
  },
  {
    version: "1.46.2",
    slides: [
      {
        title: "Even row heights on Budget.",
        body: "Rows with no money had extra space above and below them, and goal badges made some rows taller. That is fixed. A goal now shows as a thin line along the bottom of its row: green when met, amber when short.",
      },
    ],
  },
  {
    version: "1.47.0",
    slides: [
      {
        title: "Insights tab.",
        body: "A new tab with two trend charts: days of buffer (how long your cash would last at your recent spending) and age of money (how old the money was when you spent it). Switch between 6 and 12 months.",
      },
      {
        title: "Wider desktop layout.",
        body: "On a computer the content is a little wider and stays centered.",
      },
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

/** Items of the releases after `seen` (all of them when nothing was seen yet). */
export function slidesAfter(seen) {
  if (!seen) return taggedSlides();
  return taggedSlides().filter((s) => versionCmp(s.version, seen) > 0);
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

/** The banner after an update. It stays until tapped (opens the notes), swiped away (any direction) or closed with ✕. */
export function showUpdateBanner(slides) {
  document.querySelector(".wn-toast")?.remove();
  if (!slides.length) return null;
  let gone = false;
  let x0 = null, y0 = 0, moved = false;
  const el = h("div", { class: "wn-toast", role: "status" });
  const dismiss = (dx = 0, dy = -40) => {
    if (gone) return;
    gone = true;
    el.classList.remove("show", "dragging");
    el.style.transform = `translate(calc(-50% + ${dx}px), ${dy}px)`;
    el.style.opacity = "0";
    setTimeout(() => el.remove(), 300);
  };
  el.append(
    h("button", { type: "button", class: "wn-toast-open", onclick: () => { if (moved) return; dismiss(); openWhatsNew(slides); } },
      h("span", { text: `Updated to ${APP_VERSION}` }), h("b", { text: "What's new ›" })),
    h("button", { type: "button", class: "wn-toast-x", "aria-label": "Dismiss", text: "✕", onclick: () => dismiss() }),
  );
  el.addEventListener("pointerdown", (e) => { if (e.target.closest(".wn-toast-x")) return; x0 = e.clientX; y0 = e.clientY; moved = false; el.classList.add("dragging"); });
  el.addEventListener("pointermove", (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0, dy = Math.min(0, e.clientY - y0);
    if (Math.abs(dx) > 6 || dy < -6) moved = true;
    el.style.transform = `translate(calc(-50% + ${dx}px), ${dy}px)`;
  });
  const end = (e) => {
    if (x0 === null) return;
    const dx = e.clientX - x0, dy = e.clientY - y0;
    x0 = null;
    el.classList.remove("dragging");
    if (Math.abs(dx) > 40) dismiss(dx > 0 ? 400 : -400, 0);
    else if (dy < -24) dismiss();
    else el.style.transform = "";
    setTimeout(() => { moved = false; }, 0);
  };
  el.addEventListener("pointerup", end);
  el.addEventListener("pointercancel", end);
  document.body.append(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add("show")));
  return el;
}

let announcing = false;
export async function announceIfUpdated(ctx) {
  if (announcing) return;
  const signedIn = (ctx.state?.users || []).some((u) => u.userId === ctx.state?.activeUserId);
  if (!ctx.state?.setupComplete || !signedIn) {
    if (!ctx.state?.setupComplete) {
      const seen = await deviceGet("seenVersion");
      if (!seen) await deviceSet("seenVersion", APP_VERSION);
    }
    return;
  }
  const seen = await deviceGet("seenVersion");
  if (seen === APP_VERSION) return;
  const slides = slidesAfter(seen);
  announcing = true;
  await deviceSet("seenVersion", APP_VERSION);
  announcing = false;
  if (!slides.length) return;
  showUpdateBanner(slides);
}
