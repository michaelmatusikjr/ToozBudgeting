// Settings › Banks › Bank alerts › Choose budgets / pause: which budgets send bank push alerts (the bell lists them all).
import { h, openSheet, toast } from "../../ui.js";
import { api } from "../../account.js";

const bankPushPrefs = (change) => api("POST", "/push/prefs", change || {});

const HOUR = 3600000;
const PAUSES = [["", "Not paused"], ["1", "1 hour"], ["8", "8 hours"], ["24", "1 day"], ["168", "1 week"]];

function toggleRow(label, hint, checked, onChange) {
  const input = h("input", { type: "checkbox", class: "tx-xfer-input", checked, "aria-label": label });
  input.addEventListener("change", () => onChange(input.checked, input));
  return h("label", { class: `tx-xfer theme-night-toggle${checked ? " on" : ""}` },
    h("span", { class: "theme-night-label" }, h("span", { plain: label }), hint ? h("span", { class: "muted", text: hint }) : null),
    input, h("span", { class: "tx-xfer-track", "aria-hidden": "true" }, h("span", { class: "tx-xfer-knob" })));
}

export async function openPushPrefs(ctx) {
  let prefs;
  try { prefs = await bankPushPrefs(); } catch { toast("Couldn’t load notification choices. Try again."); return; }
  const budgets = (ctx.state.budgets || []).filter((b) => !b.archived);
  openSheet({
    title: "Bank alerts",
    body: (host) => {
      const save = async (change) => {
        try { prefs = await bankPushPrefs(change); } catch { toast("Couldn’t save. Try again."); }
      };
      const paused = prefs.pausedUntil > Date.now();
      const sel = h("select", { class: "input", "aria-label": "Pause bank alerts" },
        ...(paused ? [h("option", { value: "keep", text: `Paused until ${new Date(prefs.pausedUntil).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" })}` })] : []),
        ...PAUSES.map(([v, t]) => h("option", { value: v, text: t })));
      sel.value = paused ? "keep" : "";
      sel.addEventListener("change", () => { if (sel.value !== "keep") save({ pausedUntil: sel.value ? Date.now() + Number(sel.value) * HOUR : 0 }); });
      host.append(
        h("div", { class: "hint", text: "Pause every bank alert on all your devices, or pick which budgets send them. Turned-off budgets still list their transactions in the bell; switch to that budget there to see them." }),
        h("div", { class: "field-label", text: "Pause alerts" }), sel,
        h("div", { class: "field-label", text: "Send alerts for" }),
        ...budgets.map((b) => toggleRow(b.name, "", !prefs.muted.includes(b.id), (on, input) => {
          const muted = on ? prefs.muted.filter((x) => x !== b.id) : [...new Set([...prefs.muted, b.id])];
          input.closest("label").classList.toggle("on", on);
          save({ muted });
        })),
      );
    },
  });
}
