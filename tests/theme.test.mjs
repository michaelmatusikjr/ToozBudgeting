import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fixContrast, contrast, deriveCustom, effectiveTheme, inNightWindow, normalizeThemeSettings, textOn } from "../js/theme.js";

const css = fs.readFileSync(new URL("../css/1-base.css", import.meta.url), "utf8");
const head = css.slice(0, css.indexOf("* { box-sizing"));
const blocks = [...head.matchAll(/(:root[^{]*)\{([^{}]*)\}/g)].map((m) => {
  const vars = {};
  for (const v of m[2].matchAll(/(--[\w-]+):\s*([^;]+);/g)) vars[v[1]] = v[2].trim().toLowerCase().replace(/^#([0-9a-f])([0-9a-f])([0-9a-f])$/, "#$1$1$2$2$3$3");
  return { sel: m[1].trim(), vars };
});
const root = blocks.find((b) => b.sel === ":root").vars;

test("every built-in theme already meets the contrast rules", () => {
  assert.ok(blocks.length >= 6);
  for (const b of blocks) {
    const merged = { ...root, ...b.vars };
    const fixed = fixContrast(merged);
    for (const [k, v] of Object.entries(merged)) {
      if (/^#[0-9a-f]{6}$/.test(v)) assert.equal(fixed[k], v, `${b.sel} ${k}`);
    }
  }
});

test("custom colors get readable text even when the picks clash", () => {
  for (const pick of [
    { bg: "#777777", surface: "#808080", ink: "#8a8a8a", accent: "#7a7a7a" },
    { bg: "#ffffff", surface: "#fffff0", ink: "#ffff00", accent: "#ffee00" },
    { bg: "#000000", surface: "#0a0a0a", ink: "#111111", accent: "#050505" },
  ]) {
    const v = deriveCustom(pick).vars;
    assert.ok(contrast(v["--ink"], v["--surface"]) >= 4.5, "ink on cards");
    assert.ok(contrast(v["--muted"], v["--surface"]) >= 4.4, "muted on cards");
    assert.ok(contrast(v["--accent-ink"], v["--accent"]) >= 4.4, "button text");
    assert.ok(contrast(v["--on-good"], v["--good"]) >= 4.4, "text on green");
  }
});

test("textOn picks white on dark and dark on light", () => {
  assert.equal(textOn("#1a2b4a"), "#ffffff");
  assert.notEqual(textOn("#f5f5dc"), "#ffffff");
});

test("night window crosses midnight", () => {
  const at = (hh, mm = 0) => new Date(2026, 11, 5, hh, mm);
  assert.equal(inNightWindow(at(22), "21:00", "07:00"), true);
  assert.equal(inNightWindow(at(3), "21:00", "07:00"), true);
  assert.equal(inNightWindow(at(7), "21:00", "07:00"), false);
  assert.equal(inNightWindow(at(12), "21:00", "07:00"), false);
  assert.equal(inNightWindow(at(13), "12:30", "14:00"), true);
  assert.equal(inNightWindow(at(13), "09:00", "09:00"), false);
});

test("effective theme: night beats the phone's mode, which beats nothing", () => {
  const noon = new Date(2026, 11, 5, 12), late = new Date(2026, 11, 5, 23);
  const s = { theme: "system", light: "paper", dark: "dusk", night: { on: true, start: "21:00", end: "07:00", theme: "ink" } };
  assert.equal(effectiveTheme(s, { now: noon, dark: false }), "paper");
  assert.equal(effectiveTheme(s, { now: noon, dark: true }), "dusk");
  assert.equal(effectiveTheme(s, { now: late, dark: false }), "ink");
  assert.equal(effectiveTheme({ ...s, night: { ...s.night, on: false } }, { now: late }), "paper");
  assert.equal(effectiveTheme({ theme: "standard" }, { now: late, dark: true }), "standard");
  assert.equal(effectiveTheme({ theme: "light" }, { now: noon }), "paper");
});

test("settings defaults", () => {
  const s = normalizeThemeSettings({});
  assert.equal(s.theme, "system");
  assert.equal(s.light, "standard");
  assert.equal(s.dark, "ink");
  assert.deepEqual(s.night, { on: false, start: "21:00", end: "07:00", theme: "ink" });
  assert.equal(normalizeThemeSettings({ night: { on: true, start: "nope", theme: "system" } }).night.theme, "ink");
});

test("custom theme with black text on black stays readable", () => {
  const d = deriveCustom({ bg: "#000000", surface: "#000000", ink: "#000000", accent: "#4dd0ff" });
  assert.ok(contrast(d.vars["--ink"], "#000000") >= 7);
  assert.ok(contrast(d.vars["--muted"], "#000000") >= 4.5);
});
