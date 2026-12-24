// Guide Banks cards: each bank, where its accounts go, connect, disconnect and the sync options.
import { h, confirmModal, toast } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { formatTime } from "../time.js";
import { bankSettings, setBankSettings } from "../bankmap.js";
import { bankState, bankAccess, listItems, rememberItems, disconnectItem, plainBankError } from "../banksync.js";
import { STATUS, goneAccounts, chooseTarget, startLink, editServer } from "../views/bank.js";
import { row, link, primary, say, fact } from "./parts.js";
import { loaded, stale } from "./load.js";

const card = (tab, title, body, more) => ({ tab, title, tight: true, keep: true, body: body.filter(Boolean), ...more });
const key = (ctx) => `banks:${ctx.account?.me?.user?.id}`;
const banks = (ctx) => loaded(ctx, key(ctx), async () => {
  const access = await bankAccess();
  const s = await bankState();
  let data = s.items || { items: [], used: 0, cap: 10 };
  let offline = "";
  try { data = await listItems(); rememberItems(ctx, data.items); } catch (e) { offline = plainBankError(e); }
  return { access, data, offline, syncError: s.error || "", lastPull: s.lastPull || 0, waiting: s.waitingAccounts || {}, someWaiting: !!s.waiting };
});
const again = (ctx) => () => { stale(key(ctx)); ctx.render(); };

const statusOf = (item) => (item.newAccounts && item.status === "ok" ? "New accounts" : STATUS[item.status]?.[0] || "Needs attention");

export const BANKS = {
  setbanks(ctx, s) {
    if (!ctx.account?.token) {
      return card("Banks", "Banks", [say("Sign in first. Bank sync uses your household sign-in."), primary("Sign in", () => ctx.guideTo({ id: "psignin" }))]);
    }
    const state = banks(ctx);
    const d = state.data;
    if (!d) return card("Banks", "Banks", [say(state.error || "Loading banks…")]);
    const owner = d.access.canManage;
    const { items = [], used, cap } = d.data;
    const waiting = Object.values(d.waiting).reduce((a, b) => a + b, 0);
    const full = used >= cap;
    return card("Banks", "Banks", [
      d.offline || d.syncError ? say(d.offline || d.syncError) : null,
      !items.length ? say(owner ? "Connect a bank to bring new transactions in on their own." : "No banks connected yet. A household owner can connect them.") : null,
      ...items.map((i) => row(i.institution || "Bank", statusOf(i), () => ctx.guideTo({ id: "bbank", item: i.itemId }))),
      waiting ? say(`${waiting} transaction${waiting === 1 ? " is" : "s are"} waiting until ${owner ? "you choose where" : "an owner chooses where"} ${waiting === 1 ? "it goes" : "they go"}. Open the bank to choose.`)
        : d.someWaiting ? say("Some transactions are waiting until an owner chooses an account.") : null,
      owner ? primary(full ? "No free bank logins left" : "Connect a bank", async () => {
        if (full || d.offline) { toast(d.offline || "Every free bank login is used."); return; }
        if (!await confirmModal({ title: "Connect a bank?", body: `This uses 1 of your ${cap} free bank logins (${cap - used} left), and it can’t be given back. Connect each bank once. Start with your main bank.`, yes: "Continue" })) return;
        startLink(ctx, null, d.data, again(ctx));
      }) : say(d.access.canApply ? "Only a household owner can connect banks or choose where accounts go." : "You have view-only access to bank sync."),
      owner ? say(`${used} of ${cap} free bank logins used. Use Reconnect to fix a bank instead of adding it again.`) : null,
      d.lastPull ? say(`Last checked ${formatTime(d.lastPull)}.`) : null,
      link(...[owner && !s.ro && ["Options", () => ctx.guideTo({ id: "bopts" })], ["Server address", () => editServer(again(ctx))]].filter(Boolean)),
    ]);
  },

  bbank(ctx, s, p) {
    const state = banks(ctx);
    if (!state.data) return card("Bank", "Bank", [say(state.error || "Loading…")]);
    const d = state.data;
    const item = d.data.items.find((i) => i.itemId === p.item);
    if (!item) return null;
    const owner = d.access.canManage;
    const settings = bankSettings(s.budget);
    const places = [
      { value: "skip", label: "Don’t bring these in" },
      ...(s.budget.accounts || []).filter((x) => !x.archived).map((x) => ({ value: x.id, label: x.name, group: "Accounts" })),
      ...(s.budget.creditCards || []).filter((x) => !x.archived).map((x) => ({ value: x.id, label: x.name, group: "Cards" })),
    ];
    const accounts = [...(item.accounts || []), ...goneAccounts(item, settings)].map((a) => {
      const target = settings.accounts[a.id]?.target || "";
      const n = d.waiting[a.id] || 0;
      const hint = n ? `${n} waiting for this choice` : a.gone ? "Your bank no longer shares this account" : "";
      const name = `${a.name}${a.mask ? ` ••${a.mask}` : ""}`;
      return row(name, places.find((o) => o.value === target)?.label || "Choose", () => {
        if (!owner) { toast("Only a household owner can change this."); return; }
        openPicker({ title: `Where do ${name} transactions go?`, options: places, value: target, noKeyboard: true, onPick: async (v) => {
          if (!v) return;
          await chooseTarget(ctx, item, a, v);
          again(ctx)();
        } });
      }, hint);
    });
    const needs = item.status !== "ok" || item.newAccounts;
    const reconnect = () => startLink(ctx, item.itemId, d.data, again(ctx));
    return card(item.institution || "Bank", item.institution || "Bank", [
      fact(["Status", statusOf(item)]),
      item.lastSyncAt ? fact(["Last update", formatTime(item.lastSyncAt)]) : say("Waiting for the first transactions from the bank."),
      item.consentExpiresAt ? fact(["Access ends", formatTime(item.consentExpiresAt, { hour: undefined, minute: undefined })]) : null,
      item.newAccounts ? say("The bank has new accounts. Reconnect to add them.") : null,
      ...accounts,
      owner && needs ? primary("Reconnect", reconnect) : null,
      owner ? link(...[!needs && ["Reconnect", reconnect], ["Disconnect", async () => {
        if (!await confirmModal({ title: `Disconnect ${item.institution}?`, body: "Transactions already in your budget stay. The free bank login it used doesn’t come back, so only do this if you’re done with this bank.", yes: "Disconnect", danger: true })) return;
        try { await disconnectItem(item.itemId); toast("Disconnected"); stale(key(ctx)); ctx.guideBack(); } catch (e) { toast(plainBankError(e)); }
      }]].filter(Boolean)) : null,
    ]);
  },

  bopts(ctx, s) {
    const settings = bankSettings(s.budget);
    const cut = h("input", { type: "date", value: settings.cutover, "aria-label": "Bring in transactions from" });
    cut.addEventListener("change", () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(cut.value)) return;
      ctx.updateBudget((b) => setBankSettings(b, { cutover: cut.value }));
      toast("Saved. Only transactions on or after that day come in.");
    });
    return card("Options", "Bank options", [
      h("label", { class: "gd-row gd-date" }, h("span", { text: "Bring in from" }), h("span", { class: "gd-amt", text: `${settings.cutover ? formatTime(new Date(`${settings.cutover}T12:00:00`).getTime(), { hour: undefined, minute: undefined }) : "Choose"} ›` }), cut),
      row("Pending transactions", settings.includePending ? "Included" : "Left out", () => ctx.updateBudget((b) => setBankSettings(b, { includePending: !settings.includePending })), "They show up early and update when they post"),
    ], { bar: "back" });
  },
};
