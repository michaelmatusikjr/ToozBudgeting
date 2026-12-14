// Payees screen: the list of payees and each row.
import { h, btn, keepFocus, bindContextMenu, secHead } from "../../ui.js";
import { displayName, originalsForCanonical, buildMergeGroups, payeeDirectory } from "../../payees.js";
import { openDisplayName, askSure, unmergeCanonical, openMerge, openSuggestions } from "./sheets.js";
import { openPayeeSheet } from "./payeesheet.js";
import { PAYEE_FILTERS, payeeStatus, countByMode } from "./status.js";

export function renderPayees(root, ctx) {
  const budget = ctx.budget();
  const ro = !!ctx.readOnly();
  const q = (ctx.ui.payeeQuery || "").toLowerCase();
  const names = payeeDirectory(budget).filter((n) => !q || n.toLowerCase().includes(q)).sort((a, b) => a.localeCompare(b));
  const counts = {};
  for (const tx of budget.transactions || []) {
    if (tx.subtype === "starting_balance") continue;
    const n = displayName(budget, tx.originalPayee || tx.payee);
    if (!n) continue;
    counts[n] = (counts[n] || 0) + 1;
  }
  const shown = names.filter((n) => counts[n]);
  const groups = buildMergeGroups(shown, budget.rejectedMerges || [], budget.mergeExcludeWords || ["TST*"]);
  if (!ctx.ui.selectedPayees) ctx.ui.selectedPayees = new Set();
  const selected = ctx.ui.selectedPayees;
  const selecting = !ro && !!ctx.ui.payeeSelecting;
  const status = new Map(shown.map((n) => [n, payeeStatus(budget, n)]));
  const tally = countByMode(status.values());
  const filter = PAYEE_FILTERS.some(([k]) => k === ctx.ui.payeeFilter) ? ctx.ui.payeeFilter : "all";
  const visible = filter === "all" ? shown : shown.filter((n) => status.get(n).mode === filter);

  const view = h("div", { class: "pay-view" });
  view.append(h("button", { type: "button", class: "link-btn pay-back", text: "‹ Settings", onclick: () => { ctx.ui.settingsTab = "budgets"; ctx.go("settings"); } }));
  const stopSelecting = () => { ctx.ui.payeeSelecting = false; selected.clear(); ctx.render(); };
  view.append(secHead("Payees", {
    info: [
      "Tap a payee to choose what new transactions from it get: Default fills in its category already confirmed, Suggested fills it in for you to confirm, None leaves it blank.",
      "To combine payees that are really the same one, tap Select, tick two or more, then tap Merge. To rename one or undo a combine, tap it, then Rename.",
      "Resetting combine suggestions, words to strip and every payee's category is in Settings › Budgets, under Remove or reset.",
    ],
    action: ro ? null : h("button", { type: "button", class: "link-btn", text: selecting ? "Cancel" : "Select", onclick: () => {
      if (selecting) { stopSelecting(); return; }
      ctx.ui.payeeSelecting = true;
      ctx.render();
    } }),
  }));

  const search = h("input", { class: "input", type: "search", placeholder: "Search payees", value: ctx.ui.payeeQuery || "", "aria-label": "Search payees" });
  const typing = ctx.ui.payeeTyping;
  search.addEventListener("input", () => { ctx.ui.payeeQuery = search.value; ctx.ui.payeeTyping = true; ctx.render(); });
  view.append(search);

  if (groups.length && !selecting) {
    const n = groups.length;
    view.append(h("button", { class: "pay-merge-banner", type: "button", onclick: () => openSuggestions(ctx, groups) },
      h("span", { text: `🔀 ${n} possible duplicate payee${n !== 1 ? "s" : ""}. Tap to review` }),
    ));
  }

  if (!shown.length && !q) {
    view.append(h("div", { class: "pay-empty" }, h("div", { class: "pay-empty-ico", text: "👥" }), h("div", { text: "No payees yet" })));
  } else {
    const chips = h("div", { class: "pay-filters", role: "group", "aria-label": "Show payees" });
    for (const [key, label] of PAYEE_FILTERS) {
      const on = key === filter;
      chips.append(h("button", {
        type: "button",
        class: `pay-filter${on ? " on" : ""}`,
        "aria-pressed": String(on),
        text: `${label} ${tally[key]}`,
        onclick: () => { ctx.ui.payeeFilter = key; ctx.render(); },
      }));
    }
    view.append(chips);
    const list = h("div", { class: "pay-list" });
    if (!visible.length) list.append(h("div", { class: "pay-none", text: q ? `No payees match "${ctx.ui.payeeQuery || ""}"` : "No payees here" }));
    for (const name of visible) list.append(payeeRow(ctx, name, counts[name] || 0, status.get(name), selecting, selected, ro));
    view.append(list);
  }

  // While selecting, the Merge button floats above the tab bar, and the list gets room to scroll past it.
  if (selecting) {
    view.classList.add("has-float");
    const n = selected.size;
    view.append(h("div", { class: "pay-float" },
      btn("Cancel", { kind: "ghost", onClick: stopSelecting }),
      btn(n >= 2 ? `Merge ${n} payees` : "Tick 2 or more to merge", { kind: "purple", disabled: n < 2, onClick: () => openMerge(ctx, [...selected]) }),
    ));
  }

  root.append(view);
  if (typing) { ctx.ui.payeeTyping = false; keepFocus(search); }
}

function payeeRow(ctx, name, count, st, selecting, selected, ro) {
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
      ctx.render();
    });
    return h("label", { class: "pay-row selecting" }, box, meta, num);
  }

  const row = h("button", { type: "button", class: "pay-row", onclick: () => openPayeeSheet(ctx, name) },
    meta, num, h("span", { class: "pay-chev", "aria-hidden": "true", text: "›" }));
  bindContextMenu(row, () => {
    const originalsNow = originalsForCanonical(ctx.budget(), name);
    const merged = originalsNow.some((o) => o !== name);
    return [
      { label: "✏️ Set display name", edit: true, onClick: () => openDisplayName(ctx, name) },
      {
        label: merged ? `↩ Unmerge All (${originalsNow.length})` : "↩ Unmerge",
        disabled: !merged,
        edit: true,
        onClick: () => askSure(`Unmerge all original payee names from "${name}"? Each original name will revert to displaying itself.`, () => {
          ctx.updateBudget((b) => unmergeCanonical(b, originalsNow));
        }),
      },
    ];
  }, { readOnly: ro, moreIn: nameEl });
  return row;
}
