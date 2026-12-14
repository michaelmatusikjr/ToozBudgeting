import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync, existsSync } from "node:fs";

const read = (f) => readFileSync(new URL(`../${f}`, import.meta.url), "utf8");
const sw = read("sw.js");
const shell = JSON.parse(sw.match(/const SHELL = (\[[\s\S]*?\]);/)[1].replace(/,\s*\]$/, "]"));
const dir = (d, ext) => readdirSync(new URL(`../${d}/`, import.meta.url), { recursive: true }).filter((f) => f.endsWith(ext)).map((f) => `./${d}/${f}`);

test("the service worker precaches every app module, so the installed app opens offline", () => {
  // connect.js runs only on connect.html, which is always loaded from the network.
  const missing = [...dir("js", ".js"), ...dir("css", ".css")].filter((f) => f !== "./js/connect.js" && !shell.includes(f));
  assert.deepEqual(missing, []);
});

test("every precached file exists, or installing the new version fails and the old copy stays", () => {
  const gone = shell.filter((f) => f !== "./" && !existsSync(new URL(`../${f}`, import.meta.url)));
  assert.deepEqual(gone, []);
});

test("fonts, icons and every file index.html, the manifest and the styles point at are precached", () => {
  const html = read("index.html");
  const fromHtml = [...html.matchAll(/(?:href|src)="(\.\/[^"#?]+)"/g)].map((m) => m[1]).filter((f) => !/\/(privacy|terms)\.html$/.test(f));
  const manifest = JSON.parse(read("manifest.webmanifest"));
  const fromManifest = (manifest.icons || []).map((i) => i.src);
  const fromCss = dir("css", ".css").flatMap((f) => [...read(f.slice(2)).matchAll(/url\("?\.\.\/([^")]+)"?\)/g)].map((m) => `./${m[1]}`));
  const files = [...dir("fonts", ".woff2"), ...dir("icons", ".png"), ...fromHtml, ...fromManifest, ...fromCss];
  assert.deepEqual([...new Set(files.filter((f) => !shell.includes(f)))], []);
});

test("an offline start never waits on the network for long: the app opens from the saved copy", () => {
  assert.match(sw, /NET_WAIT_MS = \d{4};/);
  assert.match(sw, /cache: "reload"/);
});
