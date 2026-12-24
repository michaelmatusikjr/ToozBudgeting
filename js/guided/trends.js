// Guide money trends, told as dates.
import { h } from "../ui.js";
import { insightSeries, reachDate, extraDays } from "../insights.js";
import { fmt, monthLabel, todayKey } from "../util.js";
import { sub, say } from "./parts.js";

const CUTS = [100, 250, 500];
export const nice = (key) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", ...(key.slice(0, 4) === todayKey().slice(0, 4) ? {} : { year: "numeric" }) });
export const nDays = (n) => `${n} ${n === 1 ? "day" : "days"}`;

/** Today to the date the money reaches, on a track that runs a little past it. */
function track(days, to) {
  const share = Math.max(3, Math.min(100, (days / (days * 1.25 || 1)) * 100));
  return h("div", { class: "gd-reach", role: "img", "aria-label": `From today to ${nice(to)}` },
    h("div", { class: "gd-reach-ends" }, h("span", { text: "Today" }), h("span", { text: nice(to), style: `left:${share}%` })),
    h("div", { class: "gd-reach-bar" }, h("i", { style: `width:${share}%` })));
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
