// Settings › Appearance: themes, night schedule, custom colors and how the Budget shows Available.
import { h, btn, openSheet, field } from "../../ui.js";
import { deviceGet, deviceSet } from "../../store.js";
import { THEMES, contrast, deriveCustom, resolveTheme, customFrom, normalizeThemeSettings, PICKABLE } from "../../theme.js";
import { setSec } from "./page.js";
import { LOOKS, lookSettings, setBudgetLook } from "../../budgetlook.js";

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

export async function appearanceSection(ctx, theme) {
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
    name: "Match this phone", hint: "Light or dark, like the phone",
    bg: lightT.bg, surface: lightT.surface, ink: lightT.ink, accent: lightT.accent, band: lightT.band,
  }, stored === "system", () => paintPick("system")));
  const kids = [grid];
  if (stored === "system") {
    kids.push(h("div", { class: "theme-pair" },
      field("Theme when the phone is light", themeSelect(settings.light, async (v) => { await deviceSet("themeLight", v); apply(); })),
      field("Theme when the phone is dark", themeSelect(settings.dark, async (v) => { await deviceSet("themeDark", v); apply(); })),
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
  const looks = await lookSettings();
  for (const l of LOOKS) {
    const sw = h("input", { type: "checkbox", class: "tx-xfer-input", checked: looks[l.key], "aria-label": l.label });
    const row = h("label", { class: `tx-xfer theme-night-toggle${looks[l.key] ? " on" : ""}` },
      h("span", { class: "theme-night-label" }, h("span", { text: l.label }), h("span", { class: "muted", text: l.hint })),
      sw,
      h("span", { class: "tx-xfer-track", "aria-hidden": "true" }, h("span", { class: "tx-xfer-knob" })),
    );
    sw.addEventListener("change", () => { row.classList.toggle("on", sw.checked); setBudgetLook(l.key, sw.checked); });
    kids.push(row);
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
    h("span", { class: "swatch-face", "aria-hidden": "true" },
      h("i", { class: "mini-hd" }, h("b"), h("u")),
      ...[0, 1, 2].map(() => h("i", { class: "mini-row" }, h("b"), h("u")))),
    h("span", { class: "swatch-name", text: theme.name }),
    h("span", { class: "swatch-hint", text: theme.hint }),
  );
}

const NAMES = { bg: "background", surface: "card", ink: "text", accent: "accent" };
/** Why a draft can't be used, or "": text needs 7:1 on the background and cards, the accent 4.5:1 on both. */
function contrastProblem(d, changed) {
  const rules = [["ink", "bg", 7], ["ink", "surface", 7], ["accent", "bg", 4.5], ["accent", "surface", 4.5]];
  for (const [fg, bg, min] of rules) {
    if ((fg === changed || bg === changed) && contrast(d[fg], d[bg]) < min) {
      return `That ${NAMES[changed]} color is too close to the ${NAMES[changed] === NAMES[fg] ? NAMES[bg] : NAMES[fg]} color, so the text would be hard to read (needs at least ${min}:1, this is ${contrast(d[fg], d[bg]).toFixed(1)}:1). Pick a ${changed === "ink" || changed === "accent" ? "lighter or darker" : "different"} color.`;
    }
  }
  return "";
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
        pickers[key] = input;
        input.addEventListener("input", () => {
          const prev = draft[key];
          draft[key] = input.value;
          const why = contrastProblem(draft, key);
          if (why) { draft[key] = prev; input.value = prev; note.textContent = why; note.style.color = "var(--danger)"; return; }
          note.textContent = "";
          paint();
        });
        return field(label, input);
      };
      const pickers = {};
      const startFrom = h("div", { class: "theme-grid" });
      const note = h("p", { class: "hint" });
      for (const id of ["standard", "paper", "ink", "dusk"]) {
        const t = THEMES[id];
        startFrom.append(btn(t.name, { kind: "ghost", onClick: () => {
          for (const k of ["bg", "surface", "ink", "accent"]) { draft[k] = t[k]; pickers[k].value = t[k]; }
          note.textContent = "";
          paint();
        } }));
      }
      host.append(
        h("p", { class: "hint", text: "Start from a theme, then change any color." }),
        startFrom,
        h("p", { class: "hint", text: "Set the background, the cards, the text, and one accent. Everything else follows from those." }),
        preview,
        note,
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
