// Settings > People: sharing a join link.
import { h, btn, openSheet, toast } from "../ui.js";
import { shareText } from "../login.js";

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
