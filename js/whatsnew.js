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
    version: "1.57.2",
    slides: [{ title: "Cards in lists", body: "Transactions, Activity history and bank sync details now show each item in its own card, and day headers are solid pills so they stand apart from the rows." }],
  },
  {
    version: "1.57.1",
    slides: [{ title: "Keep slider spans the balance", body: "In Fund goals and Auto-Assign, the Ready to Assign (or category) keep slider now spans the whole balance, so its thumb moves when you slide the goals above it." }],
  },
  {
    version: "1.57.0",
    slides: [{ title: "Card payment placeholders", body: "When a card payment syncs before the bank's side, the app adds a placeholder on the bank account, marked as waiting for the bank, so your money still adds up. The bank's own payment replaces it when it syncs. If the card side has no known account, the bell asks which account paid. Nothing confirmed within 3 days brings the alert back." }],
  },
  {
    version: "1.56.25",
    slides: [{ title: "Edit the payee from details", body: "A transaction's details (including from a bell notice) have a pencil by the payee name that opens the payee name editor, so the merge name updates everywhere." }],
  },
  {
    version: "1.56.24",
    slides: [{ title: "Bell count", body: "The bell waits until everything is counted before showing its number, so it no longer flashes a smaller count first." }],
  },
  {
    version: "1.56.23",
    slides: [{ title: "Bell payee names", body: "Bell transactions show the payee name you use in the app (after merges), not the name the bank sent." }],
  },
  {
    version: "1.56.22",
    slides: [{ title: "Bank sync notices", body: "The bell now shows the amount as a green or red pill, your own account name and the transaction date on separate lines, and a pill when a sync updated or confirmed a transaction. The same pills appear in the Bank sync sheet and a transaction's history." }],
  },
  {
    version: "1.56.21",
    slides: [{ title: "Goal sliders show the full need", body: "In Fund goals and Auto-Assign, a goal's slider now spans everything it needs, so the thumb moves when the money you keep in Ready to Assign changes." }],
  },
  {
    version: "1.56.20",
    slides: [{ title: "Auto-Assign matches Fund goals", body: "Auto-Assign now offers savings goals even when every monthly goal is already funded, then offers the next month. Its sheet works like Fund goals (tick, slide, drag) and only takes from Ready to Assign." }],
  },
  {
    version: "1.56.19",
    slides: [{ title: "Bank sync new payees", body: "A bank-added transaction that also created a payee now shows a New payee tag instead of a separate Added payee row." }],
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
