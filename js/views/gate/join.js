// Opened from a join link (#join=<code>): who invited you, then Sign in with Google to join.
import { h, btn } from "../../ui.js";
import { renderGoogleButton } from "../../account.js";
import { peekJoin, clearPendingLinks } from "../../login.js";

export function showJoin(host, ctx, code) {
  const card = h("div", { class: "invite-card" }, h("p", { class: "hint", text: "Checking your link…" }));
  const gsi = h("div", { class: "gsi-host" });
  const err = h("p", { class: "error", text: ctx.signedOutReason || "" });
  const notNow = btn("Not now", { kind: "quiet", block: true, onClick: async () => { await clearPendingLinks(); ctx.pendingInvite = null; ctx.render(); } });
  host.replaceChildren(card, gsi, err, notNow);
  peekJoin(code).then(({ invite }) => {
    card.replaceChildren(
      h("p", { class: "kicker", text: "You’re invited" }),
      h("p", { class: "invite-who", text: `${invite.invitedBy} invited ${invite.name || "you"} to join ${invite.household}.` }),
      h("p", { class: "hint", text: "Sign in with your Google account to join. You’ll use the same Google account on every device." }),
    );
  }).catch((e) => {
    card.replaceChildren(h("p", { class: "error", text: e.message }), h("p", { class: "hint", text: "If you’re already in the household, just sign in with Google. Otherwise ask the account owner for a new link." }));
  });
  renderGoogleButton(gsi, { onSignedIn: (acct) => ctx.accountSignedIn(acct), onError: (m) => { err.textContent = m; } })
    .catch((e) => { err.textContent = e.message; });
}
