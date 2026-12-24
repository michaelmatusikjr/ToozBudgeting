// Guide money trends, told as dates.
import { h } from "../ui.js";
import { insightSeries, reachDate, extraDays, bufferProgress } from "../insights.js";
import { fmt, monthLabel, todayKey } from "../util.js";
import { sub, say } from "./parts.js";

const CUTS = [100, 250, 500];
const nice = (key) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", ...(key.slice(0, 4) === todayKey().slice(0, 4) ? {} : { year: "numeric" }) });
const nDays = (n) => `${n} ${n === 1 ? "day" : "days"}`;

/** Today to the date the money reaches, on a track that runs a little past it. */
function track(days, to) {
  const share = Math.max(3, Math.min(100, (days / (days * 1.25 || 1)) * 100));
  return h("div", { class: "gd-reach", role: "img", "aria-label": `From today to ${nice(to)}` },
    h("div", { class: "gd-reach-ends" }, h("span", { text: "Today" }), h("span", { text: nice(to), style: `left:${share}%` })),
    h("div", { class: "gd-reach-bar" }, h("i", { style: `width:${share}%` })));
}

/** The top of Start: days of buffer against the next goal. */
export function bufferLead(ctx, s) {
  const p = bufferProgress(...insightSeries(s.budget, undefined, 2));
  const kicker = "Days of buffer";
  if (!p) return { kicker, title: "No number yet", say: "It shows once there is some spending to go by." };
  const left = p.goal - p.days;
  const toGo = `${left} more to reach your next goal.`;
  const line = p.change == null ? `${toGo} Progress shows after a full month.`
    : p.change > 0 ? `Up ${nDays(p.change)}. ${toGo}`
    : p.change < 0 ? `Down ${nDays(-p.change)}. ${left} to go, and you can win them back.`
    : `Holding steady. ${toGo}`;
  const pct = (n) => `${Math.min(100, (n / p.goal) * 100)}%`;
  return {
    kicker,
    title: h("span", { class: "gd-buf-n" }, String(p.days), " ", h("small", { text: `of ${p.goal} days` })),
    extra: h("button", { type: "button", class: "gd-buf", "aria-label": `${line} See trends`, onclick: () => ctx.guideTo({ id: "trends" }) },
      h("span", { class: "gd-buf-bar" }, h("i", { style: `width:${pct(p.days)}` }), p.last == null ? null : h("u", { style: `left:${pct(p.last)}` })),
      h("span", { class: "gd-buf-ends" }, h("span", { text: p.last == null ? "" : `Last month ${p.last}` }), h("span", { text: `Next goal ${p.goal}` })),
      h("span", { class: "gd-buf-line", text: line })),
  };
}

export const TRENDS = {
  trends(ctx, s) {
    const series = insightSeries(s.budget, undefined, 2);
    const [before, now] = series;
    const to = reachDate(now);
    const then = reachDate(before);
    const came = now.age == null ? null : reachDate({ date: now.date, buffer: -now.age });
    return {
      tab: "Trends",
      kicker: "Your money reaches",
      title: to ? nice(to) : "No date yet",
      body: [
        say(to ? `if nothing else came in.${then ? ` Last month it reached ${nice(then)}.` : ""}` : "It shows once there is some spending to go by."),
        to ? track(now.buffer, to) : null,
        came ? sub("The money you're spending now") : null,
        came ? h("p", { class: "gd-big", text: `came in around ${nice(came)}` }) : null,
        came ? say(`${nDays(Math.round(now.age))} old. Older is better.`) : null,
      ].filter(Boolean),
      picks: [to && now.balance > 0 && { label: "What would move the date?", small: `${fmt(CUTS[0])} less a month adds ${nDays(extraDays(now, CUTS[0]))}`, to: { id: "trendmove" } }],
      links: [{ label: "Month by month", to: { id: "trendmonths" } }],
    };
  },

  trendmove(ctx, s) {
    const [now] = insightSeries(s.budget, undefined, 1);
    if (!reachDate(now)) return null;
    return {
      tab: "Move it",
      title: "Spend less each month",
      say: "How much later your money would reach.",
      body: CUTS.filter((c) => extraDays(now, c) != null).map((c) => {
        const more = extraDays(now, c);
        return h("div", { class: "gd-fact" }, h("span", { text: `${fmt(c)} less` }), h("b", { text: `${nDays(more)} later, ${nice(reachDate({ date: now.date, buffer: now.buffer + more }))}` }));
      }),
    };
  },

  trendmonths(ctx, s) {
    const rows = insightSeries(s.budget, undefined, 12).filter((r) => r.buffer != null || r.age != null).reverse();
    return {
      tab: "Month by month",
      title: "Month by month",
      say: rows.length ? "Where your money reached at the end of each month." : "Nothing to show yet.",
      body: rows.map((r) => h("button", { type: "button", class: "gd-row", onclick: () => ctx.guideTo({ id: "pastmonth", month: r.month }) },
        h("span", {}, h("b", { text: monthLabel(r.month) }),
          h("small", { text: [reachDate(r) ? `Reached ${nice(reachDate(r))}` : "", r.age != null ? `money ${nDays(Math.round(r.age))} old` : ""].filter(Boolean).join(" · ") })),
        h("span", { class: "gd-amt", text: r.buffer == null ? "" : nDays(Math.floor(r.buffer)) }))),
    };
  },
};
