import { APP_VERSION, monthKey, prevMonth, nextMonth, deepClone, fmt, monthLabel } from "./util.js?v=1120";
import { loadState, saveState, subscribe, exportData, importData, deviceGet, deviceSet } from "./store.js?v=1120";
import { h, clear, icon, toast, closeAllModals, btn } from "./ui.js?v=1120";
import { renderIdentity, renderWizard, renderLoading } from "./views/gate.js?v=1120";
import { renderBudget, openCover, openHistory } from "./views/budget.js?v=1120";
import { renderTransactions, openTx, applyTxNav, openMissingSide, openDupes, openTxApproval } from "./views/transactions.js?v=1120";
import { renderAccounts } from "./views/accounts.js?v=1120";
import { renderPayees, openSuggestions } from "./views/payees.js?v=1120";
import { renderSettings } from "./views/settings.js?v=1120";
import { registerSW, activateWaiting } from "./pwa.js?v=1120";
import { scheduleLocal, collectReminders, needsApproval } from "./notify.js?v=1120";
import { pushCleanupOnce, clearBadge, refreshBankPush } from "./push.js?v=1120";
import { bankOnOpen } from "./banksync.js?v=1120";
import { normalizeBudget } from "./mutate.js?v=1120";
import { announceIfUpdated } from "./whatsnew.js?v=1120";
import { startThemeClock } from "./theme.js?v=1120";
import { describeStateChange } from "./changeLabel.js?v=1120";
import { monthAccessible, globalFree, assignedAhead } from "./calc.js?v=1120";
import { account, redeemSignInCode, onAccountChange, signOut, withCode, setPendingInvite, pendingInvite, isInviteId, isViewOnlyBudget } from "./account.js?v=1120";
import { startAutoSync, syncSoon, syncNow, syncStatus, onSyncChange } from "./sync.js?v=1120";
import { setTimeZoneOverride } from "./time.js?v=1120";
import { onNetChange, isOffline } from "./net.js?v=1120";
import { offlineBanner, paintNetBanner, paintPendingMarks } from "./netui.js?v=1120";
// 🧪 TEST TOOLS (Load Test Data, Test Wizard): off for everyone unless asked for. Open the app with ?devtools=1
// to turn them on for this device, ?devtools=0 to turn them off. Always on when running locally.
if (devToolsWanted()) await import("./dev/testtools.js?v=1120").catch(() => {});
function devToolsWanted() {
  try {
    const q = new URLSearchParams(location.search).get("devtools");
    if (q === "1") localStorage.setItem("toozbudgeting:devtools", "1");
    if (q === "0") localStorage.removeItem("toozbudgeting:devtools");
    return /^(localhost|127\.0\.0\.1)$/.test(location.hostname) || localStorage.getItem("toozbudgeting:devtools") === "1";
  } catch { return false; }
}

const appRoot = document.getElementById("app");
let root = appRoot;
const undoStack = [];
const redoStack = [];

/** A local profile for the signed-in Google account, so the rest of the app knows who's here. */
function accountUser(acct) {
  const u = acct?.me?.user;
  if (!u) return null;
  return {
    userId: "acct:" + u.id, displayName: u.displayName || u.name || u.email, email: u.email || "", picture: u.picture || null,
    isGuest: false, account: true, role: acct.me.role, passwordHash: "", createdAt: new Date().toISOString(),
  };
}

let pendingRemote = false;

const ctx = {
  state: null,
  account: null,
  month: monthKey(),
  nav: "budget",
  ui: { collapsed: {}, showArchived: false, txFilter: {}, txQuery: "", txChips: [], showTxFilters: false, showReconciled: false, selected: new Set(), payeeQuery: "", avg: null },
  budget() {
    return ctx.state?.budgets?.find((b) => b.id === ctx.state.activeBudgetId) || ctx.state?.budgets?.[0] || null;
  },
  readOnly() { return isViewOnlyBudget(ctx.account, ctx.state?.activeBudgetId); },
  clearHistory() { undoStack.length = 0; redoStack.length = 0; },
  async commit(next, { undo = true, op } = {}) {
    if (!next) return;
    if (ctx.readOnly() && next.budgets !== ctx.state?.budgets) {
      toast(`You have view-only access to ${ctx.budget()?.name || "this budget"}. Ask a budget owner if you need to make changes.`);
      ctx.render();
      return;
    }
    if (undo && ctx.state?.setupComplete) {
      undoStack.push({ state: deepClone(ctx.state), label: op?.label || describeStateChange(ctx.state, next) || "" });
      if (undoStack.length > 30) undoStack.shift();
      redoStack.length = 0;
    }
    ctx.state = next;
    await saveState(ctx.state, { op });
    ctx.render();
    scheduleLocal(ctx.budget(), ctx.month);
    syncSoon(ctx);
  },
  /** Changes from the household arrived. Undo history is cleared so Undo can't roll back someone else's edit. */
  applyRemoteState(state) {
    const next = { ...state };
    if (!next.activeUserId && ctx.state?.activeUserId) next.activeUserId = ctx.state.activeUserId;
    if (next.budgets.length && (!next.setupComplete || !next.budgets.some((b) => b.id === next.activeBudgetId))) {
      next.setupComplete = true;
      next.activeBudgetId = next.budgets.find((b) => !b.archived)?.id || next.budgets[0].id;
      ctx.state = next;
      saveState(next);
    } else ctx.state = next;
    undoStack.length = 0;
    redoStack.length = 0;
    renderWhenFree();
  },
  async accountSignedIn(acct) {
    ctx.account = acct;
    ctx.pendingInvite = null;
    const user = accountUser(acct);
    if (!user) return;
    const users = [...(ctx.state.users || []).filter((u) => u.userId !== user.userId), user];
    await ctx.commit({ ...ctx.state, users, activeUserId: user.userId }, { undo: false });
    toast(`Signed in as ${user.displayName}`);
    startAutoSync(ctx);
  },
  accountSignedOut() {
    ctx.account = null;
    ctx.commit({ ...ctx.state, activeUserId: null }, { undo: false });
  },
  updateBudget(fn, opts = {}) {
    const b = ctx.budget();
    if (!b) return;
    const nextB = fn(b);
    if (!nextB) return;
    const budgets = ctx.state.budgets.map((x) => x.id === b.id ? nextB : x);
    const op = opts.op ? { id: opts.op.id, action: opts.op.action, label: opts.op.label || "" } : undefined;
    ctx.commit({ ...ctx.state, budgets }, { op });
  },
  signIn(user, { create }) {
    const users = create ? [...(ctx.state.users || []).filter((u) => u.userId !== user.userId), user] : ctx.state.users;
    ctx.commit({ ...ctx.state, users, activeUserId: user.userId }, { undo: false }).then(() => announceIfUpdated(ctx));
  },
  saveUser(user) {
    const users = (ctx.state.users || []).map((u) => u.userId === user.userId ? user : u);
    ctx.commit({ ...ctx.state, users }, { undo: false });
  },
  logOut() {
    ctx.commit({ ...ctx.state, activeUserId: null }, { undo: false });
  },
  finishSetup(budget) {
    const b = normalizeBudget(budget);
    ctx.commit({ ...ctx.state, setupComplete: true, activeBudgetId: b.id, budgets: [...ctx.state.budgets, b] }, { undo: false });
  },
  addBudget(budget) {
    const b = normalizeBudget(budget);
    ctx.commit({ ...ctx.state, setupComplete: true, activeBudgetId: b.id, budgets: [...ctx.state.budgets, b] });
  },
  restore(state) {
    const next = state?.budgets ? state : importData(state);
    if (!next.activeUserId && ctx.state.activeUserId) next.activeUserId = ctx.state.activeUserId;
    if (!next.users?.length) next.users = ctx.state.users;
    ctx.commit(next, { undo: false });
  },
  async reset() {
    // Signed in: sign out first, so erasing this device never erases the household's budget.
    const wasAccount = !!ctx.account?.token;
    if (wasAccount) { await signOut(); ctx.account = null; }
    ctx.commit({ sv: 1, setupComplete: false, activeBudgetId: null, activeUserId: wasAccount ? null : ctx.state.activeUserId, users: ctx.state.users, budgets: [] }, { undo: false });
  },
  /** What Undo / Redo would do, e.g. "Cleared Kroger" ("" if unknown). */
  undoLabel(redo = false) { const st = redo ? redoStack : undoStack; return st[st.length - 1]?.label || ""; },
  undo() {
    if (!undoStack.length || ctx.readOnly()) return;
    const prev = undoStack.pop();
    redoStack.push({ state: deepClone(ctx.state), label: prev.label });
    ctx.state = prev.state;
    saveState(ctx.state).then(() => { ctx.render(); syncSoon(ctx); });
  },
  redo() {
    if (!redoStack.length || ctx.readOnly()) return;
    const next = redoStack.pop();
    undoStack.push({ state: deepClone(ctx.state), label: next.label });
    ctx.state = next.state;
    saveState(ctx.state).then(() => { ctx.render(); syncSoon(ctx); });
  },
  setMonth(m) { ctx.month = m; closeAllModals(); if (location.hash.startsWith("#budget")) history.replaceState(null, "", `#budget/${m}`); ctx.render(); },
  go(nav, filter) {
    // Arriving on Transactions from another page: every transaction, reconciled ones too, with the filter panel closed.
    if (nav === "transactions" && ctx.nav !== "transactions") {
      ctx.ui.showReconciled = true;
      ctx.ui.showTxFilters = false;
    }
    ctx.nav = nav;
    closeAllModals();
    if (nav === "transactions" && filter) applyTxNav(ctx, filter);
    else if (filter) ctx.ui.txFilter = { ...ctx.ui.txFilter, ...filter };
    const hash = nav === "budget" ? `#budget/${ctx.month}` : `#${nav}`;
    if (location.hash !== hash) history.replaceState(null, "", hash);
    ctx.render();
  },
  /** Repaint the theme from the saved settings (theme, light/dark picks, night window). */
  refreshTheme() { return themeClock?.refresh(); },
  render() { paint(); },
  toast,
};

function applyHash() {
  const parts = location.hash.replace(/^#/, "").split("/").filter(Boolean);
  const [nav, a, b] = parts;
  if (nav === "budget" || nav === "transactions" || nav === "accounts" || nav === "payees" || nav === "settings") ctx.nav = nav === "transactions" ? "transactions" : nav;
  if (nav === "tx") ctx.nav = "transactions";
  if (nav === "tx" && a && b === "approve") ctx.ui.pendingTxApprove = a;
  if (nav === "budget" && /^\d{4}-\d{2}$/.test(a)) ctx.month = a;
  if (nav === "budget" && b) ctx.ui.focusCat = b;
  if (nav === "accounts" && a) ctx.ui.focusAccount = a;
  if (nav === "settings" && a === "bank") ctx.ui.openBank = true;
  if (nav === "open") {
    ctx.nav = a === "tx" ? "transactions" : "budget";
  }
}

/** Don't repaint under an open sheet or while typing; catch up as soon as it closes. */
function renderWhenFree() {
  const busy = document.querySelector(".scrim") || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName);
  if (!busy) { pendingRemote = false; ctx.render(); return; }
  if (pendingRemote) return;
  pendingRemote = true;
  const wait = setInterval(() => {
    if (document.querySelector(".scrim") || ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement?.tagName)) return;
    clearInterval(wait);
    pendingRemote = false;
    ctx.render();
  }, 1000);
}

let lastPaintedNav = null;
let lastTap = null;
document.addEventListener("pointerdown", (e) => { lastTap = e.target instanceof Element ? e.target : null; }, true);
async function paint() {
  try {
    // Settings builds asynchronously; painting it in place would blank the page for a moment and jump the scroll to
    // the top. Repainting the same page builds off-screen, then swaps it in and keeps the scroll position.
    const stay = ctx.nav === "settings" && lastPaintedNav === "settings" && appRoot.childNodes.length;
    lastPaintedNav = ctx.nav;
    if (!stay) { appRoot.style.minHeight = ""; await paintInner(); return; }
    const y = window.scrollY;
    // Hold the page height so a shorter page can't pull the scroll position up.
    appRoot.style.minHeight = `${appRoot.offsetHeight}px`;
    // Keep the section that was just tapped exactly where it was on screen, even if something above it changed size.
    const sec = lastTap?.isConnected ? lastTap.closest(".set-sec") : null;
    const key = sec?.querySelector(".set-sec-h")?.textContent || "";
    const top = sec ? sec.getBoundingClientRect().top : 0;
    const next = document.createElement("div");
    root = next;
    try { await paintInner(); } finally { root = appRoot; }
    appRoot.replaceChildren(...next.childNodes);
    window.scrollTo(0, y);
    const again = key && [...appRoot.querySelectorAll(".set-sec")].find((el) => el.querySelector(".set-sec-h")?.textContent === key);
    if (again) window.scrollBy(0, again.getBoundingClientRect().top - top);
  } catch (err) {
    console.error(err);
    showRescue(err);
  }
}

function showRescue(err) {
  clear(root);
  root.append(h("main", { class: "gate" },
    h("h1", { text: "Couldn’t open" }),
    h("p", { class: "lede", text: "This budget made the app quit. Reset removes it from this device only." }),
    h("p", { class: "hint", text: err?.message || "Something in the saved budget failed." }),
    btn("Reset this device", { block: true, onClick: () => ctx.reset() }),
  ));
}

/** Swipe the bottom tab bar: left = Undo, right = Redo. A swipe never also taps the tab it started on. */
let themeClock = null;
let tabsObserver = null;
/** Publish the tab bar's real height (safe area included) as --tabs-h, so bars docked above it sit flush. */
function trackTabsHeight(tabs) {
  tabsObserver?.disconnect();
  const set = () => { if (tabs.offsetHeight) document.documentElement.style.setProperty("--tabs-h", `${tabs.offsetHeight}px`); };
  if (typeof ResizeObserver === "function") { tabsObserver = new ResizeObserver(set); tabsObserver.observe(tabs); }
  requestAnimationFrame(set);
}
async function loadThemeSettings() {
  const [theme, light, dark, night, custom] = await Promise.all(["theme", "themeLight", "themeDark", "themeNight", "customTheme"].map((k) => deviceGet(k)));
  return { theme: theme || "system", light, dark, night, custom };
}

const pullText = (undo) => {
  const what = ctx.undoLabel(!undo);
  return `${undo ? "Undo" : "Redo"}${what ? ` · ${what}` : ""}`;
};
const UNDO_ARM = 96; // px of sideways drag before the button is "armed"

/**
 * Swipe the bottom toolbar: left = undo, right = redo. A button grows in from the edge the finger moves away from;
 * once it's full size it arms (buzz). Letting go while armed runs it; dragging back before letting go cancels.
 */
function bindUndoSwipe(bar) {
  let x0 = 0, y0 = 0, tracking = false, lock = null, swiped = 0, pull = null, armed = false, dir = 0;
  const vib = (p) => { try { navigator.vibrate?.(p); } catch { /* not supported */ } };
  const available = (undo) => !ctx.readOnly() && (undo ? undoStack.length : redoStack.length) > 0;
  const makePull = (undo) => {
    pull?.remove();
    const can = available(undo);
    pull = h("div", { class: `undo-pull ${undo ? "from-right" : "from-left"}${can ? "" : " none"}`, "aria-hidden": "true" },
      h("span", { class: "undo-pull-ico", text: undo ? "↩" : "↪" }),
      h("span", { class: "undo-pull-label", text: can ? pullText(undo) : (ctx.readOnly() ? "View only" : undo ? "Nothing to undo" : "Nothing to redo") }),
    );
    const r = bar.getBoundingClientRect();
    pull.style.bottom = `${Math.max(0, innerHeight - r.top) + 10}px`;
    document.body.append(pull);
    return can;
  };
  const paint = (dx) => {
    const undo = dx < 0;
    const d = undo ? -1 : 1;
    if (d !== dir) { dir = d; armed = false; makePull(undo); }
    const can = !pull.classList.contains("none");
    const p = Math.min(1, Math.abs(dx) / UNDO_ARM);
    pull.style.setProperty("--p", p.toFixed(3));
    const now = can && p >= 1;
    if (now !== armed) { armed = now; pull.classList.toggle("armed", armed); vib(armed ? 14 : 6); }
  };
  const reset = (animate) => {
    const el = pull;
    pull = null; armed = false; dir = 0;
    if (!el) return;
    el.classList.add("leaving");
    setTimeout(() => el.remove(), 200);
  };
  bar.addEventListener("touchstart", (e) => {
    tracking = e.touches.length === 1; lock = null;
    x0 = e.touches[0]?.clientX || 0;
    y0 = e.touches[0]?.clientY || 0;
  }, { passive: true });
  bar.addEventListener("touchmove", (e) => {
    if (!tracking) return;
    const dx = (e.touches[0]?.clientX || 0) - x0;
    const dy = (e.touches[0]?.clientY || 0) - y0;
    if (!lock) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      lock = Math.abs(dx) > Math.abs(dy) ? "h" : "v";
      if (lock === "v") { tracking = false; return; }
    }
    if (e.cancelable) e.preventDefault();
    if (Math.abs(dx) < 4) { if (pull) pull.style.setProperty("--p", "0"); return; }
    paint(dx);
  }, { passive: false });
  bar.addEventListener("touchend", () => {
    if (!tracking) return;
    tracking = false;
    if (lock !== "h") { reset(false); return; }
    swiped = Date.now();
    const run = armed, undo = dir < 0;
    reset(true);
    if (!run) return;
    const what = ctx.undoLabel(!undo);
    if (undo) ctx.undo(); else ctx.redo();
    toast(`${undo ? "↩ Undone" : "↪ Redone"}${what ? ` · ${what}` : ""}`);
  });
  bar.addEventListener("touchcancel", () => { tracking = false; reset(true); });
  bar.addEventListener("click", (e) => {
    if (Date.now() - swiped < 400) { e.preventDefault(); e.stopPropagation(); }
  }, true);
}

async function paintInner() {
  clear(root);
  const user = (ctx.state.users || []).find((u) => u.userId === ctx.state.activeUserId);
  // An invite link goes straight to Sign in with Google, even on a device that already has a local profile.
  const invite = ctx.account?.token ? null : ctx.pendingInvite;
  if (!user || invite) { ctx.signedOutReason = ctx.account?.signedOutReason || ""; renderIdentity(root, ctx, { invite }); return; }
  if (!ctx.state.setupComplete || !ctx.budget()) {
    const st = syncStatus();
    if (ctx.account?.token && (!ctx.account.linked || st.busy) && !st.error) {
      renderLoading(root, st.total && st.uploaded < st.total ? `Uploading your budget… ${st.uploaded} of ${st.total}` : null);
      return;
    }
    renderWizard(root, ctx);
    return;
  }

  const shell = h("div", { class: "shell" });
  const side = h("nav", { class: "side", "aria-label": "Primary" });
  const main = h("div", { class: "main" });
  const budget = ctx.budget();
  const notes = collectReminders(budget, ctx.month);
  const free = globalFree(budget, ctx.month);
  const ahead = assignedAhead(budget, ctx.month);
  const rtaColor = free < -0.005 ? "var(--rta-neg)" : Math.abs(free) < 0.005 ? "var(--on-navy-soft)" : "var(--good-on-navy)";
  const bell = h("button", {
    class: notes.length ? "hdr-bell has" : "hdr-bell",
    type: "button",
    "aria-label": notes.length ? `${notes.length} alerts` : "Alerts",
    onclick: () => {
      ctx.ui.notifOpen = !ctx.ui.notifOpen;
      ctx.ui.expandedNotifId = ctx.ui.notifOpen ? ctx.ui.expandedNotifId : null;
      ctx.render();
    },
  }, notes.length ? `🔔 ${notes.length}` : "🔔");
  let center;
  if (ctx.nav === "budget") {
    const prevMk = prevMonth(ctx.month);
    const nextMk = nextMonth(ctx.month);
    const prevOk = monthAccessible(budget, prevMk);
    const nextOk = monthAccessible(budget, nextMk);
    const isToday = ctx.month === monthKey();
    center = h("div", { class: "hdr-month" },
      h("button", { class: "hdr-mo-btn", type: "button", "aria-label": "Previous month", text: "‹", disabled: !prevOk, onclick: () => { if (prevOk) ctx.setMonth(prevMk); } }),
      h("button", { class: isToday ? "hdr-mo-label today" : "hdr-mo-label", type: "button", "aria-label": monthLabel(ctx.month), onclick: () => openHistory(ctx) },
        h("div", { class: "hdr-mo-name", text: monthLabel(ctx.month) }),
        h("div", { class: "hdr-budget-name", text: budget.name }),
      ),
      h("button", { class: "hdr-mo-btn", type: "button", "aria-label": "Next month", text: "›", disabled: !nextOk, onclick: () => {
        if (!nextOk) { toast("Assign money in the previous month first"); return; }
        ctx.setMonth(nextMk);
      } }),
    );
  } else {
    const titles = { accounts: "Accounts", transactions: "Transactions", payees: "Payees", settings: "Settings" };
    center = h("div", { class: "hdr-title" },
      h("div", { class: "hdr-page", text: titles[ctx.nav] || "" }),
      h("div", { class: "hdr-budget-name", text: budget.name }),
    );
  }
  const rtaBox = h("div", { class: "hdr-rta" },
    h("div", { class: "hdr-rta-kicker", text: "Ready to Assign" }),
    h("div", { class: "hdr-rta-amt", style: `color:${rtaColor}`, text: fmt(free) }),
  );
  const top = h("header", { class: "topbar" },
    h("div", { class: "hdr-row" }, bell, center, rtaBox),
    h("div", { class: "net-banner-slot" }, offlineBanner(ctx)),
    (ctx.nav === "budget" && ahead > 0.001)
      ? h("div", { class: "hdr-ahead", text: `📅 ${fmt(ahead)} assigned in future months` })
      : null,
  );
  const view = h("div", { class: "view", id: "view" });
  const tabs = h("nav", { class: "tabs", "aria-label": "Primary" });
  const items = [
    ["accounts", "🏦", "Accounts"],
    ["budget", "📊", "Budget"],
    ["transactions", "💸", "Transactions"],
    ["payees", "👥", "Payees"],
    ["settings", "⚙️", "Settings"],
  ];
  const openCount = (budget.transactions || []).filter(needsApproval).length;
  const navBtn = (id, emoji, label) => {
    const current = ctx.nav === id;
    const badge = (id === "transactions" && openCount > 0)
      ? h("span", { class: "nav-gold-badge", text: String(openCount) })
      : null;
    return h("button", {
      class: current ? "nav-btn on" : "nav-btn",
      type: "button",
      "aria-current": current ? "page" : null,
      onclick: () => ctx.go(id),
    }, h("span", { class: "nav-emoji", text: emoji }), h("span", { class: "nav-label", text: label }), badge);
  };
  const undoRedo = () => h("div", { class: "nav-undo" },
    h("button", { class: "ico-btn", type: "button", "aria-label": "Undo", title: ctx.undoLabel() ? `Undo: ${ctx.undoLabel()}` : "Undo", disabled: !undoStack.length, onclick: () => ctx.undo() }, "↩"),
    h("button", { class: "ico-btn", type: "button", "aria-label": "Redo", title: ctx.undoLabel(true) ? `Redo: ${ctx.undoLabel(true)}` : "Redo", disabled: !redoStack.length, onclick: () => ctx.redo() }, "↪"),
  );
  side.append(h("div", { class: "side-brand", text: "Tooz" }));
  for (const [id, emoji, label] of items) {
    side.append(navBtn(id, emoji, label));
    tabs.append(navBtn(id, emoji, label));
  }
  // Desktop: Undo/Redo sit at the bottom of the sidebar. Phone: swipe the bottom bar left to undo, right to redo.
  side.append(undoRedo());
  bindUndoSwipe(tabs);
  trackTabsHeight(tabs);
  main.append(top, view);
  shell.append(side, main, tabs);
  root.append(shell);
  if (ctx.ui.notifOpen) root.append(renderNotifPanel(ctx, notes));
  if (ctx.ui.showShortcuts) root.append(renderShortcuts(ctx));
  if (ctx.nav === "budget") renderBudget(view, ctx);
  else if (ctx.nav === "transactions") renderTransactions(view, ctx);
  else if (ctx.nav === "accounts") renderAccounts(view, ctx);
  else if (ctx.nav === "payees") renderPayees(view, ctx);
  else await renderSettings(view, ctx);
  flushPendingTxApprove();
}

function flushPendingTxApprove() {
  const id = ctx.ui.pendingTxApprove;
  if (!id || !ctx.budget() || !ctx.state?.setupComplete) return;
  ctx.ui.pendingTxApprove = null;
  history.replaceState(null, "", "#transactions");
  queueMicrotask(() => openTxApproval(ctx, id));
}


function runAlertAction(ctx, n) {
  if (n.kind === "unconfirmed") {
    const ids = (n.items || []).map((i) => i.txId).filter(Boolean);
    if (ids.length === 1) openTxApproval(ctx, ids[0]);
    else ctx.go("transactions", { attention: true });
    return;
  }
  if (n.kind === "merge") {
    ctx.go("payees");
    queueMicrotask(() => openSuggestions(ctx));
    return;
  }
  if (n.kind === "overspend") {
    const mk = n.targetMonth || String(n.id || "").split(":")[1];
    if (mk) ctx.month = mk;
    ctx.go("budget");
    queueMicrotask(() => openCover(ctx, mk || ctx.month));
    return;
  }
  if (n.kind === "moneycheck") {
    if (n.targetMonth) ctx.month = n.targetMonth;
    ctx.go("budget");
    return;
  }
  if (n.kind === "payment") {
    const id = String(n.id || "").replace(/^payment:/, "");
    const tx = (ctx.budget().transactions || []).find((t) => t.id === id);
    if (tx) openMissingSide(ctx, tx);
    else toast("That payment is already matched");
    return;
  }
  if (n.kind === "cc") {
    ctx.go("budget");
    return;
  }
  if (n.kind === "reconcile") {
    const id = String(n.id || "").replace(/^recon:/, "");
    ctx.ui.focusAccount = id;
    ctx.go("accounts");
    return;
  }
  if (n.kind === "fuzzy") {
    ctx.go("transactions");
    queueMicrotask(() => openDupes(ctx));
  }
}

function renderNotifPanel(ctx, notes) {
  const close = () => { ctx.ui.notifOpen = false; ctx.ui.expandedNotifId = null; ctx.render(); };
  const overlay = h("div", { class: "notif-overlay", onclick: (e) => { if (e.target === overlay) close(); } });
  const modal = h("div", { class: "notif-modal", role: "dialog", "aria-modal": "true", "aria-label": "Notifications" });
  const title = `🔔 Notifications${notes.length ? ` (${notes.length})` : ""}`;
  modal.append(h("div", { class: "notif-head" },
    h("div", { class: "notif-title", text: title }),
    h("button", { class: "notif-close", type: "button", "aria-label": "Close", text: "✕", onclick: close }),
  ));
  if (!notes.length) {
    modal.append(h("div", { class: "notif-empty" },
      h("div", { class: "notif-empty-ico", text: "✅" }),
      h("div", { text: "No active notifications" }),
    ));
  } else {
    const list = h("div", { class: "notif-list" });
    notes.forEach((n, i) => {
      const expanded = ctx.ui.expandedNotifId === n.id;
      const row = h("div", { class: "notif-item" + (i < notes.length - 1 ? " split" : "") });
      row.append(h("button", {
        class: "notif-row" + (expanded ? " on" : ""),
        type: "button",
        onclick: () => { ctx.ui.expandedNotifId = expanded ? null : n.id; ctx.render(); },
      },
        h("span", { class: "notif-ico", text: n.icon || "🔔" }),
        h("div", { class: "notif-main" },
          h("div", { class: "notif-subject", text: n.title }),
          n.tag ? h("div", { class: "notif-tag", text: n.tag }) : null,
        ),
        h("span", { class: "notif-chev", text: expanded ? "▲" : "▼" }),
      ));
      if (expanded) {
        const detail = h("div", { class: "notif-detail" },
          n.body ? h("div", { class: "notif-text", text: n.body }) : null,
        );
        if (n.items?.length) {
          const items = h("div", { class: "notif-items" });
          for (const item of n.items) {
            if (item.more) {
              items.append(h("div", { class: "notif-more", text: item.label }));
              continue;
            }
            items.append(h("button", {
              class: "notif-subitem",
              type: "button",
              onclick: () => { close(); if (item.txId) openTxApproval(ctx, item.txId); else item.onClick?.(ctx, item); },
              text: item.label,
            }));
          }
          detail.append(items);
        }
        if (n.action) {
          detail.append(btn(n.action.label, {
            kind: n.action.color || "primary",
            onClick: () => { close(); runAlertAction(ctx, n); },
          }));
        }
        row.append(detail);
      }
      list.append(row);
    });
    modal.append(list);
  }
  overlay.append(modal);
  return overlay;
}


function renderShortcuts(ctx) {
  const close = () => { ctx.ui.showShortcuts = false; ctx.render(); };
  const rows = [
    { heading: "Navigation" },
    { keys: ["G", "B"], desc: "Go to Budget" },
    { keys: ["G", "T"], desc: "Go to Transactions" },
    { keys: ["G", "A"], desc: "Go to Accounts" },
    { keys: ["G", "P"], desc: "Go to Payees" },
    { keys: ["G", "S"], desc: "Go to Settings" },
    { heading: "Budget" },
    { keys: ["←"], desc: "Previous month" },
    { keys: ["→"], desc: "Next month" },
    { heading: "Transactions" },
    { keys: ["N"], desc: "New transaction" },
    { keys: ["/"], desc: "Focus search" },
    { heading: "General" },
    { keys: ["⌘", "Z"], desc: "Undo" },
    { keys: ["⌘", "⇧", "Z"], desc: "Redo" },
    { keys: ["Esc"], desc: "Close modal / panel" },
    { keys: ["?"], desc: "Show this help" },
  ];
  const overlay = h("div", { class: "notif-overlay", onclick: (e) => { if (e.target === overlay) close(); } });
  const modal = h("div", { class: "notif-modal sc-modal", role: "dialog", "aria-modal": "true", "aria-label": "Keyboard Shortcuts" });
  modal.append(h("div", { class: "notif-head" },
    h("div", { class: "notif-title", text: "⌨️ Keyboard Shortcuts" }),
    h("button", { class: "notif-close", type: "button", "aria-label": "Close", text: "✕", onclick: close }),
  ));
  rows.forEach((row, i) => {
    if (row.heading) {
      modal.append(h("div", { class: "sc-h" + (i === 0 ? " first" : ""), text: row.heading }));
    } else {
      modal.append(h("div", { class: "sc-row" },
        h("span", { class: "sc-desc", text: row.desc }),
        h("div", { class: "sc-keys" }, ...row.keys.map((k) => h("kbd", { class: "sc-key", text: k }))),
      ));
    }
  });
  modal.append(h("div", { class: "sc-note", text: "G-prefix shortcuts have a 1-second window" }));
  overlay.append(modal);
  return overlay;
}

let gPending = false;
let gTimer = null;
window.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && (ctx.ui?.notifOpen || ctx.ui?.showShortcuts)) {
    e.preventDefault();
    ctx.ui.notifOpen = false;
    ctx.ui.expandedNotifId = null;
    ctx.ui.showShortcuts = false;
    ctx.render();
    return;
  }
  const tag = document.activeElement?.tagName;
  if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT" || document.activeElement?.isContentEditable) return;
  if (document.querySelector(".scrim")) return;
  const meta = e.metaKey || e.ctrlKey;
  if (meta && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) ctx.redo(); else ctx.undo(); return; }
  if (e.key === "?") {
    e.preventDefault();
    ctx.ui.showShortcuts = true;
    ctx.ui.notifOpen = false;
    ctx.render();
    return;
  }
  if (e.key === "g" || e.key === "G") { gPending = true; clearTimeout(gTimer); gTimer = setTimeout(() => { gPending = false; }, 1000); return; }
  if (gPending) {
    gPending = false;
    const dest = { b: "budget", t: "transactions", a: "accounts", p: "payees", s: "settings" }[e.key.toLowerCase()];
    if (dest) { e.preventDefault(); ctx.go(dest); }
    return;
  }
  if (ctx.nav === "budget" && ctx.state?.setupComplete && ctx.budget()) {
    if (e.key === "ArrowLeft") {
      e.preventDefault();
      const p = prevMonth(ctx.month);
      if (monthAccessible(ctx.budget(), p)) ctx.setMonth(p);
    }
    if (e.key === "ArrowRight") {
      e.preventDefault();
      const n = nextMonth(ctx.month);
      if (!monthAccessible(ctx.budget(), n)) { toast("Assign money in the previous month first"); return; }
      ctx.setMonth(n);
    }
  }
  if (ctx.nav === "transactions") {
    if (e.key === "n" || e.key === "N") { e.preventDefault(); openTx(ctx, null); }
    if (e.key === "/") { e.preventDefault(); ctx.ui.searchEl?.focus(); }
  }
});

window.addEventListener("gesturestart", (e) => e.preventDefault(), { passive: false });
window.addEventListener("gesturechange", (e) => e.preventDefault(), { passive: false });
window.addEventListener("gestureend", (e) => e.preventDefault(), { passive: false });

window.addEventListener("hashchange", () => { closeAllModals(); applyHash(); ctx.render(); });

/** Back from Google on the installed iPhone app: #signin=<one-time code> or #signin-error=<message>. */
async function finishRedirectSignIn() {
  const hash = location.hash.replace(/^#/, "");
  if (!/^signin(-error)?=/.test(hash)) return null;
  const q = new URLSearchParams(hash);
  history.replaceState(null, "", location.pathname + location.search);
  const code = q.get("signin");
  if (!code) {
    const msg = withCode(q.get("signin-error") || "Sign-in failed", q.get("signin-code") || "ERROR");
    setTimeout(() => toast(msg, { ms: 9000 }), 300);
    return null;
  }
  try { return await redeemSignInCode(code); }
  catch (x) { setTimeout(() => toast(withCode(x.message, x.code || "REDEEM"), { ms: 9000 }), 300); return null; }
}

/** Opened from an invite link (?invite=<id>): remember it for sign-in, then tidy the address bar. */
async function captureInvite() {
  const params = new URLSearchParams(location.search);
  const id = params.get("invite");
  if (!id) return;
  params.delete("invite");
  const q = params.toString();
  history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + location.hash);
  if (isInviteId(id)) await setPendingInvite(id);
}

async function boot() {
  // Times always follow this device's own time zone; drop any zone picked by hand in older versions.
  setTimeZoneOverride(null);
  if (await deviceGet("timeZone")) await deviceSet("timeZone", null);
  ctx.state = await loadState();
  await captureInvite();
  ctx.pendingInvite = await pendingInvite();
  const redirected = await finishRedirectSignIn();
  ctx.account = await account();
  if (ctx.account?.token && (await pendingInvite())) {
    await setPendingInvite(null);
    ctx.pendingInvite = null;
    setTimeout(() => toast(`You’re already signed in as ${ctx.account.me?.user?.email || "a household member"}. Sign out first to use that invite with another account.`, { ms: 8000 }), 400);
  }
  onAccountChange(async () => {
    const before = ctx.account?.token;
    ctx.account = await account();
    if (before && !ctx.account?.token) ctx.render();
  });
  onSyncChange((st) => {
    if (!ctx.budget() && ctx.account?.token) renderWhenFree();
    // What's waiting to sync changed: update the banner's count and the ⏳ marks in place.
    paintNetBanner(ctx);
    paintPendingMarks();
    void st;
  });
  // Lost or got back the connection: the banner, and the parts of Settings that need the server.
  let wasOffline = isOffline();
  onNetChange((st) => {
    paintNetBanner(ctx);
    paintPendingMarks();
    if (ctx.nav === "settings") renderWhenFree();
    const back = wasOffline && !st.offline;
    wasOffline = st.offline;
    if (!back || !ctx.account?.token) return;
    // The browser's own "online" event may have started this sync already; count what's left, not what one run pushed.
    const waiting = syncStatus().pending;
    syncNow(ctx).then(() => {
      const done = waiting - syncStatus().pending;
      if (done > 0) toast(`Back online. Synced ${done} change${done === 1 ? "" : "s"}.`);
    }).catch(() => { /* shown in Settings */ });
    if (ctx.budget()) bankOnOpen(ctx, { force: true });
  });
  themeClock = startThemeClock(loadThemeSettings);
  await themeClock.refresh();
  ctx.ui.showReconciled = !!(await deviceGet("showReconciled"));
  applyHash();
  subscribe(() => {});
  if (redirected) await ctx.accountSignedIn(redirected);
  else if (ctx.account?.token) {
    // Signed in on this device: open straight into the household, like any other app.
    const user = accountUser(ctx.account);
    const known = (ctx.state.users || []).find((u) => u.userId === user.userId);
    if (!known || ctx.state.activeUserId !== user.userId || known.displayName !== user.displayName || known.picture !== user.picture) {
      const users = [...(ctx.state.users || []).filter((u) => u.userId !== user.userId), { ...known, ...user }];
      ctx.state = { ...ctx.state, users, activeUserId: user.userId };
      await saveState(ctx.state);
    }
    startAutoSync(ctx);
  }
  registerSW((reg) => {
    const existing = document.getElementById("toasts")?.textContent || "";
    if (existing.includes("App updated to version")) return;
    toast("An update is ready", { label: "Reload", ms: 8000, action: () => activateWaiting(reg) });
  });
  ctx.render();
  if (ctx.budget()) {
    scheduleLocal(ctx.budget(), ctx.month);
    pushCleanupOnce().then(refreshBankPush);
    bankOnOpen(ctx);
  }
  clearBadge();
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    clearBadge();
    if (ctx.budget() && ctx.state?.activeUserId) bankOnOpen(ctx);
  });
  // A new-transaction notification arrived while the app is open: fetch it now.
  navigator.serviceWorker?.addEventListener?.("message", (e) => {
    if (e.data?.type === "bank-tx" && document.visibilityState === "visible" && ctx.budget() && ctx.state?.activeUserId) bankOnOpen(ctx, { force: true });
  });
  document.title = `ToozBudgeting ${APP_VERSION}`;
  if (ctx.state?.setupComplete) setTimeout(() => announceIfUpdated(ctx), 700);
}

boot().catch((e) => {
  root.textContent = "ToozBudgeting couldn’t start. " + (e?.message || "");
  console.error(e);
});
