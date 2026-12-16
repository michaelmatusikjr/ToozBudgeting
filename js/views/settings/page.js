// Settings screen: the page, its sections, account card and this device's settings.
import { h, art, btn, textInput, toast, confirmDialog, secHead, infoBtn } from "../../ui.js";
import { APP_VERSION } from "../../util.js";
import { deviceGet, deviceSet } from "../../store.js";
import { requestPermission, scheduleLocal } from "../../notify.js";
import { isIOS, isStandalone, canInstall, promptInstall } from "../../pwa.js";
import { openWhatsNew } from "../../whatsnew.js";
import { DEFAULT_SIDE } from "../../actionMenu.js";
import { renderGoogleButton, signOut, hasBudgetAccess, canManageBudgetAccess, listDeletedBudgets, downloadActivityCsv } from "../../account.js";
import { openActivity } from "../activity.js";
import { bankSection, openBankSheet } from "../bank.js";
import { householdSection, avatar } from "../household.js";
import { payeeSettingsCard } from "../payees.js";
import { getTimeZone } from "../../time.js";
import { appearanceSection } from "./appearance.js";
import { bankPushControl, budgetCard, download, factoryReset, importFile, line, newBudget, renameBudget } from "./data.js";
import { demoCard } from "../../demo.js";
import { syncStatus } from "../../sync.js";

export async function renderSettings(root, ctx) {
  const budget = ctx.budget();
  const user = (ctx.state.users || []).find((u) => u.userId === ctx.state.activeUserId);
  const theme = (await deviceGet("theme")) || "system";
  const perm = "Notification" in window ? Notification.permission : "unsupported";
  const signedIn = !!ctx.account?.token;
  const me = ctx.account?.me?.user || {};
  const TABS = [["account", "person", "Account"], ["budgets", "coins", "Budgets"], ["data", "data", "Data"]];
  let tab = ctx.ui.settingsTab;
  if (!TABS.some(([id]) => id === tab)) {
    tab = (await deviceGet("settingsTab")) || "account";
    if (!TABS.some(([id]) => id === tab)) tab = "account";
    ctx.ui.settingsTab = tab;
  }

  const tabs = h("div", { class: "set-tabs", role: "tablist" });
  for (const [id, icon, label] of TABS) {
    const on = tab === id;
    tabs.append(h("button", {
      type: "button",
      class: `set-tab${on ? " on" : ""}`,
      role: "tab",
      "aria-selected": on ? "true" : "false",
      onclick: async () => {
        ctx.ui.settingsTab = id;
        await deviceSet("settingsTab", id);
        ctx.render();
      },
    }, art(icon), h("span", { text: label })));
  }
  root.append(tabs);
  const pane = h("div", { class: "set-pane" });

  if (tab === "account") {
    pane.append(accountCard(ctx, user, signedIn, me));
    if (signedIn) {
      const houseBody = h("div", { class: "set-card set-household" });
      for (const kid of (await householdSection(ctx)) || []) houseBody.append(kid);
      pane.append(setSec("Household", houseBody));
    }
    pane.append(await appearanceSection(ctx, theme));
    pane.append(await deviceSection(ctx));
    const notifInfo = [
      `Notification permission on this device: ${perm}.`,
      isIOS() && !isStandalone() ? "On iPhone, add ToozBudgeting to the Home Screen first (iOS 16.4 or later); notifications can't show until then." : null,
    ];
    const notifKids = [];
    if (ctx.account?.token) notifKids.push(await bankPushControl(ctx));
    if (perm !== "granted") {
      notifKids.push(btn("Allow notifications", { block: true, kind: "ghost", disabled: perm === "unsupported", onClick: async () => { await requestPermission(); scheduleLocal(ctx.budget(), ctx.month); ctx.render(); } }));
    } else if (!notifKids.length) {
      notifKids.push(h("div", { class: "set-row" }, h("span", { text: "Allowed on this device" }), h("span", { class: "set-row-ok", text: "On" })));
    }
    pane.append(setSec(["Notifications", { info: notifInfo }], h("div", { class: "set-card" }, ...notifKids)));
    pane.append(setSec("Remove or reset", h("div", { class: "set-card set-risky" }, logOutButton(ctx, user, signedIn))));
  }

  if (tab === "budgets") {
    pane.append(setSec("This budget",
      h("div", { class: "set-card" },
        line(budget?.name || "Budget", "Rename", () => renameBudget(ctx, budget?.id)),
      ),
    ));
    let deleted = [];
    if (ctx.account?.token) {
      try { deleted = ((await listDeletedBudgets()).budgets || []).filter((row) => canManageBudgetAccess(ctx.account, row.id)); }
      catch { deleted = []; }
    }
    const visible = (ctx.state.budgets || []).filter((b) => hasBudgetAccess(ctx.account, b.id));
    // The budget in use comes first; the rest keep their order.
    const activeBudgets = visible.filter((b) => !b.archived).sort((a, b) => (b.id === ctx.state.activeBudgetId) - (a.id === ctx.state.activeBudgetId));
    const archivedBudgets = visible.filter((b) => b.archived);
    pane.append(h("div", { class: "set-sec-h", text: "Active budgets" }));
    for (const b of activeBudgets) pane.append(budgetCard(ctx, b, false));
    if (!ctx.demo) pane.append(demoCard(ctx));
    if (archivedBudgets.length) {
      pane.append(h("div", { class: "set-sec-h set-sec-h-gap", text: "Archived" }));
      for (const b of archivedBudgets) pane.append(budgetCard(ctx, b, true));
    }
    if (deleted.length) {
      pane.append(h("div", { class: "set-sec-h set-sec-h-gap", text: "Deleted budgets (30 days)" }));
      for (const row of deleted) {
        const card = h("div", { class: "set-budget-card archived" });
        const days = row.daysLeft == null ? "" : (row.daysLeft === 1 ? "1 day left" : `${row.daysLeft} days left`);
        card.append(
          h("div", { class: "set-budget-info" },
            h("div", { class: "set-budget-name", text: row.name || row.id }),
            days ? h("div", { class: "set-budget-meta", text: days }) : null,
          ),
          h("div", { class: "set-budget-actions" },
            btn("📤 Export activity", { kind: "ghost small", onClick: async () => {
              try {
                const { blob, filename } = await downloadActivityCsv(row.id);
                const url = URL.createObjectURL(blob);
                const a = h("a", { href: url, download: filename });
                document.body.append(a); a.click(); a.remove();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              } catch (e) { toast(e.message); }
            } }),
          ),
        );
        pane.append(card);
      }
    }
    const create = btn("+ Create new budget", { kind: "primary", block: true, onClick: () => newBudget(ctx) });
    create.classList.add("set-create");
    if (ctx.readOnly()) create.disabled = true;
    pane.append(create);
    if (budget) pane.append(setSec("Payees", payeeSettingsCard(ctx)));
  }

  if (tab === "data") {
    if (signedIn) pane.append(setSec("Activity", h("div", { class: "set-card" }, btn("📜 Open activity history", { kind: "ghost", block: true, onClick: () => openActivity(ctx, {}) }))));
    pane.append(secHead("Backup and restore", { info: [
      "Export backup saves one file with everything in ToozBudgeting: every budget, account, transaction and setting. Keep it somewhere safe.",
      "Import backup loads a file you exported earlier. It replaces everything currently in ToozBudgeting, and asks before it does.",
    ] }));
    const importErr = h("div", { class: "set-budget-err" });
    pane.append(h("div", { class: "btn-pair" },
      btn("Export backup", { kind: "primary", onClick: () => download(ctx) }),
      btn("Import backup", { kind: "navy-out", onClick: () => importFile(ctx, importErr) }),
    ), importErr);

    if (signedIn) pane.append(setSec("Bank sync", h("div", { class: "set-card set-bank" }, ...(await bankSection(ctx)))));
    if (ctx.ui.openBank) {
      ctx.ui.openBank = false;
      setTimeout(() => openBankSheet(ctx), 0);
    }

    pane.append(h("div", { class: "set-version", text: `ToozBudgeting · v${APP_VERSION}` }));
    pane.append(h("button", { type: "button", class: "set-whatsnew", text: "What's new", onclick: () => openWhatsNew() }));
    pane.append(h("p", { class: "hint legal-links set-legal" }, h("a", { href: "./privacy.html", text: "Privacy" }), " · ", h("a", { href: "./terms.html", text: "Terms" })));
    if (canInstall() || (isIOS() && !isStandalone())) {
      pane.append(btn("Install app", { block: true, kind: "ghost", onClick: async () => {
        const res = await promptInstall();
        if (res.reason === "ios") toast("On iPhone: Share, then Add to Home Screen.");
      }}));
    }
    pane.append(secHead("Remove or reset", { info: ctx.account?.token
      ? "Wipes the budgets on this device and signs this device out, then takes you back to the setup wizard. Your household’s budget stays safe on the server. Export a backup first if you want to keep a local copy."
      : "Wipes everything stored in this copy of ToozBudgeting and takes you back to the setup wizard, as if you'd just opened it for the first time. Export a backup first if you want to keep anything." }));
    pane.append(btn("Erase this device and start over", { kind: "ghost danger", block: true, onClick: () => factoryReset(ctx) }));
  }

  root.append(pane);
}

/** A Settings section. `title` is a string, or [title, { info, action }] for a header with an ⓘ or an action. */
export function setSec(title, ...kids) {
  const head = Array.isArray(title) ? secHead(title[0], title[1]) : (title ? secHead(title) : null);
  return h("div", { class: "set-sec" }, head, ...kids.filter(Boolean));
}

function accountCard(ctx, user, signedIn, me) {
  const wrap = h("div", { class: "set-account" });
  const displayName = signedIn
    ? (me.displayName || me.name || user?.displayName || "Signed in")
    : (user?.displayName || "Guest");
  const meta = signedIn ? (me.email || "") : (user?.isGuest || !user?.email ? "Guest account" : user.email);
  const ident = h("div", { class: "set-card set-ident-card" });
  const row = h("div", { class: "set-ident" });
  if (signedIn && me.picture) row.append(avatar(me, 44));
  else {
    row.append(h("div", { class: "set-avatar", text: String(displayName).slice(0, 1).toUpperCase() }));
  }
  const nameBox = h("div", { class: "set-ident-text" });
  if (!signedIn && user) {
    const nameRow = h("button", { type: "button", class: "set-ident-name-btn" });
    nameRow.append(h("span", { class: "set-ident-name", text: displayName }), h("span", { class: "set-ident-edit", text: "✏️" }));
    nameRow.addEventListener("click", () => editLocalName(ctx, user, nameBox, displayName));
    nameBox.append(nameRow);
  } else {
    nameBox.append(h("div", { class: "set-ident-name", text: displayName }));
  }
  nameBox.append(h("div", { class: "set-ident-meta", text: meta }));
  row.append(nameBox);
  ident.append(row);
  wrap.append(ident);

  if (!signedIn) {
    const guest = h("div", { class: "set-card set-guest" });
    guest.append(
      h("div", { class: "set-guest-title" }, h("span", { text: "Sign in to sync and share" }),
        infoBtn("Guest account", "This budget lives only on this device. Sign in with Google to use it on every phone and computer, and to share it with your household.")),
    );
    const host = h("div", { class: "gsi-host" });
    const err = h("p", { class: "error", text: ctx.account?.signedOutReason || "" });
    setTimeout(() => renderGoogleButton(host, {
      onSignedIn: (acct) => ctx.accountSignedIn(acct),
      onError: (m) => { err.textContent = m; },
    }), 0);
    guest.append(host, err);
    wrap.append(guest);
  }

  if (user?.userId || me.id) {
    row.append(infoBtn("Your account", [
      signedIn ? "Signed in with Google. Your budgets sync to your household on every device." : "A guest profile on this device only.",
      `User ID: ${me.id || user?.userId}`,
    ]));
  }

  return wrap;
}

function unsyncedWarning() {
  const n = syncStatus().pending;
  return n ? `${n.toLocaleString("en-US")} change${n === 1 ? " on this device hasn’t" : "s on this device haven’t"} reached your household yet. Sign out now and ${n === 1 ? "it stays" : "they stay"} only here. ` : "";
}

function logOutButton(ctx, user, signedIn) {
  return btn(signedIn ? "Sign out of this device" : "Back to sign in", {
    kind: "ghost danger",
    block: true,
    onClick: () => confirmDialog({
      title: signedIn ? "Sign out?" : "Back to sign in?",
      message: signedIn
        ? unsyncedWarning() + "This device stops syncing with your household. The budget stays on this device until you sign in again."
        : "The budget stays on this device. Choose Try it on this device on the first screen to come back to it.",
      confirm: signedIn ? "Sign out" : "Back to sign in",
      danger: true,
      onConfirm: async () => {
        if (signedIn) { await signOut(); ctx.accountSignedOut(); }
        else ctx.logOut();
      },
    }),
  });
}

function editLocalName(ctx, user, nameBox, current) {
  const input = textInput({ value: current });
  input.setAttribute("autofocus", "");
  const save = () => {
    const name = input.value.trim();
    if (!name) { ctx.render(); return; }
    ctx.saveUser({ ...user, displayName: name });
    ctx.render();
  };
  nameBox.replaceChildren(
    h("div", { class: "set-ident-editrow" },
      input,
      btn("Save", { kind: "good small", onClick: save }),
    ),
  );
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
  input.focus();
}

/** Settings › This device: time zone and which corner holds the Budget page's + button. */
async function deviceSection(ctx) {
  const tz = getTimeZone().replace(/_/g, " ");
  const sideSel = h("select", { class: "input set-row-sel", "aria-label": "Budget + button corner" });
  for (const [v, t] of [["right", "Bottom right"], ["left", "Bottom left"]]) sideSel.append(h("option", { value: v, text: t }));
  sideSel.value = (await deviceGet("actionSide")) || DEFAULT_SIDE;
  sideSel.addEventListener("change", async () => { await deviceSet("actionSide", sideSel.value); ctx.ui.actionSide = sideSel.value; toast("Saved"); });
  return setSec("This device", h("div", { class: "set-card set-rows" },
    h("div", { class: "set-row" },
      h("span", { class: "set-row-l" }, h("span", { text: "Budget + button" }),
        infoBtn("Budget + button", "On the Budget page, tap the + button for Add transaction, Auto-Assign, Add category, Add group and History, then tap one. Or press the button, slide onto an action and let go. Pick the corner that suits your thumb.")),
      sideSel,
    ),
    h("div", { class: "set-row" },
      h("span", { class: "set-row-l" }, h("span", { text: "Time zone" }),
        infoBtn("Time zone", "Set by this device. Change it in your phone’s Date & Time settings.")),
      h("span", { class: "set-row-v", text: tz }),
    ),
  ));
}
