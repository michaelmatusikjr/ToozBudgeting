// Whole-number amount search: the trailing zeros set the width, so 2000 → 2000–2999.99, 2100 → 2100–2199.99, 38 → 38–38.99.
export function wholeRange(digits) {
  const n = Number(digits);
  const zeros = n === 0 ? 0 : (String(n).match(/0*$/)[0].length);
  const step = 10 ** zeros;
  return { lo: n, hi: n + step };
}
/** "$64.xx", "$21xx.xx", "$2,xxx.xx": the typed digits with each rounded-away place shown as x. */
export function rangeLabel(digits) {
  const n = Number(digits);
  const zeros = n === 0 ? 0 : String(n).match(/0*$/)[0].length;
  const s = String(n);
  const masked = s.slice(0, s.length - zeros) + "x".repeat(zeros);
  return "$" + masked.replace(/\B(?=(.{3})+$)/g, ",") + ".xx";
}
export const inWholeRange =(amount, digits) => {
  const { lo, hi } = wholeRange(digits);
  const n = Number(digits);
  const a = Math.round(Math.abs(Number(amount) || 0) * 100) / 100;
  // The digits also match an amount's full digits without the point: 12640 finds 126.40 (never 64 or 1264).
  return (a >= lo && a < hi) || Math.round(a * 100) === n;
};
