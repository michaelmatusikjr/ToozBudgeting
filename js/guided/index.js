// Guide tab (test).
// Cards over the same budget; see docs/guided.md.
import { h, btn, clear } from "../ui.js";
import { fmt, monthKey } from "../util.js";
import { deviceGet, deviceSet } from "../store.js";
import { loadPlaces, whereAmI } from "../places.js";
import { openSearch } from "../search/screen.js";
import { openTx } from "../views/transactions.js";
import { screenFor } from "./screens.js";
import { barFor } from "./bar.js";
import { undoButtons } from "../app/undoswipe.js";
import { payeesNear } from "./data.js";
import { arrive, enterBackground, leave } from "./motion.js";
import { opening } from "./opening.js";
import { currentLook, loadLook, paintChrome } from "./looks.js";
import { groupOf, layoutOf } from "./layouts.js";
import { pushTarget } from "./push.js";
import { dropEntry, keepEntry, waitingEntry } from "./entries.js";
import { cardFor } from "./cards.js";
import { bankOnOpen } from "../banksync.js";
import { syncNow } from "../sync.js";

const KEY = "guidedTab";
const FRESH_MS = 2 * 60 * 1000; // a spot older than this may be a different store

let stack = [{ id: "home" }];
let pos = null, posAt = 0, asking = null;
let shownScroll = 0, shownKey = "", budgetId = "";

export async function initGuided(ctx) {
  ctx.ui.guided = !!(await deviceGet(KEY));
  await loadLook();
  const keep = () => { if (ctx.ui.guided && ctx.budget()?.id === budgetId) keepEntry(ctx, stack); };
  addEventListener("pagehide", keep);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "hidden") keep();
    if (document.visibilityState !== "visible" || !ctx.ui.guided || ctx.nav !== "guided") return;
    // Coming back to the app is a new errand: start over, and look again for a store.
    // A half-entered purchase survives a trip to another app.
    if (Date.now() - posAt > FRESH_MS && !stack.at(-1).d && !stack.at(-1).keep && !document.querySelector(".scrim, .srch, .dock-host")) { stack = [{ id: "home" }]; ctx.render(); }
  });
}

/** A notification tapped with the Guide tab on opens the review there. False leaves it to the full app. */
export function guidedFromPush(ctx, parts) {
  const to = ctx.ui.guided && ctx.state?.setupComplete ? pushTarget(ctx.state, parts) : null;
  if (!to) return false;
  if (to.budgetId && to.budgetId !== ctx.state.activeBudgetId) ctx.commit({ ...ctx.state, activeBudgetId: to.budgetId }, { undo: false });
  const step = { id: "review", focus: to.focus, loading: !!(to.fetch || to.sync) };
  budgetId = ctx.budget()?.id || "";
  stack = [{ id: "home" }, step];
  ctx.ui.guidedPainted = false;
  ctx.nav = "guided";
  history.replaceState(null, "", "#guided");
  if (to.fetch || to.sync) {
    step.wait = to.sync ? "Getting the question…" : "";
    Promise.resolve(to.sync ? syncNow(ctx) : bankOnOpen(ctx, { force: true })).catch(() => {}).finally(() => { step.loading = false; if (ctx.nav === "guided") ctx.render(); });
  }
  return true;
}

/** The Settings › Device card that turns the tab on and off. */
export function guidedSetting(ctx) {
  const on = !!ctx.ui.guided;
  return h("div", { class: "set-card" },
    h("p", { class: "hint", text: "A test screen: a few big cards that take you where you need to go. It uses your same budget. When on, the app opens to it on this device." }),
    btn(on ? "Turn off the Guide tab" : "Turn on the Guide tab", { block: true, kind: on ? "ghost" : "primary", onClick: async () => {
      ctx.ui.guided = !on;
      await deviceSet(KEY, !on);
      stack = [{ id: "home" }];
      if (on) ctx.render(); else ctx.go("guided");
    } }));
}

export function renderGuided(root, ctx) {
  const budget = ctx.budget();
  if (budget.id !== budgetId) { budgetId = budget.id; stack = [{ id: "home" }]; }
  ctx.month = monthKey();
  const stage = h("main", { class: "gd-stage" });
  const tabs = h("nav", { class: "gd-tabs", "aria-label": "Cards you've opened" });
  const foot = h("nav", { class: "gd-pills", "aria-label": "Quick access" });
  const look = currentLook().id;
  const layout = layoutOf(look);
  const undo = undoButtons(ctx);
  paintChrome(true);
  const page = h("div", { class: "gd", "data-look": look, "data-layout": layout || null },
    h("header", { class: "gd-top" },
      h("button", { type: "button", class: "gd-home", text: "ToozBudget", "aria-label": "Start over", onclick: () => { stack = [{ id: "home" }]; show("back"); } }),
      h("div", { class: "gd-tools" }, ...undo.els,
        h("button", { type: "button", class: "gd-find", text: "Search", onclick: () => ctx.guideAway(() => openSearch(ctx)) }))),
    tabs, stage, foot);
  const back = { label: "Guide", nav: "guided", reopen: () => {} };
  ctx.guideStart = () => { stack = [{ id: "home" }]; show("rise"); };
  ctx.guideGo = (nav) => ctx.go(nav, undefined, back);
  /** For actions that may leave the tab themselves: keep a way back. */
  ctx.guideAway = (run) => {
    run();
    if (ctx.nav !== "guided") { ctx.ui.backTo = back; ctx.render(); }
  };

  /** A search result that has a card of its own opens it here. False leaves it to the full app. */
  ctx.guideOpen = (go) => {
    const step = cardFor(ctx.budget(), go);
    if (!step) return false;
    stack = [{ id: "home" }, step];
    show("rise");
    return true;
  };

  const here = {
    get near() { return pos && Date.now() - posAt < FRESH_MS ? payeesNear(budget, loadPlaces(budget), pos) : []; },
    get stale() { return Date.now() - posAt >= FRESH_MS; },
    async locate(fresh) {
      if (!fresh && Date.now() - posAt < FRESH_MS) return pos;
      asking ||= whereAmI().then((p) => { asking = null; pos = p; posAt = Date.now(); return p; });
      return asking;
    },
    refresh(p) { pos = p; posAt = Date.now(); stack = [{ id: "home" }]; show("rise"); },
  };

  const open = (to) => {
    if (to.id === "home") { stack = [{ id: "home" }]; show("back"); return; }
    stack.push(to);
    show("open");
  };
  ctx.guideTo = open;
  ctx.guideFind = (sel) => stage.ownerDocument.querySelector(`.gd ${sel}`);
  ctx.guideFocus = (sel) => stage.ownerDocument.querySelector(sel)?.focus();
  /** Drops the whole draft; nothing is saved before Save. */
  ctx.guideCancel = () => { const { d } = stack.at(-1); if (d) { ctx.guideDone(d); ctx.guideCut(stack.findIndex((s) => s.d === d)); } };
  /** To the account list, unless an archive is waiting on this reconcile. */
  ctx.guideReconciled = () => { if (stack.some((s) => s.id === "aclose")) return; stack = [{ id: "home" }, { id: "accounts" }]; show("back"); };
  /** Saved or given up: nothing left to pick up. */
  ctx.guideDone = (d) => dropEntry(ctx, d);
  ctx.guideWaiting = () => {
    const e = ctx.txReadOnly(null) ? null : waitingEntry(ctx);
    return e && { text: e.text, run: () => { stack = [{ id: "home" }, ...e.steps()]; show("open"); } };
  };
  ctx.guideDepth = () => stack.length;
  /** For the next render to open on Start. */
  ctx.guideHome = () => { stack = [{ id: "home" }]; };
  ctx.guideCut = (depth) => { stack = stack.slice(0, depth); show("back"); };
  ctx.guideBack = () => { if (stack.length > 1) stack.pop(); show("back"); };
  const act = (item) => (e) => {
    if (!item.to) { item.run(); return; }
    const button = e.currentTarget;
    leave(look, page, button, () => open(item.to));
  };

  const icon = ([color, paths]) => {
    const el = h("i", { class: "gd-ic", "aria-hidden": "true" });
    el.style.background = color;
    el.innerHTML = `<svg viewBox="0 0 24 24">${paths}</svg>`;
    return el;
  };
  const pickButton = (p) => h("button", { type: "button", class: `gd-pick${p.wide ? " wide" : ""}${p.opens ? " opens" : ""}`, "data-tile": p.tile || null, onclick: act(p) },
    p.icon ? icon(p.icon) : null, h("span", {}, p.mark, p.label), p.small ? h("small", { class: `${p.warn ? "warn" : ""}${/^[−-]?\$[\d,.]+( \S+){0,2}$/.test(p.small) ? " amt" : ""}`}, p.small, p.extra ? h("span", { class: "gd-pick-2", text: `${fmt(p.extra)} extra` }) : null) : null);
  /** Picks with no group share one grid; "hero" is the big pair and any other group a headed list. */
  const pickGroups = (picks) => [...new Set(picks.map((p) => groupOf(layout, p)))].flatMap((g) => {
    const mine = picks.filter((p) => groupOf(layout, p) === g);
    const kind = g === "hero" ? " gd-hero" : g ? ` gd-list${g === "all" ? " gd-flat" : ""}` : "";
    return [g && g !== "hero" && g !== "all" ? h("p", { class: "gd-grp", text: g }) : null, h("div", { class: `gd-picks${kind}` }, ...mine.map(pickButton))];
  });

  const pinButton = (p) => {
    const el = h("button", { type: "button", class: `gd-short gd-pin${p.lit ? " lit" : ""}`, "aria-label": p.label, onclick: act(p) });
    el.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21s7-6 7-11a7 7 0 1 0-14 0c0 5 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/></svg>';
    return el;
  };

  const shortcuts = (list, name) => h("div", { class: "gd-shorts", role: "group", "aria-label": name }, ...list.map((p) => (p.pin ? pinButton(p)
    : h("button", { type: "button", class: "gd-short", text: p.label, onclick: act(p) }))));

  function show(how) {
    let view = screenFor(ctx, stack[stack.length - 1], here);
    while (!view && stack.length > 1) { stack.pop(); view = screenFor(ctx, stack[stack.length - 1], here); }
    const picks = (view.picks || []).filter(Boolean);
    const links = (view.links || []).filter((l) => l?.button);
    // Every other text link is a shortcut too.
    const shorts = [...(view.links || []).filter((l) => l && !l.button), ...(view.shortcuts || []).filter(Boolean)];
    const scene = h("div", { class: "gd-scene" }, ...(view.deck ? [view.deck()] : [
      view.bare ? null : h("section", { class: `gd-lead${view.body?.length ? " listy" : ""}${view.tap ? " tappable" : ""}`, onclick: view.tap },
        ...(view.lead || [
        view.kicker ? h("p", { class: "gd-kicker", text: view.kicker }) : null,
        view.title == null ? null : h("h1", { class: view.warn ? "warn" : "" }, view.retitle ? h("button", { type: "button", class: "gd-retitle", text: `${view.title} ›`, onclick: view.retitle }) : view.title),
        view.note ? h("p", { class: "gd-note", text: view.note }) : null,
        view.say ? h("p", { class: "gd-say", text: view.say }) : null,
        ...(view.body || []), view.under])),
      view.stores?.length ? h("div", { class: "gd-stores", role: "group", "aria-label": "Stores near you" }, h("p", { text: "You're here" }), ...view.stores.map((p) =>
        h("button", { type: "button", class: "gd-store", onclick: act(p) }, h("i", { "aria-hidden": "true" }), h("span", { text: p.label })))) : null,
      ...pickGroups(picks),
      view.empty ? h("p", { class: "gd-nostores", text: view.empty }) : null,
      view.foot ? h("div", { class: "gd-foot" }, view.foot) : null,
      links.length ? h("div", { class: "gd-links" }, ...links.map((l) => h("button", { type: "button", class: "gd-all", text: l.label, onclick: act(l) }))) : null,
      shorts.length ? shortcuts(shorts, "Shortcuts") : null,
      view.bottom ? shortcuts(view.bottom, "Stores") : null]).filter(Boolean));
    if (view.always) scene.classList.add("start");
    if (view.bare) scene.classList.add("bare");
    keepEntry(ctx, stack);
    const key = stack.map((s) => Object.values(s).join(":")).join("/");
    const inner = !!view.body?.length && !picks.length;
    if (inner) scene.classList.add("inner");
    if (view.tight) scene.classList.add("tight");
    const scroller = inner ? scene.querySelector(".gd-lead") : scene;
    clear(stage);
    stage.append(scene);

    clear(tabs);
    tabs.hidden = stack.length < 2;
    stack.forEach((step, i) => {
      const label = i === stack.length - 1 ? view.tab : screenFor(ctx, step, here)?.tab;
      tabs.append(h("button", { type: "button", class: "gd-tab", "aria-current": i === stack.length - 1 ? "page" : null, text: label || "Back", onclick: () => { if (i < stack.length - 1) { stack = stack.slice(0, i + 1); show("back"); } } }));
    });

    const pill = (label, run) => h("button", { type: "button", class: "gd-pill", text: label, onclick: run });
    const top = stack.at(-1);
    const pills = {
      back: ["Back", () => ctx.guideBack()],
      // A draft drops every card of its flow; a single card just closes. Either way nothing unsaved is kept.
      cancel: ["Cancel", view.cancel || (() => (top.d ? ctx.guideCancel() : ctx.guideBack()))],
    };
    const keys = barFor(top, view);
    foot.replaceChildren(...(view.always ? [shortcuts(view.always, "Always here")] : keys.map((k) => pill(...pills[k]))));
    undo.sync(keys.includes("cancel"));

    if (!how) scroller.scrollTop = shownScroll;
    if (opening(page, scene, look, how, !!view.always)) enterBackground(page);
    else if (how) requestAnimationFrame(() => arrive(look, scene, how));
    scroller.addEventListener("scroll", () => { shownScroll = scroller.scrollTop; }, { passive: true });
    shownKey = key;
    if (how) view.opened?.();
  }

  root.append(page);
  page.addEventListener("input", () => keepEntry(ctx, stack));
  // A repaint of the same card (a save, a sync) must not replay the motion or move the scroll.
  const fresh = !shownKey || !stage.isConnected || !ctx.ui.guidedPainted;
  ctx.ui.guidedPainted = true;
  show(fresh ? "rise" : null);

  // Only ask where we are once a spot has been saved, so the permission prompt never comes out of nowhere.
  if (Object.keys(loadPlaces(budget)).length && Date.now() - posAt >= FRESH_MS) {
    here.locate(true).then(() => { if (page.isConnected && stack.length === 1 && here.near.length && !document.querySelector(".scrim, .srch")) show(null); });
  }
}
