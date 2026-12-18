// App bootstrap: routing, rendering, undo/redo, keyboard shortcuts and start-up.
import { APP_VERSION, monthKey, prevMonth, nextMonth, deepClone, uid, fmt, monthLabel, monthLabelShort } from "./util.js";
import { loadState, saveState, subscribe, importData, deviceGet, deviceSet } from "./store.js";
import { h, art, clear, toast, closeAllModals, btn } from "./ui.js";
import { renderIdentity, renderWizard, renderLoading, renderPicker } from "./views/gate.js";
import { pickerStep, skipPicker, pickerKey } from "./pickbudget.js";
import { renderBudget, openHistory } from "./views/budget.js";
import { renderTransactions, openTx, applyTxNav } from "./views/transactions.js";
import { renderAccounts } from "./views/accounts.js";
import { renderPayees } from "./views/payees.js";
import { renderInsights } from "./views/insights.js";
import { renderSettings } from "./views/settings.js";
import { registerSW, setBusyCheck } from "./pwa.js";
import { scheduleLocal, collectReminders, needsApproval } from "./notify.js";
import { startInbox } from "./inbox.js";
import { pushCleanupOnce, clearBadge, refreshBankPush } from "./push.js";
import { bankOnOpen, bankPulling } from "./banksync.js";
import { normalizeBudget } from "./mutate.js";
import { startThemeClock } from "./theme.js";
import { describeStateChange } from "./changeLabel.js";
import { monthAccessible, globalFree, assignedAhead } from "./calc.js";
import { checkCommit, spenderOwns } from "./spender.js";
import { account, redeemSignInCode, onAccountChange, signOut, withCode, isViewOnlyBudget } from "./account.js";
import { captureLinks, pendingLink, clearPendingLinks } from "./login.js";
import { demoBar } from "./demo.js";
import { startAutoSync, syncSoon, syncNow, syncStatus, onSyncChange } from "./sync.js";
import { setTimeZoneOverride } from "./time.js";
import { flushPendingTxApprove, flushPendingOverrun, flushPendingBankTx, makeBell, renderNotifPanel, renderShortcuts } from "./app/panels.js";
import { trackHeight } from "./app/layout.js";
import { bindBudgetSwitch } from "./app/budgetmenu.js";
import { bindHideToggle } from "./hideamounts.js";
import { bindPullSync, refreshButton } from "./pullsync.js";
import { netLine } from "./netline.js";
try { localStorage.removeItem("toozbudgeting:devtools"); } catch { /* storage blocked */ }
const appRoot = document.getElementById("app");
let root = appRoot;
const undoStack = [], redoStack = [];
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
export const ctx = {
  account: null,
  month: monthKey(),
  nav: "budget",
  ui: { collapsed: {}, showArchived: false, txFilter: {}, txQuery: "", txChips: [], showReconciled: false, selected: new Set(), payeeQuery: "", avg: null },
  budget() {
    return ctx.state?.budgets?.find((b) => b.id === ctx.state.activeBudgetId) || ctx.state?.budgets?.[0] || null;
  },
  readOnly() { return !ctx.demo && isViewOnlyBudget(ctx.account, ctx.state?.activeBudgetId); },
  /** Read-only for this transaction: View only, or a Spender looking at one they didn't add. */
  txReadOnly(tx) { return ctx.readOnly() && !spenderOwns(ctx.account, ctx.state?.activeBudgetId, tx); },
  clearHistory() { undoStack.length = 0; redoStack.length = 0; },
  async commit(next, { undo = true, op } = {}) {
    if (!next) return;
    const checked = ctx.demo ? { next } : checkCommit(ctx.account, ctx.state, next);
    if (checked.refused) { toast(checked.refused); ctx.render(); return; }
    next = checked.next;
    if (undo && ctx.state?.setupComplete) {
      op = { action: "edit", label: "", ...op, id: op?.id || uid() }; // the id lets Undo remove this activity entry
      undoStack.push({ state: deepClone(ctx.state), label: op.label || describeStateChange(ctx.state, next) || "", op });
      if (undoStack.length > 30) undoStack.shift();
      redoStack.length = 0;
    }
    ctx.state = next;
    await saveState(ctx.state, { op });
    ctx.render();
    if (!ctx.demo) { scheduleLocal(ctx.budget(), ctx.month); syncSoon(ctx); }
  },
  /** Household changes arrived: undo history is cleared so Undo can't roll back someone else's edit. */
  applyRemoteState(state) {
    if (ctx.demo) { ctx.realState = { ...state, activeBudgetId: ctx.realState?.activeBudgetId || state.activeBudgetId }; return; }
    const next = { ...state };
    if (!next.activeUserId && ctx.state?.activeUserId) next.activeUserId = ctx.state.activeUserId;
    // Which budget is open is this device's own; a reload read before a tap on the picker must not undo the tap.
    if (ctx.state) {
      next.pickBudget = !!ctx.state.pickBudget;
      if (next.budgets.some((b) => b.id === ctx.state.activeBudgetId)) next.activeBudgetId = ctx.state.activeBudgetId;
    }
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
    const fresh = !(ctx.state.users || []).some((u) => u.userId === ctx.state.activeUserId);
    await ctx.commit({ ...ctx.state, users, activeUserId: user.userId, pickBudget: fresh || !!ctx.state.pickBudget }, { undo: false });
    toast(`Signed in as ${user.displayName}`);
    startAutoSync(ctx);
  },
  accountSignedOut() {
    ctx.account = null;
    ctx.nav = "budget";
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
    ctx.commit({ ...ctx.state, users, activeUserId: user.userId }, { undo: false });
  },
  saveUser(user) {
    const users = (ctx.state.users || []).map((u) => u.userId === user.userId ? user : u);
    ctx.commit({ ...ctx.state, users }, { undo: false });
  },
  logOut() {
    ctx.nav = "budget";
    ctx.commit({ ...ctx.state, activeUserId: null }, { undo: false });
  },
  finishSetup(budget) {
    const b = normalizeBudget(budget);
    ctx.commit({ ...ctx.state, setupComplete: true, pickBudget: false, activeBudgetId: b.id, budgets: [...ctx.state.budgets, b] }, { undo: false });
  },
  addBudget(budget) {
    const b = normalizeBudget(budget);
    ctx.commit({ ...ctx.state, setupComplete: true, pickBudget: false, activeBudgetId: b.id, budgets: [...ctx.state.budgets, b] });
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
  undoLabel(redo = false) { const st = redo ? redoStack : undoStack; return st[st.length - 1]?.label || ""; },
  undo() {
    if (!undoStack.length || ctx.readOnly()) return;
    const prev = undoStack.pop();
    redoStack.push({ state: deepClone(ctx.state), label: prev.label, op: prev.op });
    ctx.state = prev.state;
    saveState(ctx.state, { op: prev.op ? { id: prev.op.id, action: "undo", label: "", undo: true } : undefined }).then(() => { ctx.render(); syncSoon(ctx); });
  },
  redo() {
    if (!redoStack.length || ctx.readOnly()) return;
    const next = redoStack.pop();
    undoStack.push({ state: deepClone(ctx.state), label: next.label, op: next.op });
    ctx.state = next.state;
    saveState(ctx.state, { op: next.op }).then(() => { ctx.render(); syncSoon(ctx); });
  },
  setMonth(m) { ctx.month = m; closeAllModals(); if (location.hash.startsWith("#budget")) history.replaceState(null, "", `#budget/${m}`); ctx.render(); },
  go(nav, filter) {
    // Arriving on Transactions from another page: every transaction, reconciled ones too.
    if (nav === "transactions" && ctx.nav !== "transactions") ctx.ui.showReconciled = true;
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
  if (nav === "budget" || nav === "transactions" || nav === "accounts" || nav === "payees" || nav === "insights" || nav === "settings") ctx.nav = nav === "transactions" ? "transactions" : nav;
  if (nav === "tx") ctx.nav = "transactions";
  if (nav === "tx" && a && b === "approve") ctx.ui.pendingTxApprove = a;
  if (nav === "tx" && a && b === "open") ctx.ui.pendingBankTx = decodeURIComponent(a);
  if (nav === "overrun" && a) { ctx.nav = "budget"; ctx.ui.pendingOverrun = a; }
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
// A sheet removed by anything other than its own close would leave the page locked (no scrolling); unlock when none is open.
const unlockIfNoSheet = () => { if (document.body.classList.contains("modal-open") && !document.querySelector(".scrim")) document.body.classList.remove("modal-open"); };
document.addEventListener("pointerdown", unlockIfNoSheet, true);
document.addEventListener("pointerdown", (e) => { lastTap = e.target instanceof Element ? e.target : null; }, true);
async function paint() {
  try {
    // Settings builds asynchronously; painting it in place would blank the page for a moment and jump the scroll to
    // the top. Repainting the same page builds off-screen, then swaps it in and keeps the scroll position.
    const stay = ctx.nav === "settings" && lastPaintedNav === "settings" && appRoot.childNodes.length && ctx.state.activeUserId;
    lastPaintedNav = ctx.nav;
    if (!stay) { appRoot.style.minHeight = ""; await paintInner(); return; }
    const y = window.scrollY;
    // Hold the page height so a shorter page can't pull the scroll position up.
    appRoot.style.minHeight = `${appRoot.offsetHeight}px`;
    // Keep the just-tapped section where it was on screen even if something above it resized.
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
    // The hold only protects the scroll during the swap; left on, a shorter tab scrolls past its last item.
    appRoot.style.minHeight = "";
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
    h("p", { class: "hint", text: "Something in the saved budget failed. Reset to start fresh on this device." }),
    btn("Reset this device", { block: true, onClick: () => ctx.reset() }),
  ));
}

/** Swipe the bottom tab bar: left = Undo, right = Redo. A swipe never also taps the tab it started on. */
let themeClock = null;
async function loadThemeSettings() {
  const [theme, light, dark, night, custom] = await Promise.all(["theme", "themeLight", "themeDark", "themeNight", "customTheme"].map((k) => deviceGet(k)));
  return { theme: theme || "system", light, dark, night, custom };
}

const pullText = (undo) => {
  const what = ctx.undoLabel(!undo);
  return `${undo ? "Undo" : "Redo"}${what ? ` · ${what}` : ""}`;
};
const UNDO_ARM = 96;
 // px of sideways drag before the button is "armed"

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
  // Rebuilding an unchanged picker on every sync tick swallowed taps, so the cards on screen stay.
  const shownPick = ctx.state.pickBudget ? root.querySelector(".gate-pick")?.dataset.key : null;
  if (shownPick && ctx.account?.token && shownPick === pickerKey(ctx.state, ctx.account) && pickerStep(ctx.state, ctx.account, syncStatus(), true) === "pick") return;
  clear(root);
  const user = (ctx.state.users || []).find((u) => u.userId === ctx.state.activeUserId);
  // An invite link goes straight to Sign in with Google, even on a device that already has a local profile.
  const invite = ctx.account?.token ? null : ctx.pendingInvite;
  if (!user || invite) { ctx.signedOutReason = ctx.account?.signedOutReason || ""; renderIdentity(root, ctx, { invite }); return; }
  if (ctx.state.pickBudget) {
    const step = ctx.account?.token ? pickerStep(ctx.state, ctx.account, syncStatus(), !!shownPick) : "skip";
    if (step === "wait") { renderLoading(root); return; }
    if (step === "pick") { renderPicker(root, ctx); return; }
    ctx.state = skipPicker(ctx.state, ctx.account);
    saveState(ctx.state);
  }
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
  const bell = makeBell(ctx, notes);
  let center;
  if (ctx.nav === "budget") {
    const prevMk = prevMonth(ctx.month);
    const nextMk = nextMonth(ctx.month);
    const prevOk = monthAccessible(budget, prevMk);
    const nextOk = monthAccessible(budget, nextMk);
    const isToday = ctx.month === monthKey();
    center = h("div", { class: "hdr-month" },
      h("button", { class: `hdr-mo-btn${prevOk ? "" : " gone"}`, type: "button", "aria-label": "Previous month", "aria-hidden": prevOk ? null : "true", tabindex: prevOk ? null : "-1", text: "‹", onclick: () => { if (prevOk) ctx.setMonth(prevMk); } }),
      h("button", { class: isToday ? "hdr-mo-label today" : "hdr-mo-label", type: "button", "aria-label": monthLabel(ctx.month), onclick: () => openHistory(ctx) },
        h("div", { class: "hdr-mo-name" }, h("span", { class: "mo-long", text: monthLabel(ctx.month) }), h("span", { class: "mo-short", text: monthLabelShort(ctx.month) })),
        h("div", { class: "hdr-budget-name", text: budget.name }),
      ),
      // A locked Next stays tappable so it can say why it is locked.
      h("button", { class: `hdr-mo-btn${nextOk ? "" : " locked"}`, type: "button", "aria-label": "Next month", "aria-disabled": nextOk ? null : "true", text: "›", onclick: () => {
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
    h("div", { class: "hdr-row" }, bell, refreshButton(ctx), center, rtaBox),
    netLine(ctx),
    ctx.demo ? demoBar(ctx) : null,
    (ctx.nav === "budget" && ahead > 0.001)
      ? h("div", { class: "hdr-ahead" }, art("calendar"), ` ${fmt(ahead)} assigned in future months`)
      : null,
  );
  const view = h("div", { class: "view", id: "view" });
  const tabs = h("nav", { class: "tabs", "aria-label": "Primary" });
  const items = [
    ["budget", "budget", "Budget"],
    ["accounts", "accounts", "Accounts"],
    ["transactions", "tx", "Transactions"],
    ["insights", "insights", "Insights"],
    ["settings", "settings", "Settings"],
  ];
  const openCount = (budget.transactions || []).filter(needsApproval).length;
  const navBtn = (id, emoji, label) => {
    // Payees opens from Settings, so Settings stays lit there.
    const current = ctx.nav === id || (id === "settings" && ctx.nav === "payees");
    const badge = (id === "transactions" && openCount > 0)
      ? h("span", { class: "nav-gold-badge", text: String(openCount) })
      : null;
    return h("button", {
      class: current ? "nav-btn on" : "nav-btn",
      type: "button",
      "aria-current": current ? "page" : null,
      onclick: () => ctx.go(id),
    }, h("span", { class: "nav-emoji" }, art(emoji)), h("span", { class: "nav-label", text: label }), badge);
  };
  const undoRedo = () => h("div", { class: "nav-undo" },
    h("button", { class: "ico-btn", type: "button", "aria-label": "Undo", title: ctx.undoLabel() ? `Undo: ${ctx.undoLabel()}` : "Undo", disabled: !undoStack.length, onclick: () => ctx.undo() }, art("undo")),
    h("button", { class: "ico-btn", type: "button", "aria-label": "Redo", title: ctx.undoLabel(true) ? `Redo: ${ctx.undoLabel(true)}` : "Redo", disabled: !redoStack.length, onclick: () => ctx.redo() }, art("redo")),
  );
  side.append(h("div", { class: "side-brand", text: "Tooz" }));
  for (const [id, emoji, label] of items) {
    const mk = () => (id === "settings" ? bindHideToggle(navBtn(id, emoji, label)) : id === "budget" ? bindBudgetSwitch(navBtn(id, emoji, label), ctx) : navBtn(id, emoji, label));
    side.append(mk()); tabs.append(mk());
  }
  side.append(undoRedo());
  bindUndoSwipe(tabs);
  trackHeight(tabs, "--tabs-h");
  trackHeight(top, "--top-h");
  main.append(top, view);
  shell.append(side, main, tabs);
  root.append(shell);
  if (ctx.ui.notifOpen) root.append(renderNotifPanel(ctx, notes));
  if (ctx.ui.showShortcuts) root.append(renderShortcuts(ctx));
  if (ctx.nav === "budget") renderBudget(view, ctx);
  else if (ctx.nav === "transactions") renderTransactions(view, ctx);
  else if (ctx.nav === "accounts") renderAccounts(view, ctx);
  else if (ctx.nav === "payees") renderPayees(view, ctx);
  else if (ctx.nav === "insights") renderInsights(view, ctx);
  else await renderSettings(view, ctx);
  flushPendingTxApprove();
  flushPendingOverrun();
  flushPendingBankTx();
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
    const dest = { b: "budget", t: "transactions", a: "accounts", p: "payees", i: "insights", s: "settings" }[e.key.toLowerCase()];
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

async function boot() {
  // Times follow this device's own zone; drop any hand-picked zone.
  setTimeZoneOverride(null);
  if (await deviceGet("timeZone")) await deviceSet("timeZone", null);
  ctx.state = await loadState();
  await captureLinks();
  ctx.pendingInvite = await pendingLink();
  const redirected = await finishRedirectSignIn();
  ctx.account = await account();
  if (ctx.account?.token && (await pendingLink())) {
    await clearPendingLinks();
    ctx.pendingInvite = null;
    setTimeout(() => toast(`You’re already signed in as ${ctx.account.me?.user?.email || "a household member"}. Sign out first to use that invite with another account.`, { ms: 8000 }), 400);
  }
  onAccountChange(async () => {
    const before = ctx.account?.token;
    ctx.account = await account();
    if (before && !ctx.account?.token) ctx.render();
  });
  onSyncChange((st) => { if ((!ctx.budget() || ctx.state.pickBudget) && ctx.account?.token) renderWhenFree(); void st; });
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
  // Updates switch over by themselves, but never mid-edit or mid-sync (js/pwa.js).
  setBusyCheck(() => {
    if (document.querySelector(".scrim, .srch, .dock-host, iframe[id^='plaid']")) return true;
    if (document.body.classList.contains("modal-open") || document.documentElement.classList.contains("bud-dragging") || ctx.ui.reorderMode) return true;
    if (syncStatus().busy || bankPulling()) return true;
    const el = document.activeElement;
    return !!el && el !== document.body && (el.isContentEditable || el.matches?.("input, textarea, select")) && String(el.value ?? el.textContent ?? "").trim() !== "";
  });
  registerSW();
  bindPullSync(ctx);
  ctx.render();
  if (ctx.budget()) {
    scheduleLocal(ctx.budget(), ctx.month);
    pushCleanupOnce().then(refreshBankPush);
    bankOnOpen(ctx);
  }
  clearBadge();
  startInbox(() => ctx.render());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    clearBadge();
    if (ctx.budget() && ctx.state?.activeUserId) bankOnOpen(ctx);
  });
  // A new-transaction notification arrived while the app is open: fetch it now.
  navigator.serviceWorker?.addEventListener?.("message", (e) => {
    if (e.data?.type === "bank-tx" && document.visibilityState === "visible" && ctx.budget() && ctx.state?.activeUserId) bankOnOpen(ctx, { force: true });
  });
  void syncNow;
  document.title = `ToozBudgeting ${APP_VERSION}`;
}

boot().catch((e) => {
  root.textContent = "ToozBudgeting couldn’t start. " + (e?.message || "");
  console.error(e);
});
