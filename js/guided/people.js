// Guide People cards: your name, the household, invites, roles and sign out.
import { h, confirmModal, textInput, toast } from "../ui.js";
import { openPicker } from "../ui/picker.js";
import { formatTime } from "../time.js";
import {
  account, refreshMe, listMembers, listHouseholdLog, invite, revokeInvite, removeMember, setMyName, renameHousehold,
  renderGoogleButton, shareInvite, inviteMessage, isHouseholdOwner, householdRoleOf, ownedBudgets, roleLine,
} from "../account.js";
import { makeLinkInvite, joinMessage } from "../login.js";
import { shareJoinButton } from "../views/login.js";
import { logLine, saveRole, OWNER_HINT, PICK_HINT } from "../views/household.js";
import { confirmSignOut } from "../views/settings/page.js";
import { activityBudgets } from "../views/activity.js";
import { activityOf } from "./history.js";
import { syncStatus } from "../sync.js";
import { row, link, primary, say, sub, fact } from "./parts.js";
import { loaded, stale } from "./load.js";

const BUDGET_ROLES = [{ value: "none", label: "Can’t open" }, { value: "owner", label: "Budget owner" }, { value: "spender", label: "Spender (adds transactions)" }];
const HOUSE_ROLES = [{ value: "member", label: PICK_HINT }, { value: "owner", label: OWNER_HINT }];
const roleName = (v) => BUDGET_ROLES.find((r) => r.value === (v === "member" ? "owner" : v || "none")).label;
const day = (at) => formatTime(at, { hour: undefined, minute: undefined });

const key = (ctx) => `people:${ctx.account?.me?.user?.id}`;
/** Members, invites and (for account owners) the change log. */
const house = (ctx) => loaded(ctx, key(ctx), async () => {
  const a = (await refreshMe()) || (await account());
  const data = await listMembers();
  const log = isHouseholdOwner(a) ? await listHouseholdLog().catch(() => ({ changes: [] })) : { changes: [] };
  return { me: a.me, owner: isHouseholdOwner(a), members: data.members || [], invites: data.invites || [], log: log.changes || [] };
});
const changed = (ctx) => stale(key(ctx));

const card = (tab, title, body, more) => ({ tab, title, tight: true, body: body.filter(Boolean), ...more });
const waiting = (tab, state) => card(tab, tab, [say(state.error || "Loading…")]);

/** A one-field card. `save` returns false to stay. */
function entry(ctx, { tab, title, value = "", placeholder, button = "Save", type = "text", hint, save }) {
  const input = textInput({ value, placeholder, type, autocomplete: "off" });
  input.setAttribute("aria-label", title);
  let busy = false;
  const go = async () => {
    if (busy) return;
    busy = true;
    try { await save(input.value.trim()); } catch (e) { toast(e.message); }
    busy = false;
  };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") go(); });
  return card(tab, title, [input, hint ? say(hint) : null, primary(button, go)], { bar: "cancel" });
}

const signOutLink = (ctx, inside) => link([inside ? "Sign out" : "Back to sign in", () => confirmSignOut(ctx, inside)]);

/** Rows that pick a role: the household one, then one per budget unless they own the account. */
function rolePicks(ctx, a, draft) {
  const pick = (title, options, value, set) => openPicker({ title, options, value, noKeyboard: true, onPick: (v) => { if (v) { set(v); ctx.render(); } } });
  const owner = draft.role === "owner";
  const budgets = ownedBudgets(a, ctx.state?.budgets || []);
  const none = !owner && budgets.every((b) => (draft.budgets[b.id] || "none") === "none");
  return [
    row("Role", owner ? "Account owner" : "Member", () => pick("Role", HOUSE_ROLES, draft.role, (v) => { draft.role = v; }), owner ? OWNER_HINT : PICK_HINT),
    ...(owner ? [] : budgets.map((b) => row(b.name, roleName(draft.budgets[b.id]), () => pick(b.name, BUDGET_ROLES, draft.budgets[b.id] || "none", (v) => { draft.budgets[b.id] = v; })))),
    none ? say("They won’t be able to open any budget. Pick at least one, or make them an account owner.") : null,
  ];
}
const budgetRolesOf = (ctx, a, draft) => Object.fromEntries(ownedBudgets(a, ctx.state?.budgets || []).map((b) => [b.id, draft.budgets[b.id] || "none"]));

export const PEOPLE = {
  setpeople(ctx) {
    if (!ctx.account?.token) {
      const user = (ctx.state.users || []).find((u) => u.userId === ctx.state.activeUserId);
      return card("People", "People", [
        user ? row("Your name", user.displayName || "Guest", () => ctx.guideTo({ id: "pme" })) : null,
        row("Sign in", "", () => ctx.guideTo({ id: "psignin" }), "Sync and share with your household"),
        signOutLink(ctx, false),
      ]);
    }
    const state = house(ctx);
    const d = state.data;
    if (!d) return card("People", "People", [say(state.error || "Loading…"), signOutLink(ctx, true)]);
    const st = syncStatus();
    return card("People", d.me.household?.name || "Household", [
      say([st.error ? `Sync problem: ${st.error}` : st.lastSyncAt ? `Synced ${formatTime(st.lastSyncAt)}` : "Not synced yet",
        st.refused ? `${st.refused} change(s) weren’t accepted and stay on this device only` : ""].filter(Boolean).join(". ") + "."),
      state.error ? say(state.error) : null,
      ...d.members.map((m) => row(`${m.name}${m.userId === d.me.user.id ? " (you)" : ""}`, "", () => ctx.guideTo({ id: "pmember", who: m.userId }), roleLine(m, ctx.state?.budgets))),
      d.invites.length ? sub("Invited") : null,
      ...d.invites.map((i) => row(i.email || `${i.name} (link)`, "", () => ctx.guideTo({ id: "pinv", inv: i.id }), `Until ${day(i.expiresAt)}`)),
      d.owner ? primary("Invite someone", () => ctx.guideTo({ id: "pinvite", d: { role: "member", budgets: {}, name: "", email: "" } })) : say("A household owner can invite people and change roles."),
      d.owner ? link(["Household name", () => ctx.guideTo({ id: "phouse" })], ["Changes", () => ctx.guideTo({ id: "plog" })]) : null,
      signOutLink(ctx, true),
    ]);
  },

  pme(ctx) {
    const inside = !!ctx.account?.token;
    const user = (ctx.state.users || []).find((u) => u.userId === ctx.state.activeUserId);
    const me = ctx.account?.me?.user || {};
    return entry(ctx, {
      tab: "Name", title: "Your name", value: inside ? me.displayName || me.name || "" : user?.displayName || "",
      hint: inside ? "Your household sees this name." : "",
      save: async (name) => {
        if (inside) { await setMyName(name); await refreshMe(); changed(ctx); }
        else if (name && user) ctx.saveUser({ ...user, displayName: name });
        ctx.guideBack();
      },
    });
  },

  psignin(ctx) {
    if (ctx.account?.token) return null;
    const host = h("div", { class: "gsi-host" });
    const err = h("p", { class: "error", text: ctx.account?.signedOutReason || "" });
    setTimeout(() => renderGoogleButton(host, { onSignedIn: (acct) => ctx.accountSignedIn(acct), onError: (m) => { err.textContent = m; } }), 0);
    return card("Sign in", "Sign in", [say("Your budgets then sync to every phone and computer, and you can share them."), host, err]);
  },

  phouse(ctx) {
    const state = house(ctx);
    if (!state.data) return waiting("Household", state);
    return entry(ctx, {
      tab: "Household", title: "Household name", value: state.data.me.household?.name || "",
      save: async (name) => { await renameHousehold(name); toast("Saved"); changed(ctx); ctx.guideBack(); },
    });
  },

  pmember(ctx, s, p) {
    const state = house(ctx);
    if (!state.data) return waiting("Person", state);
    const { me, owner, members } = state.data;
    const m = members.find((x) => x.userId === p.who);
    if (!m) return null;
    const isMe = m.userId === me.user.id;
    return card(m.name, m.name, [
      m.email ? fact(["Email", m.email]) : null,
      fact(["Access", roleLine(m, ctx.state?.budgets)]),
      activityBudgets(ctx).length ? row("Activity", "", () => ctx.guideTo({ id: "activity", f: { ...activityOf(""), user: m.userId } })) : null,
      isMe ? row("Change my name", "", () => ctx.guideTo({ id: "pme" })) : null,
      owner && !isMe ? row("Role and budgets", "", () => ctx.guideTo({ id: "prole", who: m.userId, draft: { role: householdRoleOf(m), budgets: { ...(m.budgetRoles || {}) } } })) : null,
      owner && !isMe ? link(["Remove from household", async () => {
        if (!await confirmModal({ title: `Remove ${m.name}?`, body: "They’re signed out everywhere and can’t see the budget anymore. You can invite them again later.", yes: "Remove", danger: true })) return;
        try { await removeMember(m.userId); toast(`Removed ${m.name}`); changed(ctx); ctx.guideBack(); } catch (e) { toast(e.message); }
      }]) : null,
    ]);
  },

  prole(ctx, s, p) {
    const state = house(ctx);
    const m = state.data?.members.find((x) => x.userId === p.who);
    if (!m) return state.data ? null : waiting("Role", state);
    let busy = false;
    return card("Role", `${m.name}’s role`, [
      ...rolePicks(ctx, ctx.account, p.draft),
      primary("Save", async () => {
        if (busy) return;
        busy = true;
        try { await saveRole(m, p.draft.role, budgetRolesOf(ctx, ctx.account, p.draft)); toast("Saved"); changed(ctx); ctx.guideBack(); }
        catch (e) { toast(e.message); busy = false; }
      }),
    ], { bar: "cancel" });
  },

  pinv(ctx, s, p) {
    const state = house(ctx);
    if (!state.data) return waiting("Invite", state);
    const { invites, me, owner } = state.data;
    const inv = invites.find((x) => x.id === p.inv);
    if (!inv) return null;
    const byLink = inv.kind === "link";
    return card("Invite", inv.email || inv.name, [
      fact(["Access", roleLine(inv, ctx.state?.budgets)]),
      fact(["Expires", day(inv.expiresAt)]),
      // A link's secret is only shown once, so a lost link is cancelled and made again.
      byLink ? say("Lost the link? Cancel this invite and make a new one.") : null,
      owner && !byLink ? primary("Share invite link", async () => {
        const how = await shareInvite(inv, me.household?.name);
        if (how === "copied") toast("Invite copied. Paste it in a text or email.");
        else if (how === "manual") toast(inviteMessage(inv, me.household?.name), { ms: 20000 });
      }) : null,
      owner ? link(["Cancel invite", async () => {
        try { await revokeInvite(inv.id); toast("Invite cancelled"); changed(ctx); ctx.guideBack(); } catch (e) { toast(e.message); }
      }]) : null,
    ], { keep: true });
  },

  plog(ctx) {
    const state = house(ctx);
    if (!state.data) return waiting("Changes", state);
    const { log, members } = state.data;
    return card("Changes", "Household changes", log.length
      ? log.map((r) => h("div", { class: "gd-fact" }, h("span", { class: "gd-wrap", text: logLine(r, members) }), h("b", { text: r.at ? day(r.at) : "" })))
      : [say("No household changes yet.")], { tight: false });
  },

  // ---------- invite, one question per card ----------
  pinvite(ctx, s, p) {
    return entry(ctx, {
      tab: "Name", title: "Who are you inviting?", value: p.d.name, placeholder: "e.g. Sam", button: "Next",
      save: async (name) => { p.d.name = name; ctx.guideTo({ id: "pinemail", d: p.d }); },
    });
  },

  pinemail(ctx, s, p) {
    return entry(ctx, {
      tab: "Email", title: "Their Google email?", value: p.d.email, placeholder: "optional", type: "email", button: "Next",
      hint: "With an email, only that Google account can use the invite. Without one, anyone with the link can join once.",
      save: async (email) => {
        if (!email && !p.d.name) { toast("Enter their name or email."); return; }
        p.d.email = email;
        ctx.guideTo({ id: "pinrole", d: p.d });
      },
    });
  },

  pinrole(ctx, s, p) {
    let busy = false;
    const who = p.d.email || p.d.name;
    return card("Access", "What can they open?", [
      ...rolePicks(ctx, ctx.account, p.d),
      primary("Make invite link", async () => {
        if (busy) return;
        busy = true;
        const roles = p.d.role === "owner" ? {} : budgetRolesOf(ctx, ctx.account, p.d);
        try {
          const made = p.d.email ? (await invite(p.d.email, p.d.role, roles)).invite : await makeLinkInvite(p.d.name, roles, p.d.role);
          changed(ctx);
          // The questions are done, so Back returns to People and not into them.
          ctx.guideCut(ctx.guideDepth() - 3);
          ctx.guideTo({ id: "pmade", made, who, keep: true });
        } catch (e) { toast(e.message); busy = false; }
      }),
    ]);
  },

  pmade(ctx, s, p) {
    const { made } = p;
    const home = ctx.account?.me?.household?.name;
    const body = made.code
      ? [say(`Here’s ${made.invite.name}’s link. Nothing is sent automatically, so share it with them. Anyone who has it can join until it’s used. It lasts 7 days.`),
        h("div", { class: "gd-edit" }, shareJoinButton(joinMessage(made.code, { name: made.invite.name, householdName: home })))]
      : [say(`Here’s the invite for ${made.email}. Nothing is sent automatically, so share it with them. They sign in with Google using that email. It lasts 7 days.`),
        primary("Share invite link", async () => {
          const how = await shareInvite(made, home);
          if (how === "copied") toast("Invite copied. Paste it in a text or email.");
          else if (how === "manual") toast(inviteMessage(made, home), { ms: 20000 });
        })];
    return card("Invite", "Share the invite", [...body, link(["Done", () => ctx.guideBack()])], { keep: true });
  },
};
