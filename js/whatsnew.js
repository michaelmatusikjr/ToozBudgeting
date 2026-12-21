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
    version: "1.59.2",
    slides: [{ title: "Search by full digits", body: "A whole number in search also finds the amount with those digits and no decimal point: 12640 finds 126.40, while 64 and 1264 do not." }],
  },
  {
    version: "1.59.1",
    slides: [{ title: "Amount search by range", body: "Typing a whole number in search finds every amount that rounds down to it, by where the zeros are: 2000 finds 2000 to 2999.99, 2100 finds 2100 to 2199.99 and 38 finds 38 to 38.99. A decimal point still means that exact amount." }],
  },
  {
    version: "1.59.0",
    slides: [{ title: "Settings re-sorted", body: "Settings now has four tabs: You, Budgets, Banks and Device. Each budget has a ⋯ button for Rename, Manage access and Activity. Backup and Activity moved to Budgets, bank alerts moved next to Bank sync, and Install app sits with Allow notifications. The Time zone row is gone." }],
  },
  {
    version: "1.58.10",
    slides: [{ title: "Bank sync page", body: "The Bank sync page no longer shows an empty Updated card for your budget's name or other background records." }],
  },
  {
    version: "1.58.9",
    slides: [{ title: "Waiting for match", body: "A card payment half from the bank now waits until the other half arrives, then both link up, with no placeholder. Waiting halves show in a Waiting for match section on Transactions, where you can tap one and pick the other account yourself. After a week a half comes in on its own." }],
  },
  {
    version: "1.58.8",
    slides: [{ title: "Back button", body: "The back button is now a white pill in the top left corner of the header." }],
  },
  {
    version: "1.58.7",
    slides: [{ title: "Back button", body: "The back arrow in the header now looks like a button." }],
  },
  {
    version: "1.58.6",
    slides: [{ title: "Back from See transactions", body: "When the payee or category sheet sends you to Transactions, a back arrow with its name now sits in the header. Tap it to reopen the sheet where you left it." }],
  },
  {
    version: "1.58.5",
    slides: [{ title: "Payees sheet", body: "Payees and their default categories now opens as a sheet over Settings. Press and hold a payee to select it, then tick more to combine. Ready to Assign can be a payee's default or suggested category, and category pickers there no longer show amounts." }],
  },
  {
    version: "1.58.4",
    slides: [{ title: "Card payments wait for their match", body: "When one side of a card payment comes in and the app can't tell which account the other side belongs to, it now holds that half until the equal and opposite one arrives, then links both. After a week it stops waiting and is added as usual." }],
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
