// Who is signed in, and the screen for a budget that won't open.
import { btn, clear, h } from "../ui.js";

/** A local profile for the signed-in Google account, so the rest of the app knows who's here. */
export function accountUser(acct) {
  const u = acct?.me?.user;
  if (!u) return null;
  return {
    userId: "acct:" + u.id, displayName: u.displayName || u.name || u.email, email: u.email || "", picture: u.picture || null,
    isGuest: false, account: true, role: acct.me.role, passwordHash: "", createdAt: new Date().toISOString(),
  };
}

/** The page shown when the budget can't be drawn. */
export function showRescue(root, ctx) {
  clear(root);
  root.append(h("main", { class: "gate" },
    h("h1", { text: "Couldn’t open" }),
    h("p", { class: "lede", text: "This budget made the app quit. Reset removes it from this device only." }),
    h("p", { class: "hint", text: "Something in the saved budget failed. Reset to start fresh on this device." }),
    btn("Reset this device", { block: true, onClick: () => ctx.reset() }),
  ));
}
