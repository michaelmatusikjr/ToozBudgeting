// Payees screen: the list of payees and each row.
import { h, btn, openSheet, bindLongPress } from "../../ui.js";
import { displayName, originalsForCanonical, buildMergeGroups, payeeDirectory } from "../../payees.js";
import { openMerge, openSuggestions } from "./sheets.js";
import { openPayeeSheet } from "./payeesheet.js";
import { loadPlaces, placeCounts } from "../../places.js";
import { PAYEE_FILTERS, payeeStatus, countByMode } from "./status.js";

export function openPayeesSheet(ctx) {
  const ui = ctx.ui;
  ui.selectedPayees = new Set();
  const selected = ui.selectedPayees;
  let selecting = false;
  let sheet;
  const stopSelecting = () => { selecting = false; selected.clear(); paint(); };
  const startSelecting = (name) => { selecting = true; selected.add(name); paint(); };

  const search = h("input", { class: "input", type: "search", placeholder: "Search payees", value: ui.payeeQuery || "", "aria-label": "Search payees" });
  const dyn = h("div", { class: "pay-dyn" });
  search.addEventListener("input", () => { ui.payeeQuery = search.value; paint(); });

  function paint() {
    const budget = ctx.budget();
    const ro = !!ctx.readOnly();
    const q = (ui.payeeQuery || "").toLowerCase();
    const names = payeeDirectory(budget).filter((n) => !q || n.toLowerCase().includes(q)).sort((a, b) => a.localeCompare(b));
    const counts = {};
    for (const tx of budget.transactions || []) {
      if (tx.subtype === "starting_balance") continue;
      const n = displayName(budget, tx.originalPayee || tx.payee);
      if (!n) continue;
      counts[n] = (counts[n] || 0) + 1;
    }
    const added = new Set((budget.payees || []).filter((p) => p.added).map((p) => displayName(budget, p.name)));
    const spots = placeCounts(budget, loadPlaces(budget.id));
    const shown = names.filter((n) => counts[n] || added.has(n));
    for (const n of [...selected]) if (!shown.includes(n)) selected.delete(n);
    const groups = buildMergeGroups(shown, budget.rejectedMerges || [], budget.mergeExcludeWords || ["TST*"]);
    const status = new Map(shown.map((n) => [n, payeeStatus(budget, n)]));
    const tally = { ...countByMode(status.values()), location: shown.filter((n) => spots.has(n)).length };
    const filters = [...PAYEE_FILTERS, ["location", "Has location"]];
    const filter = filters.some(([k]) => k === ui.payeeFilter) ? ui.payeeFilter : "all";
    const visible = filter === "all" ? shown : shown.filter((n) => (filter === "location" ? spots.has(n) : status.get(n).mode === filter));
    const parts = [];

    if (groups.length && !selecting) {
      const n = groups.length;
      parts.push(h("button", { class: "pay-merge-banner", type: "button", onclick: () => openSuggestions(ctx, groups, paint) },
        h("span", { text: `🔀 ${n} possible duplicate payee${n !== 1 ? "s" : ""}. Tap to review` }),
      ));
    }
    if (!shown.length && !q) {
      parts.push(h("div", { class: "pay-empty" }, h("div", { class: "pay-empty-ico", text: "👥" }), h("div", { text: "No payees yet" })));
    } else {
      const chips = h("div", { class: "pay-filters", role: "group", "aria-label": "Show payees" });
      for (const [key, label] of filters) {
        const on = key === filter;
        chips.append(h("button", {
          type: "button", class: `pay-filter${on ? " on" : ""}`, "aria-pressed": String(on), text: `${label} ${tally[key]}`,
          onclick: () => { ui.payeeFilter = key; paint(); },
        }));
      }
      parts.push(chips);
      const list = h("div", { class: "pay-list" });
      if (!visible.length) list.append(h("div", { class: "pay-none", text: q ? `No payees match "${ui.payeeQuery || ""}"` : "No payees here" }));
      for (const name of visible) list.append(payeeRow(ctx, name, counts[name] || 0, status.get(name), { selecting, selected, ro, paint, startSelecting }));
      parts.push(list);
    }
    if (selecting) {
      const n = selected.size;
      parts.push(h("div", { class: "pay-float" },
        btn("Cancel", { kind: "ghost", onClick: stopSelecting }),
        btn(n >= 2 ? `Merge ${n} payees` : "Tick 2 or more to merge", { kind: "purple", disabled: n < 2, onClick: () => openMerge(ctx, [...selected], () => { selecting = false; selected.clear(); paint(); }) }),
      ));
    }
    dyn.replaceChildren(...parts);
  }

  sheet = openSheet({
    title: "Payees and their suggested categories",
    onClose: () => { ui.selectedPayees = new Set(); },
    body: (host) => {
      host.append(h("p", { class: "lede", text: "Tap a payee to choose what its new transactions get. Press and hold one to pick payees to combine." }), search, dyn);
      paint();
    },
  });
  return sheet;
}

function payeeRow(ctx, name, count, st, { selecting, selected, ro, paint, startSelecting }) {
  const originals = originalsForCanonical(ctx.budget(), name);
  const nameEl = h("span", { class: "pay-name" }, h("span", { class: "pay-name-t", text: name }));
  if (originals.some((o) => o !== name)) nameEl.append(h("span", { class: "pay-merged", text: `(${originals.length})` }));
  const meta = h("span", { class: "pay-meta" }, nameEl, h("span", { class: `pay-status ${st.mode}`, text: st.text }));
  const num = h("span", { class: "pay-count", text: String(count), "aria-label": `${count} transaction${count !== 1 ? "s" : ""}` });

  if (selecting) {
    const box = h("input", { type: "checkbox", checked: selected.has(name) });
    box.addEventListener("change", () => {
      if (box.checked) selected.add(name);
      else selected.delete(name);
      paint();
    });
    return h("label", { class: "pay-row selecting" }, box, meta, num);
  }

  const row = h("button", { type: "button", class: "pay-row", onclick: () => openPayeeSheet(ctx, name, paint) },
    meta, num, h("span", { class: "pay-chev", "aria-hidden": "true", text: "›" }));
  if (!ro) bindLongPress(row, () => startSelecting(name));
  return row;
}
