// Guide whole year: what came in, what was spent and each category. No charts, as in Trends.
import { h } from "../ui.js";
import { monthSpan, yearView, yearsOf } from "../year.js";
import { yearFigures, whole } from "../views/yearcard.js";
import { amt } from "./parts.js";

export const YEAR = {
  year(ctx, s, p) {
    const years = yearsOf(s.budget);
    const v = yearView(s.budget, p.y);
    const to = (y) => ({ label: y, run: () => { p.y = y; ctx.render(); } });
    const i = years.indexOf(p.y);
    return {
      tab: p.y,
      title: `Your ${p.y}`,
      body: [
        yearFigures(v),
        v.cats.length ? h("h2", { class: "gd-day", text: v.avgMonths.length ? `By category, average of ${monthSpan(v.avgMonths, false)}` : "By category" }) : h("p", { class: "gd-say", text: "Nothing spent this year yet." }),
        ...v.cats.map((c) => {
          const note = [c.archived && "Archived", c.avg != null && `${whole(c.avg)} a month`].filter(Boolean).join(" · ");
          const inside = [h("span", {}, h("b", { text: c.name }), note ? h("small", { text: note }) : null), amt(whole(c.total))];
          return c.id ? h("button", { type: "button", class: "gd-row", onclick: () => ctx.guideTo({ id: "cathist", cat: c.id }) }, ...inside)
            : h("div", { class: "gd-row" }, inside[0], h("span", { class: "gd-amt", text: whole(c.total) }));
        }),
      ],
      links: [years[i - 1] && to(years[i - 1]), years[i + 1] && to(years[i + 1]), { label: "Month by month", run: () => ctx.guideBack() }],
    };
  },
};
