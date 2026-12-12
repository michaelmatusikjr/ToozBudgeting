/** Settings > Household: who's signed in, the people in the household, invites, roles, and sync status. */
import { h, btn, openSheet, field, textInput, toast, confirmDialog, bindContextMenu } from "../ui.js";
import { formatTime } from "../time.js";
import {
  account, listMembers, listHouseholdLog, invite, revokeInvite, setMember, removeMember, setMyName,
  renameHousehold, refreshMe, ROLE_LABEL, ROLE_HINT, shareInvite, inviteMessage,
  isHouseholdOwner, householdRoleOf, ownedBudgets, authConfig,
} from "../account.js";
import { makeLinkInvite, makeResetLink, joinMessage } from "../login.js";
import { openLoginSheet, shareJoinButton } from "./login.js";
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

/** Their Google email, or @username for a password-only person. */
export const contact = (u) => u?.email || (u?.username ? `@${u.username}` : "");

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
        h("span", { class: "muted", text: `${contact(me.user)} · ${ROLE_LABEL[householdRoleOf(me)]}` }),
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

function householdRoleSelect(value) {
  const sel = h("select", { class: "input" });
  for (const r of ["owner", "member"]) {
    sel.append(h("option", { value: r, text: `${ROLE_LABEL[r]}: ${ROLE_HINT[r]}` }));
  }
  sel.value = value === "owner" ? "owner" : "member";
  return sel;
}

function budgetRoleSelect(value, spender) {
  const sel = h("select", { class: "input" });
  const opts = spender ? [["none", "No access"], ["owner", "Budget owner"], ["spender", "Spender (adds transactions)"]]
    : [["none", "No access"], ["owner", "Owner"], ["member", "Member"], ["viewer", "View only"]];
  for (const [v, label] of opts) {
    sel.append(h("option", { value: v, text: label }));
  }
  sel.value = value || "none";
  return sel;
}

function changeRoleSheet(member, paint) {
  const sel = householdRoleSelect(householdRoleOf(member));
  const sheet = openSheet({ title: "Change Role", body: (host) => {
    host.append(
      h("p", { class: "hint", text: `Household role for ${member.name}` }),
      field("Role", sel),
      btn("Save", { block: true, onClick: async () => {
        try {
          await setMember(member.userId, { householdRole: sel.value });
          toast(`${member.name} is now ${ROLE_LABEL[sel.value].toLowerCase()}`);
          sheet.close();
          paint();
        } catch (e) { toast(e.message); }
      } }),
    );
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
    let a; let data; let log = { changes: [] }; let cfg = {};
    try {
      cfg = await authConfig();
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
      const role = householdRoleOf(m);
      // Tap a person to see what they did, in the budgets you're allowed to see (household Owner: all; budget Owner: theirs).
      const canSee = activityBudgets(ctx).length > 0;
      const row = h("div", { class: `card person${canSee ? " tappable" : ""}` },
        h("div", { class: "who" }, avatar(m, 36), h("span", {},
          h("strong", { text: `${m.name}${isMe ? " (you)" : ""}` }),
          h("span", { class: "muted", text: `${contact(m)} · ${ROLE_LABEL[role]}` }),
        ), canSee ? h("span", { class: "person-go", "aria-hidden": "true", text: "📜 ›" }) : null),
      );
      if (canSee) {
        row.setAttribute("role", "button");
        row.tabIndex = 0;
        row.addEventListener("click", (e) => { if (!e.target.closest("button")) openActivity(ctx, { person: m }); });
        row.addEventListener("keydown", (e) => { if (e.key === "Enter") openActivity(ctx, { person: m }); });
      }
      if (owner && !isMe) {
        bindContextMenu(row, () => [
          ...(canSee ? [{ label: "📜 Activity", onClick: () => openActivity(ctx, { person: m }) }] : []),
          { label: "✏️ Change Role", onClick: () => changeRoleSheet(m, paint) },
          ...(cfg.passwords ? [{ label: "🔑 New sign-in link", onClick: () => resetLinkSheet(m, me) }] : []),
          { label: "🗑 Remove", onClick: () => confirmDialog({
            title: `Remove ${m.name}?`,
            message: "They’re signed out everywhere and can’t see the budget anymore. You can invite them again later.",
            confirm: "Remove", danger: true,
            onConfirm: async () => { try { await removeMember(m.userId); } catch (e) { toast(e.message); } paint(); },
          }) },
        ]);
      }
      if (isMe) {
        row.append(btn("Change my name", { kind: "quiet", onClick: () => editName(me, paint) }));
        if (cfg.passwords) row.append(btn(me.user.username ? "Change username or password" : "Add a username and password", { kind: "quiet", onClick: () => openLoginSheet(me, paint) }));
      }
      kids.push(row);
    }
    if (owner) {
      if ((data.invites || []).length) {
        kids.push(h("h3", { class: "kicker", text: "Invited" }));
        for (const inv of data.invites) {
          const hh = householdRoleOf(inv);
          kids.push(h("div", { class: "card person invite-row" },
            h("span", { text: `${inv.email || `${inv.name} (link)`} · ${ROLE_LABEL[hh]} · until ${formatTime(inv.expiresAt, { hour: undefined, minute: undefined })}` }),
            h("div", { class: "row-actions" },
              // A link's secret is only shown once, so a lost link is cancelled and made again.
              inv.kind === "link" ? null : shareButton(inv, me.household?.name),
              btn("Cancel", { kind: "quiet", onClick: async () => { await revokeInvite(inv.id); paint(); } }),
            ),
          ));
        }
      }
      const who = textInput({ placeholder: "e.g. Sam", autocomplete: "off" });
      const email = textInput({ type: "email", placeholder: cfg.passwords ? "optional" : "their Google email", autocomplete: "off" });
      const sel = householdRoleSelect("member");
      const grants = ownedBudgets(a, ctx.state?.budgets || []);
      const budgetSels = {};
      const budgetFields = grants.map((b) => {
        const s = budgetRoleSelect("none", cfg.passwords);
        budgetSels[b.id] = s;
        return field(b.name, s);
      });
      const out = h("div", { class: "invite-out" });
      if (justInvited?.code) {
        out.append(
          h("p", { class: "hint", text: `Here’s ${justInvited.invite.name}’s link. Nothing is sent automatically, so share it with them. Anyone who has it can join until it’s used, so send it only to them. It lasts 7 days.` }),
          shareJoinButton(joinMessage(justInvited.code, { name: justInvited.invite.name, householdName: me.household?.name })),
        );
      } else if (justInvited) {
        out.append(
          h("p", { class: "hint", text: `Invited ${justInvited.email}. Nothing is sent automatically, so share the link with them. They sign in with Google using that email. The invite lasts 14 days.` }),
          shareButton(justInvited, me.household?.name, { kind: "primary", block: true }),
        );
      }
      kids.push(
        h("h3", { class: "kicker", text: "Invite someone" }),
        ...(cfg.passwords ? [field("Name", who), h("p", { class: "hint", text: "Leave the email blank to send a link where they pick a username and password, or sign in with Google." })] : []),
        field(cfg.passwords ? "Google email" : "Email", email),
        field("Household role", sel),
        ...budgetFields,
        btn("Invite", { block: true, onClick: async (e) => {
          const b = e.currentTarget; b.disabled = true;
          const budgetRoles = {};
          for (const [id, s] of Object.entries(budgetSels)) budgetRoles[id] = s.value;
          try {
            const link = cfg.passwords && !email.value.trim();
            if (link && !who.value.trim()) throw new Error("Enter their name.");
            const r = link ? await makeLinkInvite(who.value, budgetRoles, sel.value) : await invite(email.value, sel.value, budgetRoles);
            justInvited = link ? r : r.invite;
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

/** Owner: a one-time link (24 hours) that lets this person set a new username and password. */
function resetLinkSheet(m, me) {
  confirmDialog({
    title: `New sign-in link for ${m.name}?`,
    message: "It works once, for 24 hours. When they use it they pick a new password, and their other devices are signed out.",
    confirm: "Make link",
    onConfirm: async () => {
      try {
        const r = await makeResetLink(m.userId);
        openSheet({ title: "Sign-in link", body: (el) => el.append(
          h("p", { class: "hint", text: `Send this to ${m.name} only. Anyone who has it can sign in as them until it’s used.` }),
          shareJoinButton(joinMessage(r.code, { reset: true, householdName: me.household?.name })),
        ) });
      } catch (e) { toast(e.message); }
    },
  });
}
