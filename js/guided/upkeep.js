// Guide restore, erase and resets.
import { row, link, primary, say, sub } from "./parts.js";
import { h, textInput, toast, confirmDialog } from "../ui.js";
import { importData } from "../store.js";
import { BANK_DEFAULTS, bankConfig, setBankConfig, bankHealth } from "../banksync.js";
import { download, importFile, undoErase, UNDO_RESTORE } from "../views/settings/data.js";
import { RESET_LISTS, resetToast } from "../views/payees/settings.js";
import { loaded, stale } from "./load.js";

const card = (tab, title, body, more) => ({ tab, title, tight: true, body: body.filter(Boolean), ...more });
const backup = (ctx) => link(["Save a backup first", () => download(ctx)]);

/** Choose the file, then confirm on a card. Nothing changes until that card's button. */
export const startRestore = (ctx) => importFile(ctx, null, (parsed) => {
  let data;
  try { data = importData(parsed); } catch (e) { toast(e.message || "Couldn't import that file"); return; }
  ctx.guideTo({ id: "restore", data, count: (data.budgets || parsed.budgets || []).length });
});

export const UPKEEP = {
  restore(ctx, s, p) {
    if (p.done) return null;
    return card("Restore", "Restore from backup?", [
      say(`This will replace everything currently in ToozBudget with this backup (${p.count} budget${p.count === 1 ? "" : "s"}).`),
      say(UNDO_RESTORE),
      primary("Restore backup", () => { p.done = true; ctx.restore(p.data); toast("Backup restored"); ctx.guideStart(); }),
      backup(ctx),
    ], { bar: "cancel" });
  },

  erase(ctx) {
    return card("Erase", "Erase this device?", [
      say(ctx.account?.token
        ? "This signs this device out and erases the budgets on this device, then reopens the setup wizard. Your household’s budget stays safe on the server."
        : "This permanently erases everything in this copy of ToozBudget (all budgets, accounts, transactions and settings) and reopens the setup wizard."),
      say(undoErase(ctx)),
      h("div", { class: "gd-edit" }, h("button", { type: "button", class: "btn danger block", text: "Erase everything", onclick: () => { ctx.guideStart(); ctx.reset(); } })),
      backup(ctx),
    ], { bar: "cancel" });
  },

  server(ctx, s, p) {
    const cfg = loaded(ctx, "server", bankConfig).data;
    if (!cfg) return card("Server", "Server address", [say("One moment…")], { bar: "cancel" });
    const input = textInput({ value: p.typed ?? cfg.serverUrl });
    input.setAttribute("aria-label", "Server address");
    input.addEventListener("input", () => { p.typed = input.value; });
    const use = async (url) => { await setBankConfig({ serverUrl: url }); stale("server"); toast("Saved"); ctx.guideBack(); };
    const check = async () => {
      await setBankConfig({ serverUrl: input.value });
      stale("server");
      const hl = await bankHealth();
      p.result = !hl.reachable ? `Can’t reach it: ${hl.error}` : hl.ok ? `Ready. Plaid ${hl.plaidEnv}.` : "Reachable, but the server is missing a setting.";
      ctx.render();
    };
    return card("Server", "Server address", [input, p.result ? say(p.result) : null, primary("Save", () => use(input.value)),
      link(["Check", check], ["Use default", () => use(BANK_DEFAULTS.serverUrl)])], { bar: "cancel" });
  },

  resets(ctx, s) {
    return card("Tidy up", "Reset lists", RESET_LISTS.map((list) =>
      row(list.label, String(list.items(s.budget).length), () => ctx.guideTo({ id: "resetlist", list: list.id }))), { bar: "back" });
  },

  resetlist(ctx, s, p) {
    const list = RESET_LISTS.find((l) => l.id === p.list);
    const items = list.items(s.budget);
    const one = (id) => { ctx.updateBudget((b) => list.one(b, id)); resetToast(ctx, list.oneToast, () => ctx.render()); };
    return card(list.label, list.label, [
      say(list.lede),
      list.add && !s.ro ? row("Add a word", "", () => ctx.guideTo({ id: "word" })) : null,
      ...items.map((it) => (s.ro ? sub(it.name) : row(it.name, "Reset", () => one(it.id), it.sub))),
      list.openName && items.length ? link(["Rename one instead", () => ctx.guideTo({ id: "plist" })]) : null,
      items.length ? null : say("Nothing here now."),
      !s.ro && items.length ? link(["Reset all", () => confirmDialog({ ...list.all, onConfirm: () => { ctx.updateBudget(list.allDo); resetToast(ctx, list.allToast, () => ctx.render()); } })]) : null,
    ], { bar: "back", tight: false });
  },

  word(ctx) {
    const input = textInput({ placeholder: "e.g. TST*" });
    input.setAttribute("aria-label", "Word to strip");
    const add = () => {
      const word = input.value.trim();
      if (!word) return;
      ctx.updateBudget((b) => {
        const words = b.mergeExcludeWords || [];
        return words.some((w) => w.toLowerCase() === word.toLowerCase()) ? b : { ...b, mergeExcludeWords: [...words, word] };
      });
      ctx.guideBack();
    };
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
    return card("Word", "Add a word", [input, primary("Add", add)], { bar: "cancel" });
  },
};
