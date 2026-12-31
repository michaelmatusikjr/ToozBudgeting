// The bubble that tells a budget owner what others changed, with a way to review it.
import { h } from "./ui.js";
import { subscribe } from "./store.js";
import { listActivity, getSeen, postSeen } from "./account.js";
import { describeEvent } from "./activitytext.js";
import { startConflicts } from "./conflictcard.js";
import { swipeAway } from "./ui/swipeaway.js";
import { guardBubble } from "./ui/bubble.js";
import { popIn } from "./ui/motion.js";
import { openActivity, activityBudgets } from "./views/activity.js";
import { remember, viewActivity } from "./seen.js";
import { activityOf } from "./guided/activity.js";
import { eventsSince, newestId, byOthers, othersMessage } from "./others.js";

const BUSY = ".scrim, .srch, .dock-host, iframe[id^='plaid']";

let ctx = null;
let open = null; // { el, budgetId, here, update, close(told) }
let running = false, again = false, timer = null, lastBudget = "";

export function startOthers(context) {
  ctx = context;
  const conflicts = startConflicts(ctx);
  ctx.checkOthers = () => { soon(); conflicts(); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") soon(); });
  subscribe(() => { if ((ctx.budget()?.id || "") !== lastBudget) soon(); });
  soon();
}

function soon(ms = 800) {
  clearTimeout(timer);
  timer = setTimeout(check, ms);
}

const told = (budgetId, id) => postSeen(budgetId, { told: id }).catch(() => {});

async function check() {
  if (running) { again = true; return; }
  const current = ctx.budget()?.id || "";
  lastBudget = current;
  if (open && open.here !== current) open.close(false);
  const me = ctx.account?.me?.user?.id;
  if (!current || !me || ctx.state.pickBudget || document.visibilityState !== "visible") return;
  const owned = activityBudgets(ctx).filter((b) => !b.archived);
  if (!owned.length) return;
  running = true;
  try {
    const marks = (await getSeen(owned.map((b) => b.id))).budgets || {};
    remember(ctx, marks);
    // The open budget first; another one is named in the bubble.
    const budget = [...owned].sort((a, b) => (b.id === current) - (a.id === current)).find((b) => marks[b.id]?.notify && marks[b.id].untold);
    if (!budget) { open?.close(false); return; }
    const mark = Math.max(marks[budget.id].seen, marks[budget.id].told);
    const events = await eventsSince((before) => listActivity(budget.id, { before, limit: before ? 100 : 30 }), mark);
    if ((ctx.budget()?.id || "") !== current) return;
    const newest = newestId(events, mark);
    const theirs = byOthers(events, me).filter((ev) => !describeEvent(ev, budget).hidden)
      .map((ev) => ({ ...ev, budgetId: budget.id, budgetName: budget.name }));
    if (!theirs.length) { await told(budget.id, newest); return; }
    // Never pop up over something being typed: the tap that closes it would be taken from that.
    if (!open && document.querySelector(BUSY)) { soon(3000); return; }
    show(budget, current, theirs, newest);
  } catch { /* offline, signed out or an older server: the marks stay, so nothing is missed */ } finally {
    running = false;
    if (again) { again = false; soon(); }
  }
}

const words = (budget, here, events) => othersMessage(events) + (budget.id === here ? "" : ` in ${budget.name}`);

function show(budget, here, events, newest) {
  const host = document.getElementById("toasts");
  if (!host) return;
  if (open?.el.isConnected && open.budgetId === budget.id) { open.update(events, newest); return; }
  open?.close(false);
  const data = { events, newest };
  const text = h("span", { class: "toast-msg others-msg", plain: words(budget, here, events) });
  const review = h("button", { class: "toast-action", type: "button", text: "Review" });
  // "sticky" keeps ordinary messages from replacing it.
  const el = h("div", { class: "toast bubble sticky others", role: "status" },
    h("span", { class: "toast-text" }, text), h("span", { class: "toast-btns" }, review));
  const outside = (e) => { if (!el.contains(e.target)) close(true); };
  let gone = false;
  function close(putAway) {
    if (gone) return;
    gone = true;
    removeEventListener("pointerdown", outside, true);
    el.remove();
    if (open?.el === el) open = null;
    // The next budget with news gets its turn.
    if (putAway) told(budget.id, data.newest).then(() => soon());
  }
  review.addEventListener("click", () => { close(true); reviewThem(budget, data.events); });
  swipeAway(el, () => close(true));
  open = { el, here, budgetId: budget.id, close, update: (list, id) => { data.events = list; data.newest = id; text.textContent = words(budget, here, list); } };
  host.append(el);
  if (document.body.dataset.look) {
    guardBubble(el);
    new MutationObserver((_, o) => { if (!el.isConnected) { o.disconnect(); close(true); } }).observe(host, { childList: true });
  } else {
    popIn([el], { small: true });
    addEventListener("pointerdown", outside, true);
  }
}

async function reviewThem(budget, events) {
  if (budget.id !== ctx.budget()?.id) ctx.commit({ ...ctx.state, activeBudgetId: budget.id, setupComplete: true }, { undo: false });
  if (!ctx.ui.guided || ctx.nav !== "guided") { openActivity(ctx, { budget, since: events }); return; }
  await viewActivity(ctx, events, { whole: true });
  ctx.guideTo({ id: "activity", f: activityOf(budget.id), log: { events, next: {} }, since: true });
}
