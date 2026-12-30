// Setup wizard: the first budget on a device (Welcome, Accounts, Credit Cards, Categories, Done).
import { h, artLabel, field, textInput, btn, toast, openAmountPad } from "../../ui.js";
import { toTitleCase, uid, fmt, monthKey } from "../../util.js";
import { DEFAULT_GROUPS, DEFAULT_CATS, finishWizard } from "../../mutate.js";
import { importData } from "../../store.js";
import { MINUS_CARD, NOT_SET_ASIDE } from "../accounts/reconcile.js";
import { friendlyError } from "../../friendly.js";

function isBackup(parsed) {
  return !!(parsed && (Array.isArray(parsed.budgets) || Array.isArray(parsed.data?.budgets)));
}

function uniqueName(base, existing) {
  const taken = new Set(existing.map((n) => n.trim().toLowerCase()));
  if (!taken.has(base.toLowerCase())) return base;
  let i = 2;
  while (taken.has(`${base} (${i})`.toLowerCase())) i += 1;
  return `${base} (${i})`;
}

function dupNames(list) {
  const counts = new Map();
  for (const item of list) {
    const n = (item.name || "").trim().toLowerCase();
    if (!n) continue;
    counts.set(n, (counts.get(n) || 0) + 1);
  }
  return (item) => {
    const n = (item.name || "").trim().toLowerCase();
    return !!n && (counts.get(n) || 0) > 1;
  };
}

function amountInput(label, value, onCommit, placeholder = "0.00", allowNegative = false) {
  const open = () => openAmountPad({
    title: label,
    value: value ?? 0,
    allowNegative,
    onCommit,
  });
  const b = h("button", { type: "button", class: "money-btn" + (value == null ? " is-empty" : ""), onclick: open });
  b.textContent = value == null ? placeholder : fmt(value);
  return field(label, b);
}

function errBanner(text) {
  return h("div", { class: "wiz-err", text: "⚠️ " + text });
}

function tipBanner(html) {
  const [a, rest] = artLabel(html);
  return rest === undefined ? h("div", { class: "wiz-tip", html }) : h("div", { class: "wiz-tip" }, a, h("span", { html: rest }));
}

/** Setup is on screen for this person and no budget has arrived, so a sync leaves it and what was typed alone. */
export function setupOpen(root, ctx) {
  const by = root.querySelector("main.wiz")?.dataset.by;
  return !!by && by === ctx.state.activeUserId && !(ctx.pendingInvite && !ctx.account?.token) && !ctx.state.pickBudget && !(ctx.state.setupComplete && ctx.budget());
}

/** Goals and limits still without their amount or month. */
export const unfinished = (cats) => cats.filter((c) => (c.rollover === "max" && c.goal?.type !== "date" && !(c.rolloverMax > 0))
  || (c.goal?.type && !(c.goal.target > 0)) || (c.goal?.type === "date" && !c.goal.targetDate));

export function renderWizard(root, ctx) {
  const steps = ["Welcome", "Accounts", "Credit Cards", "Categories", "Done!"];
  const draft = {
    step: 0,
    name: "My Budget",
    accounts: [],
    cards: [],
    groups: DEFAULT_GROUPS.map((g) => ({ ...g, id: uid() })),
    categories: [],
    seeded: null,
    accName: "",
    accType: "checking",
    accBal: null,
    accErr: "",
    ccName: "",
    ccBal: null,
    ccErr: "",
    importErr: "",
    focus: null,
  };
  draft.categories = DEFAULT_CATS.map((c) => {
    const g = DEFAULT_GROUPS.find((x) => x.id === c.groupId);
    const ng = draft.groups.find((x) => x.name === g.name);
    return { ...c, id: uid(), groupId: ng.id, rollover: c.rollover || "rollover", rolloverMax: c.rolloverMax || 0, goal: c.goal || null };
  });
  const presetGroups = () => DEFAULT_GROUPS.map((g) => ({ ...g, id: uid() }));
  const presetCats = (groups) => DEFAULT_CATS.map((c) => {
    const g = DEFAULT_GROUPS.find((x) => x.id === c.groupId);
    const ng = groups.find((x) => x.name === g.name);
    return { ...c, id: uid(), groupId: ng.id, rollover: c.rollover || "rollover", rolloverMax: c.rolloverMax || 0, goal: c.goal || null };
  });

  const shell = h("main", { class: "wiz", "data-by": ctx.state.activeUserId || "" });
  root.append(shell);

  const addAcc = () => {
    if (!draft.accName.trim() || draft.accBal === null) return false;
    const name = toTitleCase(draft.accName.trim());
    if (draft.accounts.some((a) => a.name.toLowerCase() === name.toLowerCase())) {
      draft.accErr = `An account named "${name}" already exists. Choose a different name.`;
      paint();
      return false;
    }
    draft.accounts.push({ id: uid(), name, type: draft.accType, balance: draft.accBal });
    draft.accName = "";
    draft.accType = "checking";
    draft.accBal = null;
    draft.accErr = "";
    draft.focus = "acc-name";
    paint();
    return true;
  };

  const addCC = () => {
    if (!draft.ccName.trim() || draft.ccBal === null) return false;
    const name = toTitleCase(draft.ccName.trim());
    if (draft.cards.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      draft.ccErr = `A credit card named "${name}" already exists. Choose a different name.`;
      paint();
      return false;
    }
    draft.cards.push({ id: uid(), name, balance: draft.ccBal });
    draft.ccName = "";
    draft.ccBal = null;
    draft.ccErr = "";
    draft.focus = "cc-name";
    paint();
    return true;
  };

  const restoreBackup = (parsed) => {
    if (!isBackup(parsed)) {
      draft.importErr = "This doesn't look like a ToozBudget backup file.";
      paint();
      return;
    }
    try {
      ctx.restore(importData(parsed));
      toast("Backup restored");
    } catch (e) {
      draft.importErr = friendlyError(e, "That file couldn’t be read. Make sure it’s a ToozBudget backup (.json).");
      paint();
    }
  };

  const continueFrom = (step) => {
    if (step === 1) {
      const hasName = !!draft.accName.trim();
      const hasBal = !!draft.accBal;
      const hasBalNull = draft.accBal === null;
      if (hasName && draft.accBal !== null) { if (addAcc()) { draft.step = 2; paint(); } return; }
      if (hasName && hasBalNull) { draft.accErr = "Enter a starting balance for this account, or clear the name field to skip adding it."; paint(); return; }
      if (!hasName && hasBal) { draft.accErr = "Enter a name for this account, or clear the balance field to skip adding it."; paint(); return; }
    }
    if (step === 2) {
      const hasName = !!draft.ccName.trim();
      const hasBal = !!draft.ccBal;
      const hasBalNull = draft.ccBal === null;
      if (hasName && draft.ccBal !== null) { if (addCC()) { draft.step = 3; paint(); } return; }
      if (hasName && hasBalNull) { draft.ccErr = "Enter a balance for this card (0 if none), or clear the name field to skip adding it."; paint(); return; }
      if (!hasName && hasBal) { draft.ccErr = "Enter a name for this card, or clear the balance field to skip adding it."; paint(); return; }
    }
    const short = step === 3 ? unfinished(draft.categories) : [];
    if (short.length) {
      draft.asked = true;
      paint();
      shell.querySelector(".wiz-short:not([hidden])")?.closest(".wiz-cat")?.scrollIntoView({ block: "center" });
      return;
    }
    draft.step = step + 1;
    paint();
  };

  const welcome = (body) => {
    const name = textInput({ value: draft.name, placeholder: "e.g. Personal Budget..." });
    name.addEventListener("input", () => { draft.name = name.value; start.disabled = !draft.name.trim(); });
    const file = h("input", { type: "file", accept: "application/json,.json", hidden: true });
    file.addEventListener("change", async () => {
      const f = file.files?.[0]; if (!f) return;
      draft.importErr = "";
      try {
        restoreBackup(JSON.parse(await f.text()));
      } catch {
        draft.importErr = "Couldn't read that file — make sure it's a ToozBudget backup (.json).";
        paint();
      }
      file.value = "";
    });
    const start = btn("Get started", { block: true, disabled: !draft.name.trim(), onClick: () => { if (!draft.name.trim()) return; draft.step = 1; paint(); } });
    body.append(
      h("div", { class: "wiz-welcome" },
        h("img", { class: "wiz-hero-logo", src: "./icons/icon-192.png", alt: "", width: "64", height: "64" }),
        h("div", { class: "wiz-hero-title", text: "Welcome to ToozBudget" }),
        h("p", { class: "wiz-hero-lede", text: "A zero-based budgeting app that gives every dollar a job." }),
        field("Budget name", name),
        start,
        h("div", { class: "wiz-restore" },
          h("p", { class: "wiz-restore-h", text: "Already have a backup? Restore it instead." }),
          btn("📥 Restore from backup file", { block: true, kind: "navy-out", onClick: () => file.click() }),
          file,
          draft.importErr ? h("p", { class: "error", text: draft.importErr }) : null,
        ),
        // A device budget started by mistake: go back to the first screen to sign in (the empty profile is harmless).
        ctx.account?.token ? null : btn("Back to sign in", { block: true, kind: "quiet", onClick: () => ctx.logOut() }),
      ),
    );
  };

  const accounts = (body) => {
    const total = draft.accounts.reduce((s, a) => s + (Number(a.balance) || 0), 0);
    body.append(
      tipBanner("💡 The money in these accounts becomes your <strong>Ready to Assign</strong>, ready to budget."),
    );
    for (const a of draft.accounts) {
      body.append(h("div", { class: "wiz-item" },
        h("div", {},
          h("div", { class: "wiz-item-name", plain: a.name }),
          h("div", { class: "wiz-item-meta", text: `${a.type} · ${fmt(a.balance)}` }),
        ),
        h("button", { class: "wiz-x", type: "button", "aria-label": "Remove", text: "×", onclick: () => { draft.accounts = draft.accounts.filter((x) => x.id !== a.id); paint(); } }),
      ));
    }
    if (draft.accounts.length) {
      body.append(h("div", { class: "wiz-total", text: `Total: ${fmt(total)}, all of it Ready to Assign` }));
    }
    const nm = textInput({ value: draft.accName, placeholder: "Chase Checking" });
    nm.dataset.focus = "acc-name";
    nm.addEventListener("input", () => { draft.accName = nm.value; draft.accErr = ""; addBtn.disabled = !draft.accName.trim() || draft.accBal === null; });
    nm.addEventListener("keydown", (e) => { if (e.key === "Enter" && draft.accName.trim() && draft.accBal !== null) addAcc(); });
    const type = h("select", { class: "input" },
      h("option", { value: "checking", text: "Checking" }),
      h("option", { value: "savings", text: "Savings" }),
      h("option", { value: "cash", text: "Cash" }),
    );
    type.value = draft.accType;
    type.addEventListener("change", () => { draft.accType = type.value; });
    const addBtn = btn("+ Add account", { kind: "good", disabled: !draft.accName.trim() || draft.accBal === null, onClick: addAcc });
    addBtn.dataset.focus = "acc-add";
    body.append(
      h("div", { class: "wiz-form" },
        h("div", { class: "wiz-form-row" },
          field("Account name", nm),
          field("Type", type),
        ),
        amountInput("Current Balance ($)", draft.accBal, (n) => {
          draft.accBal = n;
          draft.accErr = "";
          draft.focus = "acc-add";
          paint();
        }, "e.g., $1000.00", true),
        addBtn,
      ),
    );
    if (draft.accErr) body.append(errBanner(draft.accErr));
  };

  const cards = (body) => {
    body.append(h("p", { class: "wiz-lede", text: `${NOT_SET_ASIDE} ${MINUS_CARD}` }));
    for (const c of draft.cards) {
      body.append(h("div", { class: "wiz-item" },
        h("div", {},
          h("div", { class: "wiz-item-name", plain: c.name }),
          h("div", { class: "wiz-item-meta", text: c.balance > 0 ? `${fmt(c.balance)} owed` : c.balance < 0 ? `${fmt(-c.balance)} credit` : "No existing balance" }),
        ),
        h("button", { class: "wiz-x", type: "button", "aria-label": "Remove", text: "×", onclick: () => { draft.cards = draft.cards.filter((x) => x.id !== c.id); paint(); } }),
      ));
    }
    const nm = textInput({ value: draft.ccName, placeholder: "Chase Visa, Amex Blue..." });
    nm.dataset.focus = "cc-name";
    nm.addEventListener("input", () => { draft.ccName = nm.value; draft.ccErr = ""; addBtn.disabled = !draft.ccName.trim() || draft.ccBal === null; });
    nm.addEventListener("keydown", (e) => { if (e.key === "Enter" && draft.ccName.trim() && draft.ccBal !== null) addCC(); });
    const addBtn = btn("+ Add card", { kind: "good", disabled: !draft.ccName.trim() || draft.ccBal === null, onClick: addCC });
    addBtn.dataset.focus = "cc-add";
    body.append(
      h("div", { class: "wiz-form" },
        field("Card name", nm),
        amountInput("Balance Owed ($)", draft.ccBal, (n) => {
          draft.ccBal = n;
          draft.ccErr = "";
          draft.focus = "cc-add";
          paint();
        }, "e.g., $450.00", true),
        addBtn,
      ),
    );
    if (draft.ccErr) body.append(errBanner(draft.ccErr));
    body.append(h("p", { class: "wiz-skip", text: "No credit cards? Skip this step." }));
  };

  const clash = (list) => list.some(dupNames(list));
  const namesClash = () => clash(draft.categories) || clash(draft.groups);

  const categories = (body) => {
    if (!draft.seeded) {
      body.append(
        h("p", { class: "wiz-lede", text: "You can start with a set of common budget categories and edit them, or build your own from a blank slate." }),
        h("div", { class: "wiz-choice" },
          btn("Use suggested categories", { block: true, onClick: () => { draft.groups = presetGroups(); draft.categories = presetCats(draft.groups); draft.seeded = "defaults"; paint(); } }),
          btn("Start from scratch", { block: true, kind: "navy-out", onClick: () => { draft.groups = []; draft.categories = []; draft.seeded = "scratch"; paint(); } }),
        ),
      );
      return;
    }
    body.append(h("p", { class: "wiz-lede", text: "Edit names, set how leftover money rolls over, and set goals — all right here. Rename or delete groups, remove categories you don't need, or add your own." }));
    // A name is settled without a repaint: the tap that left the box must still land on what it was for.
    const marks = [];
    const problem = (el, isOn) => { marks.push(() => { el.hidden = !isOn(); }); el.hidden = !isOn(); return el; };
    const recheck = () => {
      marks.forEach((m) => m());
      const go = shell.querySelector(".wiz-foot .wiz-go");
      if (go) go.disabled = namesClash();
    };
    const nameBox = (item, list, attrs = {}) => {
      const el = textInput({ value: item.name, ...attrs });
      const same = () => dupNames(list())(item);
      const flag = () => el.classList.toggle("is-dup", same());
      marks.push(flag); flag();
      el.addEventListener("input", () => { item.name = el.value; if (namesClash() || shell.querySelector(".wiz-go")?.disabled) recheck(); });
      el.addEventListener("blur", () => { item.name = toTitleCase(el.value.trim()) || item.name; el.value = item.name; recheck(); });
      return { el, same };
    };
    const cats = () => draft.categories, groups = () => draft.groups;
    body.append(
      problem(errBanner("Some categories have the same name — fix the highlighted ones below before continuing. Category names must be unique."), () => clash(cats())),
      problem(errBanner("Some groups have the same name — fix the highlighted ones below before continuing. Group names must be unique."), () => clash(groups())));
    for (const g of draft.groups) {
      const block = h("div", { class: "wiz-group" });
      const gn = nameBox(g, groups);
      gn.el.classList.add("wiz-group-name");
      block.append(h("div", { class: "wiz-group-h" },
        gn.el,
        h("button", { class: "wiz-x", type: "button", title: "Delete group", "aria-label": "Delete group", text: "×", onclick: () => {
          draft.groups = draft.groups.filter((x) => x.id !== g.id);
          draft.categories = draft.categories.filter((c) => c.groupId !== g.id);
          paint();
        } }),
      ));
      block.append(problem(h("div", { class: "wiz-dup-note", text: "Another group has this name — names must be unique." }), gn.same));
      const inGroup = cats().filter((c) => c.groupId === g.id);
      if (!inGroup.length) block.append(h("div", { class: "wiz-empty", text: "No categories — tap + add category below" }));
      for (const c of inGroup) {
        const row = h("div", { class: "wiz-cat" });
        const cn = nameBox(c, cats, { placeholder: "Category name" });
        row.append(h("div", { class: "wiz-cat-name" },
          cn.el,
          h("button", { class: "wiz-x muted-x", type: "button", "aria-label": "Remove", text: "×", onclick: () => { draft.categories = draft.categories.filter((x) => x.id !== c.id); paint(); } }),
        ));
        row.append(problem(h("div", { class: "wiz-dup-note", text: "Another category has this name — names must be unique." }), cn.same));
        const roll = h("select", { class: "input wiz-mini" },
          h("option", { value: "rollover", text: "↻ Roll over" }),
          h("option", { value: "return", text: "↩ Send leftover back to Ready to Assign" }),
          h("option", { value: "max", text: "≤ Cap at amount" }),
        );
        roll.value = c.rollover || "rollover";
        roll.addEventListener("change", () => { c.rollover = roll.value; paint(); });
        const goal = h("select", { class: "input wiz-mini" },
          h("option", { value: "", text: "No goal" }),
          h("option", { value: "savings", text: "🎯 Savings target" }),
          h("option", { value: "monthly", text: "📅 Monthly funding" }),
          h("option", { value: "date", text: "🏁 Target by date" }),
        );
        goal.value = c.goal?.type || "";
        goal.addEventListener("change", () => {
          const type = goal.value;
          if (!type) c.goal = null;
          else c.goal = { type, target: c.goal?.target || 0, ...(type === "date" ? { targetDate: c.goal?.targetDate || "" } : {}) };
          paint();
        });
        row.append(h("div", { class: "wiz-cat-opts" }, roll, goal));
        if (c.rollover === "max") {
          row.append(amountInput("Cap ($)", c.rolloverMax || null, (v) => { c.rolloverMax = v; paint(); }));
        }
        if (c.goal?.type === "savings") {
          row.append(amountInput("Savings Target ($)", c.goal.target || null, (v) => { c.goal = { ...c.goal, target: v }; paint(); }, "e.g. 1000"));
        }
        if (c.goal?.type === "monthly") {
          row.append(amountInput("Monthly Amount ($)", c.goal.target || null, (v) => { c.goal = { ...c.goal, target: v }; paint(); }, "e.g. 500"));
        }
        if (c.goal?.type === "date") {
          const month = h("input", { type: "month", class: "input", value: c.goal.targetDate || "", min: monthKey() });
          month.addEventListener("change", () => { c.goal = { ...c.goal, targetDate: month.value }; recheck(); });
          row.append(h("div", { class: "wiz-form-row" },
            amountInput("Total Target ($)", c.goal.target || null, (v) => { c.goal = { ...c.goal, target: v }; paint(); }, "e.g. 3000"),
            field("Target date", month),
          ));
        }
        const needs = c.goal?.type && !(c.goal.target > 0) ? "Enter an amount for this goal, or choose No goal."
          : c.goal?.type === "date" && !c.goal.targetDate ? "Pick a month for this goal, or choose No goal." : "Enter the most to keep, or choose Roll over.";
        row.append(problem(h("div", { class: "wiz-dup-note wiz-short", text: needs }), () => !!draft.asked && unfinished([c]).length > 0));
        block.append(row);
      }
      block.append(h("button", { type: "button", class: "wiz-add-cat", text: "+ Add category", onclick: () => {
        draft.categories.push({
          id: uid(), groupId: g.id,
          name: uniqueName("New Category", draft.categories.map((x) => x.name)),
          rollover: "rollover", rolloverMax: 0, goal: null,
        });
        paint();
      } }));
      body.append(block);
    }
    body.append(btn("+ Add group", { kind: "navy-out", block: true, onClick: () => {
      draft.groups.push({ id: uid(), name: uniqueName("New Group", draft.groups.map((x) => x.name)) });
      paint();
    } }));
  };

  const done = (body) => {
    const accN = draft.accounts.length;
    const ccN = draft.cards.length;
    const total = draft.accounts.reduce((s, a) => s + (Number(a.balance) || 0), 0);
    body.append(
      h("div", { class: "wiz-welcome" },
        h("div", { class: "wiz-hero-emoji", text: "🎉" }),
        h("div", { class: "wiz-hero-title", text: "You're all set!" }),
        h("p", { class: "wiz-hero-lede" },
          h("strong", { plain: draft.name }),
          ` is ready. ${accN} account${accN !== 1 ? "s" : ""} · ${ccN} credit card${ccN !== 1 ? "s" : ""}`,
        ),
        accN > 0 ? tipBanner(`<strong>${fmt(total)}</strong> added to Ready to Assign.`) : null,
        h("div", { class: "wiz-next", html: "<strong>Next:</strong> your budget opens with a short First steps list to get you going." }),
      ),
    );
  };

  const footer = () => {
    const step = draft.step;
    if (step === 0) return null;
    const blocked = step === 3 && namesClash();
    const row = h("div", { class: "wiz-foot" },
      btn("Back", { kind: "navy-out", onClick: () => { draft.step = step - 1; paint(); } }),
    );
    if (step === 3 && !draft.seeded) {
      // Back stays in the footer, where it is on every other step; Continue waits for a choice above.
    } else if (step < steps.length - 1) {
      const go = btn("Continue", { disabled: blocked, onClick: () => continueFrom(step) });
      go.classList.add("wiz-go");
      row.append(go);
    } else {
      row.append(btn("Open my budget", { kind: "good", onClick: () => {
        const budget = finishWizard({
          name: draft.name.trim() || "My Budget",
          accounts: draft.accounts,
          creditCards: draft.cards,
          groups: draft.groups,
          categories: draft.categories,
          ownerId: ctx.state.activeUserId,
        });
        ctx.finishSetup(budget);
      } }));
    }
    return row;
  };

  const paint = () => {
    const pct = (draft.step / (steps.length - 1)) * 100;
    const bar = h("div", { class: "wiz-bar" },
      h("div", { class: "wiz-steps" }, ...steps.map((s, i) => h("span", {
        class: i === draft.step ? "on" : i < draft.step ? "done" : "",
        text: s,
      }))),
      h("div", { class: "wiz-meter" }, h("i", { style: `width:${pct}%` })),
    );
    const body = h("div", { class: "wiz-body" });
    if (draft.step !== 0) body.append(h("div", { class: "wiz-h", text: steps[draft.step] }));
    const content = h("div", { class: "wiz-content" });
    body.append(content);
    const kids = [bar, body, footer()].filter(Boolean);
    shell.replaceChildren(...kids);
    if (draft.step === 0) welcome(content);
    else if (draft.step === 1) accounts(content);
    else if (draft.step === 2) cards(content);
    else if (draft.step === 3) categories(content);
    else done(content);
    const focus = draft.focus;
    draft.focus = null;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      if (focus) content.querySelector(`[data-focus="${focus}"]`)?.focus();
      else if (draft.step === 1) content.querySelector('[data-focus="acc-name"]')?.focus();
      else if (draft.step === 2) content.querySelector('[data-focus="cc-name"]')?.focus();
    }));
  };

  paint();
}
