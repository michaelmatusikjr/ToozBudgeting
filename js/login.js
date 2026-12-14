// Join links: an invite anyone can open once, then sign in with Google (server 2.4.0+).
import { api, APP_LINK, setPendingJoin, isJoinCode, pendingJoin, pendingInvite, setPendingInvite, isInviteId } from "./account.js";

export const joinLink = (code) => `${APP_LINK}#join=${code}`;
export const peekJoin = (code) => api("POST", "/auth/invite/peek", { code }, { auth: false });

// Remember an ?invite= or #join= link for sign-in, then tidy the address bar.
export async function captureLinks() {
  const params = new URLSearchParams(location.search);
  const id = params.get("invite");
  const m = /^#join=([\w.-]+)$/.exec(location.hash || "");
  if (!id && !m) return;
  params.delete("invite");
  const q = params.toString();
  history.replaceState(null, "", location.pathname + (q ? "?" + q : "") + (m ? "" : location.hash));
  if (id && isInviteId(id)) await setPendingInvite(id);
  if (m && isJoinCode(m[1])) await setPendingJoin(m[1]);
}

export async function pendingLink() { return (await pendingJoin()) || (await pendingInvite()); }
export async function clearPendingLinks() { await setPendingInvite(null); await setPendingJoin(null); }

export function makeLinkInvite(name, budgetRoles = {}, householdRole = "member") {
  const roles = {};
  for (const [id, role] of Object.entries(budgetRoles || {})) if (role && role !== "none") roles[id] = role;
  return api("POST", "/household/invites", { link: true, name: String(name || "").trim(), householdRole: householdRole === "owner" ? "owner" : "member", budgetRoles: roles });
}

export function joinMessage(code, { name, householdName } = {}) {
  const where = householdName ? `our ToozBudgeting household (${householdName})` : "our ToozBudgeting household";
  return `${name ? name + ", join" : "Join"} ${where}:\n${joinLink(code)}\nOpen it and sign in with your Google account. The link works once, for 7 days. Please don’t share it.`;
}

export async function shareText(text) {
  if (navigator.share) {
    try { await navigator.share({ title: "ToozBudgeting", text }); return "shared"; }
    catch (e) { if (e?.name === "AbortError") return "canceled"; }
  }
  try { await navigator.clipboard.writeText(text); return "copied"; }
  catch { return "manual"; }
}
