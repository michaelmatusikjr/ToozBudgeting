/** What's new: toast on a real version change, then a carousel of short animated recreations. */
import { h, art, openSheet, btn, toast } from "./ui.js?v=1131";
import { APP_VERSION } from "./util.js?v=1131";
import { deviceGet, deviceSet } from "./store.js?v=1131";
import { ART } from "./wnArt.js?v=1131";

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
        art: "fundGoals",
        title: "Fund goals from the banner.",
        body: "Tap the goals banner on the Budget page to fund the goals that are short. Pick the goals, then pick where the money comes from: Ready to Assign, other categories, or both. Don't want to fund them this month? Tap ✕ to hide the banner until next month.",
      },
      {
        art: "padDone",
        title: "Done finishes the amount, not the form.",
        body: "Tapping Done on the number pad now only fills in the amount. The transaction or account card stays open until you save it.",
      },
      {
        art: "calmSettings",
        title: "Calmer screens.",
        body: "Explanations moved behind small ⓘ buttons, so screens show just the controls. Backup & Restore is two buttons. Payee options (merge suggestions, exclusion words, clearing payee categories) are in Settings › Budgets.",
      },
      {
        art: "floatMerge",
        title: "Merge without scrolling.",
        body: "Tick two or more payees and the Merge button floats above the tab bar. Edit All Goals is gone: set a goal from its category.",
      },
    ],
  },
  {
    version: "1.13.0",
    slides: [
      {
        art: "iconSet",
        title: "New icons everywhere.",
        body: "The emoji are gone. Tabs, menus, buttons and alerts now use one set of drawings in your theme's colors, so they match whichever theme you pick.",
      },
      {
        art: "padDone",
        title: "A steadier number pad.",
        body: "The amount area of the number pad no longer jumps in size when you type the first digit.",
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

/** The newest release that has slides: only its items get an animated page. */
export function latestVersion() {
  for (let i = RELEASES.length - 1; i >= 0; i--) if (RELEASES[i].slides.length) return RELEASES[i].version;
  return null;
}

export function slidesAfter(seen) {
  if (!seen) return taggedSlides();
  return taggedSlides().filter((s) => versionCmp(s.version, seen) > 0);
}

/** A page's illustration: its own scene, or the default one, so no page is ever blank. */
function illustrate(host, name) {
  if (name === "iconSet") {
    host.append(h("div", { class: "wn-art wn-art-icons" },
      ...["accounts", "budget", "tx", "payees", "settings", "goal", "note", "split", "calendar"].map((n, i) => h("span", { class: "wn-ico", style: `--i:${i}` }, art(n)))));
    return () => {};
  }
  host.append(h("div", { class: `wn-art wn-art-${ART[name] ? name : "spot"}`, html: ART[name] || ART.spot }));
  return () => {};
}

export function openWhatsNew(slides) {
  const all = slides?.length ? slides : taggedSlides();
  if (!all.length) return;
  // Animated pages for the newest release only; everything older is one plain text list at the end.
  const latest = latestVersion();
  const animated = all.filter((s) => s.version === latest);
  const older = all.filter((s) => s.version !== latest);
  const list = animated.length ? [...animated] : [];
  if (older.length) list.push({ earlier: older, title: animated.length ? "Earlier updates" : "What's new", version: "" });
  let index = 0;
  let stop = () => {};
  let onKey = null;
  const sheet = openSheet({
    title: "What's new",
    onClose: () => { stop(); if (onKey) window.removeEventListener("keydown", onKey, true); },
    body: (host) => {
      const stage = h("div", { class: "wn-stage" });
      const kicker = h("p", { class: "kicker" });
      const title = h("h3", { class: "wn-title", tabindex: "-1" });
      const copy = h("p", { class: "lede" });
      const dots = h("div", { class: "wn-dots", role: "tablist", "aria-label": "Updates" });
      const prev = btn("Back", { kind: "ghost" });
      const next = btn("Next", {});
      const earlier = h("div", { class: "wn-earlier" });
      host.append(stage, kicker, title, copy, earlier, h("div", { class: "wn-nav" }, prev, dots, next));

      const go = (dir) => {
        const n = index + dir;
        if (n < 0 || n >= list.length) return;
        index = n;
        show();
      };
      prev.addEventListener("click", () => go(-1));
      next.addEventListener("click", () => {
        if (index === list.length - 1) sheet.close();
        else go(1);
      });
      const show = () => {
        stop();
        const s = list[index];
        stage.replaceChildren();
        earlier.replaceChildren();
        if (s.earlier) {
          stop = () => {};
          stage.hidden = true;
          kicker.textContent = "";
          title.textContent = s.title;
          copy.textContent = "";
          copy.hidden = true;
          earlier.append(...earlierList(s.earlier));
        } else {
          stage.hidden = false;
          copy.hidden = false;
          kicker.textContent = list.length > 1 ? `Version ${s.version} · ${index + 1} of ${list.length}` : `Version ${s.version}`;
          title.textContent = s.title;
          copy.textContent = s.body;
          stop = illustrate(stage, s.art);
        }
        prev.disabled = index === 0;
        const label = next.querySelector("span");
        if (label) label.textContent = index === list.length - 1 ? "Done" : "Next";
        dots.replaceChildren(...list.map((slide, i) => h("button", {
          class: `wn-dot ${i === index ? "on" : ""}`,
          type: "button",
          role: "tab",
          "aria-label": slide.title,
          "aria-selected": i === index ? "true" : "false",
          onclick: () => { index = i; show(); },
        }, h("i"))));
        dots.hidden = list.length < 2;
      };
      onKey = (e) => {
        if (!document.body.contains(stage)) return;
        if (e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); go(1); }
        if (e.key === "ArrowLeft") { e.preventDefault(); e.stopPropagation(); go(-1); }
      };
      window.addEventListener("keydown", onKey, true);
      let x0 = null;
      stage.addEventListener("pointerdown", (e) => { x0 = e.clientX; });
      stage.addEventListener("pointerup", (e) => {
        if (x0 == null) return;
        const dx = e.clientX - x0;
        if (dx > 48) go(-1);
        else if (dx < -48) go(1);
        x0 = null;
      });
      show();
    },
  });
  sheet.content.parentElement.classList.add("wn-sheet");
  return sheet;
}

/** Older updates as plain text, newest first, grouped by version. */
function earlierList(slides) {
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
  toast(`App updated to version ${APP_VERSION}`, {
    label: "What's new",
    ms: 16000,
    action: () => openWhatsNew(slides),
  });
}
