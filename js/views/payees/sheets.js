// Payees: the sheets for renaming, combining and merge suggestions.
import { h, setText, btn, openSheet, field, textInput, btnRow, isTouchUi } from "../../ui.js";
import { displayName, originalsForCanonical, buildMergeGroups, getSharedWordsDefault, payeeDirectory, isAccountPayee } from "../../payees.js";
import { setCanonical, unmergeOriginal, rejectMerge } from "../../mutate.js";

export function openAddExclude(ctx, onAdded) {
  const input = textInput({ placeholder: "e.g. TST*" });
  const sheet = openSheet({
    title: "Add words to strip",
    closeLabel: "Discard",
    body: (host) => {
      const save = () => {
        const word = input.value.trim();
        if (!word) return;
        ctx.updateBudget((b) => {
          const words = [...(b.mergeExcludeWords || [])];
          if (!words.some((w) => w.toLowerCase() === word.toLowerCase())) words.push(word);
          return { ...b, mergeExcludeWords: words };
        });
        sheet.close();
        onAdded?.();
      };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
      host.append(field("Word(s) to exclude", input), btnRow({ label: "Cancel", kind: "ghost", onClick: () => sheet.close() }, { label: "Add", kind: "purple", onClick: save }));
      input.focus();
    },
  });
}

export function askSure(message, onConfirm) {
  const sheet = openSheet({
    title: "Are you sure?",
    body: (host) => {
      host.append(
        h("p", { class: "pay-dn-lede", text: message }),
        btnRow(
          { label: "No, cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Yes, continue", kind: "danger", onClick: () => { sheet.close(); onConfirm?.(); } },
        ),
      );
    },
  });
}

export function unmergeCanonical(budget, originals) {
  let next = budget;
  for (const o of originals || []) next = unmergeOriginal(next, o);
  return next;
}

function txCount(budget, name) {
  return (budget.transactions || []).reduce((n, t) => n + (t.subtype !== "starting_balance" && displayName(budget, t.originalPayee || t.payee) === name ? 1 : 0), 0);
}

export function openDisplayName(ctx, name, onClose) {
  const ro = !!ctx.readOnly();
  const budget = ctx.budget();
  const originals = originalsForCanonical(budget, name);
  const input = textInput({ placeholder: `Current: ${name}` });
  if (ro) input.disabled = true;
  const err = h("div", { class: "pay-dn-err" });
  const sheet = openSheet({
    title: "Payee display name",
    closeLabel: "Discard",
    onClose,
    body: (host) => {
      host.append(h("p", { class: "pay-dn-lede", text: `All transactions whose original payee name maps to "${name}" will show the selected name.` }));
      const list = h("div", { class: "pay-dn-list" });
      list.append(h("div", { class: "pay-dn-head", text: "Original names in this group" }));
      for (const o of originals) {
        const row = h("div", { class: "pay-dn-item" }, h("span", { text: o }));
        if (!ro && o !== name) {
          row.append(btn("↩ Unmerge", { kind: "ghost small", onClick: () => {
            sheet.close();
            askSure(`Unmerge "${o}"? Transactions with this original payee will revert to displaying "${o}" instead of "${name}".`, () => {
              ctx.updateBudget((b) => unmergeOriginal(b, o));
            });
          }}));
        }
        list.append(row);
      }
      host.append(list);
      if (!ro && originals.length > 1) {
        const all = btn(`↩ Unmerge all (${originals.length})`, { kind: "danger small", onClick: () => {
          sheet.close();
          askSure(`Unmerge all ${originals.length} original payee names from "${name}"? Each will revert to displaying its own original name.`, () => {
            ctx.updateBudget((b) => unmergeCanonical(b, originals));
          });
        }});
        all.classList.add("pay-dn-all");
        host.append(all);
      }
      const saveBtn = btn("Close", { kind: "purple", onClick: () => {
        const custom = input.value.trim();
        if (!custom || custom === name || ro) { sheet.close(); return; }
        ctx.updateBudget((b) => setCanonical(b, originalsForCanonical(b, name), custom));
        sheet.close();
      }});
      input.addEventListener("input", () => {
        const span = saveBtn.querySelector("span");
        if (span) span.textContent = input.value.trim() ? "Apply" : "Close";
        err.textContent = "";
      });
      host.append(
        field("Set custom display name for all above", input),
        err,
        btnRow({ label: "Cancel", kind: "ghost", onClick: () => sheet.close() }, saveBtn),
      );
    },
  });
}

export function openMerge(ctx, preset) {
  const names = [...(preset || [])];
  let canonical = names[0] || "";
  const input = textInput({ placeholder: "Type a new payee name..." });
  const collide = h("div", { class: "pay-merge-collide" });
  const opts = [];
  const sheet = openSheet({
    title: "Combine payees",
    closeLabel: "Discard",
    body: (host) => {
      host.append(h("p", { class: "pay-merge-lede", text: "Choose which display name to keep, or enter your own. All original payee names in these groups will map to this display name." }));
      for (const n of names) {
        const lab = h("label", { class: "pay-merge-opt" });
        const radio = h("input", { type: "radio", name: "pay-merge-canon" });
        radio.addEventListener("change", () => { canonical = n; input.value = ""; sync(); });
        lab.append(radio, h("span", { text: n }));
        host.append(lab);
        opts.push({ n, lab, radio });
      }
      const save = btn("Combine", { kind: "purple", onClick: () => {
        const finalCanonical = (input.value.trim() || canonical).trim();
        if (!finalCanonical) return;
        const originals = names.flatMap((n) => originalsForCanonical(ctx.budget(), n));
        ctx.updateBudget((b) => setCanonical(b, [...new Set(originals)], finalCanonical));
        ctx.ui.selectedPayees = new Set();
        ctx.ui.payeeSelecting = false;
        sheet.close();
      }});
      const sync = () => {
        const custom = input.value.trim();
        const finalCanonical = custom || canonical;
        for (const o of opts) {
          const on = !custom && canonical === o.n;
          o.radio.checked = on;
          o.lab.classList.toggle("on", on);
        }
        const dir = payeeDirectory(ctx.budget());
        const hit = custom && dir.find((n) => n.toLowerCase() === custom.toLowerCase() && !names.includes(n));
        collide.textContent = hit ? `"${hit}" is already a payee — it'll be merged into "${finalCanonical}" too.` : "";
        save.disabled = !finalCanonical;
      };
      input.addEventListener("input", sync);
      host.append(field("Or enter a custom display name", input), collide, btnRow(
        { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
        save,
      ));
      sync();
    },
  });
}

function toModalGroups(rawGroups) {
  return rawGroups.map((g) => ({
    names: [...g],
    checked: [...g],
    customName: getSharedWordsDefault(g),
  }));
}

function currentSuggestionGroups(ctx) {
  const budget = ctx.budget();
  const shown = payeeDirectory(budget).filter((n) => txCount(budget, n));
  return buildMergeGroups(shown, budget.rejectedMerges || [], budget.mergeExcludeWords || ["TST*"])
    .map((names) => names.filter((n) => !isAccountPayee(budget, n)))
    .filter((names) => names.length > 1);
}

export function openSuggestions(ctx, groups) {
  const start = toModalGroups((groups || currentSuggestionGroups(ctx)).map((names) => names.filter((n) => !isAccountPayee(ctx.budget(), n))).filter((names) => names.length > 1));
  if (!start.length) return;
  let state = { groups: start, currentIdx: 0 };
  let sheet;
  const setTitle = () => {
    const title = sheet?.content?.parentElement?.querySelector(".sheet-title");
    if (title) setText(title, `🔀 Suggested Merge (${state.currentIdx + 1} of ${state.groups.length})`);
  };
  const goNext = (updatedGroups) => {
    const g = updatedGroups || state.groups;
    state = { groups: g, currentIdx: state.currentIdx + 1 };
    if (state.currentIdx >= state.groups.length) {
      sheet?.close();
      const leftover = currentSuggestionGroups(ctx);
      if (leftover.length) queueMicrotask(() => openSuggestions(ctx, leftover));
      return;
    }
    paint();
  };
  const applyMerge = () => {
    const grp = state.groups[state.currentIdx];
    const checkedNames = grp.checked;
    if (checkedNames.length < 2) { goNext(); return; }
    const target = grp.customName.trim() ? grp.customName.trim() : checkedNames[0];
    if (!target) { goNext(); return; }
    const allOriginals = checkedNames.flatMap((cn) => originalsForCanonical(ctx.budget(), cn));
    const uncheckedNames = grp.names.filter((n) => !checkedNames.includes(n));
    ctx.updateBudget((b) => {
      let next = setCanonical(b, [...new Set(allOriginals)], target);
      for (const un of uncheckedNames) next = rejectMerge(next, [un, target]);
      return next;
    });
    const budget = ctx.budget();
    const shown = payeeDirectory(budget).filter((n) => txCount(budget, n));
    const freshGroups = buildMergeGroups(shown, budget.rejectedMerges || [], budget.mergeExcludeWords || ["TST*"])
      .map((names) => names.filter((n) => !isAccountPayee(budget, n)))
      .filter((names) => names.length > 1);
    const upcomingKeys = new Set(state.groups.slice(state.currentIdx + 1).map((g) => [...g.names].sort().join("|||")));
    const newSuggestions = toModalGroups(freshGroups.filter((fg) => !upcomingKeys.has([...fg].sort().join("|||"))));
    const updatedGroups = [
      ...state.groups.slice(0, state.currentIdx + 1),
      ...newSuggestions,
      ...state.groups.slice(state.currentIdx + 1),
    ];
    goNext(updatedGroups);
  };
  const rejectGroup = () => {
    const names = state.groups[state.currentIdx].names;
    ctx.updateBudget((b) => rejectMerge(b, names));
    goNext();
  };
  const paint = () => {
    const host = sheet.content;
    host.replaceChildren();
    const grp = state.groups[state.currentIdx];
    if (!grp) { goNext(); return; }
    setTitle();
    const checkedNames = grp.checked;
    const budget = ctx.budget();
    const ro = !!ctx.readOnly();
    host.append(h("p", { class: "pay-suggest-lede", text: "These payees look like they might be the same. Check the ones to merge and pick a display name." }));
    const list = h("div", { class: "pay-suggest-list" });
    for (const n of grp.names) {
      const on = checkedNames.includes(n);
      const lab = h("label", { class: `pay-suggest-item${on ? " on" : ""}` });
      const box = h("input", { type: "checkbox", checked: on, disabled: ro });
      box.addEventListener("change", () => {
        grp.checked = on ? checkedNames.filter((x) => x !== n) : [...checkedNames, n];
        paint();
      });
      const count = txCount(budget, n);
      lab.append(
        box,
        h("div", { class: "pay-suggest-meta" },
          h("div", { class: "pay-suggest-name", text: n }),
          h("div", { class: "pay-suggest-count", text: `${count} transaction${count !== 1 ? "s" : ""}` }),
        ),
      );
      list.append(lab);
    }
    host.append(list);
    const touch = isTouchUi();
    const input = textInput({ value: grp.customName, placeholder: checkedNames[0] || "Display name..." });
    if (touch) input.readOnly = true;
    input.addEventListener("input", () => { grp.customName = input.value; });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && grp.checked.length >= 2 && !ro) applyMerge(); });
    input.addEventListener("focus", () => { if (touch) input.readOnly = false; });
    input.addEventListener("blur", () => { if (touch) input.readOnly = true; });
    input.addEventListener("click", () => {
      if (touch && input.readOnly) {
        input.readOnly = false;
        setTimeout(() => input.focus(), 0);
      }
    });
    host.append(field("Name to keep (leave blank to use the first one ticked)", input));
    const mergeLabel = `✓ Merge ${checkedNames.length} payees${state.currentIdx + 1 < state.groups.length ? `, then next (${state.groups.length - state.currentIdx - 1} left)` : ""}`;
    const mergeBtn = btn(mergeLabel, { kind: "purple", disabled: ro || checkedNames.length < 2, onClick: applyMerge });
    mergeBtn.addEventListener("mousedown", (e) => e.preventDefault());
    const rejectBtn = btn("These are different payees", { kind: "ghost", disabled: ro, onClick: rejectGroup });
    rejectBtn.addEventListener("mousedown", (e) => e.preventDefault());
    host.append(h("div", { class: "pay-suggest-actions" }, mergeBtn, rejectBtn));
  };
  sheet = openSheet({
    title: `🔀 Suggested merge (1 of ${start.length})`,
    body: () => {},
    onClose: () => { /* closing skips the rest, like the JSX */ },
  });
  paint();
}

function openExclude(ctx) {
  const budget = ctx.budget();
  const ta = h("textarea", { class: "input", rows: "4" });
  ta.value = (budget.mergeExcludeWords || []).join("\n");
  const sheet = openSheet({
    title: "Words to strip from payee names",
    body: (host) => {
      host.append(h("p", { class: "lede", text: "Payees that only share one of these words aren’t suggested as the same payee. TST* means the word “tst*”, not a wildcard." }),
        field("One word per line", ta),
        btn("Save", { block: true, onClick: () => {
          const words = ta.value.split(/\n+/).map((s) => s.trim()).filter(Boolean);
          ctx.updateBudget((b) => ({ ...b, mergeExcludeWords: words.length ? words : ["TST*"] }));
          sheet.close();
        }}));
    },
  });
}
