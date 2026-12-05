/**
 * What the screens show about the connection:
 * - a banner under the header while offline (everything keeps working; changes wait to sync),
 * - "📴 Needs a connection" on the parts that only work online (they're turned off until it's back),
 * - "☁️ Syncs when you’re back online" on the parts that work offline but only reach the household later.
 */
import { h } from "./ui.js?v=1120";
import { netState, isOffline, deviceOffline, onNetChange, bannerText, OFFLINE_TEXT } from "./net.js?v=1120";
import { syncStatus } from "./sync.js?v=1120";

export { isOffline, deviceOffline, onNetChange };

/** The strip under the header. null when online. */
export function offlineBanner(ctx) {
  const st = netState();
  const sync = syncStatus();
  const t = bannerText({ ...st, signedIn: !!ctx.account?.token, pending: sync.pending, refused: sync.refused });
  if (!t) return null;
  return h("div", { class: `net-banner ${t.tone}`, role: "status", "aria-live": "polite" },
    h("span", { class: "net-banner-ico", "aria-hidden": "true", text: "📴" }),
    h("span", { class: "net-banner-text" }, h("strong", { text: t.head }), " · ", h("span", { text: t.body })),
  );
}

/**
 * A small label on one feature.
 * kind "blocked": this needs the server and is off while offline.
 * kind "later": this works offline; the household gets it when the connection is back.
 */
export function netNote(kind, text) {
  const blocked = kind === "blocked";
  return h("p", { class: `net-note ${blocked ? "blocked" : "later"}`, role: "note" },
    h("span", { class: "net-note-ico", "aria-hidden": "true", text: blocked ? "📴" : "☁️" }),
    h("span", { text: text || (blocked ? `Offline · ${OFFLINE_TEXT.needsNet}` : `Offline · ${OFFLINE_TEXT.savedHere}`) }),
  );
}

/** Turn a button off while offline, with the reason in its tooltip. Returns the button. */
export function needsNet(button, what = "This") {
  if (!button || !isOffline()) return button;
  button.disabled = true;
  button.title = `${what} needs a connection`;
  button.classList.add("net-off");
  return button;
}

/**
 * For a sheet that loads from the server: while offline, show why it's empty, and load it by itself
 * as soon as the connection is back (if the sheet is still open). Returns true when it's offline.
 */
export function offlineSheet(host, reload, text, { deviceOnly = false } = {}) {
  // deviceOnly: for screens with no sync running (signed out) that would never find out the server is back,
  // only a lost network counts; an unreachable server shows the screen's own error and its retry.
  if (deviceOnly ? !deviceOffline() : !isOffline()) return false;
  host.replaceChildren(netNote("blocked", text));
  const off = onNetChange((st) => {
    if (!host.isConnected) { off(); return; }
    if (!st.offline) { off(); reload(); }
  });
  return true;
}

/** Repaint the banner in place (no full re-render, so nothing being typed or scrolled is disturbed). */
export function paintNetBanner(ctx) {
  for (const slot of document.querySelectorAll(".net-banner-slot")) {
    const b = offlineBanner(ctx);
    slot.replaceChildren(...(b ? [b] : []));
  }
}

/** The ⏳ on a transaction that's saved here but not on the server yet. */
export function unsyncedMark() {
  return h("span", { class: "tx-mark tx-unsynced", title: "Saved on this device. Not synced yet.", "aria-label": "Not synced yet", text: "⏳" });
}

/**
 * Show ⏳ on this transaction? Only while offline (or while syncing is failing): online, a change reaches the
 * server about a second after it's made, and a mark that blinks on every edit would only be noise.
 */
export function showUnsynced(txId) {
  const st = syncStatus();
  return (isOffline() || !!st.error) && st.pendingIds.has("tx:" + txId);
}

/** Add or remove ⏳ on the transactions on screen, in place, when what's waiting to sync changes. */
export function paintPendingMarks() {
  for (const row of document.querySelectorAll(".tx-list > .tx[data-txid]")) {
    const want = showUnsynced(row.dataset.txid);
    const have = row.querySelector(".tx-payee > .tx-unsynced");
    if (want && !have) row.querySelector(".tx-payee")?.append(unsyncedMark());
    if (!want && have) have.remove();
  }
}
