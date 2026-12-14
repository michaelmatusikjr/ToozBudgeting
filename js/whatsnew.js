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
    version: "1.18.0",
    slides: [
      {
        title: "Fix transactions is quicker.",
        body: "The yellow notice on Transactions is one slim line now. Tap it to open Fix transactions. Tap ✓ beside a suggested category to keep it, or Confirm all to keep every suggestion at once. Tap a category to pick another from the full list, with search and what's Available in each.",
      },
      {
        title: "Focus outlines fit.",
        body: "The green outline around the box you're in now sits inside its edge, so it's never cut off. The Needs a category filter chip is easier to read.",
      },
    ],
  },
  {
    version: "1.19.0",
    slides: [
      {
        title: "Payees fits your phone.",
        body: "Each payee is one tidy row with its name, how many transactions it has, and what new ones get, like Suggested · Gifts. Tap a payee to choose None, Default or Suggested, pick its category from the full list with what's Available, rename it or see its transactions. Chips at the top show just the payees with no category, Suggested or Default.",
      },
      {
        title: "Merge with Select.",
        body: "To combine payees that are really the same one, tap Select, tick two or more, then tap Merge. Switching a payee from Default to Suggested now sticks, too.",
      },
    ],
  },
  {
    version: "1.19.1",
    slides: [
      {
        title: "The category list shows the transaction.",
        body: "In Fix transactions, the category list now shows the payee, amount and date at the top, so you can see which transaction you're picking for.",
      },
    ],
  },
  {
    version: "1.19.2",
    slides: [
      {
        title: "The transaction stands out in the category list.",
        body: "In Fix transactions, the transaction you're picking a category for now sits in its own shaded box at the top of the list, with the payee and amount larger.",
      },
    ],
  },
  {
    version: "1.20.0",
    slides: [
      {
        title: "A new selection toolbar.",
        body: "When you press and hold a transaction, the tab bar at the bottom turns into a toolbar: Edit, Category, Account, Clear and Delete, with the count, Select all and Done above them. It no longer covers the transactions at the top of the list.",
      },
    ],
  },
  {
    version: "1.20.1",
    slides: [
      {
        title: "Names with an apostrophe read right.",
        body: "Payees like Newk's, Trader Joe's and McDonald's no longer show a capital S after the apostrophe, everywhere they appear. Names already saved that way show correctly too, and keep their categories.",
      },
    ],
  },
  {
    version: "1.21.0",
    slides: [
      {
        title: "Posted charges replace pending ones.",
        body: "When a pending charge posts, even for a little more after a tip or a grocery substitution, the posted charge takes its place. Your category, memo and split stay. Only a pending charge is replaced, and only by a posted one.",
      },
      {
        title: "Charges you typed in are matched too.",
        body: "Typed in a charge before the tip? When the bank's charge posts with a close name, within 7 days and within 30% of the amount, it replaces yours and keeps your category and memo. Reconciled charges are never changed. Turn on Include pending in Bank settings to get pending charges.",
      },
    ],
  },
  {
    version: "1.22.0",
    slides: [
      {
        title: "Fix transactions while you reconcile.",
        body: "In the reconcile sheet, swipe a row right to edit it or left to delete it (Undo brings it back). Add transaction starts with the leftover difference as its amount. The sheet stays open, and the balance and difference update after each change.",
      },
    ],
  },
  {
    version: "1.22.1",
    slides: [
      {
        title: "The selection toolbar's buttons show again.",
        body: "When you pick transactions, Edit, Category, Account, Clear and Delete now sit on top of the tab bar instead of behind it, so you can tap them.",
      },
    ],
  },
  {
    version: "1.23.0",
    slides: [
      {
        title: "Everything works with a mouse.",
        body: "On a computer, point at a transaction to see Edit, Details, Clear, Select and Delete, the same actions a phone reaches by swiping. Rows in the reconcile sheet show Edit and Delete the same way. Category, group, account, payee and budget rows show a small ⋯ by their name for the menu a phone opens with a long press, and Budget has a row of buttons for adding a transaction, category or group, Auto-Assign and History.",
      },
      {
        title: "Type amounts on your keyboard.",
        body: "While the keypad is open on a computer, the number keys and number pad type on it, cents first as always. Backspace removes a digit, Enter saves, Delete clears and Esc closes without saving.",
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
