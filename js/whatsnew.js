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
    version: "1.28.4",
    slides: [
      {
        title: "The target sheet fits.",
        body: "The \"ran over 3 months in a row\" sheet no longer cuts off its first line, and the amount box has one label, New monthly target. A line under it says the new target counts from this month on and doesn't move any money by itself.",
      },
    ],
  },
  {
    version: "1.29.0",
    slides: [
      {
        title: "Targets keep their history.",
        body: "When you change a category's target, the new one counts from the month you're on. Earlier months keep the target they had, so their goal checks, Fund goals and Auto-Assign stay as they were. Viewing a later month sets the change from that month on. The Goal tab lists the target history, and the old list of changes stays below it as Earlier changes. Raising a target from the ran-over alert works the same way.",
      },
    ],
  },
  {
    version: "1.29.1",
    slides: [
      {
        title: "Bank accounts stay in Bank sync.",
        body: "An account your bank no longer shares now stays listed after you choose Don't bring these in, so you can change your choice later.",
      },
    ],
  },
  {
    version: "1.29.2",
    slides: [
      {
        title: "Target history on the category page.",
        body: "Tap a category's name and the page now lists its target history under the goal, with the older list of changes below it.",
      },
    ],
  },
  {
    version: "1.30.0",
    slides: [
      {
        title: "A tidier Budgets page in Settings.",
        body: "Accounts and cards is gone from This budget, since the Accounts tab has it. Payees now sits at the bottom of Settings › Budgets, with Remove or reset inside it. Each reset shows a number: tap it to see what's in that list, reset one item, or tap Reset all at the top. Resetting one item shows Undo.",
      },
    ],
  },
  {
    version: "1.31.0",
    slides: [
      {
        title: "Pull down to sync.",
        body: "On your phone, pull down from the top of any page to sync your household's budget and check your bank for new transactions. A round arrow shows as you pull; let go once it turns dark. On a computer, click ↻ at the top. The two Sync now buttons in Settings are gone. The app still syncs by itself every minute and checks the bank when it opens.",
      },
    ],
  },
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
