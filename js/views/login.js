// Settings > People: your own username and password, and sharing a join or sign-in link.
import { h, btn, openSheet, field, textInput, toast } from "../ui.js";
import { patchAccount } from "../account.js";
import { setMyLogin, loginProblem, shareText } from "../login.js";

/** Add or change this person's username and password. */
export function openLoginSheet(me, after) {
  const had = !!me.user?.username;
  const user = textInput({ value: me.user?.username || "", placeholder: "e.g. mick", autocomplete: "username" });
  user.autocapitalize = "none";
  const current = textInput({ type: "password", placeholder: "Your current password", autocomplete: "current-password" });
  const pass = textInput({ type: "password", placeholder: "At least 8 characters", autocomplete: "new-password" });
  const again = textInput({ type: "password", placeholder: "Type it again", autocomplete: "new-password" });
  const err = h("p", { class: "error", text: "" });
  const sheet = openSheet({ title: had ? "Username and password" : "Add a username and password", body: (host) => {
    const save = btn("Save", { block: true, onClick: async () => {
      const problem = loginProblem(user.value, pass.value, again.value);
      if (problem) { err.textContent = problem; return; }
      err.textContent = "";
      save.disabled = true;
      try {
        const meNow = await setMyLogin(user.value, pass.value, had ? current.value : "");
        if (meNow?.user) await patchAccount({ me: meNow });
        toast("Saved. You can sign in with it on any device.");
        sheet.close();
        after?.();
      } catch (e) { err.textContent = e.message; save.disabled = false; }
    } });
    host.append(
      h("p", { class: "hint", text: "Sign in on any device with this, as well as with Google if you use it." }),
      field("Username", user),
      ...(had ? [field("Current password", current), h("p", { class: "hint", text: "Not needed if you signed in within the last 15 minutes." })] : []),
      field("New password", pass),
      field("New password again", again),
      err, save,
    );
  } });
}

/** Share a join or sign-in link message: the share sheet, or copy, or a box to copy from. */
export function shareJoinButton(text) {
  return btn("Share link", { kind: "primary", block: true, onClick: async () => {
    const how = await shareText(text);
    if (how === "copied") toast("Link copied. Paste it in a text to them.");
    else if (how === "manual") {
      openSheet({ title: "Link message", body: (el) => {
        const ta = h("textarea", { class: "input", rows: 5, readonly: true });
        ta.value = text;
        el.append(h("p", { class: "hint", text: "Copy this and send it to them." }), ta);
        setTimeout(() => { ta.focus(); ta.select(); }, 50);
      } });
    }
  } });
}
