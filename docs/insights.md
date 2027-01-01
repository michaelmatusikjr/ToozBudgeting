# Insights tab (1.47.0, Dec 16)

Mick asked for a tab with budget insights; he picked "Trend charts" of three options. Fifth tab (`#insights`, shortcut g then i).

- `js/insights.js` (pure, tests in `tests/insights.test.mjs`): `spendAges` runs first-in, first-out over cash-account deposits and spends (transfers ignored) and gives each spend's average money age in days. `insightSeries` gives one point per month-end (newest is today): **days of buffer** = cash-account balance divided by the average daily expense of the last 90 days (credit card debt is not subtracted); **age of money** = mean age of the last 10 spends up to that date.
- `js/views/insights.js` draws a plain SVG line chart per figure (6 or 12 months, `ctx.ui.insRange`), `css/insights.css` styles it. No chart library.
- Not built yet: a plain-language summary line, more insights.
- Desktop content column is 960 px wide (`css/polish.css`).
- Jan 1, 2027 (2.83.0, Mick): buffer is measured as of 1 a.m. of the period's first day (`bufferAt`: only what is dated before it): today, each chart day, the Sunday of a week, the 1st of a month. Age of money is unchanged. The Guide's buffer panel has no "Trends" text (the panel is the button) and shows the reach date; Trends opens on a history chart (`bufferSeries`: 30 days, or a year by weeks or months).
- Dec 24 (2.40.0): expenses over $300 (`LARGE`) in the last 90 days are listed with Count it / Leave out (`js/views/bufferlarge.js`, on Guide Trends and in Insights). The choice is `buffer: "out" | "in"` on the transaction, so it syncs to the household; view-only people see it but can't change it. Only the daily spend changes, never a balance.
- Dec 24 (2.41.0): only unanswered purchases are listed; the choice is shown and changed on the transaction (edit sheet, View details, Guide card). "Left out of buffer" lists every excluded one, any age. A category with `bufferAlways` is always counted and never listed; it wins over an earlier "out", and for a split only the other lines can be left out.
- Dec 28 (2.43.2): the Instrument readout redefines `--ink` but not `--surface`, so unselected Count it / Leave out were light on light; they now share the look's `.btn` colors.
- Dec 28 (2.45.3): Count it / Leave out are separate buttons. A purchase answered on the page stays, with what was pressed and Undo, until the visit ends (`largeList` takes the ids from its caller).
- Dec 28 (2.46.3, Mick): no buffer, age of money or charts until the first expense (starting balances aside) is 90 days old (`enoughHistory`), per month-end point too; a placeholder says so (Guide Start, Trends, Insights). Large purchases stays reachable.
