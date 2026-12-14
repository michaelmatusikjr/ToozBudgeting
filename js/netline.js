// The quiet line under the header while this device is offline or has changes waiting to reach the household.
import { syncStatus, onSyncChange } from "./sync.js";

/** The words for the line, or "" when there's nothing to say. Guests have nothing to sync. */
export function netText(st, signedIn) {
  if (!signedIn) return "";
  const n = st.pending || 0;
  const waiting = n ? `${n.toLocaleString("en-US")} change${n === 1 ? "" : "s"} waiting to sync` : "";
  if (st.offline) return waiting ? `Offline · ${waiting}` : "Offline · changes save on this device";
  if (waiting && st.error && !st.busy) return waiting;
  return "";
}

let host = null;
let signedIn = () => false;
const paint = () => {
  if (!host) return;
  const text = netText(syncStatus(), signedIn());
  host.textContent = text;
  host.hidden = !text;
};
let bound = false;

/** A fresh line for each render; it updates in place as the connection and the waiting count change. */
export function netLine(ctx) {
  signedIn = () => !!ctx.account?.token;
  host = document.createElement("div");
  host.className = "hdr-net";
  host.setAttribute("role", "status");
  host.setAttribute("aria-live", "polite");
  paint();
  if (!bound) { bound = true; onSyncChange(paint); }
  return host;
}
