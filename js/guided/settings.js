// Guide settings: six topic cards.
// Same settings; bigger jobs open their regular sheet or Settings section.
import { h, toast } from "../ui.js";
import { phoneState, sendTest, setPhone } from "../views/settings/alerts.js";
import { budgetsLabel, currentPrefs, openPause, openPushBudgets, pauseLabel, savePrefs } from "../views/settings/pushprefs.js";
import { APP_VERSION } from "../util.js";
import { GUIDE_LOOKS, currentLook, setLook } from "./looks.js";
import { replayOpening } from "./opening.js";
import { isIOS, isStandalone, canInstall, promptInstall } from "../pwa.js";
import { openWhatsNew } from "../whatsnew.js";
import { download } from "../views/settings/data.js";
import { startRestore } from "./upkeep.js";
import { renderGoogleButton } from "../account.js";
import { guidedSetting } from "./index.js";
import { primary, row, sub, swRow } from "./parts.js";

// The alert sign-up is read asynchronously; a card paints what was last read and repaints if it changed.
let known = null;
function read(ctx) {
  phoneState(ctx).then((phone) => {
    if (JSON.stringify(phone) === JSON.stringify(known)) return;
    known = phone;
    if (ctx.nav === "guided") ctx.render();
  });
  return known;
}
const perm = () => ("Notification" in window ? Notification.permission : "unsupported");
const alerts = () => ({ granted: "On", denied: "Blocked", unsupported: "Not available" })[perm()] || "Off";

const who = (ctx) => (ctx.account?.token ? ctx.account.me?.user?.displayName || ctx.account.me?.user?.name || "Signed in" : "Guest");
// A tile that opens something gets a ›.
const card = (tab, title, picks, more) => ({ tab, title, picks: picks.map((p) => p && { ...p, opens: p.opens ?? !!p.to }), ...more });

export const SETTING_CARDS = {
  settings: (ctx, s) => card("Settings", "Settings", [
    { label: "Look", small: currentLook().name, to: { id: "setlook" } },
    { label: "Alerts", small: alerts(), to: { id: "setalerts" } },
    { label: "People", small: who(ctx), to: { id: "setpeople" } },
    { label: "Budgets", small: s.budget.name, to: { id: "setbudgets" } },
    { label: "Banks", small: ctx.account?.token ? "Bank sync" : "Sign in first", to: { id: "setbanks" } },
    { label: "Backup & device", to: { id: "setbackup" } },
    { label: "About", small: `v${APP_VERSION}`, to: { id: "setabout" } },
  ], { say: "What is it about?" }),

  setlook(ctx) {
    const styles = GUIDE_LOOKS.map((l) => {
      const on = l.id === currentLook().id;
      const swatch = h("i", { class: "gd-swatch", "aria-hidden": "true" });
      swatch.style.background = l.swatch;
      return h("button", { type: "button", class: "gd-row", "aria-pressed": String(on), onclick: async () => {
        await setLook(l.id);
        // Straight to Start, to show the new look opening.
        replayOpening();
        ctx.guideHome();
        ctx.ui.guidedPainted = false;
        ctx.render();
      } }, swatch, h("span", { class: "gd-grow" }, h("b", { text: l.name }), h("small", { text: l.hint })), h("span", { class: "gd-amt", text: on ? "In use" : "" }));
    });
    return card("Look", "Look", [], { body: styles });
  },

  setalerts(ctx) {
    const st = read(ctx);
    const inside = !!ctx.account?.token;
    const prefs = inside ? currentPrefs(ctx) : null;
    return card("Alerts", "Notifications", [], { tight: true, body: [
      st && swRow("This device", st.on && st.ready ? "Gets notifications, even with the app closed" : st.text, st.on, () => (st.can ? setPhone(ctx, !st.on) : toast(st.text)), !st.can),
      prefs && sub("Tell me about"),
      prefs && swRow("Bank syncs", "New and updated bank transactions. Off still imports them.", prefs.bank !== false, () => savePrefs(ctx, { bank: prefs.bank === false })),
      prefs && swRow("Household requests", "Someone asks you to handle something, or answers you", prefs.asks !== false, () => savePrefs(ctx, { asks: prefs.asks === false })),
      prefs && sub("Quiet"),
      prefs && row("Pause", pauseLabel(prefs), () => openPause(ctx), "Silences both on all your devices"),
      prefs && row("Bank syncs for", budgetsLabel(ctx, prefs), () => openPushBudgets(ctx), "Which budgets send bank sync notices"),
      !inside && row("Sign in", "", () => ctx.guideTo({ id: "signin" }), "For bank syncs and requests"),
      st?.ready && primary("Send a test to my devices", sendTest),
    ].filter(Boolean) });
  },

  setbackup(ctx, s) {
    return card("Backup & device", "Backup & device", [
      { label: "Save a backup", run: () => download(ctx) },
      { label: "Restore a backup", opens: true, run: () => startRestore(ctx) },
      !s.ro && { label: "Import a bank CSV", to: { id: "csvacct", d: { rows: [], headers: [], accountId: "" } } },
      { label: "Guide tab", to: { id: "guideswitch" } },
      (canInstall() || (isIOS() && !isStandalone())) && { label: "Install app", run: async () => {
        if ((await promptInstall()).reason === "ios") toast("On iPhone: Share, then Add to Home Screen.");
      } },
      { label: "Erase this device", to: { id: "erase" } },
    ], {});
  },

  guideswitch: (ctx) => card("Guide tab", "Guide tab", [], { body: [guidedSetting(ctx)] }),

  signin(ctx) {
    if (ctx.account?.token) return null;
    const host = h("div", { class: "gsi-host" });
    const err = h("p", { class: "error", text: ctx.account?.signedOutReason || "" });
    setTimeout(() => renderGoogleButton(host, { onSignedIn: (acct) => ctx.accountSignedIn(acct), onError: (m) => { err.textContent = m; } }), 0);
    return card("Sign in", "Sign in to sync and share", [], { say: "Sign in with Google to use this budget on every device and share it with your household.", body: [host, err] });
  },

  setabout: () => card("About", `ToozBudget v${APP_VERSION}`, [
    { label: "What's new", opens: true, run: () => openWhatsNew(undefined, (note) => !note.full) },
    { label: "Privacy", opens: true, run: () => window.open("./privacy.html", "_blank") },
    { label: "Terms", opens: true, run: () => window.open("./terms.html", "_blank") },
  ]),
};
