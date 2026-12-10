/**
 * What's new, text only: after an update a banner shows once at the top (tap = the unseen releases' notes, swipe or ✕ =
 * dismiss); Settings › What's new lists every release. To add a release, append { version, slides: [{ title, body }] }.
 */
import { h, openSheet } from "./ui.js?v=1132";
import { APP_VERSION } from "./util.js?v=1132";
import { deviceGet, deviceSet } from "./store.js?v=1132";

const RELEASES = [
  {
    version: "1.2.0",
    slides: [
      {
        title: "In is green. Out is red.",
        body: "Income, refunds, and a card payment show as money in. Spending shows as money out, on the plan and in Activity.",
      },
      {
        title: "Assign from the pad.",
        body: "Tap a budgeted amount and type. The first digit replaces what was there, and the pad stays above the keyboard.",
      },
      {
        title: "Reconcile to the statement.",
        body: "Uncheck what hasn’t cleared. The difference follows the real balance, and Finish turns on when it matches.",
      },
      {
        title: "Search stays put.",
        body: "Name and amount sit together. Date and category sit underneath. Search keeps your place while the list narrows.",
      },
      {
        title: "Cover only when it’s needed.",
        body: "The month stays on one line. Cover shows up when a category is overspent, and it leaves when the month is whole.",
      },
      {
        title: "Notices, groups, and goals.",
        body: "The bell opens what needs you. Groups can be renamed and reordered. Goals sets every target in one place.",
      },
    ],
  },
  {
    version: "1.3.0",
    slides: [
      {
        title: "Fast taps stay put.",
        body: "A quick double tap no longer zooms the page. Pinch with two fingers when you actually want a closer look.",
      },
      {
        title: "The plan is a ledger.",
        body: "Each category is a name and what’s left. Assigned and activity sit under it as words, not buttons. Ready to Assign is type, not a card.",
      },
      {
        title: "One list, not a stack of cards.",
        body: "Activity, accounts, payees, and settings share one surface. The filled button on a screen is the thing you came to do.",
      },
    ],
  },
  {
    version: "1.3.1",
    slides: [
      {
        title: "A full budget can open.",
        body: "Thousands of transactions no longer freeze the plan. Activity shows the latest ones first, and you can show more.",
      },
    ],
  },
  {
    version: "1.3.2",
    slides: [
      {
        title: "Cover overspending properly.",
        body: "Pick the categories the money comes from. The gap shrinks as you add them. A negative available amount moves money in, instead of opening cover.",
      },
    ],
  },
  {
    version: "1.3.3",
    slides: [
      {
        title: "Closing an account pulls the money first.",
        body: "A leftover balance comes out of Ready to Assign and unspent categories, or you transfer what is left. A new category can roll over, return, or cap. Goal changes are written on the category note.",
      },
    ],
  },
  {
    version: "1.4.0",
    slides: [
      {
        title: "A theme, and a place for your eye.",
        body: "Paper, Ink, and Dusk are built in. Custom is the background, the cards, the text, and one accent. Section titles sit on a band. Actions are buttons.",
      },
    ],
  },
  {
    version: "1.4.1",
    slides: [
      {
        title: "Payees are not accounts.",
        body: "Account and card names stay off the payee list, and they are never offered as a merge. Suggestions stay open until you finish them or close the sheet.",
      },
    ],
  },
  {
    version: "1.4.2",
    slides: [
      {
        title: "A short goal stays on the row.",
        body: "Underfunded goals are marked on the plan. They no longer raise a notice. The header no longer zooms or selects text.",
      },
    ],
  },
  {
    version: "1.5.0",
    slides: [
      {
        title: "One budget for the household.",
        body: "Sign in with Google in Settings. Everyone you invite sees the same budget on every phone and computer, and changes show up for each other within a minute.",
      },
      {
        title: "Banks for everyone.",
        body: "Bank transactions come in once for the whole household. Owners connect banks and invite people. View-only people can look but not change anything.",
      },
    ],
  },
  {
    version: "1.6.0",
    slides: [
      {
        title: "Your budget, the way YNAB counts it.",
        body: "Income comes straight from your transactions, so two phones adding income in the same month no longer overwrite each other. Credit card payment categories, Ready to Assign and every category now match YNAB month by month.",
      },
      {
        title: "See who changed what.",
        body: "Owners can open a budget's Activity in Settings → Budgets: who added, changed or deleted each item, and when. Access is set per budget, so someone can edit one budget and only view another.",
      },
    ],
  },
  {
    version: "1.6.7",
    slides: [
      {
        title: "A money check that runs itself.",
        body: "Every dollar in your accounts should be in a category or in Ready to Assign. If they ever stop adding up, a money-check alert names the month it started, so a mistake is caught right away instead of weeks later.",
      },
    ],
  },
  {
    version: "1.7.0",
    slides: [
      {
        title: "Swipe a transaction.",
        body: "Swipe right to clear or unclear it, or all the way to edit it. Swipe left to delete. Uncleared rows are dimmed, reconciled amounts get a double underline, and a tap opens a split or a note. The Filters panel can show only cleared or uncleared.",
      },
      {
        title: "Amounts fill in from the cents.",
        body: "Type 100 for $1.00 anywhere you enter an amount. Tap − or + to flip money out and money in, and turn on Transfer to pick the other account.",
      },
    ],
  },
  {
    version: "1.8.0",
    slides: [
      {
        title: "Swipe the bottom bar to undo.",
        body: "Swipe the tab bar left to undo your last change, and right to redo it. The Undo and Redo buttons are gone from the bar.",
      },
      {
        title: "Reorder that actually works.",
        body: "Tap ↕ next to Category (or long-press a row and pick Reorder), then drag the ≡ handle. Rows slide out of the way and the list scrolls when you reach the edge. Tap Done when you're finished.",
      },
      {
        title: "History, as far back as you like.",
        body: "Budget History has range tabs (6M, 1Y, 2Y, All) and can group by Month or Year, so a long history stays easy to read. Jump to Today opens this month's budget.",
      },
    ],
  },
  {
    version: "1.9.0",
    slides: [
      {
        title: "Undo you can see coming.",
        body: "Swipe the bottom bar and an Undo (or Redo) button grows in from the edge. Let go once it's full to run it, or slide back to cancel.",
      },
      {
        title: "Themes that read clearly.",
        body: "Every theme now keeps text readable everywhere, and custom colors adjust their text automatically. Match this phone lets you pick one theme for light mode and one for dark, and you can switch to a night theme for the hours you choose (Settings › Appearance).",
      },
    ],
  },
  {
    version: "1.10.0",
    slides: [
      {
        title: "Budget actions, one swipe away.",
        body: "The row of colored buttons is gone. On the Budget page, swipe right anywhere and the actions open on the left, with nothing picked yet. Keep holding and move your thumb up or down to turn the menu; let go on an action to run it, or let go first and tap one. Settings › Appearance can switch it to swipe left.",
      },
    ],
  },
  {
    version: "1.11.0",
    slides: [
      {
        title: "A notification for each new transaction.",
        body: "Turn on Settings › Notifications › New bank transactions. Each new bank transaction sends a notification with the payee, amount and account, even with the app closed, and the app icon counts them until you open the app. You only hear about accounts in budgets you can see. Needs the Home Screen app on iPhone.",
      },
      {
        title: "New swipes on Transactions.",
        body: "Swipe left: Delete, and Clear or Unclear on the outside (swipe all the way to clear). Swipe right: Edit, and Details on the outside. Details shows everything about a transaction: account, category, splits, note, status, where it came from, the payee's original name from before a merge, and, if you own the budget or the household, who added and changed it and what they changed.",
      },
    ],
  },
  {
    version: "1.11.1",
    slides: [
      {
        title: "Details shows the original payee.",
        body: "In a transaction’s Details, the Payee section now shows the name this transaction had before its payee was merged, instead of every name merged into that payee.",
      },
    ],
  },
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
