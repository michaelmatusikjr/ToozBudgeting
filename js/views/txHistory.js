// Change history.
import { h, btn, openSheet, append } from "../ui.js";
import { namer } from "../txInfo.js";
import { listActivity, canManageBudgetAccess } from "../account.js";
import { activityEmoji } from "../activityfmt.js";
import { formatTime } from "../time.js";
import { bankRowsOf } from "../activitybank.js";
import { updateEls } from "../bankpills.js";
import { describeEvent, historyText } from "../activitytext.js";

const HISTORY_LIMIT = 100;

const bankRowFor = (ev, ids) => bankRowsOf(ev)?.bankRows.find((r) => ids.includes(r.id));

function bankWhat(row, first, linked) {
  // Syncs logged before rows were kept have no detail: say the likeliest result rather than just "Bank sync".
  if (!row) return linked ? "Bank sync linked it to your entry" : first ? "Bank sync added it" : "Bank sync updated it";
  return row.k === "added" ? "Bank sync added it" : row.k === "removed" ? "Bank sync removed it" : "";
}

function historyItem(budget, ev, ids, first, linked) {
  const bank = ev.source === "bank";
  const row = bank ? bankRowFor(ev, ids) : null;
  const pills = row?.k === "updated" ? updateEls(row, namer(budget)) : [];
  const t = bank ? null : historyText(ev, budget, ids);
  const who = ev.person || "Someone";
  const what = bank ? (pills.length ? "" : bankWhat(row, first, linked)) : t.head ? `${who} ${t.head}` : who;
  return h("li", { class: "txd-ev" },
    h("span", { class: "txd-ev-ico", "aria-hidden": "true", text: activityEmoji(ev.action, ev.source) }),
    h("div", { class: "txd-ev-main" },
      what ? h("div", { class: "txd-ev-what", text: what }) : null,
      ...(t?.lines || []).map((line) => h("div", { class: "txd-ev-change", text: line })),
      ...pills,
      h("div", { class: "txd-ev-when muted", text: `${formatTime(ev.at)}${ev.device && !bank ? " · " + ev.device : ""}` }),
    ),
  );
}

async function loadHistory(ctx, budget, tx, host) {
  host.replaceChildren(h("p", { class: "muted", text: "Loading…" }));
  try {
    const ids = [tx.id, tx.partnerId].filter(Boolean);
    const pages = await Promise.all(ids.map((id) => listActivity(budget.id, { target: id, limit: HISTORY_LIMIT })));
    const byId = new Map();
    for (const p of pages) for (const ev of p.events || []) byId.set(ev.id, ev);
    const events = [...byId.values()].filter((ev) => ev.source === "bank" || !describeEvent(ev, budget, { focus: ids }).hidden).sort((a, b) => Number(b.at || 0) - Number(a.at || 0) || Number(b.id) - Number(a.id));
    if (!events.length) {
      host.replaceChildren(h("p", { class: "muted", text: "No changes recorded for it. The log starts when budgets moved to the shared server, and only changes from signed-in devices are recorded." }));
      return;
    }
    host.replaceChildren(h("ol", { class: "txd-history" }, ...events.map((ev, i) => historyItem(budget, ev, ids.map(String), i === events.length - 1, !!(tx.merged || (tx.bankId && !String(tx.id || "").startsWith("plaid-")))))));
    if (pages.some((p) => p.more)) host.append(h("p", { class: "muted", text: `Showing the latest ${HISTORY_LIMIT} changes; older ones are in Settings › Budgets › Activity.` }));
  } catch (e) {
    host.replaceChildren(h("p", { class: "muted", text: `Couldn’t load the history: ${String(e?.message || e).replace(/\s*\([A-Z_0-9]+\)$/, "")}` }));
  }
}

const canSeeHistory = (ctx, budgetId) => !!ctx.account?.token && canManageBudgetAccess(ctx.account, budgetId);

function openTxHistory(ctx, tx) {
  const budget = ctx.budget();
  const sheet = openSheet({
    title: "Change history",
    body: (host) => {
      const list = h("div");
      append(host, list, h("div", { class: "txd-btns" }, btn("Close", { kind: "ghost", onClick: () => sheet.close() })));
      loadHistory(ctx, budget, tx, list);
    },
  });
}

/** null for a starting balance, or someone who can't read the budget's activity. */
export function historyButton(ctx, tx, opts = {}) {
  if (tx?.subtype === "starting_balance" || !canSeeHistory(ctx, ctx.budget().id)) return null;
  return btn("Change history", { kind: "ghost", ...opts, onClick: () => openTxHistory(ctx, tx) });
}
