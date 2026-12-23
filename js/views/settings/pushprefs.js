// Notification choices and their sheets.
import { h, openSheet, toast } from "../../ui.js";
import { api } from "../../account.js";

const HOUR = 3600000;
const PAUSES = [["", "Not paused"], ["1", "1 hour"], ["8", "8 hours"], ["24", "1 day"], ["168", "1 week"]];
const FRESH_MS = 15000;

let cache = null, owner = "", at = 0, loading = false;

/** The last prefs read (null until then); reads again when stale and repaints if they changed. */
export function currentPrefs(ctx) {
  const who = ctx.account?.token || "";
  if (who !== owner) { owner = who; cache = null; at = 0; }
  if (who && !loading && Date.now() - at > FRESH_MS) {
    loading = true;
    api("POST", "/push/prefs", {}).then((next) => {
      if (who !== owner || JSON.stringify(next) === JSON.stringify(cache)) return;
      cache = next;
      ctx.render();
    }).catch(() => {}).finally(() => { loading = false; at = Date.now(); });
  }
  return cache;
}

export async function savePrefs(ctx, change) {
  const before = cache;
  cache = { ...cache, ...change };
  ctx.render();
  try { cache = await api("POST", "/push/prefs", change); at = Date.now(); }
  catch { cache = before; toast("Couldn’t save. Try again."); }
  ctx.render();
}

const paused = (prefs) => prefs.pausedUntil > Date.now();
const until = (prefs) => new Date(prefs.pausedUntil).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
export const pauseLabel = (prefs) => (!prefs ? "" : paused(prefs) ? `Until ${until(prefs)}` : "Not paused");

const openBudgetList = (ctx) => (ctx.state.budgets || []).filter((b) => !b.archived);
export function budgetsLabel(ctx, prefs) {
  if (!prefs) return "";
  const all = openBudgetList(ctx);
  const on = all.filter((b) => !prefs.muted.includes(b.id)).length;
  return on === all.length ? "All budgets" : on ? `${on} of ${all.length}` : "None";
}

export function toggleRow(label, hint, checked, onChange, disabled = false) {
  const input = h("input", { type: "checkbox", class: "tx-xfer-input", checked, disabled, "aria-label": label });
  input.addEventListener("change", () => onChange(input.checked, input));
  return h("label", { class: `tx-xfer theme-night-toggle${checked ? " on" : ""}` },
    h("span", { class: "theme-night-label" }, h("span", { plain: label }), hint ? h("span", { class: "muted", text: hint }) : null),
    input, h("span", { class: "tx-xfer-track", "aria-hidden": "true" }, h("span", { class: "tx-xfer-knob" })));
}

export function openPause(ctx) {
  const prefs = currentPrefs(ctx);
  if (!prefs) { toast("Couldn’t load notification choices. Try again."); return; }
  openSheet({
    title: "Pause notifications",
    body: (host) => {
      const sel = h("select", { class: "input", "aria-label": "Pause notifications" },
        ...(paused(prefs) ? [h("option", { value: "keep", text: `Paused until ${until(prefs)}` })] : []),
        ...PAUSES.map(([v, t]) => h("option", { value: v, text: t })));
      sel.value = paused(prefs) ? "keep" : "";
      sel.addEventListener("change", () => { if (sel.value !== "keep") savePrefs(ctx, { pausedUntil: sel.value ? Date.now() + Number(sel.value) * HOUR : 0 }); });
      host.append(h("div", { class: "hint", text: "Silences bank syncs and household requests on all your devices." }), sel);
    },
  });
}

export function openPushBudgets(ctx) {
  const prefs = currentPrefs(ctx);
  if (!prefs) { toast("Couldn’t load notification choices. Try again."); return; }
  let muted = prefs.muted;
  openSheet({
    title: "Bank syncs for",
    body: (host) => host.append(
      h("div", { class: "hint", text: "Turned-off budgets still import their transactions; switch to that budget to see them." }),
      ...openBudgetList(ctx).map((b) => toggleRow(b.name, "", !muted.includes(b.id), (on, input) => {
        muted = on ? muted.filter((x) => x !== b.id) : [...new Set([...muted, b.id])];
        input.closest("label").classList.toggle("on", on);
        savePrefs(ctx, { muted });
      }))),
  });
}
