// First screen (signed out): sign in, invite links, device-only accounts, and the loading screen.
import { h, field, textInput, btn } from "../../ui.js";
import { genUserId, guestSuffix } from "../../util.js";
import { renderGoogleButton, inviteDetails, setPendingInvite, ROLE_LABEL, authConfig } from "../../account.js";
import { signInWithPassword } from "../../login.js";
import { showJoin } from "./join.js";

function logo(title = "ToozBudgeting") {
  return h("div", { class: "gate-brand" },
    h("img", { class: "gate-logo", src: "./icons/icon-192.png", alt: "", width: "64", height: "64" }),
    h("div", { class: "gate-title", text: title }),
  );
}

export function renderIdentity(root, ctx, { invite = null } = {}) {
  root.append(h("main", { class: "gate" },
    h("div", { class: "gate-inner" },
      logo(),
      h("div", { id: "gate-body" }),
    ),
  ));
  const body = document.getElementById("gate-body");
  if (invite?.code) showJoin(body, ctx, invite.code);
  else if (invite) showInvite(body, ctx, invite.id);
  else showChoice(body, ctx);
}

/** Opened from an invite link: who invited you, then straight to Sign in with Google. */
function showInvite(host, ctx, id) {
  const card = h("div", { class: "invite-card" }, h("p", { class: "hint", text: "Checking your invite…" }));
  const gsi = h("div", { class: "gsi-host" });
  const err = h("p", { class: "error", text: ctx.signedOutReason || "" });
  host.replaceChildren(card, gsi, err,
    btn("Not now", { kind: "quiet", block: true, onClick: async () => { await setPendingInvite(null); ctx.pendingInvite = null; ctx.render(); } }),
  );
  inviteDetails(id).then(({ invite }) => {
    const who = invite.invitedBy || "A household owner";
    card.replaceChildren(
      h("p", { class: "kicker", text: "You’re invited" }),
      h("p", { class: "invite-who", text: `${who} invited you to join ${invite.household} as ${(ROLE_LABEL[invite.role] || invite.role).toLowerCase()}.` }),
      h("p", { class: "hint", text: `Sign in with Google using ${invite.emailHint}, the address the invite was sent to.` }),
    );
  }).catch((e) => {
    card.replaceChildren(h("p", { class: "error", text: e.message }), h("p", { class: "hint", text: "If you’re already in the household, you can still sign in with Google." }));
  });
  renderGoogleButton(gsi, {
    onSignedIn: (acct) => ctx.accountSignedIn(acct),
    onError: (m) => { err.textContent = m; },
  }).catch((e) => { err.textContent = e.message; });
}

/** Shown while a signed-in device downloads the household budget for the first time. */
export function renderLoading(root, text) {
  root.append(h("main", { class: "gate gate-loading" },
    h("div", { class: "gate-inner" },
      logo(),
      h("div", { class: "gate-load-text", text: text || "Loading…" }),
    ),
  ));
}

/** The sign-in part of the first screen. Every way to sign in to a synced household goes here. */
function signInArea(ctx) {
  const gsi = h("div", { class: "gsi-host" });
  const pw = h("div", { class: "gate-password" });
  const err = h("p", { class: "error", text: ctx.signedOutReason || "" });
  renderGoogleButton(gsi, {
    onSignedIn: (acct) => ctx.accountSignedIn(acct),
    onError: (m) => { err.textContent = m; },
  }).catch((e) => { err.textContent = e.message; });
  authConfig().then((cfg) => { if (cfg.passwords) passwordSignIn(pw, ctx, err); });
  return h("section", { class: "gate-signin" },
    h("h2", { class: "gate-h", text: "Sign in" }),
    h("p", { class: "gate-hint", text: "Open your household’s budgets on any device." }),
    pw, gsi, err,
  );
}

/** Username and password (server 2.4.0+). Shown above Sign in with Google. */
function passwordSignIn(host, ctx, err) {
  const user = textInput({ placeholder: "Username", autocomplete: "username" });
  user.autocapitalize = "none";
  const pass = textInput({ type: "password", placeholder: "Password", autocomplete: "current-password" });
  const label = "Sign in";
  const go = btn(label, { block: true, onClick: async () => {
    if (!user.value.trim() || !pass.value) { err.textContent = "Enter your username and password."; return; }
    err.textContent = "";
    go.disabled = true;
    go.lastChild.textContent = "Signing in…";
    try { ctx.accountSignedIn(await signInWithPassword(user.value, pass.value)); }
    catch (e) { err.textContent = e.message; go.disabled = false; go.lastChild.textContent = label; }
  } });
  pass.addEventListener("keydown", (e) => { if (e.key === "Enter") go.click(); });
  host.replaceChildren(field("Username", user), field("Password", pass), go, h("p", { class: "gate-or", text: "or" }));
}

function legalLinks() {
  return h("p", { class: "hint legal-links" }, h("a", { href: "./privacy.html", text: "Privacy" }), " · ", h("a", { href: "./terms.html", text: "Terms" }));
}

function showChoice(host, ctx) {
  host.replaceChildren(
    signInArea(ctx),
    h("p", { class: "gate-or", text: "or" }),
    h("div", { class: "gate-choice" },
      btn("Start a budget on this device", { block: true, kind: "navy-out", onClick: () => {
        // Reuse this device's guest (after "Back to sign in") so guests don't pile up.
        const guest = (ctx.state.users || []).find((u) => u.isGuest);
        if (guest) { ctx.signIn(guest, { create: false }); return; }
        const userId = genUserId();
        ctx.signIn({
          userId, displayName: `Guest-${guestSuffix(userId)}`, isGuest: true,
          email: "", passwordHash: "", createdAt: new Date().toISOString(),
        }, { create: true });
      }}),
      h("p", { class: "gate-hint", text: "It stays on this device. Sign in any time from Settings to share it." }),
      btn("Use a device account", { block: true, kind: "quiet", onClick: () => showLocal(host, ctx) }),
    ),
    legalLinks(),
  );
}

/** Email-and-password accounts that live only on this device (no sync). */
function showLocal(host, ctx) {
  host.replaceChildren(
    h("div", { class: "gate-choice" },
      h("p", { class: "gate-hint", text: "Device accounts keep a budget on this device only. They don’t sync and can’t open your household’s budgets." }),
      btn("Create a device account", { block: true, kind: "navy-out", onClick: () => showSignup(host, ctx) }),
      btn("Log in to a device account", { block: true, kind: "ghost", onClick: () => showLogin(host, ctx) }),
      btn("Back", { block: true, kind: "quiet", onClick: () => showChoice(host, ctx) }),
    ),
    legalLinks(),
  );
}

function showSignup(host, ctx) {
  const name = textInput({ placeholder: "e.g. Mick", autocomplete: "name" });
  const email = textInput({ type: "email", placeholder: "you@example.com", autocomplete: "email" });
  const pass = textInput({ type: "password", placeholder: "At least 6 characters", autocomplete: "new-password" });
  const err = h("p", { class: "error", text: "" });
  host.replaceChildren(
    field("Display Name", name),
    field("Email", email),
    field("Password", pass),
    err,
    btn("Sign Up", { block: true, onClick: () => {
      const displayName = name.value.trim();
      const em = email.value.trim();
      if (!displayName) { err.textContent = "Please enter a display name."; return; }
      if (!em.includes("@")) { err.textContent = "Please enter a valid email."; return; }
      if ((pass.value || "").length < 6) { err.textContent = "Password must be at least 6 characters."; return; }
      if ((ctx.state.users || []).some((u) => u.email.toLowerCase() === em.toLowerCase())) {
        err.textContent = "That email already has an account on this device. Log in instead.";
        return;
      }
      ctx.signIn({
        userId: genUserId(), displayName, isGuest: false, email: em,
        passwordHash: pass.value, createdAt: new Date().toISOString(),
      }, { create: true });
    }}),
    btn("Back", { block: true, kind: "ghost", onClick: () => showLocal(host, ctx) }),
  );
  name.focus();
}

function showLogin(host, ctx) {
  const email = textInput({ type: "email", placeholder: "you@example.com", autocomplete: "username" });
  const pass = textInput({ type: "password", placeholder: "Password", autocomplete: "current-password" });
  const err = h("p", { class: "error", text: "" });
  host.replaceChildren(
    field("Email", email),
    field("Password", pass),
    err,
    btn("Log In", { block: true, onClick: () => {
      const em = email.value.trim().toLowerCase();
      const found = (ctx.state.users || []).find((u) => (u.email || "").toLowerCase() === em && u.passwordHash === pass.value);
      if (!found) {
        err.textContent = "No account on this device matches that email and password. Accounts only exist on the device that created them.";
        return;
      }
      ctx.signIn(found, { create: false });
    }}),
    btn("Back", { block: true, kind: "ghost", onClick: () => showLocal(host, ctx) }),
  );
  email.focus();
}

