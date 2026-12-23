// Asking someone.
import { h, btn, toast, openSheet, textInput, field, clear } from "../ui.js";
import { listAskable } from "../account.js";
import { myUserId } from "../spender.js";
import { syncNow } from "../sync.js";
import { liveTargets, addAsk, closeAsk, askByMe, askToMe, sentBack } from "../asks.js";

const save = (ctx, fn) => ctx.updateBudget(fn, { undo: false });

export function sendBack(ctx, ask) {
  save(ctx, (b) => closeAsk(b, ask.id, "back", ask.to));
  toast(`Sent back to ${ask.fromName}`);
}

export function takeBack(ctx, ask) {
  save(ctx, (b) => closeAsk(b, ask.id, "canceled", ask.from));
  toast("Taken back");
}

export function openAskPicker(ctx, key, then) {
  const target = liveTargets(ctx.budget()).get(key);
  if (!target) return;
  const budgetId = ctx.budget().id;
  const sheet = openSheet({
    title: "Ask someone",
    body: (host) => {
      const note = textInput({ placeholder: "What should they know? (optional)" });
      note.maxLength = 200;
      const list = h("div", { class: "ask-people" }, h("p", { class: "hint", text: "Loading your household…" }));
      host.append(h("p", { class: "ask-title", text: target.title }), field("Note", note), list);
      listAskable(budgetId).then(({ people }) => {
        // Everything but a category takes a Budget owner to do.
        const can = people.filter((p) => target.type === "tx" || p.role === "owner");
        clear(list);
        if (!can.length) { list.append(h("p", { class: "hint", text: "Nobody else in your household can do this one. Give them access in Settings › Budgets." })); return; }
        list.append(...can.map((p) => btn(`Send to ${p.name}`, { block: true, onClick: async () => {
          if (ctx.budget().id !== budgetId) return;
          const me = ctx.account.me;
          const fromName = me.displayName || me.user?.name || "Someone";
          sheet.close();
          await save(ctx, (b) => addAsk(b, { key, from: myUserId(ctx.account), fromName, to: p.userId, toName: p.name, note: note.value, title: target.title }));
          toast(p.push ? `Asked ${p.name}` : `Asked ${p.name}. Their notifications are off, so it waits in their alerts.`);
          syncNow(ctx).catch(() => {});
          then?.();
        } })));
      }).catch((e) => { clear(list); list.append(h("p", { class: "error", text: e?.status === 0 ? "You need to be online to ask someone." : "Couldn’t load your household. Try again in a moment." })); });
    },
  });
}

/** The line under a fix-now item: ask someone, or who has it. Nothing when signed out or when it is mine to answer. */
export function askLine(ctx, key, { label = "Ask someone", cls = "btn ghost block", then, before } = {}) {
  const me = myUserId(ctx.account);
  const budget = ctx.budget();
  if (!me || askToMe(budget, key, me)) return null;
  const asked = askByMe(budget, key, me);
  if (asked) {
    return h("div", { class: "ask-line" }, h("span", { text: `Asked ${asked.toName}` }),
      h("button", { type: "button", class: "ask-link", text: "Take it back", onclick: (e) => { e.stopPropagation(); takeBack(ctx, asked); then?.(); } }));
  }
  const back = sentBack(budget, key, me);
  const button = h("button", { type: "button", class: cls, text: label, onclick: (e) => { e.stopPropagation(); before?.(); openAskPicker(ctx, key, then); } });
  return back ? h("div", {}, h("p", { class: "hint", text: `${back.toName} sent this back.` }), button) : button;
}
