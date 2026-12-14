// Payees screen: the list of payees and each row.
import { h, btn, keepFocus, bindContextMenu, secHead } from "../../ui.js";
import { displayName, originalsForCanonical, buildMergeGroups, payeeCategoryState, payeeDirectory } from "../../payees.js";
import { setPayeeCategory } from "../../mutate.js";
import { openDisplayName, askSure, unmergeCanonical, openMerge, openSuggestions } from "./sheets.js";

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

  const view = h("div", { class: "pay-view" });
  view.append(h("button", { type: "button", class: "link-btn pay-back", text: "‹ Settings", onclick: () => { ctx.ui.settingsTab = "budgets"; ctx.go("settings"); } }));
  view.append(secHead("Payees", {
    info: [
      "Default category: new transactions from this payee get its category, already confirmed.",
      "Suggested: the category is filled in but stays unconfirmed until you approve it. None: no category is filled in.",
      "Tick two or more payees that are really the same one to combine them under one name. Tap a name to rename it or undo a combine.",
      "Resetting combine suggestions, words to strip and every payee's category is in Settings › Budgets, under Remove or reset.",
    ],
    action: ro ? null : h("button", { type: "button", class: "link-btn", text: "Options", onclick: () => { ctx.ui.settingsTab = "budgets"; ctx.go("settings"); } }),
  }));

  const search = h("input", { class: "input", type: "search", placeholder: "Search payees", value: ctx.ui.payeeQuery || "", "aria-label": "Search payees" });
  const typing = ctx.ui.payeeTyping;
  search.addEventListener("input", () => { ctx.ui.payeeQuery = search.value; ctx.ui.payeeTyping = true; ctx.render(); });
  view.append(search);

  if (groups.length) {
    const n = groups.length;
    view.append(h("button", { class: "pay-merge-banner", type: "button", onclick: () => openSuggestions(ctx, groups) },
      h("span", { text: `🔀 ${n} possible duplicate payee${n !== 1 ? "s" : ""}. Tap to review` }),
    ));
  }

  if (!shown.length && !q) {
    view.append(h("div", { class: "pay-empty" }, h("div", { class: "pay-empty-ico", text: "👥" }), h("div", { text: "No payees yet" })));
  } else {
    const table = h("div", { class: "pay-table" });
    table.append(h("div", { class: "pay-head" },
      h("span"), h("span", { text: "Payee" }), h("span", { text: "Default category" }), h("span", { class: "pay-count-h", text: "#" }),
    ));
    const visible = shown;
    if (!visible.length) table.append(h("div", { class: "pay-none", text: `No payees match "${ctx.ui.payeeQuery || ""}"` }));
    for (const name of visible) {
      table.append(payeeRow(ctx, name, counts[name] || 0, selected, ro));
    }
    view.append(table);
  }

  // Two or more picked: the Merge button floats above the tab bar, and the list gets room to scroll past it.
  if (selected.size >= 2 && !ro) {
    view.classList.add("has-float");
    view.append(h("div", { class: "pay-float" },
      btn("Clear", { kind: "ghost", onClick: () => { selected.clear(); ctx.render(); } }),
      btn(`Merge ${selected.size} payees`, { kind: "purple", onClick: () => openMerge(ctx, [...selected]) }),
    ));
  }

  root.append(view);
  if (typing) { ctx.ui.payeeTyping = false; keepFocus(search); }
}

function firstUsableCategory(budget) {
  return (budget.categories || []).find((c) => !c.archived && !c.creditCardId)?.id || "";
}

function setPayeeMode(ctx, name, mode, activeCatId) {
  const fallback = activeCatId || firstUsableCategory(ctx.budget());
  ctx.updateBudget((b) => {
    if (mode === "none") {
      let n = setPayeeCategory(b, name, "", "default");
      return setPayeeCategory(n, name, "", "suggested");
    }
    if (mode === "default") return setPayeeCategory(b, name, fallback, "default");
    return setPayeeCategory(b, name, fallback, "suggested");
  });
}

function payeeRow(ctx, name, count, selected, ro) {
  const budget = ctx.budget();
  const originals = originalsForCanonical(budget, name);
  const isMerged = originals.some((o) => o !== name);
  const { mode, catId } = payeeCategoryState(budget, name);
  const row = h("div", { class: "pay-row" });
  const box = h("input", { type: "checkbox", checked: selected.has(name), disabled: !!ro });
  box.addEventListener("change", (e) => {
    e.stopPropagation();
    if (box.checked) selected.add(name);
    else selected.delete(name);
    ctx.render();
  });
  const nameEl = h("button", { type: "button", class: "pay-name", text: name });
  if (isMerged) nameEl.append(h("span", { class: "pay-merged", text: `(${originals.length})` }));
  nameEl.addEventListener("click", (e) => { e.stopPropagation(); openDisplayName(ctx, name); });
  const modes = h("div", { class: "pay-modes", role: "group", "aria-label": `Default category for ${name}` });
  for (const m of ["none", "default", "suggested"]) {
    const on = mode === m;
    modes.append(h("button", {
      type: "button",
      class: `pay-mode${on ? ` on ${m}` : ""}`,
      disabled: !!ro,
      "aria-pressed": String(on),
      text: { none: "None", default: "Default", suggested: "Suggested" }[m],
      onclick: () => { if (!ro && !on) setPayeeMode(ctx, name, m, catId); },
    }));
  }
  const catCell = h("div", { class: "pay-cat" }, modes);
  if (mode !== "none") {
    const sel = h("select", { class: "input pay-cat-sel", disabled: !!ro });
    sel.append(h("option", { value: "", text: "—" }));
    for (const g of budget.categoryGroups || []) {
      const og = h("optgroup", { label: g.name });
      for (const c of (budget.categories || []).filter((c) => c.groupId === g.id && !c.archived)) {
        og.append(h("option", { value: c.id, text: c.name }));
      }
      sel.append(og);
    }
    sel.value = catId;
    sel.addEventListener("change", () => {
      if (ro) return;
      ctx.updateBudget((b) => setPayeeCategory(b, name, sel.value, mode === "default" ? "default" : "suggested"));
    });
    catCell.append(sel);
  }
  const num = h("button", { type: "button", class: "pay-count", text: String(count), onclick: () => ctx.go("transactions", { payee: name }) });
  row.append(box, nameEl, catCell, num);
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
  }, { readOnly: ro });
  return row;
}
