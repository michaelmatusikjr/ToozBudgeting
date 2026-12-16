// Edit transaction: a "Merge name" link under the payee, and a hint when similar payee names could be merged.
import { h } from "../../ui.js";
import { displayName, payeeDirectory } from "../../payees.js";
import { openDisplayName, openSuggestions, currentSuggestionGroups } from "../payees/sheets.js";

/** Both sheets save their own changes right away, so on close the payee shows the (possibly new) merge name. */
export function mergeLink(ctx, getPayee, onDone) {
  const b = ctx.budget();
  const live = () => displayName(ctx.budget(), String(getPayee() || "").trim());
  const name = live();
  if (!name || !payeeDirectory(b).includes(name)) return null;
  const group = currentSuggestionGroups(ctx).find((g) => g.includes(name));
  return h("div", { class: "tx-merge-row" },
    h("button", { type: "button", class: "tx-merge-link", text: "Merge name…", onclick: () => openDisplayName(ctx, live(), onDone) }),
    group ? h("button", { type: "button", class: "tx-merge-link tx-merge-hint", text: `${group.length - 1} similar name${group.length === 2 ? "" : "s"} to merge`, onclick: () => openSuggestions(ctx, [currentSuggestionGroups(ctx).find((g) => g.includes(live())) || group], onDone) }) : null,
  );
}
