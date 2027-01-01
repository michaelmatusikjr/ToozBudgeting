// Guide money trends.
import { h } from "../ui.js";
import { insightSeries, bufferAt, bufferSeries, reachDate, bufferSteps, bufferProgress, paceDate, enoughHistory, NEEDS_HISTORY, largeSpends, leftOutSpends, LARGE } from "../insights.js";
import { largeList, largeSummary, outList, alwaysList } from "../views/bufferlarge.js";
import { fmt, monthLabel, todayKey, addDays } from "../util.js";
import { say } from "./parts.js";
import { lineChart } from "../views/insights.js";

const STEP = { 1: "day", 7: "week", 30: "month" };
const whole = (n) => fmt(n).replace(/\.00$/, "");
export const nice = (key) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", ...(key.slice(0, 4) === todayKey().slice(0, 4) ? {} : { year: "numeric" }) });
export const nDays = (n) => `${n} ${n === 1 ? "day" : "days"}`;

const way = (name, how, value, per) => h("div", { class: "gd-way" }, h("span", {}, name, h("small", { text: how })), h("b", {}, value, per ? h("small", { text: ` ${per}` }) : null));
// No year inside the next twelve months.
export const soon = (key) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(key < addDays(todayKey(), 365) ? {} : { year: "numeric" }) });

const short = (key, by) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", by === "month" ? { month: "short", year: "numeric" } : { month: "short", day: "numeric" });

// The chart's range on each open Trends card; a new visit starts on 30 days.
const shown = new WeakMap();

function history(ctx, s, step) {
  const by = shown.get(step) || "day";
  const points = bufferSeries(s.budget, by).map((p) => ({ label: short(p.date, by), value: p.buffer }));
  const seg = (name, options) => h("div", { class: "ins-seg", role: "group", "aria-label": name }, ...options.map(([label, value, on]) =>
    h("button", { type: "button", class: on ? "on" : "", "aria-pressed": String(on), text: label, onclick: () => { shown.set(step, value); ctx.render(); } })));
  return h("div", { class: "gd-chart" },
    h("div", { class: "gd-segs" },
      seg("Range", [["30 days", "day", by === "day"], ["1 year", by === "day" ? "week" : by, by !== "day"]]),
      by === "day" ? null : seg("Each point", [["Weeks", "week", by === "week"], ["Months", "month", by === "month"]])),
    lineChart(points, "days of buffer", { dots: by === "week" ? 1.6 : 2.4, of: `${by}s` }));
}

// Ids answered on each open Large purchases card; a new visit starts empty.
const answeredIn = new WeakMap();

export const TRENDS = {
  trends(ctx, s, step) {
    const now = bufferAt(s.budget);
    const goal = bufferProgress(now);
    const to = reachDate(now);
    const [{ age }] = insightSeries(s.budget, undefined, 1);
    const pace = goal && paceDate(s.budget, goal.need);
    const asks = largeSpends(s.budget).length;
    const large = { label: "Large purchases", small: largeSummary(s.budget), warn: asks > 0 && !s.ro, to: { id: "trendlarge" } };
    if (!enoughHistory(s.budget)) return { tab: "Trends", kicker: "Trends", title: "Not yet", body: [say(NEEDS_HISTORY)], picks: [large] };
    return {
      tab: "Trends",
      kicker: "Days of buffer",
      title: goal ? nDays(goal.days) : "No number yet",
      body: [
        history(ctx, s, step),
        goal ? h("div", { class: "gd-ways" },
          way("Cash lasts until", "with no new income, at usual spending", soon(to)),
          age == null ? null : way("Money you spend arrived", "average for your last 10 purchases", `${nDays(Math.round(age))} ago`),
          h("p", { class: "gd-kicker", text: `To reach ${goal.goal} days` }),
          way("Add cash", "one time", whole(goal.need)),
          goal.less ? way("Or spend less", "with the cash you have now", whole(goal.less), "a month") : null,
          pace ? way("Or keep your pace", "cash growth of the last 90 days", soon(pace)) : null)
          : say("It shows once there is some spending to go by."),
      ],
      picks: [goal && large, goal && { label: "Get more buffer", small: `Next goal ${nDays(goal.goal)}`, to: { id: "trendmove" } }],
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
    const now = bufferAt(s.budget);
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
      say: rows.length ? "Your buffer on the 1st of each month." : "Nothing to show yet.",
      body: rows.map((r) => h("button", { type: "button", class: "gd-row", onclick: () => ctx.guideTo({ id: "pastmonth", month: r.month }) },
        h("span", {}, h("b", { text: monthLabel(r.month) }),
          h("small", { text: [reachDate(r) ? `Reached ${nice(reachDate(r))}` : "", r.age != null ? `money ${nDays(Math.round(r.age))} old` : ""].filter(Boolean).join(" · ") })),
        h("span", { class: "gd-amt", text: r.buffer == null ? "" : nDays(Math.floor(r.buffer)) }))),
    };
  },
};
