// View details.
import { h, btn, openSheet, append } from "../ui.js";
import { TYPE_LABEL, payeeNames, detailRows, mergeSides, namer } from "../txInfo.js";
import { listMembers } from "../account.js";
import { myUserId } from "../spender.js";
import { openDisplayName } from "./payees/sheets.js";
import { art } from "../art.js";
import { bufferControl } from "./bufferlarge.js";
import { historyButton } from "./txHistory.js";

let people = null;

const rowsList = (rows) => {
  const dl = h("dl", { class: "txd-list" });
  for (const [k, v] of rows) dl.append(h("dt", { text: k }), h("dd", { text: v }));
  return dl;
};

// The typist's name fills in once the household list loads.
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
      const acts = [onEdit ? btn(ctx.readOnly() ? "View" : "Edit", { onClick: () => { handOn(); onEdit(); } }) : null, historyButton(ctx, tx)].filter(Boolean);
      append(host, h("div", { class: "txd-btns" }, acts.length ? h("div", { class: "txd-acts" }, ...acts) : null,
        btn("Close", { kind: "ghost", onClick: () => sheet.close() })));
    },
  });
  return sheet;
}
