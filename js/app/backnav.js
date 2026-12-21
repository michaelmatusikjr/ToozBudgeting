// The header's back arrow on a page a sheet sent you to (ctx.go's third argument).
import { h, art } from "../ui.js";

export function backButton(ctx) {
  const bk = ctx.ui.backTo;
  if (!bk) return null;
  return h("button", { class: "hdr-back", type: "button", "aria-label": `Back to ${bk.label}`, onclick: () => { ctx.ui.backTo = null; ctx.go(bk.nav); bk.reopen(); } }, art("back"), h("span", { text: bk.label }));
}
