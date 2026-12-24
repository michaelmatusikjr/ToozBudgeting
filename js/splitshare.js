// Sharing a split's total between its lines. Pure.

const cents = (n) => Math.round((Number(n) || 0) * 100);

/**
 * The lines nobody typed an amount for take what the typed ones leave, in their current proportions,
 * in whole dollars with the odd cents on one of them. A typed line never moves.
 */
export function shareSplit(total, lines) {
  const free = lines.filter((l) => !l.typed);
  if (!free.length) return;
  const rest = Math.max(0, cents(total) - lines.reduce((n, l) => n + (l.typed ? cents(l.amount) : 0), 0));
  const base = free.reduce((n, l) => n + cents(l.amount), 0);
  const parts = free.map((l) => Math.floor((rest * (base ? cents(l.amount) / base : 1 / free.length)) / 100) * 100);
  const top = parts.indexOf(Math.max(...parts));
  parts[top] += rest - parts.reduce((n, p) => n + p, 0);
  free.forEach((l, i) => { l.amount = parts[i] / 100; });
}

/** Sets a line from its bar: whole dollars, up to what the other typed lines leave. */
export function dragSplit(total, lines, line, value) {
  const others = lines.filter((l) => l !== line);
  const max = Math.max(0, cents(total) - others.reduce((n, l) => n + (l.typed ? cents(l.amount) : 0), 0));
  const want = cents(value) >= max - 50 ? max : Math.max(0, Math.round(value) * 100);
  line.amount = want / 100;
  shareSplit((max - want) / 100, others.filter((l) => !l.typed));
}
