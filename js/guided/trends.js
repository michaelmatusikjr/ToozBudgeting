// Guide money trends, told as dates.
import { h } from "../ui.js";
import { insightSeries, reachDate, bufferSteps, enoughHistory, NEEDS_HISTORY, largeSpends, leftOutSpends, LARGE } from "../insights.js";
import { largeList, largeSummary, outList, alwaysList } from "../views/bufferlarge.js";
import { fmt, monthLabel, todayKey } from "../util.js";
import { sub, say } from "./parts.js";

const STEP = { 1: "day", 7: "week", 30: "month" };
const whole = (n) => fmt(n).replace(/\.00$/, "");
export const nice = (key) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", ...(key.slice(0, 4) === todayKey().slice(0, 4) ? {} : { year: "numeric" }) });
export const nDays = (n) => `${n} ${n === 1 ? "day" : "days"}`;

/** Today to the date the money reaches, on a track that runs a little past it. */
function track(days, to) {
  const share = Math.max(3, Math.min(100, (days / (days * 1.25 || 1)) * 100));
  return h("div", { class: "gd-reach", role: "img", "aria-label": `From today to ${nice(to)}` },
    h("div", { class: "gd-reach-ends" }, h("span", { text: "Today" }), h("span", { text: nice(to), style: `left:${share}%` })),
    h("div", { class: "gd-reach-bar" }, h("i", { style: `width:${share}%` })));
}

// Ids answered on each open Large purchases card; a new visit starts empty.
const answeredIn = new WeakMap();

export const TRENDS = {
  trends(ctx, s) {
    const series = insightSeries(s.budget, undefined, 2);
    const [before, now] = series;
    const to = reachDate(now);
    const then = reachDate(before);
    const came = now.age == null ? null : reachDate({ date: now.date, buffer: -now.age });
    const asks = largeSpends(s.budget).length;
    const large = { label: "Large purchases", small: largeSummary(s.budget), warn: asks > 0 && !s.ro, to: { id: "trendlarge" } };
    if (!enoughHistory(s.budget)) return { tab: "Trends", kicker: "Trends", title: "Not yet", body: [say(NEEDS_HISTORY)], picks: [large] };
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
      picks: [to && large, to && { label: "Get more buffer", small: `${whole(bufferSteps(now)[1].need)} more adds a week`, to: { id: "trendmove" } }],
      links: [{ label: "Month by month", to: { id: "trendmonths" } }],
    };
  },

  trendlarge(ctx, s, step) {
    if (!answeredIn.has(step)) answeredIn.set(step, new Set());
    const out = leftOutSpends(s.budget).length;
    return {
      tab: "Large purchases",
      title: "Large purchases",
      say: `Over ${whole(LARGE)} in the last 90 days, not answered yet. Leave out the one-time ones you wouldn't make with no income.`,
      body: largeList(ctx, () => ctx.render(), answeredIn.get(step)),
      links: [
        { label: `Left out of buffer (${out})`, to: { id: "trendout" } },
        { label: "Categories always counted", to: { id: "trendalways" } },
      ],
    };
  },

  trendout: (ctx) => ({
    tab: "Left out",
    title: "Left out of buffer",
    say: "These don't count toward your daily spending.",
    body: outList(ctx, () => ctx.render()),
  }),

  trendalways: (ctx) => ({
    tab: "Always counted",
    title: "Always counted",
    say: "Purchases in a ticked category always count and are never listed to check.",
    body: alwaysList(ctx, () => ctx.render()),
  }),

  trendmove(ctx, s) {
    const [now] = insightSeries(s.budget, undefined, 1);
    if (!reachDate(now)) return null;
    return {
      tab: "More buffer",
      title: "Get more buffer",
      say: "The extra money it takes, at what you spend now.",
      body: bufferSteps(now).map((x) => h("div", { class: "gd-step" },
        h("div", {}, h("span", { text: `One more ${STEP[x.more]}` }), h("b", { text: `${whole(x.need)} more` })),
        h("p", { text: `Spend ${whole(x.less)} less ${x.months === 1 ? "over the next month" : `a month for the next ${x.months} months`} and you'll get there.` }))),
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
