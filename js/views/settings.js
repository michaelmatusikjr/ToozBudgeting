import { h, art, btn, openSheet, field, textInput, toast, confirmDialog, bindContextMenu, searchableSel, btnRow, secHead, infoBtn } from "../ui.js?v=1131";
import { APP_VERSION, toTitleCase, uid } from "../util.js?v=1131";
import { exportData, deviceGet, deviceSet, importData } from "../store.js?v=1131";
import { freshBudgetShell, copyCategories, addAccount, addCreditCard } from "../mutate.js?v=1131";
import { requestPermission, scheduleLocal } from "../notify.js?v=1131";
import { bankPushStatus, enableBankPush, disableBankPush, testBankPush } from "../push.js?v=1131";
import { isIOS, isStandalone, canInstall, promptInstall } from "../pwa.js?v=1131";
import { openWhatsNew } from "../whatsnew.js?v=1131";
import { THEMES, deriveCustom, resolveTheme, customFrom, normalizeThemeSettings, PICKABLE } from "../theme.js?v=1131";
import { renderGoogleButton, signOut, hasBudgetAccess, canManageBudgetAccess, listDeletedBudgets, downloadActivityCsv } from "../account.js?v=1131";
import { openManageAccess } from "./access.js?v=1131";
import { openActivity } from "./activity.js?v=1131";
import { bankSection, openBankSheet } from "./bank.js?v=1131";
import { householdSection, avatar } from "./household.js?v=1131";
import { payeeSettingsCard } from "./payees.js?v=1131";
import { getTimeZone, formatTime } from "../time.js?v=1131";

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
  }

  if (tab === "budgets") {
    pane.append(setSec("This budget",
      h("div", { class: "set-card" },
        line(budget?.name || "Budget", "Rename", () => renameBudget(ctx, budget?.id)),
        line("Accounts and cards", "Add", () => ctx.go("accounts")),
      ),
    ));
    if (budget) pane.append(setSec("Payees", payeeSettingsCard(ctx)));
    let deleted = [];
    if (ctx.account?.token) {
      try { deleted = ((await listDeletedBudgets()).budgets || []).filter((row) => canManageBudgetAccess(ctx.account, row.id)); }
      catch { deleted = []; }
    }
    const visible = (ctx.state.budgets || []).filter((b) => hasBudgetAccess(ctx.account, b.id));
    // The budget in use comes first; the rest keep their order.
    const activeBudgets = visible.filter((b) => !b.archived).sort((a, b) => (b.id === ctx.state.activeBudgetId) - (a.id === ctx.state.activeBudgetId));
    const archivedBudgets = visible.filter((b) => b.archived);
    pane.append(h("div", { class: "set-sec-h", text: "Active Budgets" }));
    for (const b of activeBudgets) pane.append(budgetCard(ctx, b, false));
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
            btn("📤 Export Activity", { kind: "ghost small", onClick: async () => {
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
    const create = btn("+ Create New Budget", { kind: "primary", block: true, onClick: () => newBudget(ctx) });
    create.classList.add("set-create");
    if (ctx.readOnly()) create.disabled = true;
    pane.append(create);
  }

  if (tab === "data") {
    pane.append(secHead("Backup & Restore", { info: [
      "Export Backup saves one file with everything in ToozBudgeting: every budget, account, transaction and setting. Keep it somewhere safe.",
      "Import Backup loads a file you exported earlier. It replaces everything currently in ToozBudgeting, and asks before it does.",
    ] }));
    const importErr = h("div", { class: "set-budget-err" });
    pane.append(h("div", { class: "btn-pair" },
      btn("Export Backup", { kind: "primary", onClick: () => download(ctx) }),
      btn("Import Backup", { kind: "navy-out", onClick: () => importFile(ctx, importErr) }),
    ), importErr);

    if (signedIn) pane.append(setSec("Bank sync", h("div", { class: "set-card set-bank" }, ...(await bankSection(ctx)))));
    if (ctx.ui.openBank) {
      ctx.ui.openBank = false;
      setTimeout(() => openBankSheet(ctx), 0);
    }

    pane.append(secHead("Factory Reset", { info: ctx.account?.token
      ? "Wipes the budgets on this device and signs this device out, then takes you back to the setup wizard. Your household’s budget stays safe on the server. Export a backup first if you want to keep a local copy."
      : "Wipes everything stored in this copy of ToozBudgeting and takes you back to the setup wizard, as if you'd just opened it for the first time. Export a backup first if you want to keep anything." }));
    pane.append(btn("Factory Reset", { kind: "ghost danger", block: true, onClick: () => factoryReset(ctx) }));

    pane.append(h("div", { class: "set-version", text: `ToozBudgeting · v${APP_VERSION}` }));
    pane.append(h("button", { type: "button", class: "set-whatsnew", text: "What's new", onclick: () => openWhatsNew() }));
    pane.append(h("p", { class: "hint legal-links set-legal" }, h("a", { href: "./privacy.html", text: "Privacy" }), " · ", h("a", { href: "./terms.html", text: "Terms" })));
    if (canInstall() || (isIOS() && !isStandalone())) {
      pane.append(btn("Install app", { block: true, kind: "ghost", onClick: async () => {
        const res = await promptInstall();
        if (res.reason === "ios") toast("On iPhone: Share, then Add to Home Screen.");
      }}));
    }
  }

  root.append(pane);
}

/** A Settings section. `title` is a string, or [title, { info, action }] for a header with an ⓘ or an action. */
function setSec(title, ...kids) {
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

  wrap.append(btn("Log Out", {
    kind: "ghost danger",
    block: true,
    onClick: () => confirmDialog({
      title: signedIn ? "Sign out?" : "Log out?",
      message: signedIn
        ? "This device stops syncing with your household. The budget stays on this device until you sign in again."
        : "This ends the session on this device. The budget stays here so you can log in again.",
      confirm: signedIn ? "Sign out" : "Log Out",
      danger: true,
      onConfirm: async () => {
        if (signedIn) { await signOut(); ctx.accountSignedOut(); }
        else ctx.logOut();
      },
    }),
  }));
  return wrap;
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


/** Settings › This device: time zone and which side the Budget page's swipe menu opens on. */
async function deviceSection(ctx) {
  const tz = getTimeZone().replace(/_/g, " ");
  const sideSel = h("select", { class: "input set-row-sel", "aria-label": "Budget actions menu side" });
  for (const [v, t] of [["left", "Left side"], ["right", "Right side"]]) sideSel.append(h("option", { value: v, text: t }));
  sideSel.value = (await deviceGet("actionSide")) || "left";
  sideSel.addEventListener("change", async () => { await deviceSet("actionSide", sideSel.value); ctx.ui.actionSide = sideSel.value; toast("Saved"); });
  return setSec("This device", h("div", { class: "set-card set-rows" },
    h("div", { class: "set-row" },
      h("span", { class: "set-row-l" }, h("span", { text: "Swipe menu" }),
        infoBtn("Budget actions menu", "On the Budget page, swipe sideways anywhere for Transaction, Category, Group, Goals and Assign. Swipe right to open it on the left, or swipe left to open it on the right. Keep holding and move your thumb up or down to turn it; let go on an action to run it, or let go first and tap.")),
      sideSel,
    ),
    h("div", { class: "set-row" },
      h("span", { class: "set-row-l" }, h("span", { text: "Time zone" }),
        infoBtn("Time zone", "Set by this device. Change it in your phone’s Date & Time settings.")),
      h("span", { class: "set-row-v", text: tz }),
    ),
  ));
}

const THEME_LABEL = { standard: "Standard", paper: "Paper", ink: "Ink", dusk: "Dusk", custom: "Custom" };

function themeSelect(value, onChange) {
  const sel = h("select", { class: "input" });
  for (const id of PICKABLE) sel.append(h("option", { value: id, text: THEME_LABEL[id] }));
  sel.value = value;
  sel.addEventListener("change", () => onChange(sel.value));
  return sel;
}

function timeInput(value, onChange) {
  const input = h("input", { class: "input", type: "time", value });
  input.addEventListener("change", () => { if (input.value) onChange(input.value); });
  return input;
}

async function appearanceSection(ctx, theme) {
  const settings = normalizeThemeSettings({
    theme,
    light: await deviceGet("themeLight"),
    dark: await deviceGet("themeDark"),
    night: await deviceGet("themeNight"),
  });
  const stored = settings.theme;
  const customSaved = await deviceGet("customTheme");
  const apply = async () => { await ctx.refreshTheme(); ctx.render(); };
  const grid = h("div", { class: "theme-grid" });
  const paintPick = async (id) => {
    await deviceSet("theme", id);
    apply();
  };
  for (const id of ["standard", "paper", "ink", "dusk"]) {
    const t = THEMES[id];
    grid.append(themeSwatch(t, stored === id, () => paintPick(id)));
  }
  const customFace = deriveCustom(customSaved || {});
  grid.append(themeSwatch({
    name: "Custom", hint: "Your colors",
    bg: customFace.bg, surface: customFace.surface, ink: customFace.ink, accent: customFace.accent, band: customFace.band,
  }, stored === "custom", async () => {
    const saved = customSaved || (await deviceGet("customTheme"));
    if (!saved) { openCustomTheme(ctx, null); return; }
    paintPick("custom");
  }));
  const lightT = settings.light === "custom" ? customFace : THEMES[settings.light];
  grid.append(themeSwatch({
    name: "Match this phone", hint: `${THEME_LABEL[settings.light]} in light, ${THEME_LABEL[settings.dark]} in dark`,
    bg: lightT.bg, surface: lightT.surface, ink: lightT.ink, accent: lightT.accent, band: lightT.band,
  }, stored === "system", () => paintPick("system")));
  const kids = [grid];
  if (stored === "system") {
    kids.push(h("div", { class: "theme-pair" },
      field("Light mode", themeSelect(settings.light, async (v) => { await deviceSet("themeLight", v); apply(); })),
      field("Dark mode", themeSelect(settings.dark, async (v) => { await deviceSet("themeDark", v); apply(); })),
    ));
  }
  if (stored === "custom" || settings.light === "custom" || settings.dark === "custom" || (settings.night.on && settings.night.theme === "custom")) {
    kids.push(btn("Edit custom colors", { kind: "ghost", block: true, onClick: () => openCustomTheme(ctx, customSaved) }));
  }
  const night = settings.night;
  const saveNight = async (patch) => { await deviceSet("themeNight", { ...night, ...patch }); apply(); };
  const toggle = h("input", { type: "checkbox", class: "tx-xfer-input", checked: night.on, "aria-label": "Change the theme at night" });
  toggle.addEventListener("change", () => saveNight({ on: toggle.checked }));
  kids.push(h("label", { class: `tx-xfer theme-night-toggle${night.on ? " on" : ""}` },
    h("span", { class: "theme-night-label" },
      h("span", { text: "Change the theme at night" }),
      h("span", { class: "muted", text: night.on ? `${THEME_LABEL[night.theme]} from ${fmtClock(night.start)} to ${fmtClock(night.end)}` : "A different theme during the hours you pick" }),
    ),
    toggle,
    h("span", { class: "tx-xfer-track", "aria-hidden": "true" }, h("span", { class: "tx-xfer-knob" })),
  ));
  if (night.on) {
    kids.push(h("div", { class: "theme-night" },
      h("div", { class: "theme-night-times" },
        field("Starts", timeInput(night.start, (v) => saveNight({ start: v }))),
        field("Ends", timeInput(night.end, (v) => saveNight({ end: v }))),
      ),
      field("Night theme", themeSelect(night.theme, (v) => saveNight({ theme: v }))),
    ));
  }
  return setSec("Appearance", h("div", { class: "set-card set-appearance" }, ...kids));
}

function fmtClock(hhmm) {
  const [hh, mm] = String(hhmm).split(":").map(Number);
  const d = new Date(2000, 0, 1, hh, mm);
  return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
}

function themeSwatch(theme, on, onClick) {
  return h("button", {
    type: "button",
    class: `theme-swatch${on ? " on" : ""}`,
    style: `--sw-bg:${theme.bg};--sw-surface:${theme.surface};--sw-ink:${theme.ink};--sw-accent:${theme.accent};--sw-band:${theme.band}`,
    onclick: onClick,
  },
    h("span", { class: "swatch-face", "aria-hidden": "true" }),
    h("span", { class: "swatch-name", text: theme.name }),
    h("span", { class: "swatch-hint", text: theme.hint }),
  );
}

function openCustomTheme(ctx, saved) {
  const draft = customFrom(saved || {});
  const sheet = openSheet({
    title: "Custom theme",
    body: (host) => {
      const preview = h("div", { class: "theme-preview" });
      const paint = () => {
        const d = deriveCustom(draft);
        preview.replaceChildren(
          h("div", { class: "theme-preview-band", text: "Bills", style: `background:${d.band};color:${d.ink}` }),
          h("div", { class: "theme-preview-row", style: `background:${d.surface};color:${d.ink}` },
            h("span", { text: "Groceries" }),
            h("strong", { text: "$120.00", style: `color:${d.vars["--good"]}` }),
          ),
          h("div", { style: `background:${d.surface};padding:0 12px 12px` },
            h("div", { text: "Button", style: `display:inline-flex;align-items:center;min-height:40px;padding:0 14px;border-radius:12px;background:${d.accent};color:${d.vars["--accent-ink"]};font-weight:600` }),
          ),
        );
      };
      const picker = (label, key) => {
        const input = h("input", { class: "input", type: "color", value: draft[key], "aria-label": label });
        input.addEventListener("input", () => { draft[key] = input.value; paint(); });
        return field(label, input);
      };
      host.append(
        h("p", { class: "hint", text: "Set the background, the cards, the text, and one accent. Everything else follows from those." }),
        preview,
        picker("Background", "bg"),
        picker("Cards", "surface"),
        picker("Text", "ink"),
        picker("Accent", "accent"),
        btn("Use this theme", { block: true, onClick: async () => {
          const next = customFrom(draft);
          await deviceSet("customTheme", next);
          const cur = resolveTheme((await deviceGet("theme")) || "system");
          // Picking colors for the first time (or while on another named theme) switches to them.
          if (cur !== "system") await deviceSet("theme", "custom");
          sheet.close();
          await ctx.refreshTheme();
          ctx.render();
        }}),
      );
      paint();
    },
  });
}

function line(label, action, onClick, kind = "quiet") {
  const tone = label.startsWith("Reset") ? "danger" : kind;
  return h("div", { class: "line" }, h("span", { text: label }), btn(action, { kind: tone, onClick }));
}

function budgetCard(ctx, b, archived) {
  const active = b.id === ctx.state.activeBudgetId;
  const ro = !!ctx.readOnly();
  const card = h("div", { class: `set-budget-card${active ? " on" : ""}${archived ? " archived" : ""}` });
  const meta = active
    ? "✓ Currently active"
    : (b.createdAt ? `Created ${formatTime(b.createdAt, { hour: undefined, minute: undefined })}` : "");
  const info = h("div", { class: "set-budget-info" },
    h("div", { class: "set-budget-name", text: b.name }),
    meta ? h("div", { class: `set-budget-meta${active ? " on" : ""}`, text: meta }) : null,
  );
  const actions = h("div", { class: "set-budget-actions" });
  if (archived) {
    if (!ro) {
      actions.append(
        btn("Restore", { kind: "good small", onClick: () => ctx.commit({ ...ctx.state, budgets: ctx.state.budgets.map((x) => x.id === b.id ? { ...x, archived: false } : x) }) }),
        btn("Delete", { kind: "ghost danger small", onClick: () => deleteBudget(ctx, b) }),
      );
    }
  } else if (!active && !ro) {
    actions.append(
      btn("Switch", { kind: "primary small", onClick: () => ctx.commit({ ...ctx.state, activeBudgetId: b.id, setupComplete: true }) }),
      btn("Archive", { kind: "ghost small", onClick: () => ctx.commit({ ...ctx.state, budgets: ctx.state.budgets.map((x) => x.id === b.id ? { ...x, archived: true } : x) }) }),
    );
  }
  card.append(info, actions);
  bindContextMenu(card, () => {
    const items = [{ label: "✏️ Rename", edit: true, onClick: () => renameBudget(ctx, b.id) }];
    if (canManageBudgetAccess(ctx.account, b.id)) {
      items.push({ label: "👥 Manage Access", onClick: () => openManageAccess(ctx, b) });
      items.push({ label: "📜 Activity", onClick: () => openActivity(ctx, { budget: b }) });
    }
    return items;
  }, { readOnly: ro });
  return card;
}

function deleteBudget(ctx, b) {
  if (b.id === ctx.state.activeBudgetId) return;
  const sheet = openSheet({
    title: "Delete Budget?",
    body: (host) => {
      host.append(
        h("div", { class: "set-factory-warn", text: `Permanently delete "${b.name}"? All of its accounts, categories, and transaction history will be gone for good.` }),
        h("div", { class: "set-factory-note", text: "Its activity log is kept for 30 days, then removed. Consider exporting a backup first (Data tab) if you might want this later." }),
        btn("📤 Export Activity first", { kind: "ghost", block: true, onClick: async () => {
          try {
            const { blob, filename } = await downloadActivityCsv(b.id);
            const url = URL.createObjectURL(blob);
            const a = h("a", { href: url, download: filename });
            document.body.append(a); a.click(); a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
          } catch (e) { toast(e.message); }
        } }),
        btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Delete Permanently", kind: "danger", onClick: () => {
            const next = ctx.state.budgets.filter((x) => x.id !== b.id);
            ctx.commit({ ...ctx.state, budgets: next, activeBudgetId: ctx.state.activeBudgetId === b.id ? (next.find((x) => !x.archived)?.id || null) : ctx.state.activeBudgetId, setupComplete: next.some((x) => !x.archived) });
            sheet.close();
          } },
        ),
      );
    },
  });
}

function renameBudget(ctx, id) {
  const target = (ctx.state.budgets || []).find((b) => b.id === (id || ctx.budget()?.id));
  if (!target) return;
  const input = textInput({ value: target.name, placeholder: "Budget name" });
  const err = h("div", { class: "set-budget-err" });
  const sheet = openSheet({
    title: "Rename Budget",
    closeLabel: "Discard",
    body: (host) => {
      const save = () => {
        const name = input.value.trim();
        err.textContent = "";
        if (!name) return;
        if (ctx.state.budgets.some((b) => b.id !== target.id && b.name.trim().toLowerCase() === name.toLowerCase())) {
          err.textContent = `A budget named "${name}" already exists. Choose a different name.`;
          return;
        }
        if (target.id === ctx.budget()?.id) ctx.updateBudget((b) => ({ ...b, name }));
        else ctx.commit({ ...ctx.state, budgets: ctx.state.budgets.map((b) => b.id === target.id ? { ...b, name } : b) });
        sheet.close();
      };
      input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
      host.append(field("New Name", input), err, btnRow(
        { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
        { label: "Save", onClick: save },
      ));
      input.focus();
    },
  });
}

function newBudget(ctx) {
  const input = textInput({ placeholder: "e.g. Business Budget..." });
  let copyFrom = "";
  const err = h("div", { class: "set-budget-err" });
  const sheet = openSheet({
    title: "Create New Budget",
    closeLabel: "Discard",
    body: (host) => {
      const sel = h("select", { class: "input" }, h("option", { value: "", text: "Select a budget..." }));
      for (const b of (ctx.state.budgets || []).filter((x) => !x.archived)) sel.append(h("option", { value: b.id, text: b.name }));
      const blank = btn("Start Completely Blank", { kind: "primary", block: true, disabled: true, onClick: () => create(true) });
      const copy = btn("Copy & Create", { kind: "good", block: true, disabled: true, onClick: () => create(false) });
      const sync = () => {
        const named = !!input.value.trim();
        blank.disabled = !named;
        copy.disabled = !named || !copyFrom;
      };
      sel.addEventListener("change", () => { copyFrom = sel.value; sync(); });
      input.addEventListener("input", sync);
      const create = (blankStart) => {
        const name = input.value.trim();
        err.textContent = "";
        if (!name) return;
        if (ctx.state.budgets.some((b) => b.name.trim().toLowerCase() === name.toLowerCase())) {
          err.textContent = `A budget named "${name}" already exists. Choose a different name.`;
          return;
        }
        if (!blankStart && !copyFrom) return;
        let b = freshBudgetShell(name, ctx.state.activeUserId);
        if (!blankStart) {
          const source = (ctx.state.budgets || []).find((x) => x.id === copyFrom);
          if (source) {
            const copied = copyCategories(source);
            b = { ...b, categoryGroups: copied.groups, categories: copied.categories };
          }
        }
        ctx.addBudget(b);
        sheet.close();
      };
      host.append(
        field("Budget Name", input),
        err,
        blank,
        h("div", { class: "set-or", text: "— or —" }),
        field("Copy categories from", sel),
        copy,
      );
      input.focus();
    },
  });
}

function download(ctx) {
  const data = exportData(ctx.state);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
  const a = h("a", { href: URL.createObjectURL(blob), download: `toozbudgeting-backup-${todayStampIso()}.json` });
  a.click();
  toast("Backup downloaded");
}
function todayStampIso() {
  return new Date().toISOString().slice(0, 10);
}
function importFile(ctx, errEl) {
  const input = h("input", { type: "file", accept: "application/json,.json" });
  input.addEventListener("change", async () => {
    const f = input.files?.[0]; if (!f) return;
    if (errEl) errEl.textContent = "";
    try {
      const parsed = JSON.parse(await f.text());
      if (!parsed || !Array.isArray(parsed.budgets)) {
        if (errEl) errEl.textContent = "This doesn't look like a ToozBudgeting backup file.";
        else toast("This doesn't look like a ToozBudgeting backup file.");
        return;
      }
      confirmRestore(ctx, parsed);
    } catch {
      const msg = "Couldn't read that file — make sure it's a ToozBudgeting backup (.json).";
      if (errEl) errEl.textContent = msg;
      else toast(msg);
    }
  });
  input.click();
}

function confirmRestore(ctx, parsed) {
  let data;
  try { data = parsed.budgets ? importData(parsed) : parsed; }
  catch (e) { toast(e.message || "Couldn't import that file"); return; }
  const n = (data.budgets || parsed.budgets || []).length;
  const sheet = openSheet({
    title: "Restore from Backup?",
    body: (host) => {
      host.append(
        h("div", { class: "set-factory-warn", text: `This will replace everything currently in ToozBudgeting with this backup (${n} budget${n !== 1 ? "s" : ""}).` }),
        h("div", { class: "set-factory-note", text: "This can’t be undone. Export a backup first (above) if you want to keep what’s here now." }),
        btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Restore Backup", kind: "danger", onClick: () => { ctx.restore(data); sheet.close(); toast("Backup restored"); } },
        ),
      );
    },
  });
}

function factoryReset(ctx) {
  const signedIn = !!ctx.account?.token;
  const sheet = openSheet({
    title: "Factory Reset?",
    body: (host) => {
      host.append(
        h("div", { class: "set-factory-warn", text: signedIn
          ? "This signs this device out and erases the budgets on this device, then reopens the setup wizard. Your household’s budget stays safe on the server."
          : "This permanently erases everything in this copy of ToozBudgeting — all budgets, accounts, transactions, and settings — and reopens the setup wizard." }),
        h("div", { class: "set-factory-note", text: "This cannot be undone. Export a backup first (above) if you want to keep a copy." }),
        btnRow(
          { label: "Cancel", kind: "ghost", onClick: () => sheet.close() },
          { label: "Erase Everything", kind: "danger", onClick: () => { sheet.close(); ctx.reset(); } },
        ),
      );
    },
  });
}


function upgrade(ctx, user) {
  const name = textInput({ value: user?.displayName?.startsWith("Guest-") ? "" : (user?.displayName || "") });
  const email = textInput({ type: "email", placeholder: "you@example.com" });
  const pass = textInput({ type: "password", placeholder: "At least 6 characters" });
  const err = h("p", { class: "error", text: "" });
  const sheet = openSheet({ title: "Save an account", body: (host) => {
    host.append(field("Display name", name), field("Email", email), field("Password", pass), err,
      btn("Save on this device", { block: true, onClick: () => {
        if (!name.value.trim() || !email.value.includes("@") || pass.value.length < 6) { err.textContent = "Name, a valid email, and a 6+ character password are required."; return; }
        ctx.saveUser({ ...user, displayName: name.value.trim(), email: email.value.trim(), passwordHash: pass.value, isGuest: false });
        sheet.close();
      }}));
  }});
}

void addAccount;
void addCreditCard;

/** Settings › Notifications: "New bank transactions" (closed-app Web Push from the bank server, per device). */
async function bankPushControl(ctx) {
  const st = await bankPushStatus();
  const on = st.kind === "on" || st.kind === "error";
  const can = on || st.kind === "off";
  const toggle = h("input", { type: "checkbox", class: "tx-xfer-input", checked: on, disabled: !can, "aria-label": "New bank transactions" });
  toggle.addEventListener("change", async () => {
    toggle.disabled = true;
    const r = toggle.checked ? await enableBankPush() : await disableBankPush();
    if (!r.ok) toast(r.message || "Couldn’t change notifications");
    else toast(toggle.checked ? "You’ll get a notification for each new transaction" : "Transaction notifications are off");
    ctx.render();
  });
  const wrap = h("div", { class: "bank-push" },
    h("label", { class: `tx-xfer theme-night-toggle${on ? " on" : ""}` },
      h("span", { class: "theme-night-label" },
        h("span", { text: "New bank transactions" }),
        h("span", { class: "muted", text: st.text }),
      ),
      toggle,
      h("span", { class: "tx-xfer-track", "aria-hidden": "true" }, h("span", { class: "tx-xfer-knob" })),
    ),
  );
  if (st.kind === "on") {
    wrap.append(btn("Send a test notification", { block: true, kind: "ghost", onClick: async () => {
      const r = await testBankPush();
      toast(r.ok ? "Sent. It should arrive in a few seconds." : (r.message || "No devices got it. Turn notifications off and on again."));
    } }));
  }
  return wrap;
}
