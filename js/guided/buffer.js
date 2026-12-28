// The top of Guide Start: days of buffer, shown as messages that take turns.
import { h } from "../ui.js";
import { insightSeries, reachDate, bufferProgress, enoughHistory, NEEDS_HISTORY } from "../insights.js";
import { fmt } from "../util.js";
import { nice, nDays } from "./trends.js";

const EVERY_MS = 10000;
// Kept across redraws, so a sync doesn't jump back to the first message.
let at = 0;

const whole = (n) => fmt(Math.round(n)).replace(/\.00$/, "");
const kick = (text) => h("p", { class: "gd-kicker", text });
const big = (value, unit) => h("h1", {}, value, " ", h("small", { text: unit }));

function progress(p) {
  const toGo = `${whole(p.need)} more gets you to ${p.goal} days.`;
  const line = p.change == null ? `${toGo} Progress shows after a full month.`
    : p.reached ? `You reached ${p.reached} days. ${toGo}`
    : p.change > 0 ? `Up ${nDays(p.change)}. ${toGo}`
    : p.change < 0 ? toGo
    : `Holding steady. ${toGo}`;
  const pct = (n) => `${Math.min(100, (n / p.goal) * 100)}%`;
  return [
    kick("Days of buffer"),
    big(String(p.days), `of ${p.goal} days`),
    h("div", { class: "gd-buf-bar" }, h("i", { style: `width:${pct(p.days)}` }), p.last == null ? null : h("u", { style: `left:${pct(p.last)}` })),
    h("div", { class: "gd-buf-ends" }, h("span", { text: p.last == null ? "" : `Last month ${p.last}` }), h("span", { text: `Next goal ${p.goal}` })),
    h("p", { class: "gd-buf-line", text: line }),
  ];
}

const spendLess = (p, now) => p.less && [
  kick("Spend a little less"),
  big(whole(p.less), "less a month"),
  h("p", { class: "gd-buf-line", text: `At that pace, the money you have now lasts ${p.goal} days.` }),
  h("p", { class: "gd-buf-note", text: `You average ${whole((now.perDay * 365) / 12)} a month over the last 90 days.` }),
];

const inWords = (p, now) => [
  kick("How it works"),
  h("p", { class: "gd-buf-words", text: `You spent ${whole(now.perDay * 90)} in the last 90 days, about ${whole(now.perDay)} a day. Your cash accounts hold ${whole(now.balance)}. ${p.days ? `At that rate your money lasts until ${nice(reachDate(now))}.` : "That isn't a full day of spending yet."}` }),
];

function rotate(slides) {
  const nodes = slides.map((kids) => h("div", { class: "gd-slide" }, ...kids));
  const box = h("div", { class: "gd-slides" }, ...nodes);
  const show = () => nodes.forEach((n, i) => n.classList.toggle("on", i === at % nodes.length));
  show();
  const timer = setInterval(() => {
    if (!box.isConnected) return clearInterval(timer);
    if (document.visibilityState !== "visible") return;
    at = (at + 1) % nodes.length;
    show();
  }, EVERY_MS);
  return box;
}

export function bufferLead(ctx, s) {
  const [before, now] = insightSeries(s.budget, undefined, 2);
  const p = bufferProgress(before, now);
  const open = () => ctx.guideTo({ id: "trends" });
  // Still opens Trends, where large purchases can be checked in the meantime.
  if (!enoughHistory(s.budget)) return { tap: open, kicker: "Days of buffer", title: "Not yet", say: NEEDS_HISTORY };
  if (!p) return { kicker: "Days of buffer", title: "No number yet", say: "It shows once there is some spending to go by." };
  return {
    tap: open,
    // The label is what says the card opens; the card's own tap covers the rest of it.
    lead: [h("div", { class: "gd-buf" },
      rotate([progress(p), spendLess(p, now), inWords(p, now)].filter(Boolean)),
      h("button", { type: "button", class: "gd-buf-open", text: "Trends ›", "aria-label": "See trends" }))],
  };
}
