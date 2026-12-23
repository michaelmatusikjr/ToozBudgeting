// Guide settings: six topic cards over the same settings; bigger jobs open their regular sheet or Settings section.
import { h, toast } from "../ui.js";
import { bankPushStatus, enableBankPush, disableBankPush, testBankPush } from "../push.js";
import { openPushPrefs } from "../views/settings/pushprefs.js";
import { APP_VERSION } from "../util.js";
import { deviceGet } from "../store.js";
import { requestPermission, scheduleLocal } from "../notify.js";
import { isIOS, isStandalone, canInstall, promptInstall } from "../pwa.js";
import { THEMES, resolveTheme } from "../theme.js";
import { LOOKS, lookSettings, setBudgetLook } from "../budgetlook.js";
import { hasBudgetAccess } from "../account.js";
import { openWhatsNew } from "../whatsnew.js";
import { openImport } from "../views/transactions/import.js";
import { openActivity } from "../views/activity.js";
import { openBankSheet } from "../views/bank.js";
import { openCustomTheme } from "../views/settings/appearance.js";
import { download, factoryReset, importFile, newBudget } from "../views/settings/data.js";
import { runResult } from "../search/screen.js";

// Device settings and the alert sign-up are read asynchronously; a card paints what was last read and repaints if it changed.
let known = null;
function read(ctx) {
  Promise.all([deviceGet("theme"), deviceGet("customTheme"), lookSettings(), bankPushStatus().catch(() => null)]).then(([theme, custom, looks, push]) => {
    const next = { theme: resolveTheme(theme || "standard"), custom, looks, push };
    if (JSON.stringify(next) === JSON.stringify(known)) return;
    known = next;
    if (ctx.nav === "guided") ctx.render();
  });
  return known;
}
const themeName = (k) => (!k ? "" : k.theme === "custom" ? "Your own" : (THEMES[k.theme] || THEMES.standard).name);
const perm = () => ("Notification" in window ? Notification.permission : "unsupported");
const alerts = () => ({ granted: "On", denied: "Blocked", unsupported: "Not available" })[perm()] || "Off";

/** The regular Settings screen, on its tab and scrolled to a section. */
function full(ctx, tab, section) {
  ctx.ui.settingsTab = tab;
  ctx.guideAway(() => runResult(ctx, { act: "setting", section }));
}
const who = (ctx) => (ctx.account?.token ? ctx.account.me?.user?.displayName || ctx.account.me?.user?.name || "Signed in" : "Guest");
const myBudgets = (ctx) => (ctx.state.budgets || []).filter((b) => !b.archived && hasBudgetAccess(ctx.account, b.id));

const card = (tab, title, picks, more) => ({ tab, title, picks, ...more });

export const SETTING_CARDS = {
  settings: (ctx, s) => card("Settings", "Settings", [
    { label: "Look", small: themeName(read(ctx)), to: { id: "setlook" } },
    { label: "Alerts", small: alerts(), to: { id: "setalerts" } },
    { label: "People", small: who(ctx), to: { id: "setpeople" } },
    { label: "Budgets", small: s.budget.name, to: { id: "setbudgets" } },
    { label: "Banks", small: ctx.account?.token ? "Bank sync" : "Sign in first", run: () => (ctx.account?.token ? openBankSheet(ctx) : full(ctx, "banks", "Bank sync")) },
    { label: "Backup & phone", to: { id: "setbackup" } },
    { label: "About", small: `v${APP_VERSION}`, to: { id: "setabout" } },
  ], { say: "What is it about?" }),

  setlook(ctx) {
    const k = read(ctx);
    return card("Look", "Look", [
      { label: "Theme colors", small: themeName(k), run: () => openCustomTheme(ctx, k?.theme || "standard", k?.custom) },
      ...LOOKS.map((l) => ({ label: l.label, small: k ? (k.looks[l.key] ? "On" : "Off") : "", run: async () => {
        await setBudgetLook(l.key, !(await lookSettings())[l.key]);
        ctx.render();
      } })),
    ]);
  },

  // The alert switches themselves are on this card; Settings has no one section that holds them all.
  setalerts(ctx) {
    const st = read(ctx)?.push;
    const on = st?.kind === "on" || st?.kind === "error";
    const note = st && !["on", "off"].includes(st.kind) ? st.text : null;
    return card("Alerts", "Alerts", [
      (on || st?.kind === "off") && { label: "New bank transactions", small: on ? "On" : "Off", run: async () => {
        const r = on ? await disableBankPush() : await enableBankPush();
        if (!r.ok) toast(r.message || "Couldn’t change notifications");
        ctx.render();
      } },
      st?.kind === "on" && { label: "Pause or choose budgets", run: () => openPushPrefs(ctx) },
      st?.kind === "on" && { label: "Send a test", run: async () => {
        const r = await testBankPush();
        toast(r.ok ? "Sent. It should arrive in a few seconds." : (r.message || "No devices got it. Turn alerts off and on again."));
      } },
      st?.kind === "signed-out" && { label: "Sign in", small: "For bank alerts", run: () => full(ctx, "account", "") },
      perm() === "default" && { label: "Allow on this phone", small: "Reminders", run: async () => {
        await requestPermission(); scheduleLocal(ctx.budget(), ctx.month); ctx.render();
      } },
    ], { say: note || `Notifications on this phone: ${alerts()}.` });
  },

  setpeople(ctx) {
    const inside = !!ctx.account?.token;
    const out = inside ? "Sign out" : "Back to sign in";
    return card("People", "People", [
      { label: inside ? "Your account" : "Your name", small: who(ctx), run: () => full(ctx, "account", "") },
      inside && { label: "Household", small: "Invite, roles", run: () => full(ctx, "account", "Household") },
      !inside && { label: "Sign in", small: "Sync and share", run: () => full(ctx, "account", "") },
      { label: out, run: () => full(ctx, "account", out) },
    ]);
  },

  setbudgets: (ctx, s) => card("Budgets", "Budgets", [
    { label: "Switch budget", small: s.budget.name, to: { id: "setswitch" } },
    !s.ro && { label: "New budget", run: () => newBudget(ctx) },
    { label: "Rename, share, archive", run: () => full(ctx, "budgets", "") },
    { label: "Payees", run: () => ctx.guideGo("payees") },
    ctx.account?.token && { label: "Activity history", run: () => ctx.guideAway(() => openActivity(ctx, {})) },
  ]),

  setswitch: (ctx, s) => card("Switch", "Which budget?", myBudgets(ctx).map((b) => ({
    label: b.name,
    small: b.id === s.budget.id ? "In use" : "",
    run: () => { if (b.id !== s.budget.id) ctx.commit({ ...ctx.state, activeBudgetId: b.id, setupComplete: true }); },
  }))),

  setbackup(ctx, s) {
    const err = h("div", { class: "set-budget-err" });
    return card("Backup & phone", "Backup & phone", [
      { label: "Save a backup", run: () => download(ctx) },
      { label: "Restore a backup", run: () => importFile(ctx, err) },
      !s.ro && { label: "Import a bank CSV", run: () => openImport(ctx) },
      { label: "Guide tab", small: "On", run: () => full(ctx, "device", "Guide tab (test)") },
      (canInstall() || (isIOS() && !isStandalone())) && { label: "Install app", run: async () => {
        if ((await promptInstall()).reason === "ios") full(ctx, "device", "This phone");
      } },
      { label: "Erase this phone", run: () => factoryReset(ctx) },
    ], { body: [err] });
  },

  setabout: () => card("About", `ToozBudget v${APP_VERSION}`, [
    { label: "What's new", run: () => openWhatsNew() },
    { label: "Privacy", run: () => window.open("./privacy.html", "_blank") },
    { label: "Terms", run: () => window.open("./terms.html", "_blank") },
  ]),
};
