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
    version: "1.25.0",
    slides: [
      {
        title: "See a category's history.",
        body: "Tap a category's name on Budget to see a chart of what you assigned and spent each month, with what was available at month end. The month's figures, goal and notes are still there, under the chart. To see a whole group, press and hold its name (or right-click it) and pick Group history. The Budget history chart no longer draws the Left unassigned line; each month's card still lists it.",
      },
    ],
  },
  {
    version: "1.26.0",
    slides: [
      {
        title: "A + button for Budget actions.",
        body: "On your phone, the Budget page has a round + button in the bottom corner. Tap it and Add transaction, Auto-Assign, Add category, Add group and History pop out above it; tap one. For speed, press the button, slide onto an action and let go. Tap outside or tap × to close. The sideways swipe is gone. Settings › This device picks the corner.",
      },
    ],
  },
  {
    version: "1.27.0",
    slides: [
      {
        title: "Everything pops in.",
        body: "Screens, sheets, menus, alerts and toasts now spring into place with the same pop as the + button's actions, one row after another, so you can see what just appeared. It only happens when something first shows up, never while your budget syncs or updates, and it's skipped when your phone's Reduce Motion setting is on.",
      },
    ],
  },
  {
    version: "1.27.1",
    slides: [
      {
        title: "A tidier end to the Budget page.",
        body: "On your phone, the totals bar now rests right on the tab bar when you scroll to the bottom, and the + button sits just above the totals instead of covering them. The last category row stays clear of the button.",
      },
    ],
  },
  {
    version: "1.28.0",
    slides: [
      {
        title: "A heads-up when a category keeps running over.",
        body: "When a category spends more than you assigned in each of the last three full months, the bell shows it, like \"Groceries ran over 3 months in a row.\" Tap it to see those months side by side and raise the category's monthly target, starting from what you spent on average. Not now hides it until another month runs over. It covers categories with a same-amount-each-month target or no target, and a phone notice pops up at most once a month.",
      },
    ],
  },
  {
    version: "1.28.1",
    slides: [
      {
        title: "Keep a category's target as it is.",
        body: "The \"ran over 3 months in a row\" sheet now has a Keep button. It leaves the target alone and hides the alert until that category runs over for three more months in a row. Not now still asks again if next month runs over too.",
      },
    ],
  },
  {
    version: "1.28.2",
    slides: [
      {
        title: "Review the target.",
        body: "On a \"ran over 3 months in a row\" alert, the button now reads Review the target. It opens the same sheet, where you can raise the target, keep it, or choose Not now.",
      },
    ],
  },
  {
    version: "1.28.3",
    slides: [
      {
        title: "Bank sync fixes.",
        body: "Transactions waiting for an account choice now show which bank account they came from, even when the bank no longer shares that account, so you can pick where they go or choose Don't bring these in. Account and card names keep their emoji in every dropdown.",
      },
    ],
  },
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
