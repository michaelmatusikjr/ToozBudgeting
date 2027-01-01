// Guide buffer.
import { h } from "../ui.js";
import { bufferAt, bufferProgress, reachDate, enoughHistory, NEEDS_HISTORY } from "../insights.js";
import { soon } from "./trends.js";

export function bufferLead(ctx, s) {
  const now = bufferAt(s.budget);
  const p = bufferProgress(now);
  const open = () => ctx.guideTo({ id: "trends" });
  // Still opens Trends, where large purchases can be checked in the meantime.
  if (!enoughHistory(s.budget)) return { tap: open, kicker: "Days of buffer", title: "Not yet", say: NEEDS_HISTORY };
  if (!p) return { kicker: "Days of buffer", title: "No number yet", say: "It shows once there is some spending to go by." };
  return {
    tap: open,
    // The whole panel is the button; its click bubbles to the panel's tap.
    lead: [h("div", { class: "gd-buf", role: "button", tabindex: "0", onkeydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } } },
      h("h1", {}, h("b", { text: String(p.days) }), ` ${p.days === 1 ? "day" : "days"} of buffer`),
      h("p", { text: `Reaches ${soon(reachDate(now))} · next goal ${p.goal}` }))],
  };
}
