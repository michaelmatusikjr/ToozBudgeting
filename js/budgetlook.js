// How the Budget's Available amounts read on this device (Settings › Appearance): color pills and spending bars.
import { deviceGet, deviceSet } from "./store.js";

export const LOOKS = [
  { key: "availPills", cls: "avail-pills", label: "Color behind Available", hint: "A green, amber, red or gray background behind each category's Available amount" },
  { key: "spendBars", cls: "spend-bars", label: "Spending bars", hint: "A thin bar under each category: how much of this month's money is spent" },
];

/** Both are on until turned off on this device. */
export const lookOn = (v) => v !== false;

export async function lookSettings() {
  const out = {};
  for (const l of LOOKS) out[l.key] = lookOn(await deviceGet(l.key));
  return out;
}

export async function applyBudgetLook() {
  const s = await lookSettings();
  for (const l of LOOKS) document.documentElement.classList.toggle(l.cls, s[l.key]);
}

let applied = false;
/** Once per page load, from the Budget's first render; Settings re-applies after a change. */
export function applyBudgetLookOnce() {
  if (applied) return;
  applied = true;
  applyBudgetLook();
}

export async function setBudgetLook(key, on) {
  await deviceSet(key, !!on);
  await applyBudgetLook();
}

/**
 * The share of a category's money spent this month (0–1), or null for no bar: nothing spent and not overspent.
 * Overspent is a full bar. Activity is the Budget snapshot's: spending positive, money in negative.
 */
export function spendFill(activity, available) {
  const spent = Math.max(0, Number(activity || 0));
  const avail = Number(available || 0);
  if (avail < -0.005) return 1;
  if (spent < 0.005) return null;
  return Math.min(1, spent / (spent + Math.max(0, avail)));
}
