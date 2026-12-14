/** Settings > Household: who's signed in, the people in the household, invites, roles, and sync status. */
import { h, btn, openSheet, field, textInput, toast, confirmDialog } from "../ui.js";
import { formatTime } from "../time.js";
import {
  account, listMembers, listHouseholdLog, invite, revokeInvite, setMember, removeMember, setMyName,
  renameHousehold, refreshMe, shareInvite, inviteMessage, setBudgetAccess,
  isHouseholdOwner, householdRoleOf, ownedBudgets, roleLine,
} from "../account.js";
import { makeLinkInvite, joinMessage } from "../login.js";
import { shareJoinButton } from "./login.js";
import { syncNow, syncStatus } from "../sync.js";
import { openActivity, activityBudgets } from "./activity.js";

/** "Share invite link": the share sheet, or copy. If neither works, show the message to copy by hand. */
function shareButton(inv, householdName, { label = "Share invite link", kind = "ghost", block = false } = {}) {
  return btn(label, { kind, block, onClick: async () => {
    const how = await shareInvite(inv, householdName);
    if (how === "copied") toast("Invite copied. Paste it in a text or email.");
    else if (how === "manual") {
      openSheet({ title: "Invite message", body: (el) => {
        const ta = h("textarea", { class: "input", rows: 5, readonly: true });
        ta.value = inviteMessage(inv, householdName);
        el.append(h("p", { class: "hint", text: "Copy this and send it to them." }), ta);
        setTimeout(() => { ta.focus(); ta.select(); }, 50);
      } });
    }
  } });
}

export function avatar(user, size = 40) {
  const initials = String(user?.displayName || user?.name || user?.email || "?").trim().split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
  if (user?.picture) {
    const img = h("img", { class: "avatar", src: user.picture, alt: "", width: size, height: size, referrerpolicy: "no-referrer", loading: "lazy" });
    img.addEventListener("error", () => img.replaceWith(h("span", { class: "avatar", style: `width:${size}px;height:${size}px`, text: initials })));
    return img;
  }
  return h("span", { class: "avatar", style: `width:${size}px;height:${size}px`, text: initials });
}

function when(ts) { return ts ? formatTime(ts) : "not yet"; }

export const contact = (u) => u?.email || "";

/** The Settings block. */
export async function householdSection(ctx) {
  const a = await account();
  if (!a?.token) {
    return [
      h("p", { class: "hint", text: "Sign in with Google to share this budget with your household. Everyone sees the same budget on every phone and computer, and bank transactions come in for all of you. Use Sign in with Google on the Account card above." }),
    ];
  }
  const me = a.me || {};
  const st = syncStatus();
  const refused = st.refused ? ` ${st.refused} change${st.refused === 1 ? " wasn’t" : "s weren’t"} accepted by the household (no permission for that budget) and stay${st.refused === 1 ? "s" : ""} on this device only.` : "";
  const line = (st.error || a.syncError ? `Sync problem: ${st.error || a.syncError}` : `Synced ${when(st.lastSyncAt || a.lastSyncAt)}.`) + refused;
  const kids = [
    h("div", { class: "who" },
      avatar(me.user, 44),
      h("span", {},
        h("strong", { text: me.user?.displayName || me.user?.name || "Signed in" }),
        h("span", { class: "muted", text: [contact(me.user), roleLine({ ...me, budgetRoles: me.access }, ctx.state?.budgets)].filter(Boolean).join(" · ") }),
      ),
    ),
    h("p", { class: "hint", text: `${me.household?.name || "Household"}. ${line}` }),
    btn("People", { kind: "ghost", block: true, onClick: () => openPeople(ctx) }),
    btn("Sync now", { kind: "quiet", block: true, onClick: async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try { const r = await syncNow(ctx); toast(r?.changed ? "Synced. Updates from your household are in." : "Up to date"); }
      catch (x) { toast(x.message || "Couldn’t sync"); }
      ctx.render();
    } }),
  ];
  return kids;
}

const OWNER_HINT = "Account owner: every budget, plus people and banks";
const PICK_HINT = "Only the budgets picked below";

function ownerSelect(isOwner) {
  const sel = h("select", { class: "input", "aria-label": "Role" },
    h("option", { value: "member", text: PICK_HINT }),
    h("option", { value: "owner", text: OWNER_HINT }));
  sel.value = isOwner ? "owner" : "member";
  return sel;
}

// View only and Member are no longer offered; a person who has one keeps it until it's changed here.
function budgetRoleSelect(value, name) {
  const sel = h("select", { class: "input", "aria-label": name });
  for (const [v, label] of [["none", "Can’t open"], ["owner", "Budget owner"], ["spender", "Spender (adds transactions)"]]) {
    sel.append(h("option", { value: v, text: label }));
  }
  if (value === "viewer" || value === "member") sel.append(h("option", { value, text: value === "viewer" ? "View only (old)" : "Budget owner" }));
  sel.value = value || "none";
  return sel;
}

/** "What they can open": one role per budget, hidden for an account owner, with a warning when none is picked. */
function budgetPicker(budgets, roles, ownerSel) {
  const sels = {};
  const warn = h("p", { class: "hint warn-line", text: "" });
  const paintWarn = () => {
    const none = ownerSel.value !== "owner" && Object.values(sels).every((s) => s.value === "none");
    warn.textContent = none ? "They won’t be able to open any budget. Pick at least one, or make them an account owner." : "";
  };
  const rows = budgets.map((b) => {
    const s = budgetRoleSelect(roles?.[b.id], b.name);
    s.addEventListener("change", paintWarn);
    sels[b.id] = s;
    return field(b.name, s);
  });
  const wrap = h("div", { class: "budget-picker" }, h("h3", { class: "kicker", text: "What they can open" }), ...rows, warn);
  const show = () => { wrap.hidden = ownerSel.value === "owner"; paintWarn(); };
  ownerSel.addEventListener("change", show);
  show();
  return { el: wrap, values: () => Object.fromEntries(Object.entries(sels).map(([id, s]) => [id, s.value])) };
}

function roleSheet(ctx, a, member, paint) {
  const isOwner = householdRoleOf(member) === "owner";
  const sel = ownerSelect(isOwner);
  const budgets = ownedBudgets(a, ctx.state?.budgets || []);
  const picker = budgetPicker(budgets, member.budgetRoles || {}, sel);
  const sheet = openSheet({ title: `${member.name}’s role`, body: (host) => {
    host.append(field("Role", sel), picker.el, btn("Save", { block: true, onClick: async (e) => {
      const b = e.currentTarget; b.disabled = true;
      try {
        if ((sel.value === "owner") !== isOwner) await setMember(member.userId, { householdRole: sel.value });
        if (sel.value !== "owner") {
          for (const [budgetId, role] of Object.entries(picker.values())) {
            const was = member.budgetRoles?.[budgetId] || "none";
            if (role !== was) await setBudgetAccess(budgetId, { [member.userId]: role === "none" ? null : role });
          }
        }
        toast("Saved");
        sheet.close();
        paint();
      } catch (x) { toast(x.message); b.disabled = false; }
    } }));
  } });
}

/** Tapping a person: what you can do with them, on screen instead of behind a long-press. */
function personSheet(ctx, a, m, { canSee, owner, isMe, paint }) {
  const sheet = openSheet({ title: m.name, body: (host) => {
    host.append(h("p", { class: "hint", text: [contact(m), roleLine(m, ctx.state?.budgets)].filter(Boolean).join(" · ") }));
    if (canSee) host.append(btn("📜 Activity", { block: true, kind: "ghost", onClick: () => { sheet.close(); openActivity(ctx, { person: m }); } }));
    if (isMe) host.append(btn("✏️ Change my name", { block: true, kind: "ghost", onClick: () => { sheet.close(); editName(a.me, paint); } }));
    if (owner && !isMe) {
      host.append(
        btn("👥 Role and budgets", { block: true, kind: "ghost", onClick: () => { sheet.close(); roleSheet(ctx, a, m, paint); } }),
        btn("🗑 Remove from household", { block: true, kind: "danger", onClick: () => { sheet.close(); confirmDialog({
          title: `Remove ${m.name}?`,
          message: "They’re signed out everywhere and can’t see the budget anymore. You can invite them again later.",
          confirm: "Remove", danger: true,
          onConfirm: async () => { try { await removeMember(m.userId); } catch (e) { toast(e.message); } paint(); },
        }); } }),
      );
    }
  } });
}

function logLine(row, members) {
  const who = (members || []).find((m) => m.userId === row.userId)?.name || "Someone";
  const target = row.targetUser || "";
  const named = (members || []).find((m) => m.userId === target)?.name || target;
  const action = row.action || "";
  if (action === "invite.create") return `${who} invited ${target}`;
  if (action === "member.reset_link") return `${who} made a new sign-in link for ${named || "someone"}`;
  if (action === "member.role") return `${who} changed ${named || "a member"}’s household role`;
  if (action === "member.remove") return `${who} removed ${named || "a member"}`;
  if (action === "budget.access") return `${who} changed access for ${named || "someone"}`;
  return `${who} · ${action}`;
}

export function canEditHousehold(account) {
  return isHouseholdOwner(account);
}

export function openPeople(ctx) {
  let host = null;
  let justInvited = null;
  openSheet({ title: "People", body: (el) => { host = el; } });
  const paint = async () => {
    host.replaceChildren(h("p", { class: "hint", text: "Loading…" }));
    let a; let data; let log = { changes: [] };
    try {
      a = (await refreshMe()) || (await account());
      data = await listMembers();
      if (isHouseholdOwner(a)) log = await listHouseholdLog().catch(() => ({ changes: [] }));
    } catch (e) { host.replaceChildren(h("p", { class: "error", text: e.message })); return; }
    const me = a.me;
    const owner = isHouseholdOwner(a);
    const kids = [];
    if (owner) {
      const name = textInput({ value: me.household?.name || "" });
      kids.push(field("Household name", name), btn("Save name", { kind: "quiet", block: true, onClick: async () => {
        try { await renameHousehold(name.value); toast("Saved"); } catch (e) { toast(e.message); }
      } }));
    }
    kids.push(h("h3", { class: "kicker", text: "In this household" }));
    for (const m of data.members || []) {
      const isMe = m.userId === me.user.id;
      const canSee = activityBudgets(ctx).length > 0;
      const tappable = canSee || isMe || owner;
      const row = h("div", { class: `card person${tappable ? " tappable" : ""}` },
        h("div", { class: "who" }, avatar(m, 36), h("span", {},
          h("strong", { text: `${m.name}${isMe ? " (you)" : ""}` }),
          h("span", { class: "muted", text: [contact(m), roleLine(m, ctx.state?.budgets)].filter(Boolean).join(" · ") }),
        ), tappable ? h("span", { class: "person-go", "aria-hidden": "true", text: "›" }) : null),
      );
      if (tappable) {
        const open = () => personSheet(ctx, a, m, { canSee, owner, isMe, paint });
        row.setAttribute("role", "button");
        row.tabIndex = 0;
        row.addEventListener("click", open);
        row.addEventListener("keydown", (e) => { if (e.key === "Enter") open(); });
      }
      kids.push(row);
    }
    if (owner) {
      if ((data.invites || []).length) {
        kids.push(h("h3", { class: "kicker", text: "Invited" }));
        for (const inv of data.invites) {
          kids.push(h("div", { class: "card person invite-row" },
            h("span", { text: `${inv.email || `${inv.name} (link)`} · ${roleLine(inv, ctx.state?.budgets)} · until ${formatTime(inv.expiresAt, { hour: undefined, minute: undefined })}` }),
            h("div", { class: "row-actions" },
              // A link's secret is only shown once, so a lost link is cancelled and made again.
              inv.kind === "link" ? null : shareButton(inv, me.household?.name),
              btn("Cancel", { kind: "quiet", onClick: async () => { await revokeInvite(inv.id); paint(); } }),
            ),
          ));
        }
      }
      const who = textInput({ placeholder: "e.g. Sam", autocomplete: "off" });
      const email = textInput({ type: "email", placeholder: "optional", autocomplete: "off" });
      const sel = ownerSelect(false);
      const picker = budgetPicker(ownedBudgets(a, ctx.state?.budgets || []), {}, sel);
      const out = h("div", { class: "invite-out" });
      if (justInvited?.code) {
        out.append(
          h("p", { class: "hint", text: `Here’s ${justInvited.invite.name}’s link. Nothing is sent automatically, so share it with them. They open it and sign in with Google. Anyone who has it can join until it’s used, so send it only to them. It lasts 7 days.` }),
          shareJoinButton(joinMessage(justInvited.code, { name: justInvited.invite.name, householdName: me.household?.name })),
        );
      } else if (justInvited) {
        out.append(
          h("p", { class: "hint", text: `Here’s the invite for ${justInvited.email}. Nothing is sent automatically, so share it with them. They sign in with Google using that email. It lasts 7 days.` }),
          shareButton(justInvited, me.household?.name, { label: "Share invite link", kind: "primary", block: true }),
        );
      }
      kids.push(
        h("h3", { class: "kicker", text: "Invite someone" }),
        field("Name", who),
        field("Their Google email", email),
        h("p", { class: "hint", text: "With an email, only that Google account can use the invite. Without one, anyone with the link can join once with their Google account." }),
        field("Role", sel),
        picker.el,
        btn("Make invite link", { block: true, onClick: async (e) => {
          const b = e.currentTarget; b.disabled = true;
          const budgetRoles = sel.value === "owner" ? {} : picker.values();
          try {
            const byEmail = !!email.value.trim();
            if (!byEmail && !who.value.trim()) throw new Error("Enter their name.");
            const r = byEmail ? await invite(email.value, sel.value, budgetRoles) : await makeLinkInvite(who.value, budgetRoles, sel.value);
            justInvited = byEmail ? r.invite : r;
            await paint();
            return;
          } catch (x) { out.replaceChildren(h("p", { class: "error", text: x.message })); }
          b.disabled = false;
        } }),
        out,
      );
      const changes = log.changes || [];
      kids.push(h("h3", { class: "kicker", text: "Household changes" }));
      if (!changes.length) kids.push(h("p", { class: "hint", text: "No household changes yet." }));
      else {
        const list = h("div", { class: "hh-log" });
        for (const row of changes) {
          list.append(h("div", { class: "line" },
            h("span", { text: logLine(row, data.members) }),
            h("span", { class: "muted", text: row.at ? formatTime(row.at) : "" }),
          ));
        }
        kids.push(list);
      }
    } else {
      kids.push(h("p", { class: "hint", text: "A household owner can invite people and change roles." }));
    }
    host.replaceChildren(...kids);
  };
  paint();
}

function editName(me, after) {
  const input = textInput({ value: me.user.displayName || me.user.name || "" });
  const sheet = openSheet({ title: "Your name", body: (host) => {
    host.append(field("Name your household sees", input), btn("Save", { block: true, onClick: async () => {
      try { await setMyName(input.value); await refreshMe(); sheet.close(); after?.(); } catch (e) { toast(e.message); }
    } }));
  } });
}
