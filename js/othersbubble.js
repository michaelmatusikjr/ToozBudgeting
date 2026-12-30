// The bubble that tells a budget owner what others changed, with a way to review it.
import { h } from "./ui.js";
import { deviceGet, deviceSet, subscribe } from "./store.js";
import { listActivity, canManageBudgetAccess } from "./account.js";
import { describeEvent } from "./activitytext.js";
import { swipeAway } from "./ui/swipeaway.js";
import { guardBubble } from "./ui/bubble.js";
import { popIn } from "./ui/motion.js";
import { openActivity } from "./views/activity.js";
import { eventsSince, newestId, byOthers, othersMessage } from "./others.js";

const KEY = "othersSeen"; // per user and budget
const BUSY = ".scrim, .srch, .dock-host, iframe[id^='plaid']";

let ctx = null;
let open = null; // { el, budgetId, close(seen) }
let running = false, again = false, timer = null, lastBudget = "";

export function startOthers(context) {
  ctx = context;
  ctx.checkOthers = soon;
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") soon(); });
  subscribe(() => { if ((ctx.budget()?.id || "") !== lastBudget) soon(); });
  soon();
}

function soon(ms = 800) {
  clearTimeout(timer);
  timer = setTimeout(check, ms);
}

async function mark(key, id) {
  const all = (await deviceGet(KEY)) || {};
  if (!(all[key] >= id)) await deviceSet(KEY, { ...all, [key]: id });
}

async function check() {
  if (running) { again = true; return; }
  const budget = ctx.budget();
  lastBudget = budget?.id || "";
  if (open && open.budgetId !== budget?.id) open.close(false);
  const me = ctx.account?.me?.user?.id;
  if (!budget || !me || ctx.state.pickBudget || document.visibilityState !== "visible" || !canManageBudgetAccess(ctx.account, budget.id)) return;
  running = true;
  try {
    const key = `${me}:${budget.id}`;
    const seen = (await deviceGet(KEY))?.[key];
    if (seen == null) {
      await mark(key, newestId((await listActivity(budget.id, { limit: 1 })).events || []));
      return;
    }
    const events = await eventsSince((before) => listActivity(budget.id, { before, limit: before ? 100 : 30 }), seen);
    if (ctx.budget()?.id !== budget.id) return;
    const newest = newestId(events, seen);
    const theirs = byOthers(events, me).filter((ev) => !describeEvent(ev, budget).hidden)
      .map((ev) => ({ ...ev, budgetId: budget.id, budgetName: budget.name }));
    if (!theirs.length) { open?.close(false); await mark(key, newest); return; }
    // Never pop up over something being typed: the tap that closes it would be taken from that.
    if (!open && document.querySelector(BUSY)) { soon(3000); return; }
    show(budget, key, theirs, newest);
  } catch { /* offline or signed out: the mark stays, so nothing is missed */ } finally {
    running = false;
    if (again) { again = false; soon(); }
  }
}

function show(budget, key, events, newest) {
  const host = document.getElementById("toasts");
  if (!host) return;
  if (open?.el.isConnected) { open.update(events, newest); return; }
  const data = { events, newest };
  const text = h("span", { class: "toast-msg others-msg", plain: othersMessage(events) });
  const review = h("button", { class: "toast-action", type: "button", text: "Review" });
  // "sticky" keeps ordinary messages from replacing it.
  const el = h("div", { class: "toast bubble sticky others", role: "status" },
    h("span", { class: "toast-text" }, text), h("span", { class: "toast-btns" }, review));
  const outside = (e) => { if (!el.contains(e.target)) close(true); };
  let gone = false;
  function close(seen) {
    if (gone) return;
    gone = true;
    removeEventListener("pointerdown", outside, true);
    el.remove();
    if (open?.el === el) open = null;
    if (seen) mark(key, data.newest);
  }
  review.addEventListener("click", () => { close(true); reviewThem(budget, data.events); });
  swipeAway(el, () => close(true));
  open = { el, budgetId: budget.id, close, update: (list, id) => { data.events = list; data.newest = id; text.textContent = othersMessage(list); } };
  host.append(el);
  if (document.body.dataset.look) {
    guardBubble(el);
    new MutationObserver((_, o) => { if (!el.isConnected) { o.disconnect(); close(true); } }).observe(host, { childList: true });
  } else {
    popIn([el], { small: true });
    addEventListener("pointerdown", outside, true);
  }
}

function reviewThem(budget, events) {
  openActivity(ctx, { budget, since: events });
}
