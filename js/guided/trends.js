// Guide money trends, told as dates.
import { h } from "../ui.js";
import { insightSeries, reachDate, bufferSteps, bufferProgress, paceDate, enoughHistory, NEEDS_HISTORY, largeSpends, leftOutSpends, LARGE } from "../insights.js";
import { largeList, largeSummary, outList, alwaysList } from "../views/bufferlarge.js";
import { fmt, monthLabel, todayKey, addDays } from "../util.js";
import { say } from "./parts.js";

const STEP = { 1: "day", 7: "week", 30: "month" };
const whole = (n) => fmt(n).replace(/\.00$/, "");
export const nice = (key) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", ...(key.slice(0, 4) === todayKey().slice(0, 4) ? {} : { year: "numeric" }) });
export const nDays = (n) => `${n} ${n === 1 ? "day" : "days"}`;

const way = (name, how, value, per) => h("div", { class: "gd-way" }, h("span", {}, name, h("small", { text: how })), h("b", {}, value, per ? h("small", { text: ` ${per}` }) : null));
// No year inside the next twelve months.
const soon = (key) => new Date(`${key}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(key < addDays(todayKey(), 365) ? {} : { year: "numeric" }) });

// Ids answered on each open Large purchases card; a new visit starts empty.
const answeredIn = new WeakMap();

export const TRENDS = {
  trends(ctx, s) {
    const [now] = insightSeries(s.budget, undefined, 1);
    const to = reachDate(now);
    const goal = bufferProgress(now);
    const pace = goal && paceDate(s.budget, goal.need);
    const asks = largeSpends(s.budget).length;
    const large = { label: "Large purchases", small: largeSummary(s.budget), warn: asks > 0 && !s.ro, to: { id: "trendlarge" } };
    if (!enoughHistory(s.budget)) return { tab: "Trends", kicker: "Trends", title: "Not yet", body: [say(NEEDS_HISTORY)], picks: [large] };
    return {
      tab: "Trends",
      kicker: "Your money reaches",
      title: to ? nice(to) : "No date yet",
      body: to ? [
        say(`That's ${nDays(goal.days)}.${now.age == null ? "" : ` The money you spend today came in ${nDays(Math.round(now.age))} ago.`}`),
        h("div", { class: "gd-ways" },
          h("p", { class: "gd-kicker", text: `To reach ${goal.goal} days` }),
          way("Save more", `at the ${whole(Math.round((now.perDay * 365) / 12))} a month you spend now`, whole(goal.need)),
          goal.less ? way("Or spend less", "with what you have now", whole(goal.less), "a month") : null,
          pace ? way("At your pace", "of the last 90 days", soon(pace)) : null),
      ] : [say("It shows once there is some spending to go by.")],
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
