// Opened from a join link (#join=<code>): join a household, or set a new password from a sign-in link.
import { h, field, textInput, btn } from "../../ui.js";
import { renderGoogleButton } from "../../account.js";
import { peekJoin, joinWithPassword, loginProblem, clearPendingLinks } from "../../login.js";

export function showJoin(host, ctx, code) {
  const card = h("div", { class: "invite-card" }, h("p", { class: "hint", text: "Checking your link…" }));
  const form = h("div");
  const notNow = btn("Not now", { kind: "quiet", block: true, onClick: async () => { await clearPendingLinks(); ctx.pendingInvite = null; ctx.render(); } });
  host.replaceChildren(card, form, notNow);
  peekJoin(code).then(({ invite }) => {
    const reset = invite.kind === "reset";
    card.replaceChildren(
      h("p", { class: "kicker", text: reset ? "New sign-in link" : "You’re invited" }),
      h("p", { class: "invite-who", text: reset
        ? `${invite.invitedBy} sent you a new way into ${invite.household}.`
        : `${invite.invitedBy} invited ${invite.name || "you"} to join ${invite.household}.` }),
      h("p", { class: "hint", text: reset
        ? (invite.username ? `Your username is ${invite.username}. Pick a new password, or change the username too.` : "Pick a username and password.")
          + " Your other devices will be signed out."
        : "Pick a username and password, or sign in with Google." }),
    );
    passwordForm(form, ctx, code, { reset, username: invite.username || "", name: invite.name || "" });
  }).catch((e) => {
    card.replaceChildren(h("p", { class: "error", text: e.message }), h("p", { class: "hint", text: "Ask the account owner for a new link." }));
  });
}

function passwordForm(host, ctx, code, { reset, username, name }) {
  const user = textInput({ value: username, placeholder: "e.g. mick", autocomplete: "username" });
  user.autocapitalize = "none";
  const pass = textInput({ type: "password", placeholder: "At least 8 characters", autocomplete: "new-password" });
  const again = textInput({ type: "password", placeholder: "Type it again", autocomplete: "new-password" });
  const err = h("p", { class: "error", text: "" });
  const go = btn(reset ? "Save and sign in" : "Join", { block: true, onClick: async () => {
    const problem = loginProblem(user.value, pass.value, again.value);
    if (problem) { err.textContent = problem; return; }
    err.textContent = "";
    go.disabled = true;
    go.lastChild.textContent = "Signing in…";
    try { ctx.accountSignedIn(await joinWithPassword(code, user.value, pass.value, reset ? "" : name)); }
    catch (e) { err.textContent = e.message; go.disabled = false; go.lastChild.textContent = reset ? "Save and sign in" : "Join"; }
  } });
  const parts = [field("Username", user), field("Password", pass), field("Password again", again), err, go];
  if (!reset) {
    const gsi = h("div", { class: "gsi-host" });
    renderGoogleButton(gsi, { onSignedIn: (acct) => ctx.accountSignedIn(acct), onError: (m) => { err.textContent = m; } })
      .catch((e) => { err.textContent = e.message; });
    parts.push(h("p", { class: "gate-or", text: "or" }), gsi);
  }
  host.replaceChildren(...parts);
}
