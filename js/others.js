// What other people changed since this person last had a budget open. Pure.

/** Pages Activity newest first until it reaches `seen`. `page(before)` resolves to one server page. */
export async function eventsSince(page, seen, maxPages = 3) {
  const out = [];
  let before;
  for (let i = 0; i < maxPages; i++) {
    const res = await page(before);
    const events = res.events || [];
    const fresh = events.filter((e) => Number(e.id) > seen);
    out.push(...fresh);
    if (fresh.length < events.length || !res.more) break;
    before = res.next;
  }
  return out;
}

export const newestId = (events, floor = 0) => events.reduce((n, e) => Math.max(n, Number(e.id) || 0), floor);

/** Changes by a person who isn't `me`. Bank syncs belong to nobody. */
export const byOthers = (events, me) => events.filter((e) => e.source !== "bank" && e.userId && e.userId !== me);

export function othersMessage(events) {
  const people = new Map(events.map((e) => [e.userId, e.person || "Someone"]));
  const n = events.length;
  const changes = `${n} change${n === 1 ? "" : "s"}`;
  return people.size === 1 ? `${[...people.values()][0]} made ${changes}` : `${people.size} users made ${changes} to the budget`;
}

const isNew = (e, me, seen) => e.source !== "bank" && e.userId !== me && Number(e.id) > seen;

/** Flags `isNew` on others' entries past their budget's mark; returns the newest id listed per budget. */
export function flagNew(events, me, marks) {
  const newest = {};
  for (const e of events) {
    const m = marks[e.budgetId];
    if (!m) continue;
    e.isNew = isNew(e, me, m.seen);
    newest[e.budgetId] = Math.max(newest[e.budgetId] || 0, Number(e.id) || 0);
  }
  return newest;
}
