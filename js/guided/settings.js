// Guide settings: six topic cards.
// Same settings; bigger jobs open their regular sheet or Settings section.
import { h, toast } from "../ui.js";
import { phoneState, sendTest, setPhone } from "../views/settings/alerts.js";
import { budgetsLabel, currentPrefs, openPause, openPushBudgets, pauseLabel, savePrefs } from "../views/settings/pushprefs.js";
import { APP_VERSION } from "../util.js";
import { GUIDE_LOOKS, currentLook, setLook } from "./looks.js";
import { deviceGet } from "../store.js";
import { isIOS, isStandalone, canInstall, promptInstall } from "../pwa.js";
import { THEMES, resolveTheme } from "../theme.js";
import { LOOKS, lookSettings, setBudgetLook } from "../budgetlook.js";
import { openWhatsNew } from "../whatsnew.js";
import { openCustomTheme } from "../views/settings/appearance.js";
import { download } from "../views/settings/data.js";
import { startRestore } from "./upkeep.js";
import { renderGoogleButton } from "../account.js";
import { guidedSetting } from "./index.js";

// Device settings and the alert sign-up are read asynchronously; a card paints what was last read and repaints if it changed.
let known = null;
function read(ctx) {
  Promise.all([deviceGet("theme"), deviceGet("customTheme"), lookSettings(), phoneState(ctx)]).then(([theme, custom, looks, phone]) => {
    const next = { theme: resolveTheme(theme || "standard"), custom, looks, phone };
    if (JSON.stringify(next) === JSON.stringify(known)) return;
    known = next;
    if (ctx.nav === "guided") ctx.render();
  });
  return known;
}
const themeName = (k) => (!k ? "" : k.theme === "custom" ? "Your own" : (THEMES[k.theme] || THEMES.standard).name);
const perm = () => ("Notification" in window ? Notification.permission : "unsupported");
const alerts = () => ({ granted: "On", denied: "Blocked", unsupported: "Not available" })[perm()] || "Off";

const who = (ctx) => (ctx.account?.token ? ctx.account.me?.user?.displayName || ctx.account.me?.user?.name || "Signed in" : "Guest");
const card = (tab, title, picks, more) => ({ tab, title, picks, ...more });

export const SETTING_CARDS = {
  settings: (ctx, s) => card("Settings", "Settings", [
    { label: "Look", small: currentLook().name, to: { id: "setlook" } },
    { label: "Alerts", small: alerts(), to: { id: "setalerts" } },
    { label: "People", small: who(ctx), to: { id: "setpeople" } },
    { label: "Budgets", small: s.budget.name, to: { id: "setbudgets" } },
    { label: "Banks", small: ctx.account?.token ? "Bank sync" : "Sign in first", to: { id: "setbanks" } },
    { label: "Backup & phone", to: { id: "setbackup" } },
    { label: "About", small: `v${APP_VERSION}`, to: { id: "setabout" } },
  ], { say: "What is it about?" }),

  setlook(ctx) {
    const k = read(ctx);
    const styles = GUIDE_LOOKS.map((l) => {
      const on = l.id === currentLook().id;
      const swatch = h("i", { class: "gd-swatch", "aria-hidden": "true" });
      swatch.style.background = l.swatch;
      return h("button", { type: "button", class: "gd-row", "aria-pressed": String(on), onclick: async () => {
        await setLook(l.id);
        ctx.ui.guidedPainted = false;
        ctx.render();
      } }, swatch, h("span", { class: "gd-grow" }, h("b", { text: l.name }), h("small", { text: l.hint })), h("span", { class: "gd-amt", text: on ? "In use" : "" }));
    });
    return card("Look", "Look", [
      { label: "Full app colors", small: themeName(k), run: () => openCustomTheme(ctx, k?.theme || "standard", k?.custom) },
      ...LOOKS.map((l) => ({ label: l.label, small: k ? (k.looks[l.key] ? "On" : "Off") : "", run: async () => {
        await setBudgetLook(l.key, !(await lookSettings())[l.key]);
        ctx.render();
      } })),
    ], { body: styles });
  },

  setalerts(ctx) {
    const st = read(ctx)?.phone;
    const inside = !!ctx.account?.token;
    const prefs = inside ? currentPrefs(ctx) : null;
    const flag = (v) => (v ? "On" : "Off");
    return card("Alerts", "Notifications", [
      prefs && { label: "Bank syncs", small: flag(prefs.bank !== false), run: () => savePrefs(ctx, { bank: prefs.bank === false }) },
      prefs && { label: "Household requests", small: flag(prefs.asks !== false), run: () => savePrefs(ctx, { asks: prefs.asks === false }) },
      prefs && { label: "Pause", small: pauseLabel(prefs), run: () => openPause(ctx) },
      prefs && { label: "Budgets", small: budgetsLabel(ctx, prefs), run: () => openPushBudgets(ctx) },
      st && { label: "This phone", small: flag(st.on), run: () => (st.can ? setPhone(ctx, !st.on) : toast(st.text)) },
      st?.ready && { label: "Send a test", run: sendTest },
      !inside && { label: "Sign in", small: "For bank syncs and requests", to: { id: "signin" } },
    ], { say: st?.text || "" });
  },

  setbackup(ctx, s) {
    return card("Backup & phone", "Backup & phone", [
      { label: "Save a backup", run: () => download(ctx) },
      { label: "Restore a backup", run: () => startRestore(ctx) },
      !s.ro && { label: "Import a bank CSV", to: { id: "csvacct", d: { rows: [], headers: [], accountId: "" } } },
      { label: "Guide tab", small: "On", to: { id: "guideswitch" } },
      (canInstall() || (isIOS() && !isStandalone())) && { label: "Install app", run: async () => {
        if ((await promptInstall()).reason === "ios") toast("On iPhone: Share, then Add to Home Screen.");
      } },
      { label: "Erase this phone", to: { id: "erase" } },
    ], {});
  },

  guideswitch: (ctx) => card("Guide tab", "Guide tab", [], { body: [guidedSetting(ctx)] }),

  signin(ctx) {
    if (ctx.account?.token) return null;
    const host = h("div", { class: "gsi-host" });
    const err = h("p", { class: "error", text: ctx.account?.signedOutReason || "" });
    setTimeout(() => renderGoogleButton(host, { onSignedIn: (acct) => ctx.accountSignedIn(acct), onError: (m) => { err.textContent = m; } }), 0);
    return card("Sign in", "Sign in to sync and share", [], { say: "Sign in with Google to use this budget on every phone and share it with your household.", body: [host, err] });
  },

  setabout: () => card("About", `ToozBudget v${APP_VERSION}`, [
    { label: "What's new", run: () => openWhatsNew() },
    { label: "Privacy", run: () => window.open("./privacy.html", "_blank") },
    { label: "Terms", run: () => window.open("./terms.html", "_blank") },
  ]),
};
