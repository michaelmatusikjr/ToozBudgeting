// What this owner has seen of others' activity, and their per-budget alert switch.
import { getSeen, postSeen } from "./account.js";
import { toast } from "./ui.js";
import { flagNew } from "./others.js";

/** `whole`: the list is unfiltered, so everything up to its newest entry has been on screen. */
export async function viewActivity(ctx, events, { whole }) {
  const ids = [...new Set(events.map((e) => e.budgetId))];
  const me = ctx.account?.me?.user?.id;
  if (!ids.length || !me) return;
  try {
    const marks = (await getSeen(ids)).budgets || {};
    const newest = flagNew(events, me, marks);
    if (!whole) return;
    await Promise.all(Object.entries(newest).filter(([b, n]) => n > marks[b].seen).map(([b, n]) => postSeen(b, { seen: n })));
    for (const b of ids) if (ctx.unseen) delete ctx.unseen[b];
  } catch { /* offline: nothing is marked, so it stays new */ }
}

/** Keeps what the server said, for the budget lists and the switches. */
export function remember(ctx, marks) {
  const list = Object.entries(marks);
  ctx.notify = Object.fromEntries(list.map(([id, m]) => [id, !!m.notify]));
  ctx.unseen = Object.fromEntries(list.filter(([, m]) => m.notify && m.unseen).map(([id, m]) => [id, m.unseen]));
}

export const newLabel = (ctx, budgetId) => (ctx.unseen?.[budgetId] ? `${ctx.unseen[budgetId]} new from others` : "");

/** null when there is no switch to show: not an owner, signed out, or not heard from the server yet. */
export const notifyOn = (ctx, budgetId) => ctx.notify?.[budgetId] ?? null;
export const notifyText = (on) => `Change alerts: ${on ? "On" : "Off"}`;

export async function toggleNotify(ctx, budgetId) {
  const on = !ctx.notify?.[budgetId];
  try {
    await postSeen(budgetId, { notify: on });
    ctx.notify[budgetId] = on;
    if (!on) delete ctx.unseen?.[budgetId];
    toast(on ? "You'll be told when others change this budget" : "Change alerts off for this budget");
    ctx.render();
  } catch { toast("Couldn't change it. Check your connection."); }
}
