// Guide categories and groups.
import { h, btn, confirmModal, openPad, textInput, toast } from "../ui.js";
import { openIconPicker } from "../ui/iconpicker.js";
import { link, primary, row, say, sub } from "./parts.js";
import { fmt, monthLabel, toTitleCase, monthKey } from "../util.js";
import { addCategory, addGroup, cardKeeps, deleteCategory, deleteGroup, renameGroup, setMonthNote } from "../mutate.js";
import { goalFor, goalHistoryLines } from "../goalhistory.js";
import { describeGoal, goalChangeLines } from "../goalnotes.js";
import { CARD_KEEPS, GOAL_TYPES, ROLLOVER_OPTS, noteOf, reorderHandle, sortKey } from "../views/budget/shared.js";
import { categorySettings, saveCategory } from "../views/budget/catsave.js";
import { overBy, toggleArchive, withUndo } from "../views/budget/move.js";
import { startCover } from "./cover.js";

const CARD_GROUP = "Credit Card Payments";
const choice = (label, on, run, hint) => row(label, on ? "✓" : "", run, hint);

const groupsOf = (budget) => [...(budget.categoryGroups || [])].sort(sortKey);
const catsIn = (budget, groupId) => (budget.categories || []).filter((c) => c.groupId === groupId && !c.archived).sort(sortKey);
const groupName = (budget, id) => budget.categoryGroups.find((g) => g.id === id)?.name || "None";
const goalText = (goal) => (goal?.type ? describeGoal(goal) : "");

function input(label, value, placeholder, save) {
  const el = textInput({ value, placeholder });
  el.setAttribute("aria-label", label);
  el.setAttribute("autocapitalize", "words");
  el.addEventListener("keydown", (e) => { if (e.key === "Enter") save(el.value); });
  return el;
}

/** Saves one change over the category as it is now, with Undo. False when it couldn't. */
function change(ctx, id, patch, message = "Saved") {
  const cat = ctx.budget().categories.find((c) => c.id === id);
  if (!cat) return false;
  let error = "";
  withUndo(ctx, message, () => { error = saveCategory(ctx, cat, { ...categorySettings(cat, ctx.month), ...patch }); });
  if (error) toast(error);
  return !error;
}

export const startCategory = (ctx, groupId) => ctx.guideTo({ id: "caddname", d: { name: "", groupId, depth: ctx.guideDepth() } });

function create(ctx, d, groupId) {
  const res = addCategory(ctx.budget(), { name: d.name, groupId, rollover: "rollover" });
  if (res.error) { toast(res.error); return; }
  d.done = true;
  withUndo(ctx, `Added ${res.cat.name}`, () => ctx.updateBudget(() => res.budget));
  ctx.guideCut(d.depth);
  ctx.guideTo({ id: "cedit", cat: res.cat.id });
}

// Each card repaints from the budget and goes away if its category has.
const card = (build) => (ctx, s, p) => {
  const c = s.budget.categories.find((x) => x.id === p.cat);
  if (!c || s.ro || p.d?.done) return null;
  const made = build(ctx, s, p, c, categorySettings(c, s.month));
  return made && { tight: true, ...made };
};

export const CATEGORIES = {
  cats(ctx, s) {
    const archived = s.budget.categories.filter((c) => c.archived).length;
    return {
      tab: "Categories",
      title: "Categories and goals",
      body: groupsOf(s.budget).flatMap((g) => {
        const cats = catsIn(s.budget, g.id);
        if (!cats.length && g.name === "Uncategorized") return [];
        return [
          h("button", { type: "button", class: "gd-day gd-group", onclick: () => { if (!s.ro) ctx.guideTo({ id: "gedit", group: g.id }); } }, h("span", { text: g.name }), s.ro ? null : h("span", { text: "Edit ›" })),
          ...cats.map((c) => row(c.name, "", () => ctx.guideTo(s.ro ? { id: "cat", cat: c.id } : { id: "cedit", cat: c.id }), goalText(goalFor(c, s.month)))),
        ];
      }),
      shortcuts: [
        !s.ro && { label: "New category", run: () => startCategory(ctx) },
        !s.ro && { label: "Add a group", to: { id: "gadd" } },
        !s.ro && { label: "Change the order", to: { id: "corder" } },
        archived && { label: `Archived (${archived})`, to: { id: "carch" } },
      ],
    };
  },

  carch: (ctx, s) => {
    const list = s.budget.categories.filter((c) => c.archived);
    return { tab: "Archived", title: "Archived", body: list.length ? list.map((c) => row(c.name, "", () => ctx.guideTo({ id: "archived", cat: c.id }))) : [say("Nothing is archived.")] };
  },

  cedit: card((ctx, s, p, c, now) => {
    const to = (id) => () => ctx.guideTo({ id, cat: c.id });
    const used = (s.budget.transactions || []).some((t) => t.categoryId === c.id || t.splits?.some((x) => x.categoryId === c.id));
    const note = noteOf(s.budget, s.month, c);
    const keeps = cardKeeps(s.budget, c);
    const rollover = ROLLOVER_OPTS.find((o) => o.value === now.rollover)?.title || "";
    return {
      bar: "back", tab: c.name,
      tight: false,
      kicker: c.archived ? "Archived category" : "Category",
      title: c.name,
      body: [
        row("Name", "", to("cname")),
        row("Drawing", now.icon ? "Change" : "Choose", () => openIconPicker(now.icon, (icon) => change(ctx, c.id, { icon }))),
        c.creditCardId || c.archived ? null : row("Group", groupName(s.budget, c.groupId), to("cgroup")),
        c.creditCardId ? null : row("Goal", "", to("cgoal"), goalText(now.goal) || "No goal"),
        c.creditCardId ? null : row("Leftover money", "", to("croll"), now.goal?.type === "date" ? "Rolls over up to the goal" : rollover),
        c.creditCardId ? null : row("Days of buffer", now.bufferAlways ? "✓" : "", () => change(ctx, c.id, { bufferAlways: !now.bufferAlways }), now.bufferAlways ? "Always counted" : "Large purchases can be left out"),
        row("Note", "", to("cnote"), now.note),
        row(`Note for ${monthLabel(s.month)}`, "", to("cmonth"), note),
        primary("Done", () => ctx.guideBack()),
        keeps.archive && !c.archived ? say(CARD_KEEPS) : link([c.archived ? "Restore category" : "Archive category", () => {
          if (toggleArchive(ctx, c, () => ctx.guideTo({ id: "carchive", cat: c.id }))) ctx.guideBack();
        }]),
        keeps.delete ? null : used ? say("It has transactions, so it can be archived but not deleted.") : link(["Delete category", async () => {
          if (!await confirmModal({ title: `Delete ${c.name}?`, body: "Its goal and notes go too. Money assigned to it goes back to Ready to Assign.", yes: "Delete", danger: true })) return;
          withUndo(ctx, `Deleted ${c.name}`, () => ctx.updateBudget((b) => deleteCategory(b, c.id)));
        }]),
      ].filter(Boolean),
    };
  }),

  // Only an overspent category stops here on its way to the archive.
  carchive: card((ctx, s, p, c) => {
    const over = overBy(s.budget, c.id);
    return over && { bar: "cancel", tab: "Archive", kicker: c.name, title: `${fmt(over.need)} over`,
      body: [say("Cover it first, then you can archive it."), primary("Cover it", () => startCover(ctx))] };
  }),

  cname: card((ctx, s, p, c) => {
    const save = (value) => { if (change(ctx, c.id, { name: value })) ctx.guideBack(); };
    const el = input("Category name", c.name, "", save);
    return { bar: "cancel", tab: "Name", kicker: c.name, title: "Name", body: [el, primary("Save", () => save(el.value))] };
  }),

  cgroup: card((ctx, s, p, c) => ({
    bar: "back", tab: "Group",
    tight: false,
    kicker: c.name,
    title: "Which group?",
    body: groupsOf(s.budget).filter((g) => g.name !== CARD_GROUP).map((g) => choice(g.name, g.id === c.groupId, () => {
      if (g.id !== c.groupId && !change(ctx, c.id, { groupId: g.id }, `Moved to ${g.name}`)) return;
      ctx.guideBack();
    })),
  })),

  cgoal: card((ctx, s, p, c, now) => {
    const pick = (type) => {
      if (!type) {
        if (now.goal?.type) change(ctx, c.id, { goal: null }, "Goal removed");
        ctx.guideBack();
        return;
      }
      const same = now.goal?.type === type;
      const d = { type, target: now.goal?.target || 0, date: same ? now.goal.targetDate || "" : "" };
      openPad({ title: type === "monthly" ? "Amount each month" : "Total to save", value: d.target, onCommit: (n) => {
        if (!Math.abs(n)) return;
        d.target = Math.abs(n);
        ctx.guideTo({ id: "cgoalcheck", cat: c.id, d });
      } });
    };
    const history = [...goalHistoryLines(c), ...goalChangeLines(c).slice().reverse()];
    return {
      bar: "back", tab: "Goal",
      tight: false,
      kicker: c.name,
      title: "What kind of goal?",
      say: `Changes count from ${monthLabel(s.month)} on. Earlier months keep theirs.`,
      body: [
        ...GOAL_TYPES.map((t) => choice(t.label, (now.goal?.type || "") === t.value, () => pick(t.value), t.desc)),
        history.length ? sub("Goal history") : null,
        ...history.map(say),
      ].filter(Boolean),
    };
  }),

  cgoalcheck: card((ctx, s, p, c) => {
    const { d } = p;
    const byDate = d.type === "date";
    const month = h("input", { type: "month", value: d.date, min: s.month, "aria-label": "Target month" });
    month.addEventListener("change", () => { d.date = month.value; ctx.render(); });
    const save = () => {
      if (byDate && !d.date) { toast("Choose the month to reach it by."); return; }
      if (byDate && d.date < monthKey()) { toast("Choose this month or a later one."); return; }
      if (!change(ctx, c.id, { goal: { type: d.type, target: d.target, ...(byDate ? { targetDate: d.date } : {}) } }, "Goal saved")) return;
      d.done = true;
      // Back past the goal type card to the category, or straight back when a passed date led here.
      if (p.one) ctx.guideBack(); else ctx.guideCut(ctx.guideDepth() - 2);
    };
    return {
      bar: "flow", tab: "Check",
      kicker: c.name,
      title: fmt(d.target),
      body: [
        row("Goal", GOAL_TYPES.find((t) => t.value === d.type).label, () => ctx.guideBack()),
        row(d.type === "monthly" ? "Each month" : "Total", fmt(d.target), () => openPad({ title: "Amount", value: d.target, onCommit: (n) => { if (Math.abs(n)) { d.target = Math.abs(n); ctx.render(); } } })),
        byDate ? h("label", { class: "gd-row gd-date" }, h("span", { text: "By" }), h("span", { class: "gd-amt", text: `${d.date ? monthLabel(d.date) : "Choose"}\u00a0›` }), month) : null,
        primary("Save goal", save),
      ].filter(Boolean),
    };
  }),

  croll: card((ctx, s, p, c, now) => {
    const goal = now.goal?.type;
    if (goal === "date") return { bar: "back", tab: "Leftover", kicker: c.name, title: "Leftover money", body: [say("With a by-month goal, leftover money rolls over up to the goal and the rest returns to Ready to Assign.")] };
    const floor = goal === "savings" ? now.goal.target || 0 : 0;
    const done = (patch) => { if (change(ctx, c.id, patch)) ctx.guideBack(); };
    const limit = () => openPad({ title: floor ? `Most to keep, at least ${fmt(floor)}` : "Most to keep", value: Math.max(now.rolloverMax, floor), onCommit: (n) => { if (Math.abs(n) || floor) done({ rollover: "max", rolloverMax: Math.max(Math.abs(n), floor) }); } });
    return {
      bar: "back",
      tab: "Leftover",
      tight: false,
      kicker: c.name,
      title: "Leftover money",
      body: ROLLOVER_OPTS.filter((o) => goal !== "savings" || o.value !== "return").map((o) => choice(o.title, now.rollover === o.value,
        () => (o.value === "max" ? limit() : done({ rollover: o.value })),
        o.value === "max" && now.rollover === "max" ? `Up to ${fmt(now.rolloverMax)}` : o.desc)),
    };
  }),

  cnote: card((ctx, s, p, c, now) => {
    const ta = h("textarea", { class: "input", rows: "5", "aria-label": "Note", placeholder: "Add a note about this category..." });
    ta.value = now.note;
    return { bar: "cancel", tab: "Note", kicker: c.name, title: "Note", body: [ta, primary("Save", () => { if (change(ctx, c.id, { note: ta.value })) ctx.guideBack(); })] };
  }),

  cmonth: card((ctx, s, p, c) => {
    const ta = h("textarea", { class: "input", rows: "4", "aria-label": "Month note" });
    ta.value = noteOf(s.budget, s.month, c);
    return {
      bar: "cancel", tab: "Month note",
      kicker: c.name,
      title: `Note for ${monthLabel(s.month)}`,
      body: [ta, primary("Save", () => {
        const month = s.month;
        withUndo(ctx, "Saved", () => ctx.updateBudget((b) => setMonthNote(b, month, c.id, ta.value)));
        ctx.guideBack();
      })],
    };
  }),

  caddname(ctx, s, p) {
    const { d } = p;
    if (s.ro || d.done) return null;
    const next = (value) => {
      const name = toTitleCase(value.trim());
      if (!name) { toast("Type a name."); return; }
      if (s.budget.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) { toast(`A category named "${name}" already exists.`); return; }
      d.name = name;
      if (d.groupId) create(ctx, d, d.groupId);
      else ctx.guideTo({ id: "caddgroup", d });
    };
    const el = input("Category name", d.name, "e.g. Coffee", next);
    el.addEventListener("input", () => { d.name = el.value; });
    return { tab: "New", tight: true, kicker: "New category", title: "What's it called?", body: [el, primary(d.groupId ? "Create category" : "Next", () => next(el.value))], opened: () => el.focus() };
  },

  caddgroup(ctx, s, p) {
    const { d } = p;
    if (s.ro || d.done) return null;
    return { tab: "Group", kicker: d.name, title: "Which group?", body: groupsOf(s.budget).filter((g) => g.name !== CARD_GROUP).map((g) => row(g.name, "", () => create(ctx, d, g.id))) };
  },

  gadd(ctx, s) {
    if (s.ro) return null;
    const save = (value) => {
      const next = addGroup(ctx.budget(), value);
      if (next === ctx.budget()) { toast(value.trim() ? "That group already exists." : "Type a name."); return; }
      withUndo(ctx, "Group added", () => ctx.updateBudget(() => next));
      ctx.guideBack();
    };
    const el = input("Group name", "", "e.g. Kids, Business, Medical", save);
    return { bar: "cancel", tab: "New group", tight: true, kicker: "New group", title: "What's it called?", body: [el, primary("Add group", () => save(el.value))], opened: () => el.focus() };
  },

  gedit(ctx, s, p) {
    const g = s.budget.categoryGroups.find((x) => x.id === p.group);
    if (!g || s.ro) return null;
    const cats = catsIn(s.budget, g.id);
    // These two are how the app finds the group, so they keep their names.
    const fixed = g.name === CARD_GROUP || g.name === "Uncategorized";
    const save = (value) => {
      const next = renameGroup(ctx.budget(), g.id, value);
      if (toTitleCase(value.trim()) === g.name) { ctx.guideBack(); return; }
      if (next === ctx.budget()) { toast(value.trim() ? "That group already exists." : "Type a name."); return; }
      withUndo(ctx, "Saved", () => ctx.updateBudget(() => next));
      ctx.guideBack();
    };
    const el = input("Group name", g.name, "", save);
    return {
      bar: "back", tab: g.name,
      kicker: "Category group",
      title: g.name,
      body: [
        fixed ? null : el,
        fixed ? null : primary("Save name", () => save(el.value)),
        ...cats.map((c) => row(c.name, "", () => ctx.guideTo({ id: "cedit", cat: c.id }))),
        g.name === CARD_GROUP ? null : link(["New category here", () => startCategory(ctx, g.id)]),
        fixed ? null : link(["Delete group", async () => {
          if (!await confirmModal({ title: `Delete ${g.name}?`, body: cats.length ? "Its categories move to Uncategorized." : "It has no categories.", yes: "Delete", danger: true })) return;
          withUndo(ctx, `Deleted ${g.name}`, () => ctx.updateBudget((b) => deleteGroup(b, g.id)));
        }]),
      ].filter(Boolean),
    };
  },

  corder(ctx, s) {
    if (s.ro) return null;
    return {
      bar: "back", tab: "Order",
      title: "Change the order",
      say: "Drag ≡ to move a category or a whole group.",
      body: [h("div", { class: "bud-groups gd-order" }, ...groupsOf(s.budget).map((g) => {
        const cats = catsIn(s.budget, g.id);
        if (!cats.length && g.name === "Uncategorized") return null;
        return h("section", { class: "bud-group", "data-group-id": g.id },
          h("div", { class: "bud-group-h arr-row", "data-dnd-grouphdr": g.id }, h("span", { class: "bud-group-name", text: g.name }), reorderHandle(ctx, "group", g.id, g.name)),
          ...cats.map((c) => h("div", { class: "bud-cat arr-row", "data-dnd-cat": c.id, "data-dnd-group": g.id }, h("span", { class: "arr-name", text: c.name }), reorderHandle(ctx, "category", c.id, c.name))));
      }).filter(Boolean)), primary("Done", () => ctx.guideBack())],
    };
  },
};
