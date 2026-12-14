// First screen (signed out): Sign in with Google, try it on this device, invite links, and the loading screen.
import { h, btn } from "../../ui.js";
import { genUserId, guestSuffix } from "../../util.js";
import { renderGoogleButton, inviteDetails, setPendingInvite } from "../../account.js";
import { showJoin } from "./join.js";

function logo(title = "ToozBudgeting") {
  return h("div", { class: "gate-brand" },
    h("img", { class: "gate-logo", src: "./icons/icon-192.png", alt: "", width: "64", height: "64" }),
    h("div", { class: "gate-title", text: title }),
  );
}

export function renderIdentity(root, ctx, { invite = null } = {}) {
  // Keep the element itself: the page may be built off-screen, where getElementById finds nothing.
  const body = h("div", { id: "gate-body" });
  root.append(h("main", { class: "gate" }, h("div", { class: "gate-inner" }, logo(), body)));
  if (invite?.code) showJoin(body, ctx, invite.code);
  else if (invite) showInvite(body, ctx, invite.id);
  else showChoice(body, ctx);
}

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
      h("p", { class: "invite-who", text: `${who} invited you to join ${invite.household}${invite.role === "owner" ? " as an account owner" : ""}.` }),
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

export function renderLoading(root, text) {
  root.append(h("main", { class: "gate gate-loading" },
    h("div", { class: "gate-inner" },
      logo(),
      h("div", { class: "gate-load-text", text: text || (navigator.onLine === false ? "You’re offline. Your budgets load once you’re back online." : "Loading…") }),
    ),
  ));
}

function signInArea(ctx) {
  const gsi = h("div", { class: "gsi-host" });
  const err = h("p", { class: "error", text: ctx.signedOutReason || "" });
  renderGoogleButton(gsi, {
    onSignedIn: (acct) => ctx.accountSignedIn(acct),
    onError: (m) => { err.textContent = m; },
  }).catch((e) => { err.textContent = e.message; });
  return h("section", { class: "gate-signin" },
    h("h2", { class: "gate-h", text: "Sign in" }),
    h("p", { class: "gate-hint", text: "Open your household’s budgets on any device with your Google account." }),
    gsi, err,
  );
}

function legalLinks() {
  return h("p", { class: "hint legal-links" }, h("a", { href: "./privacy.html", text: "Privacy" }), " · ", h("a", { href: "./terms.html", text: "Terms" }));
}

function tryOnDevice(ctx) {
  // Reuse this device's guest (after "Back to sign in") so guests don't pile up.
  const guest = (ctx.state.users || []).find((u) => u.isGuest);
  if (guest) { ctx.signIn(guest, { create: false }); return; }
  const userId = genUserId();
  ctx.signIn({
    userId, displayName: `Guest-${guestSuffix(userId)}`, isGuest: true,
    email: "", passwordHash: "", createdAt: new Date().toISOString(),
  }, { create: true });
}

function showChoice(host, ctx) {
  // Device accounts were removed; budgets made under one still open here, so none is lost.
  const older = (ctx.state.users || []).filter((u) => !u.isGuest);
  const more = older.length ? h("details", { class: "gate-more" },
    h("summary", { text: "More options" }),
    h("p", { class: "gate-hint", text: "Budgets from a device account on this device:" }),
    ...older.map((u) => btn(`Open ${u.displayName || u.email || "budget"}`, { block: true, kind: "ghost", onClick: () => ctx.signIn(u, { create: false }) })),
  ) : null;
  host.replaceChildren(
    signInArea(ctx),
    h("p", { class: "gate-or", text: "or" }),
    h("div", { class: "gate-choice" },
      btn("Try it on this device", { block: true, kind: "navy-out", onClick: () => tryOnDevice(ctx) }),
      h("p", { class: "gate-hint", text: "No sign-in. Your budget stays on this device, and you can sign in later from Settings to share it." }),
      more,
    ),
    legalLinks(),
  );
}
