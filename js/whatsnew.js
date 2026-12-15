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
    version: "1.32.0",
    slides: [
      {
        title: "Tap a short goal to fund it.",
        body: "Tap the amber goal amount next to a category, or Fund this goal on its page, to fill just that goal. The sheet opens ready to go: Ready to Assign first, and when that isn't enough, money already assigned in later months, furthest month first, in the same order as Free up money. Each line names its month. A category with a date goal or monthly target keeps enough to stay on track in that month. Change anything you like, then tap Move.",
      },
    ],
  },
  {
    version: "1.32.1",
    slides: [
      {
        title: "The Move button stays put.",
        body: "On Fund goals, Cover overspending and the one-goal sheet, the total and the Move button now stay at the bottom while the lists above them scroll.",
      },
    ],
  },
  {
    version: "1.33.0",
    slides: [
      {
        title: "Works offline.",
        body: "The app now opens with no connection, or on a weak one, from the copy on this phone. Changes you make offline are saved here and sent to your household when you're back online. A small line under the header says when you're offline and how many changes are waiting.",
      },
      {
        title: "Plain notes when something needs internet.",
        body: "Bank connections, bank pulls and signing in say so when you're offline. Activity shows the last copy it saved. Signing out warns you if some changes haven't been sent yet.",
      },
    ],
  },
  {
    version: "1.34.0",
    slides: [
      {
        title: "Pending charges come in on their own.",
        body: "Bank sync now brings in pending charges from the start, so you see them early and they update when they post. You don't need to turn anything on. If you had turned Include pending transactions off on purpose, it's back on, and you can turn it off again in Settings, Bank sync.",
      },
      {
        title: "Pending means uncleared.",
        body: "A new pending charge comes in uncleared, so its dot shows it hasn't posted yet. When the bank posts it, Tooz swaps in the posted amount, keeps your category and memo, and marks it cleared. A charge you cleared yourself stays cleared.",
      },
      {
        title: "Budget is the first tab.",
        body: "Budget now sits first in the tab bar, on the far left, then Accounts, Transactions and Settings.",
      },
    ],
  },
  {
    version: "1.34.1",
    slides: [
      {
        title: "First steps show up after setup.",
        body: "A budget you make with setup now opens with the First steps list, as the last setup screen promises: assign your money, add a transaction and set a goal. It goes away once all three are done, or when you hide it.",
      },
    ],
  },
  {
    version: "1.35.0",
    slides: [
      {
        title: "A new look for the big numbers.",
        body: "Ready to Assign, the month, screen titles, your total cash and sheet titles now use Tooz's own serif type. Everything else keeps your phone's font, and money in every column lines up digit for digit.",
      },
      {
        title: "Room for every amount.",
        body: "On a computer, the Budget's Assigned, Activity and Available columns are wider, so amounts no longer break onto two lines. On narrow phones the month in the header gets smaller, or short (Sep 2026), so it always fits.",
      },
    ],
  },
  {
    version: "1.36.0",
    slides: [
      {
        title: "Available, at a glance.",
        body: "Each category's Available amount now sits on a colored background: green when there's money, amber when its goal is still short, red when it's overspent and gray at zero.",
      },
      {
        title: "Spending bars.",
        body: "A thin bar under each category shows how much of this month's money is already spent. It fills up as you spend and turns red when the category is overspent. Turn either look off in Settings, Appearance; it's saved on this device.",
      },
    ],
  },
  {
    version: "1.37.0",
    slides: [
      {
        title: "One way to close.",
        body: "Every sheet and panel now closes with the same round button in its top corner, instead of a mix of Close, Done and a small boxed X. Sheets where you're typing still keep their big Save at the bottom, and still ask before throwing away what you typed.",
      },
    ],
  },
  {
    version: "1.38.0",
    slides: [
      {
        title: "Drawings, not emoji.",
        body: "The last emoji and symbol characters in the app are gone. Checks, close buttons, folder arrows, undo and redo, reorder and the keypad's delete key are now line drawings in the app's own style, so they look the same on every phone and computer. Confirm boxes now have just their two buttons, with no extra close button in the corner.",
      },
    ],
  },
  {
    version: "1.39.0",
    slides: [
      {
        title: "Not cleared yet, on top.",
        body: "Transactions opens with a shaded Not cleared yet section, closed, with a count. Tap it to see what you typed in that the bank hasn't confirmed and the bank's pending charges. A charge you typed in shows a small hollow circle; once the bank's pending version matches it, an hourglass takes its place. When it posts, it clears and moves down into the list.",
      },
      {
        title: "See both sides of a merge, and fix the wrong account.",
        body: "When the bank's charge merges into one you typed in, View details now shows Merged from: your entry (who entered it, account, amount and date) and the bank's version. Merges made before this update don't have your original amount and date. And if you typed a charge on the wrong account, say $100 on Cash that your card then reports, the bell offers to move it to the card and merge them, or keep them separate.",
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
