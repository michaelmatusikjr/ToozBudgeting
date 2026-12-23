// Settings › Appearance: theme colors and how the Budget shows Available.
import { h, btn, openSheet, field } from "../../ui.js";
import { deviceGet, deviceSet } from "../../store.js";
import { THEMES, ensureContrast, deriveCustom, resolveTheme, customFrom, withFade } from "../../theme.js";
import { setSec } from "./page.js";
import { LOOKS, lookSettings, setBudgetLook } from "../../budgetlook.js";

const PRESETS = ["standard", "paper", "ink", "dusk"];

export async function appearanceSection(ctx, theme) {
  const stored = resolveTheme(theme || "standard");
  const customSaved = await deviceGet("customTheme");
  const name = stored === "custom" ? "Your own" : (THEMES[stored] || THEMES.standard).name;
  const kids = [
    btn("Theme colors", { kind: "ghost", block: true, onClick: () => openCustomTheme(ctx, stored, customSaved) }),
    h("p", { class: "hint", text: `Now: ${name}` }),
  ];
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
/** Text needs 7:1 on the background and cards, the accent 4.5:1. Moves each color that fails the pick just far enough and returns what moved. */
function adjustForContrast(d, changed) {
  const rules = [["ink", "bg", 7], ["ink", "surface", 7], ["accent", "bg", 4.5], ["accent", "surface", 4.5]];
  const moved = new Set();
  for (const [x, y, min] of rules) {
    if (x !== changed && y !== changed) continue;
    const other = x === changed ? y : x;
    const next = ensureContrast(d[other], d[changed], min);
    if (next !== d[other]) { d[other] = next; moved.add(NAMES[other]); }
  }
  return [...moved];
}

export function openCustomTheme(ctx, current, saved) {
  // A built-in theme left unchanged is saved as itself, not as a copy of its colors.
  let preset = PRESETS.includes(current) ? current : "";
  const draft = customFrom((preset ? THEMES[preset] : saved) || {});
  const sheet = openSheet({
    title: "Theme colors",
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
          draft[key] = input.value;
          preset = "";
          const moved = adjustForContrast(draft, key);
          for (const k of Object.keys(pickers)) pickers[k].value = draft[k];
          note.textContent = moved.length ? `The ${moved.join(" and ")} color was adjusted so the text stays readable against your ${NAMES[key]} color.` : "";
          note.style.color = "var(--muted)";
          paint();
        });
        return field(label, input);
      };
      const pickers = {};
      const startFrom = h("div", { class: "theme-grid" });
      const note = h("p", { class: "hint" });
      for (const id of PRESETS) {
        const t = THEMES[id];
        startFrom.append(btn(t.name, { kind: "ghost", onClick: () => {
          for (const k of ["bg", "surface", "ink", "accent"]) { draft[k] = t[k]; pickers[k].value = t[k]; }
          preset = id;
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
          if (preset) await deviceSet("theme", preset);
          else {
            await deviceSet("customTheme", customFrom(draft));
            await deviceSet("theme", "custom");
          }
          sheet.close();
          await withFade(async () => { await ctx.refreshTheme(); await ctx.render(); });
        }}),
      );
      paint();
    },
  });
}
