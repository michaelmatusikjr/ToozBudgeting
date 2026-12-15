// The UI shows no emoji or symbol glyphs: a symbol in app code must be one js/art.js draws as an illustration.
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const ROOT = new URL("..", import.meta.url).pathname;
const SYMBOL = /[←-⇿≡⌀-⏿■-◿☀-➿⬀-⯿️]|\p{Extended_Pictographic}/gu;
// Mac key names in the keyboard shortcuts list are text, not icons.
const KEY_NAMES = new Set(["⌘", "⇧"]);

const artSrc = readFileSync(join(ROOT, "js/art.js"), "utf8");
const map = artSrc.slice(artSrc.indexOf("const EMOJI = {"), artSrc.indexOf("};", artSrc.indexOf("const EMOJI = {")));
const DRAWN = new Set([...map.matchAll(/"([^"\w\s]+)":/gu)].map((m) => m[1].replace(/️/g, "")));

function files(dir, ext) {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p, ext) : n.endsWith(ext) ? [p] : [];
  });
}
const strip = (src) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:\\])\/\/.*$/gm, "$1");

test("the art map covers the symbols it should draw", () => {
  for (const s of ["✓", "✕", "▼", "▶", "↩", "↕", "📝", "⚠"]) assert.ok(DRAWN.has(s), s);
});

test("no app file shows an emoji or symbol that is not drawn", () => {
  const bad = [];
  for (const f of files(join(ROOT, "js"), ".js")) {
    if (f.endsWith("/js/art.js")) continue;
    const lines = strip(readFileSync(f, "utf8")).split("\n");
    lines.forEach((l, i) => {
      for (const [c] of l.matchAll(SYMBOL)) {
        if (c === "️" || KEY_NAMES.has(c) || DRAWN.has(c)) continue;
        bad.push(`${f.slice(ROOT.length)}:${i + 1} ${c}`);
      }
    });
  }
  for (const f of [...files(join(ROOT, "css"), ".css"), join(ROOT, "index.html")]) {
    const lines = strip(readFileSync(f, "utf8")).split("\n");
    lines.forEach((l, i) => { for (const [c] of l.matchAll(SYMBOL)) bad.push(`${f.slice(ROOT.length)}:${i + 1} ${c}`); });
  }
  assert.deepEqual(bad, []);
});
