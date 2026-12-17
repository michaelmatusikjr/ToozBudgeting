// Pure text helpers for hide-amounts mode (kept free of DOM imports so Node tests can load them).
export const MONEY_RE = /[+−-]?\$\d[\d,]*(?:\.\d+)?[kKmM]?/g;
export const PLACEHOLDER = "$8,888";

/** Splits text into [{ text, money }] parts. The placeholder never depends on the amount, which is what keeps the digit count private. */
export function splitMoney(s) {
  const out = [];
  let last = 0;
  for (const m of String(s).matchAll(MONEY_RE)) {
    if (m.index > last) out.push({ text: s.slice(last, m.index), money: false });
    out.push({ text: m[0], money: true });
    last = m.index + m[0].length;
  }
  if (last < String(s).length) out.push({ text: s.slice(last), money: false });
  return out;
}

/** Replaces each amount in an attribute (aria-label, title) so screen readers and tooltips don't leak it either. */
export const maskText = (s) => String(s).replace(MONEY_RE, "hidden amount");

