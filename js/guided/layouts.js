// Start layout per look.
const LAYOUTS = { atelier: "ledger", bank: "statement", glass: "mosaic", stack: "pocket" };
export const layoutOf = (look) => LAYOUTS[look] || "";

// These take Look and Plan as one set of tiles, without headings.
const FLAT = new Set(["mosaic", "pocket"]);

/** Which block of Start a tile sits in under `layout`. */
export function groupOf(layout, pick) {
  const g = pick.group || "";
  return FLAT.has(layout) && (g === "Look" || g === "Plan") ? "all" : g;
}
