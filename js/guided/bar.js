// The Guide's bottom buttons, the same for every Guide screen and look.
// A screen chooses with its view: nothing for plain browsing; `bar: "cancel"` for a one-card edit that
// saves only on its own button; `bar: "back"` where changes save as they are made; `bar: "flow"` or a
// step with a draft (`d`) for several cards in a row. `view.cancel` overrides where Cancel goes.

/** Which buttons show: any of "back", "cancel". */
export function barFor(step, view) {
  if (step.d || view.bar === "flow") return ["back", "cancel"];
  return view.bar ? [view.bar] : [];
}
