// Username and password sign-in and join links (server 2.4.0+). Only the PBKDF2 key leaves the phone.
import { api, finishSignIn, deviceName, APP_LINK, setPendingJoin, isJoinCode, pendingJoin, pendingInvite, setPendingInvite, isInviteId } from "./account.js";

export const PBKDF2_ITERATIONS = 600000;
export const MIN_PASSWORD = 8;

const b64url = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const unb64url = (s) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));

// Same rule as the server.
export function cleanUsername(v) {
  const s = String(v || "").trim().toLowerCase();
  return /^[a-z0-9][a-z0-9._-]{2,29}$/.test(s) ? s : null;
}

export function loginProblem(username, password, confirm) {
  if (!cleanUsername(username)) return "Usernames are 3 to 30 letters, numbers, dots, dashes or underscores.";
  if (String(password || "").length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters for the password.`;
  if (confirm !== undefined && password !== confirm) return "The two passwords don’t match.";
  return "";
}

export const newSalt = () => b64url(crypto.getRandomValues(new Uint8Array(32)));

export async function passwordKey(password, salt, iterations = PBKDF2_ITERATIONS) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(String(password)), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: unb64url(salt), iterations }, base, 256);
  return b64url(new Uint8Array(bits));
}

async function newLogin(username, password) {
  const salt = newSalt();
  return { username: cleanUsername(username), salt, authKey: await passwordKey(password, salt) };
}

export async function signInWithPassword(username, password) {
  const name = cleanUsername(username);
  if (!name) throw new Error("Enter your username");
  const { salt } = await api("POST", "/auth/password/salt", { username: name }, { auth: false });
  const authKey = await passwordKey(password, salt);
  return finishSignIn(await api("POST", "/auth/password", { username: name, authKey, deviceName: deviceName() }, { auth: false }));
}

export async function setMyLogin(username, password, current = "") {
  const body = await newLogin(username, password);
  const me = await api("GET", "/me");
  if (current && me.user?.username) {
    const { salt } = await api("POST", "/auth/password/salt", { username: me.user.username }, { auth: false });
    body.currentAuthKey = await passwordKey(current, salt);
  }
  return api("PUT", "/me/login", body);
}

export const joinLink = (code) => `${APP_LINK}#join=${code}`;
export const peekJoin = (code) => api("POST", "/auth/invite/peek", { code }, { auth: false });

export async function joinWithPassword(code, username, password, displayName = "") {
  const body = { code, ...(await newLogin(username, password)), deviceName: deviceName(), ...(displayName ? { displayName } : {}) };
  return finishSignIn(await api("POST", "/auth/join", body, { auth: false }));
}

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

export const makeResetLink = (userId) => api("POST", `/household/members/${encodeURIComponent(userId)}/reset-link`, {});

export function joinMessage(code, { name, householdName, reset = false } = {}) {
  const link = joinLink(code);
  if (reset) return `Here’s a new sign-in link for ToozBudgeting. Open it to set a new username and password. It works once, for 24 hours:\n${link}`;
  const where = householdName ? `our ToozBudgeting household (${householdName})` : "our ToozBudgeting household";
  return `${name ? name + ", join" : "Join"} ${where}:\n${link}\nPick a username and password, or sign in with Google. The link works once, for 7 days. Please don’t share it.`;
}

export async function shareText(text) {
  if (navigator.share) {
    try { await navigator.share({ title: "ToozBudgeting", text }); return "shared"; }
    catch (e) { if (e?.name === "AbortError") return "canceled"; }
  }
  try { await navigator.clipboard.writeText(text); return "copied"; }
  catch { return "manual"; }
}
