// Settings › Alerts tab.
import { h, btn, toast } from "../../ui.js";
import { bankPushStatus, enableBankPush, disableBankPush, testBankPush } from "../../push.js";
import { requestPermission, scheduleLocal } from "../../notify.js";
import { isIOS, isStandalone } from "../../pwa.js";
import { budgetsLabel, currentPrefs, openPause, openPushBudgets, pauseLabel, savePrefs, toggleRow } from "./pushprefs.js";

const perm = () => ("Notification" in window ? Notification.permission : "unsupported");
const SIGNED_OUT = {
  granted: "On for reminders. Sign in for bank syncs and household requests.",
  denied: "Blocked. Allow them in system settings.",
  default: "Off. Turn on for reminders while the app is open.",
  unsupported: "This browser can’t show notifications.",
};

/** The "this device" switch: { on, can, text, ready }. `ready` means the server can reach this device. */
export async function phoneState(ctx) {
  if (!ctx.account?.token) {
    const p = perm();
    const text = isIOS() && !isStandalone() ? "On iPhone, add ToozBudget to the Home Screen first." : SIGNED_OUT[p];
    return { on: p === "granted", can: p === "default", text, ready: false };
  }
  const st = await bankPushStatus().catch(() => ({ kind: "error", text: "Couldn’t check notifications." }));
  const on = st.kind === "on" || st.kind === "error";
  return { on, can: on || st.kind === "off", text: st.text, ready: st.kind === "on" };
}

export async function setPhone(ctx, on) {
  if (!ctx.account?.token) await requestPermission();
  else {
    const r = on ? await enableBankPush() : await disableBankPush();
    if (!r.ok) toast(r.message || "Couldn’t change notifications");
  }
  scheduleLocal(ctx.budget(), ctx.month);
  ctx.render();
}

export async function sendTest() {
  const r = await testBankPush();
  toast(r.ok ? "Sent. It should arrive in a few seconds." : (r.message || "No devices got it. Turn notifications off and on again."));
}

const row = (label, value, run) => h("button", { type: "button", class: "set-row set-row-btn", onclick: run },
  h("span", { text: label }), h("span", { class: "set-row-v", text: value ? `${value} ›` : "›" }));

export async function alertsSections(ctx) {
  const phone = await phoneState(ctx);
  const out = [["This device", h("div", { class: "set-card set-switches" },
    toggleRow("Notifications", phone.text, phone.on, (on, input) => { input.disabled = true; setPhone(ctx, on); }, !phone.can))]];
  if (!ctx.account?.token) return out;
  const prefs = currentPrefs(ctx);
  const kind = (key, label, hint) => toggleRow(label, hint, prefs ? prefs[key] !== false : true, (on) => savePrefs(ctx, { [key]: on }), !prefs);
  out.push(
    ["Tell me about", h("div", { class: "set-card set-switches" },
      kind("bank", "Bank syncs", "New and updated transactions"),
      kind("asks", "Household requests", "Someone asks you, or answers"))],
    ["Quiet", h("div", { class: "set-card set-rows" },
      row("Pause everything", pauseLabel(prefs), () => openPause(ctx)),
      row("Bank syncs for", budgetsLabel(ctx, prefs), () => openPushBudgets(ctx)))],
  );
  if (phone.ready) out.push(["", btn("Send a test notification", { block: true, kind: "ghost", onClick: sendTest })]);
  return out;
}
