// Guide Start: days of buffer.
import { h } from "../ui.js";
import { insightSeries, bufferProgress, enoughHistory, NEEDS_HISTORY } from "../insights.js";

export function bufferLead(ctx, s) {
  const p = bufferProgress(insightSeries(s.budget, undefined, 1)[0]);
  const open = () => ctx.guideTo({ id: "trends" });
  // Still opens Trends, where large purchases can be checked in the meantime.
  if (!enoughHistory(s.budget)) return { tap: open, kicker: "Days of buffer", title: "Not yet", say: NEEDS_HISTORY };
  if (!p) return { kicker: "Days of buffer", title: "No number yet", say: "It shows once there is some spending to go by." };
  return {
    tap: open,
    lead: [h("div", { class: "gd-buf" },
      h("div", {},
        h("h1", {}, h("b", { text: String(p.days) }), ` ${p.days === 1 ? "day" : "days"} of buffer`),
        h("p", { text: `Next goal ${p.goal}` })),
      h("button", { type: "button", class: "gd-buf-open", text: "Trends ›", "aria-label": "See trends" }))],
  };
}
