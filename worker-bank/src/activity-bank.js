// Per-transaction rows for a bank sync's activity entry, stored in the event's `after` so the app can list each one.
const MAX_ROWS = 200;
const WATCH = ["payee", "amount", "date", "categoryId", "accountId", "note", "cleared", "pending", "bankPending", "type", "transferAccountId"];

const kindOf = (action) => /-added$/.test(action) ? "added" : /-deleted$/.test(action) ? "removed" : "updated";

/** One row per record (a record that produced several pieces is merged). Compact: no memos or bank ids. */
export function bankRows(pieces) {
  const rows = new Map();
  for (const p of pieces) {
    const body = p.after || p.before || {};
    const key = `${p.targetKind}:${p.targetId}`;
    const row = rows.get(key) || { k: kindOf(p.action), t: p.targetKind, id: String(p.targetId), p: body.payee || body.name || null,
      amt: body.amount ?? p.amount ?? null, d: body.date || null, acc: body.accountId || p.accountId || null, cat: body.categoryId || null, f: [], c: [] };
    if (p.before && p.after) for (const f of WATCH) if (JSON.stringify(p.before[f] ?? null) !== JSON.stringify(p.after[f] ?? null) && !row.f.includes(f)) { row.f.push(f); row.c.push([f, p.before[f] ?? null, p.after[f] ?? null]); }
    rows.set(key, row);
  }
  const all = [...rows.values()];
  return { bankRows: all.slice(0, MAX_ROWS), bankMore: Math.max(0, all.length - MAX_ROWS) };
}
