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
    version: "1.12.0",
    slides: [
      {
        title: "Fund goals from the banner.",
        body: "Tap the goals banner on the Budget page to fund the goals that are short. Pick the goals, then pick where the money comes from: Ready to Assign, other categories, or both. Don't want to fund them this month? Tap ✕ to hide the banner until next month.",
      },
      {
        title: "Done finishes the amount, not the form.",
        body: "Tapping Done on the number pad now only fills in the amount. The transaction or account card stays open until you save it.",
      },
      {
        title: "Calmer screens.",
        body: "Explanations moved behind small ⓘ buttons, so screens show just the controls. Backup & Restore is two buttons. Payee options (merge suggestions, exclusion words, clearing payee categories) are in Settings › Budgets.",
      },
      {
        title: "Merge without scrolling.",
        body: "Tick two or more payees and the Merge button floats above the tab bar. Edit All Goals is gone: set a goal from its category.",
      },
    ],
  },
  {
    version: "1.13.0",
    slides: [
      {
        title: "New icons everywhere.",
        body: "The emoji are gone. Tabs, menus, buttons and alerts now use one set of drawings in your theme's colors, so they match whichever theme you pick.",
      },
      {
        title: "A steadier number pad.",
        body: "The amount area of the number pad no longer jumps in size when you type the first digit.",
      },
    ],
  },
  {
    version: "1.13.2",
    slides: [
      {
        title: "Updates install themselves.",
        body: "When a new version is ready, the app switches to it on its own as soon as you aren't typing, in a form or syncing. No more Reload button.",
      },
      {
        title: "A What's new banner.",
        body: "After an update a small banner at the top says which version you're on. Tap it to read what changed, or swipe it away.",
      },
      {
        title: "What's new is plain text.",
        body: "What changed is now a short list instead of animated pages. Settings › What's new lists every update.",
      },
    ],
  },
  {
    version: "1.13.3",
    slides: [
      {
        title: "Tidier under the hood.",
        body: "The app's code is split into smaller pieces so changes are quicker and safer to make. Nothing changes on screen.",
      },
    ],
  },
  {
    version: "1.14.0",
    slides: [
      {
        title: "Sign in first.",
        body: "The first screen now opens with Sign in, so a new phone can open your household's budgets without making a new one. Start a budget on this device is right under it.",
      },
      {
        title: "Back to sign in.",
        body: "Started a budget on this device by mistake? The Welcome screen has a Back to sign in button. Device-only accounts are under Use a device account.",
      },
    ],
  },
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
