// Universal search screen: blurred page, field on top, ranked list; a tap opens the match.
import { h, closeAllModals } from "../ui.js";
import { uid, todayKey } from "../util.js";
import { listMembers, isHouseholdOwner } from "../account.js";
import { searchAll } from "./find.js";
import { openCategorySheet } from "../views/budget/catsheet.js";
import { categoryForm, openNote } from "../views/budget/category.js";
import { openGroup } from "../views/budget/sheets.js";
import { openDisplayName } from "../views/payees/sheets.js";
import { openActivity } from "../views/activity.js";
import { openTx, blankTxFilters } from "../views/transactions.js";
import { filterTxRows } from "../views/transactions/filters.js";

let current = null;
export const searchOpen = () => !!current;
export function closeSearch(now) { current?.close(now); }

let people = { at: 0, list: [] };
const PEOPLE_TTL = 10 * 60 * 1000;
async function loadPeople(ctx) {
  if (!isHouseholdOwner(ctx.account) || navigator.onLine === false) return [];
  if (Date.now() - people.at < PEOPLE_TTL) return people.list;
  try { people = { at: Date.now(), list: (await listMembers()).members || [] }; } catch { /* offline or not allowed: no people results */ }
  return people.list;
}

function goTx(ctx, { query = "", chips = [], filters = {} }) {
  ctx.go("transactions", {}); // an empty filter clears whatever was on
  ctx.ui.txFilter = { ...blankTxFilters(), ...filters };
  ctx.ui.txChips = chips.map((c) => ({ id: uid(), ...c }));
  ctx.ui.txQuery = query;
  ctx.ui.showReconciled = true;
  ctx.render();
}

const withIds = (budget, { query = "", chips = [], filters = {} }) => ({ act: "txList", label: query || chips[0]?.label || "Matches", query, chips, filters,
  ids: filterTxRows(budget, { query, chips, filters, showReconciled: true }).map((t) => t.id) });

/** Settings paints in steps, so wait for the card to exist before scrolling to it. */
function scrollToSection(title, tries = 20) {
  const el = [...document.querySelectorAll(".set-sec")].find((s) => s.querySelector(".sec-head-t")?.textContent === title);
  if (el) el.scrollIntoView({ block: "start", behavior: "smooth" });
  else if (tries) setTimeout(() => scrollToSection(title, tries - 1), 100);
}

export function runResult(ctx, go) {
  const budget = ctx.budget();
  switch (go.act) {
    case "category": {
      const cat = budget.categories.find((c) => c.id === go.id);
      if (cat) { ctx.go("budget"); openCategorySheet(ctx, cat, { categoryForm, openNote }); }
      break;
    }
    case "group": {
      const g = budget.categoryGroups.find((x) => x.id === go.id);
      if (g) { ctx.go("budget"); openGroup(ctx, g); }
      break;
    }
    case "payeeTx": goTx(ctx, { chips: [{ type: "payee", label: go.name, value: go.name }] }); break;
    case "payeeNames": openDisplayName(ctx, go.name); break;
    case "account": {
      const a = [...(budget.accounts || []), ...(budget.creditCards || [])].find((x) => x.id === go.id);
      goTx(ctx, { chips: [{ type: "account", label: a?.name || "Account", value: go.id }] });
      break;
    }
    case "person": openActivity(ctx, { person: go.user }); break;
    case "tx": {
      const tx = budget.transactions.find((t) => t.id === go.id);
      if (tx) openTx(ctx, tx);
      break;
    }
    case "txList": goTx(ctx, go); break;
    case "screen": ctx.go(go.nav); break;
    case "setting":
      if (go.section === "Notifications") ctx.ui.settingsTab = "alerts";
      ctx.go("settings"); scrollToSection(go.section); break;
    default: break;
  }
}

function rowEl(r, pick, sub) {
  const main = h("span", { class: "srch-main" }, r.tag && !sub ? h("span", { class: "srch-tag", text: r.tag }) : null,
    h("span", { class: "srch-label", text: r.label }), r.sub ? h("span", { class: "srch-sub", text: r.sub }) : null);
  const row = h("button", { type: "button", class: `srch-row${sub ? " srch-child" : ""}`, onclick: () => pick(r) }, main, r.detail ? h("span", { class: "srch-detail", text: r.detail }) : null);
  if (!r.names) return row;
  const names = h("button", { type: "button", class: "srch-names", text: "Names", "aria-label": `Names for ${r.label}`, onclick: () => pick({ go: r.names }) });
  return h("div", { class: "srch-pair" }, row, names);
}

export function openSearch(ctx, { instant } = {}) {
  if (current) { current.focus(); return; }
  closeAllModals();
  const fromGuide = ctx.nav === "guided";
  const open = (go) => {
    if (!fromGuide) runResult(ctx, go);
    else if (!ctx.guideOpen(go.act === "txList" && !go.ids ? withIds(ctx.budget(), go) : go)) ctx.guideAway(() => runResult(ctx, go));
  };
  const input = h("input", {
    class: "srch-input", type: "search", placeholder: "Search", autocomplete: "off", autocapitalize: "off", spellcheck: "false",
    enterkeyhint: "search", "aria-label": "Search the budget",
  });
  const list = h("div", { class: "srch-list", role: "list" });
  const card = h("div", { class: "srch-card" });
  const root = h("div", { class: `srch${instant ? " instant" : ""}`, role: "dialog", "aria-modal": "true", "aria-label": "Search" },
    h("div", { class: "srch-top" }, h("div", { class: "srch-field" }, input), h("button", { type: "button", class: "srch-cancel", text: "Cancel", onclick: () => close() })),
    list);
  document.body.append(root);

  const pick = (r) => { close(true); setTimeout(() => open(r.go), 40); };
  const paint = () => {
    list.replaceChildren();
    card.replaceChildren();
    const { rows, archived } = searchAll(ctx.budget(), input.value, { members: people.list, isOwner: isHouseholdOwner(ctx.account), today: todayKey() });
    if (!input.value.trim()) return;
    for (const r of rows) {
      if (r.kind === "note") { card.append(h("p", { class: "srch-note", text: r.label })); continue; }
      card.append(rowEl(r, pick));
      for (const c of r.children || []) card.append(rowEl(c, pick, true));
    }
    if (archived.length) card.append(h("details", { class: "srch-arch" }, h("summary", { text: `Archived (${archived.length})` }), ...archived.map((r) => rowEl(r, pick))));
    if (!rows.length && !archived.length) card.append(h("p", { class: "srch-note", text: "Nothing found." }));
    list.append(card);
  };
  let t = 0;
  input.addEventListener("input", () => { clearTimeout(t); t = setTimeout(paint, 60); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") input.blur(); });
  list.addEventListener("touchmove", () => { if (document.activeElement === input) input.blur(); }, { passive: true });
  const onKey = (e) => { if (e.key === "Escape") close(); };
  window.addEventListener("keydown", onKey);

  function close(now) {
    if (current?.root !== root) return;
    current = null;
    window.removeEventListener("keydown", onKey);
    if (now) { root.remove(); return; }
    root.classList.add("closing");
    setTimeout(() => root.remove(), 160);
  }
  current = { root, close, focus: () => input.focus() };
  input.focus();
  loadPeople(ctx).then((l) => { if (current?.root === root && l.length && input.value.trim()) paint(); });
}
