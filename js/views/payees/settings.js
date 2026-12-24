// Payees: the Payees card in Settings › Budgets, and the lists its counts open.
import { h, btn, toast, confirmDialog, infoBtn, openSheet } from "../../ui.js";
import { art } from "../../art.js";
import { unmergeAll, clearPayeeCategories } from "../../mutate.js";
import { openPayeesSheet } from "./list.js";
import { openAddExclude, openDisplayName } from "./sheets.js";
import { notCombinedList, combinedList, categoryList, wordList, allowCombine, undoCombined, clearPayeeCategory, removeWord } from "./resets.js";

const WORDS_INFO = "Words that never make two payees look like the same store on their own, like a card reader's prefix (TST*). Other words in the payee still count.";

// Each list: what it holds, how one row reads, and what Reset does to one item or to all of them.
export const RESET_LISTS = [
  {
    id: "notCombined", label: "Payees you chose not to combine",
    lede: "Pairs you said aren't the same store. Reset one and it can be suggested for combining again.",
    items: (b) => notCombinedList(b).map((x) => ({ id: x.key, name: x.names.join(" and "), sub: "Not combined" })),
    one: (b, id) => allowCombine(b, id), oneToast: "It can be suggested again",
    all: { title: "Suggest those payees again?", message: "Payees you said aren't the same store will be offered for combining again. Nothing else changes.", confirm: "Reset all", danger: false },
    allDo: (b) => ({ ...b, rejectedMerges: [] }), allToast: "Combine suggestions reset",
  },
  {
    id: "combined", label: "Combined payee names", openName: true,
    lede: "Names you combined or renamed. Reset one and its payees show their original names again. Transactions don't change.",
    items: (b) => combinedList(b).map((x) => ({ id: x.name, name: x.name, sub: `From ${x.originals.join(", ")}` })),
    one: (b, id) => undoCombined(b, id), oneToast: "Original names are back",
    all: { title: "Undo every combined payee?", message: "You'll lose every combined name you set. Each payee shows its original name again. Transactions don't change.", confirm: "Reset all", danger: true },
    allDo: (b) => unmergeAll(b), allToast: "All payees show their original names",
  },
  {
    id: "categories", label: "Payee categories",
    lede: "Payees that fill in a category on new transactions. Reset one and it fills in nothing until you set it again.",
    items: (b) => categoryList(b).map((x) => ({ id: x.name, name: x.name, sub: x.text })),
    one: (b, id) => clearPayeeCategory(b, id), oneToast: "Category cleared",
    all: { title: "Clear every payee's category?", message: "You'll lose every payee's default and suggested category. New transactions won't be filled in until you set them again.", confirm: "Reset all", danger: true },
    allDo: (b) => clearPayeeCategories(b), allToast: "Payee categories cleared",
  },
  {
    id: "words", label: "Words to strip from payee names", info: WORDS_INFO,
    lede: WORDS_INFO,
    items: (b) => wordList(b).map((w) => ({ id: w, name: w })),
    one: (b, id) => removeWord(b, id), oneToast: "Word removed", add: true,
    all: { title: "Clear every word?", message: "You'll lose every word in the list, including the starting \"TST*\".", confirm: "Reset all", danger: true },
    allDo: (b) => ({ ...b, mergeExcludeWords: [] }), allToast: "Words cleared",
  },
];

/** Settings › Budgets › Payees: the Payees screen, then each reset list as a count that opens it. */
export function payeeSettingsCard(ctx) {
  const budget = ctx.budget();
  const rows = RESET_LISTS.map((list) => {
    const n = list.items(budget).length;
    const count = h("button", {
      type: "button", class: "set-count",
      "aria-label": `${list.label}: ${n}. Show the list`,
      disabled: !n && !(list.add && !ctx.readOnly()),
      onclick: () => openResetList(ctx, list),
    }, h("span", { text: String(n) }), h("span", { class: "set-count-chev", "aria-hidden": "true", text: "›" }));
    return h("div", { class: "set-row" },
      h("span", { class: "set-row-l" }, h("span", { text: list.label }), list.info ? infoBtn(list.label, list.info) : null),
      count,
    );
  });
  const open = !!ctx.ui.payeeAdvanced;
  return h("div", { class: "set-card set-rows" },
    h("div", { class: "set-row" },
      h("span", { class: "set-row-l" }, h("span", { text: "Payees and their default categories" })),
      btn("Open", { kind: "quiet small", onClick: () => openPayeesSheet(ctx) }),
    ),
    h("div", { class: "set-row" },
      h("button", { type: "button", class: "set-advanced", "aria-expanded": String(open), onclick: () => { ctx.ui.payeeAdvanced = !open; ctx.render(); } },
        h("span", { text: "Advanced" }), art(open ? "chevU" : "chevD")),
    ),
    ...(open ? rows : []),
  );
}

/** One list: Reset all at the top, then each item with its own Reset. Destructive Reset all asks first; one item has Undo. */
function openResetList(ctx, list) {
  const sheet = openSheet({
    title: list.label,
    body: (host) => {
      const paint = () => {
        const ro = !!ctx.readOnly();
        const items = list.items(ctx.budget() || {});
        const top = h("div", { class: "reset-top" });
        if (list.add && !ro) top.append(btn("+ Add", { kind: "ghost small", onClick: () => openAddExclude(ctx, paint) }));
        if (!ro && items.length) {
          top.append(btn("Reset all", { kind: `ghost small${list.all.danger ? " danger" : ""}`, onClick: () => confirmDialog({
            ...list.all,
            onConfirm: () => {
              ctx.updateBudget(list.allDo);
              sheet.close();
              resetToast(ctx, list.allToast);
            },
          }) }));
        }
        const rows = items.map((it) => {
          const row = h("div", { class: "reset-row" },
            h("div", { class: "reset-row-text" },
              list.openName
                ? h("button", { type: "button", class: "reset-row-name reset-row-link", text: it.name, onclick: () => openDisplayName(ctx, it.id, paint) })
                : h("div", { class: "reset-row-name", text: it.name }),
              it.sub ? h("div", { class: "reset-row-sub", text: it.sub }) : null,
            ),
          );
          if (!ro) row.append(btn("Reset", { kind: "ghost small", onClick: (e) => {
            e.currentTarget.disabled = true;
            row.classList.add("pop-out");
            setTimeout(() => {
              ctx.updateBudget((b) => list.one(b, it.id));
              paint();
              resetToast(ctx, list.oneToast, paint);
            }, 160);
          } }));
          return row;
        });
        host.replaceChildren(...[
          h("p", { class: "lede", text: list.lede }),
          top.children.length ? top : null,
          items.length ? h("div", { class: "reset-list" }, ...rows) : h("p", { class: "hint reset-empty", text: "Nothing here now." }),
        ].filter(Boolean));
      };
      paint();
    },
  });
}

/** A toast with Undo; Undo only reverses this reset while it is still the last change. */
export function resetToast(ctx, message, after) {
  setTimeout(() => {
    const label = ctx.undoLabel?.();
    toast(message, { label: "Undo", action: () => {
      if (ctx.undoLabel?.() !== label) { toast("Something changed since, so this can't be undone from here"); return; }
      ctx.undo();
      after?.();
    } });
  }, 0);
}
