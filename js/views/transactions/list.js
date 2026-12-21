// Transactions screen: the list, its rows, swipes and delete confirm.
import { withUndo } from "../budget/move.js";
import { h, btn, confirmDialog, keepFocus, iconBtn, bindLongPress, clear, hoverUi } from "../../ui.js";
import { fmt, RTA, uid } from "../../util.js";
import { deviceSet } from "../../store.js";
import { displayName } from "../../payees.js";
import { deleteTransactions, isLocked, setTransactionsCleared } from "../../mutate.js";
import { opDeleteTx } from "../../op.js";
import { needsApproval } from "../../notify.js";
import { makeSwipeable } from "../../swipe.js";
import { rowActions, rowActionOrder } from "../../rowacts.js";
import { openTxDetails } from "../txDetails.js";
import { dayHeaders, pairTransfers } from "./dayheads.js";
import { blankTxFilters, filterSummary, filterTxRows, filtersAreActive, needsAttention, netOfRows, searchSuggestions } from "./filters.js";
import { openTx } from "./edit.js";
import { openImport } from "./import.js";
import { openTxFilters } from "./filtersheet.js";
import { openDupes, openFixTransactions } from "./fix.js";
import { selectionBar } from "./selbar.js";
import { waitingSection } from "./waitmatch.js";
import { art } from "../../art.js";

export function renderTransactions(root, ctx) {
  const budget = ctx.budget();
  if (!ctx.ui.txFilter) ctx.ui.txFilter = blankTxFilters();
  if (!ctx.ui.txChips) ctx.ui.txChips = [];
  ctx.ui.txFilter = { ...blankTxFilters(), ...ctx.ui.txFilter };
  const chips = ctx.ui.txChips;
  const showReconciled = !!ctx.ui.showReconciled;

  const addChip = (chip) => {
    const next = (ctx.ui.txChips || []).filter((c) => !(c.type === chip.type && c.value === chip.value));
    next.push({ id: chip.id || uid(), type: chip.type, label: chip.label, value: chip.value });
    ctx.ui.txChips = next;
    ctx.ui.txQuery = "";
    ctx.ui.txSuggestIdx = -1;
    ctx.ui.txTyping = true;
    ctx.render();
  };
  const removeChip = (id) => { ctx.ui.txChips = (ctx.ui.txChips || []).filter((c) => c.id !== id); ctx.render(); };

  root.append(h("div", { class: "tx-toolbar" },
    btn("+ Add transaction", { kind: "primary small", onClick: () => openTx(ctx, null) }),
    btn("📥 Import", { kind: "ghost small", onClick: () => openImport(ctx) }),
  ));

  const search = h("input", {
    class: "tx-search-input",
    type: "search",
    placeholder: chips.length ? "Add a filter" : "Search",
    value: ctx.ui.txQuery || "",
    "aria-label": "Search transactions",
    autocomplete: "off",
    autocorrect: "off",
    autocapitalize: "off",
    spellcheck: "false",
  });
  const typing = ctx.ui.txTyping;
  let flatItems = [];
  const sugSlot = h("div", { class: "tx-sugs-slot" });
  const clearSlot = h("span", { class: "tx-search-clear-slot" });
  const results = h("div", { class: "tx-results" });
  // Typing repaints only the suggestions and the list. Rebuilding the input itself would make iPhone switch the
  // keyboard back to letters after every key.
  const paintSearchExtras = () => {
    const q = ctx.ui.txQuery || "";
    const suggestions = searchSuggestions(budget, q);
    flatItems = suggestions.flatMap((g) => g.items);
    const activeIdx = Math.min(ctx.ui.txSuggestIdx ?? -1, flatItems.length - 1);
    clear(sugSlot);
    if (ctx.ui.txSearchFocused && suggestions.length) {
      sugSlot.append(h("div", { class: "tx-sugs" }, ...suggestions.map((group) => h("div", { class: "tx-sug-group" },
        h("div", { class: "tx-sug-h", text: `${group.icon} ${group.group}` }),
        ...group.items.map((item) => {
          const idx = flatItems.indexOf(item);
          return h("div", {
            class: "tx-sug-item" + (idx === activeIdx ? " on" : ""),
            onmousedown: (e) => { e.preventDefault(); addChip({ type: item.type, label: item.display || item.label, value: item.value }); },
          }, h("span", { text: item.label }), h("span", { class: "tx-sug-kind", text: group.group }));
        }),
      ))));
    }
    clear(clearSlot);
    if (q) clearSlot.append(h("button", { class: "tx-search-clear", type: "button", text: "×", "aria-label": "Clear search", onmousedown: (e) => e.preventDefault(), onclick: () => { search.value = ""; ctx.ui.txQuery = ""; refresh(); } }));
  };
  const refresh = () => {
    paintSearchExtras();
    clear(results);
    renderTxResults(results, ctx, { budget, removeChip });
  };
  const bumpSearch = () => { ctx.ui.txSearchSeq = (ctx.ui.txSearchSeq || 0) + 1; };
  search.addEventListener("input", () => { bumpSearch(); ctx.ui.txQuery = search.value; ctx.ui.txSearchFocused = true; ctx.ui.txSuggestIdx = -1; refresh(); });
  search.addEventListener("focus", () => { bumpSearch(); if (!ctx.ui.txSearchFocused) { ctx.ui.txSearchFocused = true; paintSearchExtras(); } });
  search.addEventListener("blur", () => {
    const seq = ctx.ui.txSearchSeq;
    setTimeout(() => {
      if (ctx.ui.txSearchSeq !== seq) return;
      if (document.activeElement === search) return;
      if (ctx.ui.txSearchFocused) { ctx.ui.txSearchFocused = false; paintSearchExtras(); }
    }, 180);
  });
  search.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown" && flatItems.length) { e.preventDefault(); ctx.ui.txSuggestIdx = Math.min((ctx.ui.txSuggestIdx ?? -1) + 1, flatItems.length - 1); paintSearchExtras(); }
    else if (e.key === "ArrowUp" && flatItems.length) { e.preventDefault(); ctx.ui.txSuggestIdx = Math.max((ctx.ui.txSuggestIdx ?? -1) - 1, -1); paintSearchExtras(); }
    else if (e.key === "Enter" && (ctx.ui.txSuggestIdx ?? -1) >= 0 && flatItems[ctx.ui.txSuggestIdx]) { e.preventDefault(); addChip(flatItems[ctx.ui.txSuggestIdx]); }
    else if (e.key === "Enter") { e.preventDefault(); search.blur(); }
    else if (e.key === "Escape") { search.blur(); }
    else if (e.key === "Backspace" && !search.value && chips.length) { removeChip(chips[chips.length - 1].id); }
  });

  const searchWrap = h("div", { class: "tx-search" },
    h("div", { class: "tx-search-box" },
      h("span", { class: "tx-search-ico", text: "🔍" }),
      search,
      clearSlot,
    ),
    sugSlot,
  );

  root.append(h("div", { class: "tx-search-row" },
    searchWrap,
    h("div", { class: "tx-search-tools" },
      iconBtn({
        text: "🔒",
        active: showReconciled,
        label: showReconciled ? "Reconciled transactions visible — tap to hide" : "Reconciled transactions hidden — tap to show",
        onClick: () => {
          ctx.ui.showReconciled = !ctx.ui.showReconciled;
          deviceSet("showReconciled", ctx.ui.showReconciled);
          ctx.render();
        },
      }),
      iconBtn({
        text: "⚙️",
        // Lit while the panel is open, or while it is closed with a filter set in it.
        active: filtersAreActive("", [], ctx.ui.txFilter),
        label: "Filters",
        onClick: () => openTxFilters(ctx),
      }),
    ),
  ));
  root.append(results);
  refresh();
  ctx.ui.searchEl = search;
  if (typing) { ctx.ui.txTyping = false; keepFocus(search); }
}

/** Everything under the search row: chips, filters, notices, the selection bar and the list. */
function renderTxResults(root, ctx, { budget, removeChip }) {
  const f = ctx.ui.txFilter;
  const q = ctx.ui.txQuery || "";
  const chips = ctx.ui.txChips || [];
  const showReconciled = !!ctx.ui.showReconciled;
  const rows = filterTxRows(budget, { query: q, chips, filters: f, showReconciled });
  const selected = ctx.ui.selected;
  const attentionAll = (budget.transactions || []).filter(needsAttention);
  const clearAllFilters = () => {
    ctx.ui.txFilter = blankTxFilters();
    ctx.ui.txChips = [];
    ctx.ui.txQuery = "";
    ctx.render();
  };

  const onFilters = filterSummary(budget, f);
  if (chips.length || onFilters.length) {
    const row = h("div", { class: "tx-chips" });
    for (const chip of chips) {
      const kind = chip.type.startsWith("amount") ? "amount" : chip.type;
      row.append(h("span", { class: `tx-chip ${kind}` },
        h("span", { text: chip.label }),
        h("button", { type: "button", text: "×", "aria-label": `Remove ${chip.label}`, onclick: () => removeChip(chip.id) }),
      ));
    }
    const blank = blankTxFilters();
    for (const on of onFilters) {
      row.append(h("span", { class: "tx-chip filter" },
        h("button", { type: "button", class: "tx-chip-open", text: on.label, onclick: () => openTxFilters(ctx) }),
        h("button", { type: "button", text: "×", "aria-label": `Remove ${on.label}`, onclick: () => {
          ctx.ui.txFilter = { ...ctx.ui.txFilter, ...Object.fromEntries(on.keys.map((k) => [k, blank[k]])) };
          ctx.render();
        } }),
      ));
    }
    row.append(h("button", { class: "tx-chip-clear", type: "button", text: "Clear all", onclick: clearAllFilters }));
    root.append(row);
  }

  if (attentionAll.length) {
    const n = attentionAll.length;
    const what = attentionAll.every((tx) => tx.accountId) ? "need a category" : "need attention";
    root.append(h("button", { class: "tx-attn slim", type: "button", onclick: () => openFixTransactions(ctx) },
      h("span", { class: "tx-attn-text", text: `⚠️ ${n} ${n === 1 ? what.replace("need ", "needs ") : what}` }),
      h("span", { class: "tx-attn-go", text: "Review ›" }),
    ));
  }

  if (filtersAreActive(q, chips, f)) {
    const total = netOfRows(budget, rows);
    const net = `${total >= 0 ? "+" : ""}${fmt(total)}`;
    root.append(h("div", { class: "tx-net" },
      h("span", { text: `${rows.length} transaction${rows.length !== 1 ? "s" : ""}` }),
      h("span", { class: "tx-net-amt", text: `Net: ${net}` }),
    ));
  }

  const dups = (budget.pendingDuplicates || []).filter((p) => budget.transactions.some((t) => t.id === p.newTxId) && budget.transactions.some((t) => t.id === p.existingTxId));
  if (dups.length) {
    root.append(h("button", { class: "notice", type: "button", onclick: () => openDupes(ctx) },
      h("strong", { text: `${dups.length} possible duplicate${dups.length === 1 ? "" : "s"}` }),
      h("span", { class: "notice-go", text: "Review" }),
    ));
  }
  // Not cleared yet: typed-in entries the bank hasn't confirmed and pending bank charges, in their own section on top.
  const waiting = rows.filter((tx) => !tx.cleared && tx.subtype !== "starting_balance" && !isLocked(budget, tx));
  const settled = waiting.length ? rows.filter((tx) => !waiting.includes(tx)) : rows;
  const waitSec = waitingSection(ctx);
  if (waitSec) root.append(waitSec);
  if (waiting.length) root.append(notClearedSection(ctx, waiting, selected));
  const list = h("div", { class: "tx-list" });
  if (!rows.length) list.append(h("p", { class: "empty", text: (budget.transactions || []).length === 0 ? "No transactions yet. Tap + Add Transaction to get started." : "No transactions match your search/filters" }));
  const PAGE = 80;
  const filterKey = JSON.stringify({ f, q, chips, showReconciled });
  if (ctx.ui.txFilterKey !== filterKey) {
    ctx.ui.txFilterKey = filterKey;
    ctx.ui.txLimit = PAGE;
  }
  const limit = ctx.ui.txLimit || PAGE;
  const shown = settled.slice(0, limit);
  // With a mouse on a wide window the list is a table (columns line up); otherwise rows grouped under day headers.
  const table = hoverUi() && matchMedia("(min-width: 960px)").matches;
  list.classList.add(table ? "tx-table" : "by-day");
  if (table && shown.length) list.append(h("div", { class: "tx-th" }, ...["Date", "Payee", "Category", "Account", "Amount"].map((t) => h("span", { text: t }))));
  const head = table ? () => null : dayHeaders(budget, settled);
  for (const { tx, link } of pairTransfers(shown)) {
    const hd = head(tx);
    if (hd) list.append(hd);
    const row = txRow(ctx, tx, selected);
    if (link) row.classList.add("tx-tie", `tx-tie-${link}`);
    list.append(row);
  }
  root.append(list);
  if (settled.length > shown.length) {
    root.append(btn("Show more", { kind: "ghost", onClick: () => { ctx.ui.txLimit = limit + PAGE; ctx.render(); } }));
    root.lastElementChild.classList.add("tx-show-more");
  }
  if (selected.size) {
    root.append(h("div", { class: "bulk-space", "aria-hidden": "true" }));
    const bar = selectionBar(ctx, { budget, rows, selected, endSelection: () => { selected.clear(); renderKeepingPlace(ctx); } });
    // Slide in only when selecting starts, not again on every tap that adds a row.
    if (!ctx.ui.bulkShown) bar.classList.add("enter");
    root.append(bar);
  }
  ctx.ui.bulkShown = selected.size > 0;
}

/** Collapsed by default each time the app opens; the count shows on the header. */
function notClearedSection(ctx, items, selected) {
  const open = !!ctx.ui.unclrOpen;
  const pending = items.filter((tx) => tx.bankPending).length;
  const sec = h("section", { class: "tx-unclr-sec" + (open ? " open" : "") },
    h("button", { class: "tx-unclr-head", type: "button", "aria-expanded": String(open), onclick: () => { ctx.ui.unclrOpen = !open; ctx.render(); } },
      h("span", { class: "tx-unclr-title" }, h("strong", { text: "Not cleared yet" }),
        pending ? h("span", { class: "tx-unclr-sub", text: `${pending} pending at the bank` }) : null),
      h("span", { class: "tx-unclr-count", "aria-label": `${items.length} transactions`, text: String(items.length) }),
      art(open ? "chevU" : "chevD"),
    ));
  if (open) sec.append(h("div", { class: "tx-list" }, ...items.map((tx) => txRow(ctx, tx, selected))));
  return sec;
}

function signedDisplay(budget, tx) {
  const card = (budget.creditCards || []).some((c) => c.id === tx.accountId);
  if (tx.type === "income") return Math.abs(tx.amount);
  if (tx.type === "expense") return card ? -tx.amount : -tx.amount;
  if (tx.type === "transfer") return tx.amount;
  if (tx.type === "payment") {
    const card = (budget.creditCards || []).some((c) => c.id === tx.accountId);
    return card ? Math.abs(tx.amount) : -Math.abs(tx.amount);
  }
  return tx.amount;
}

function monthRangeSafe(k) {
  const [y, m] = k.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return { from: `${k}-01`, to: `${k}-${String(last).padStart(2, "0")}` };
}

function shortTxDate(date) {
  if (!date) return "";
  return new Date(`${date}T12:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" }); // the list's date column is 46 px: "Yesterday" would run into the payee
}

/**
 * Re-renders without moving the list under the finger: the row (or the first row on screen) stays where it was.
 */
function renderKeepingPlace(ctx, anchorId) {
  const rowTop = (id) => document.querySelector(`.tx-list > .tx[data-txid="${CSS.escape(id)}"]`)?.getBoundingClientRect().top;
  let id = anchorId;
  if (!id) {
    const first = [...document.querySelectorAll(".tx-list > .tx")].find((el) => el.getBoundingClientRect().bottom > 60);
    id = first?.dataset.txid;
  }
  const before = id ? rowTop(id) : null;
  ctx.render();
  if (before == null) return;
  const after = rowTop(id);
  if (after != null && Math.abs(after - before) > 0.5) window.scrollBy(0, after - before);
}

function txRow(ctx, tx, selected) {
  const budget = ctx.budget();
  const isSplit = !!(tx.splits && tx.splits.length);
  const isStartingBalance = tx.subtype === "starting_balance";
  const isRefundTx = tx.type === "expense" && Number(tx.amount) < 0;
  const isSuggested = !isStartingBalance && tx.categoryConfirmed === false && tx.categoryId && tx.type === "expense" && !tx.splits;
  const isMissingCat = !isStartingBalance && tx.type === "expense" && !tx.categoryId && !tx.splits;
  const isCardTx = (budget.creditCards || []).some((c) => c.id === tx.accountId);
  const isCardPayment = tx.type === "payment" && isCardTx;
  const acct = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === tx.accountId);
  const cat = (budget.categories || []).find((c) => c.id === tx.categoryId);
  const hasNote = !!String(tx.note || "").trim();
  const expandable = isSplit || hasNote;
  const expanded = expandable && ctx.ui.expandedTxId === tx.id;
  const selecting = selected.size > 0;
  const locked = isLocked(budget, tx);
  const cleared = !!tx.cleared || locked;
  const payee = isStartingBalance ? (acct?.name || "Account") : (displayName(budget, tx.originalPayee || tx.payee) || tx.payee || "—");

  const pill = txPill(ctx, tx, { isSplit, isStartingBalance, isRefundTx, isSuggested, isMissingCat, isCardTx, cat, acct, locked });

  const sign = tx.type === "income" || (tx.type === "adjustment" && Number(tx.amount) >= 0) || isRefundTx || isCardPayment ? "+" : "-";
  const amtText = `${sign}${fmt(Math.abs(Number(tx.amount) || 0))}`;

  const cls = ["tx"];
  if (selected.has(tx.id)) cls.push("sel");
  if (selecting) cls.push("selecting");
  if (!cleared) cls.push("unclr");
  if (locked) cls.push("rec");
  if (expandable) cls.push("expandable");
  if (expanded) cls.push("open");
  if (ctx.ui.flashTxId === tx.id) {
    cls.push("flash");
    ctx.ui.flashTxId = null;
  }
  const row = h("article", { class: cls.join(" "), "data-txid": tx.id });
  if (cls.includes("flash")) requestAnimationFrame(() => row.scrollIntoView?.({ block: "nearest" }));
  const startSelecting = () => {
    if (ctx.readOnly()) return;
    ctx.ui.selected = new Set([tx.id]);
    ctx.ui.expandedTxId = null;
    // The finger lifting after a long-press sends a tap to the row that replaced this one: it must not deselect it.
    ctx.ui.longPressAt = Date.now();
    renderKeepingPlace(ctx, tx.id);
  };
  bindLongPress(row, startSelecting);
  row.addEventListener("contextmenu", (e) => { e.preventDefault(); if (!hoverUi()) startSelecting(); });
  // The whole row is one target: in selection mode it toggles the row; otherwise it opens the split or note, if any.
  row.addEventListener("click", () => {
    if (Date.now() - (ctx.ui.longPressAt || 0) < 800) return;
    if (selecting) {
      if (selected.has(tx.id)) selected.delete(tx.id); else selected.add(tx.id);
      if (selected.size) ctx.render(); else renderKeepingPlace(ctx, tx.id);
      return;
    }
    if (!expandable) return;
    ctx.ui.expandedTxId = expanded ? null : tx.id;
    ctx.render();
  });
  if (!selecting) makeSwipeable(row, (side) => swipeActions(ctx, tx, side));

  if (selecting) row.append(h("span", { class: `tx-check${selected.has(tx.id) ? " on" : ""}`, "aria-hidden": "true", text: selected.has(tx.id) ? "✓" : "" }));
  const hasPayee = !!(payee && payee !== "—");
  const title = hasPayee ? payee : (acct?.name || payee);
  const marks = [];
  if ((tx.bankPending || tx.placeholder) && !locked) marks.push(h("span", { class: "tx-pend", title: "Pending at the bank" }, art("pending", { label: "Pending at the bank" })));
  else if (!cleared) marks.push(h("span", { class: "tx-unclr-dot", title: "Uncleared", "aria-label": "Uncleared" }));
  if (hasNote) marks.push(h("span", { class: "tx-mark", title: "Has a note", "aria-label": "Has a note", text: "📝" }));
  if (isSplit) marks.push(h("span", { class: "tx-mark", title: "Split", "aria-label": "Split", text: "🔀" }));
  row.append(
    h("div", { class: "tx-date", text: shortTxDate(tx.date) }),
    h("div", { class: "tx-payee" }, h("span", { class: "tx-payee-name", text: title }), ...marks),
    h("div", { class: `${amountClass(budget, tx)}${locked ? " rec" : ""}`, title: locked ? "Reconciled" : null, text: amtText }),
    h("div", { class: "tx-bot" },
      h("div", { class: "tx-acct" }, tx.accountId
        ? h("span", { text: acct?.name || "" })
        : h("span", { class: "tx-no-acct", text: "⚠️ no account" })),
      h("div", { class: "tx-cat" }, pill),
    ),
  );
  if (expanded) {
    const box = h("div", { class: "tx-detail" });
    if (isSplit) {
      for (const sp of tx.splits) {
        const spCat = (budget.categories || []).find((c) => c.id === sp.categoryId);
        box.append(h("div", { class: "tx-split-row" },
          h("span", { text: spCat?.name || "—" }),
          h("span", { text: fmt(sp.amount) }),
        ));
      }
    }
    if (hasNote) box.append(h("div", { class: "tx-note-text", text: tx.note }));
    row.append(box);
  }
  if (!selecting) rowActions(row, hoverActions(ctx, tx, startSelecting));
  return row;
}

function hoverActions(ctx, tx, startSelecting) {
  const select = ctx.readOnly() ? [] : [{ name: "select", label: "Select", icon: "select", run: startSelecting }];
  return rowActionOrder(swipeActions(ctx, tx, "right"), swipeActions(ctx, tx, "left"), select);
}

/**
 * Swipe left: Delete (inner), Clear/Unclear (outer; a full swipe clears). Swipe right: Edit (inner), View details
 * (outer; a full swipe opens it). Reconciled and starting-balance rows can't be deleted or cleared.
 */
function swipeActions(ctx, tx, side) {
  const budget = ctx.budget();
  const live = (budget.transactions || []).find((t) => t.id === tx.id) || tx;
  const ro = !!ctx.txReadOnly(live);
  const locked = isLocked(budget, live);
  const sb = live.subtype === "starting_balance";
  const edit = () => openTx(ctx, live, { approval: !ro && !!live.accountId && needsApproval(live) });
  if (side === "right") {
    const details = { name: "details", label: "Details", icon: "info", run: () => openTxDetails(ctx, live, { onEdit: sb ? null : edit }) };
    return ro || sb ? [details] : [{ name: "edit", label: "Edit", icon: "edit", run: edit }, details];
  }
  if (ro || locked || sb) return [];
  return [
    { name: "delete", label: "Delete", icon: "trash", run: () => confirmDeleteTx(ctx, live) },
    live.cleared
      ? { name: "unclear", label: "Unclear", icon: "uncheck", run: () => ctx.updateBudget((b) => setTransactionsCleared(b, [tx.id], false)) }
      : { name: "clear", label: "Clear", icon: "check", run: () => ctx.updateBudget((b) => setTransactionsCleared(b, [tx.id], true)) },
  ];
}

function txPill(ctx, tx, flags) {
  const { isSplit, isStartingBalance, isRefundTx, isSuggested, isMissingCat, isCardTx, cat } = flags;
  const budget = ctx.budget();
  if (isStartingBalance) return h("span", { class: "tx-pill sb", text: "Starting balance" });
  if (isSplit) return h("span", { class: "tx-pill split", text: `Split (${tx.splits.length})` });
  if (tx.type === "transfer") return h("span", { class: "tx-pill transfer", text: "🔄 Transfer" });
  if (tx.type === "payment") {
    const linkIcon = tx.paymentLinkStatus === "linked" ? "🔗" : tx.paymentLinkStatus === "broken" ? "⛓️‍💥" : "";
    let label;
    if (isCardTx) {
      const fromAcct = tx.paymentFromAccountId ? (budget.accounts || []).find((a) => a.id === tx.paymentFromAccountId) : null;
      label = fromAcct ? `Payment from ${fromAcct.name}` : "Card Payment";
    } else {
      label = cat?.name || "Payment";
    }
    if (tx.placeholder) label = `${label} · waiting for bank`;
    return h("span", { class: "tx-pill payment" + (tx.placeholder ? " placeholder" : "") },
      linkIcon ? h("span", { class: "tx-link-ico", title: tx.paymentLinkStatus === "linked" ? "Matched" : "Waiting for match", text: linkIcon }) : null,
      h("span", { text: label }),
    );
  }
  if (tx.type === "adjustment") return h("span", { class: "tx-pill adj", text: "⚖️ Adj" });
  if (tx.type === "income") return h("span", { class: "tx-pill income", text: "Ready to Assign" });
  if (isMissingCat) return h("span", { class: "tx-pill missing", text: "No category" });
  if (isSuggested) return h("span", { class: "tx-pill suggested", title: "Suggested: confirm it in edit or with fix", text: `${cat?.name || "—"}?` });
  if (tx.categoryId === RTA) return h("span", { class: "tx-pill income", text: "Ready to Assign" });
  return h("span", { class: "tx-pill", text: cat?.name || (isRefundTx ? "↩ Refund" : "—") });
}

function confirmDeleteTx(ctx, tx) {
  const budget = ctx.budget();
  const payeeName = displayName(budget, tx.originalPayee || tx.payee) || tx.payee;
  const acctName = [...(budget.accounts || []), ...(budget.creditCards || [])].find((a) => a.id === tx.accountId)?.name;
  const name = (payeeName && payeeName !== "—") ? payeeName : (acctName || "this transaction");
  let message = `Delete ${name} (${fmt(Math.abs(tx.amount))} on ${tx.date})?`;
  if (tx.type === "transfer" && tx.transferLinkId) message += " Both sides of this transfer will be deleted.";
  if (tx.type === "payment" && tx.paymentLinkStatus === "linked") message += " The matching payment on the other account will be deleted too.";
  confirmDialog({
    title: "Delete Transaction?",
    message,
    confirm: "Yes, delete",
    danger: true,
    onConfirm: () => {
      withUndo(ctx, "Deleted", () => ctx.updateBudget((b) => deleteTransactions(b, [tx.id]), { op: opDeleteTx(tx) }));
    },
  });
}

function amountClass(budget, tx) {
  const isRefundTx = tx.type === "expense" && Number(tx.amount) < 0;
  const isCardPayment = tx.type === "payment" && (budget.creditCards || []).some((c) => c.id === tx.accountId);
  if (tx.type === "income" || isRefundTx || isCardPayment) return "tx-amt in";
  if (tx.type === "payment") return "tx-amt pay";
  if (tx.type === "adjustment") return "tx-amt adj";
  return "tx-amt out";
}
