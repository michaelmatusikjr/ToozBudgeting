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
    version: "1.15.0",
    slides: [
      {
        title: "Sign in with a username and password.",
        body: "Everyone in your household can sign in with a username and password, or with Google. Add one for yourself in Settings › People.",
      },
      {
        title: "Invite with a link.",
        body: "In People, enter a name and leave the email blank to get a link. They open it and pick a username and password. If someone forgets theirs, an account owner can make them a new sign-in link from their name.",
      },
      {
        title: "Spenders.",
        body: "Give someone the Spender role on a budget and they can add transactions, and change the ones they added, without changing the budget itself.",
      },
    ],
  },
  {
    version: "1.16.0",
    slides: [
      {
        title: "Choose how much each category gives.",
        body: "When you fund goals from the banner, each category you tick to take money from gets a slider. Slide it to choose how much stays in that category; the rest can go to your goals.",
      },
    ],
  },
  {
    version: "1.17.0",
    slides: [
      {
        title: "Sign in with Google.",
        body: "Google is now the only way to sign in. To try the app without an account, tap Try it on this device on the first screen. Invites are links that last 7 days. In Settings › People, tap a person to see their activity, change their role and budgets, or remove them.",
      },
      {
        title: "Clearer money moves.",
        body: "Tap a category's name for its details. Moving money and funding goals use clearer sheets, and History lists this month's money moves with an Undo on each one. In Activity, a move from several categories shows as one line that opens when you tap it.",
      },
      {
        title: "Transactions and payees.",
        body: "A new transaction starts with the amount and the account you used last. Filters open in their own sheet and show as chips above the list. Payees now lives in Settings. When you change a payee on a transaction, the app asks whether to change that payee everywhere.",
      },
      {
        title: "A new budget gets a First steps card.",
        body: "It walks you through assigning money, adding a transaction and setting a goal. You can hide it with the ✕. The app also has dozens of smaller fixes to wording, spacing and touch targets.",
      },
    ],
  },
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
