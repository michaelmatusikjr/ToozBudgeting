/**
 * View details (Transactions: full swipe right): everything about one transaction, its original payee name from before
 * payees were merged, and, for people who may read the budget's activity (household Owners, the budget's Owner),
 * who added and changed it.
 */
import { h, btn, openSheet, append } from "../ui.js";
import { TYPE_LABEL, payeeNames, detailRows, mergeSides, namer } from "../txInfo.js";
import { listActivity, canManageBudgetAccess, listMembers } from "../account.js";
import { myUserId } from "../spender.js";
import { activityEmoji } from "../activityfmt.js";
import { formatTime } from "../time.js";
import { bankRowsOf } from "./banksyncdetail.js";
import { updateEls } from "../bankpills.js";
import { describeEvent } from "../activitytext.js";
import { openDisplayName } from "./payees/sheets.js";
import { art } from "../art.js";
import { bufferControl } from "./bufferlarge.js";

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
  return h("li", { class: "txd-ev" },
    h("span", { class: "txd-ev-ico", "aria-hidden": "true", text: activityEmoji(ev.action, ev.source) }),
    h("div", { class: "txd-ev-main" },
      pills.length ? null : h("div", { class: "txd-ev-what", text: bank ? bankWhat(row, first, linked) : `${ev.person || "Someone"} · ${describeEvent(ev, budget, { focus: ids }).text}` }),
      ...pills,
      h("div", { class: "txd-ev-when muted", text: `${formatTime(ev.at)}${ev.device && !bank ? " · " + ev.device : ""}` }),
    ),
  );
}

async function loadHistory(ctx, budget, tx, host) {
  host.replaceChildren(h("p", { class: "muted", text: "Loading who added and changed it…" }));
  try {
    const ids = [tx.id, tx.partnerId].filter(Boolean);
    const pages = await Promise.all(ids.map((id) => listActivity(budget.id, { target: id, limit: HISTORY_LIMIT })));
    const byId = new Map();
    for (const p of pages) for (const ev of p.events || []) byId.set(ev.id, ev);
    const events = [...byId.values()].filter((ev) => ev.source === "bank" || !describeEvent(ev, budget, { focus: ids }).hidden).sort((a, b) => Number(a.at || 0) - Number(b.at || 0) || Number(a.id) - Number(b.id));
    if (!events.length) {
      host.replaceChildren(h("p", { class: "muted", text: "No changes recorded for it. The log starts when budgets moved to the shared server, and only changes from signed-in devices are recorded." }));
      return;
    }
    host.replaceChildren(h("ol", { class: "txd-history" }, ...events.map((ev, i) => historyItem(budget, ev, ids.map(String), i === 0, !!(tx.merged || (tx.bankId && !String(tx.id || "").startsWith("plaid-")))))));
    if (pages.some((p) => p.more)) host.append(h("p", { class: "muted", text: `Showing the latest ${HISTORY_LIMIT} changes; older ones are in Settings › Budgets › Activity.` }));
  } catch (e) {
    host.replaceChildren(h("p", { class: "muted", text: `Couldn’t load the history: ${String(e?.message || e).replace(/\s*\([A-Z_0-9]+\)$/, "")}` }));
  }
}

const HISTORY_LIMIT = 100;
let people = null;

const rowsList = (rows) => {
  const dl = h("dl", { class: "txd-list" });
  for (const [k, v] of rows) dl.append(h("dt", { text: k }), h("dd", { text: v }));
  return dl;
};

/** Merged from: the entry as typed in and the bank's version. Names the person who typed it once the household list loads. */
function mergedSection(ctx, budget, tx) {
  const me = myUserId(ctx.account);
  const nameOf = (id) => (id === me ? "You" : people?.get(id) || "");
  const sides = mergeSides(budget, tx, nameOf);
  if (!sides) return null;
  const host = h("div");
  const paint = () => {
    const s = mergeSides(budget, tx, nameOf);
    host.replaceChildren(
      ...(s.entry ? [h("h4", { class: "txd-sub", text: "Your entry" }), rowsList(s.entry)] : [h("p", { class: "muted", text: "It merged before the app kept your entry’s original amount and date." })]),
      h("h4", { class: "txd-sub", text: "The bank’s version" }), rowsList(s.bank),
    );
  };
  paint();
  const by = tx.merged?.entry?.by;
  if (by && by !== me && !people?.has(by) && ctx.account?.token) {
    listMembers().then((r) => { people = new Map((r.members || []).map((m) => [m.userId, m.name || m.email || ""])); paint(); }).catch(() => {});
  }
  return h("section", { class: "txd-sec" }, h("h3", { class: "txd-h", text: "Merged from" }), host);
}

/** onEdit shows an Edit button. onClose: closed, not handed on to another sheet. */
export function openTxDetails(ctx, tx, { onEdit, onClose } = {}) {
  let handedOn = false;
  const handOn = () => { handedOn = true; sheet.close(); };
  const budget = ctx.budget();
  const names = payeeNames(budget, tx);
  const sb = tx.subtype === "starting_balance";
  const title = sb ? "Starting balance" : names.shown || TYPE_LABEL[tx.type] || "Transaction";
  const canHistory = !!ctx.account?.token && canManageBudgetAccess(ctx.account, budget.id);
  const sheet = openSheet({
    title,
    onClose: () => { if (!handedOn) onClose?.(); },
    body: (host) => {
      if (!sb && names.shown && !ctx.readOnly()) {
        // Renaming here is the same sheet as in Payees, so the merge name changes everywhere; the details reopen on the saved transaction.
        const reopen = () => { const fresh = (ctx.budget()?.transactions || []).find((t) => t.id === tx.id); if (fresh) openTxDetails(ctx, fresh, { onEdit, onClose }); };
        append(host, h("button", { class: "txd-payee", type: "button", "aria-label": "Edit payee name", onclick: () => { handOn(); openDisplayName(ctx, names.shown, reopen); } },
          h("span", { text: names.shown }), art("edit")));
      }
      const rows = detailRows(budget, tx);
      const dl = h("dl", { class: "txd-list" });
      for (const [k, v] of rows) dl.append(h("dt", { text: k }), h("dd", { text: v }));
      append(host, h("section", { class: "txd-sec" }, dl), bufferControl(ctx, tx.id));
      if (!sb && (names.original || names.bank)) {
        const pl = h("dl", { class: "txd-list" });
        pl.append(h("dt", { text: "Shown as" }), h("dd", { text: names.shown }));
        if (names.original) pl.append(h("dt", { text: "Original payee" }), h("dd", { text: names.original }));
        if (names.bank) pl.append(h("dt", { text: "Bank’s name" }), h("dd", { text: names.bank }));
        const sec = h("section", { class: "txd-sec" }, h("h3", { class: "txd-h", text: "Payee" }), pl);
        append(host, sec);
      }
      if (!sb) append(host, mergedSection(ctx, budget, tx));
      if (canHistory) {
        const hist = h("div");
        append(host, h("section", { class: "txd-sec" }, h("h3", { class: "txd-h", text: "Who added and changed it" }), hist));
        loadHistory(ctx, budget, tx, hist);
      }
      const btns = [btn("Close", { kind: "ghost", onClick: () => sheet.close() })];
      if (onEdit) btns.unshift(btn(ctx.readOnly() ? "View" : "Edit", { onClick: () => { handOn(); onEdit(); } }));
      append(host, h("div", { class: "txd-btns" }, ...btns));
    },
  });
  return sheet;
}
