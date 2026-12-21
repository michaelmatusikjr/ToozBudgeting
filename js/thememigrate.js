// One-time (1.67.0): "Match this phone" and the night theme are gone, so keep the colors showing now. Removable once every device has opened 1.67.0 or later.
import { deviceGet, deviceSet } from "./store.js";

const minutes = (hhmm, fallback) => {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(hhmm || ""));
  return m ? Number(m[1]) * 60 + Number(m[2]) : fallback;
};

/** The theme the old settings would show at `now`, on a phone in dark mode or not. */
export function showingTheme({ theme, light, dark, night } = {}, { now = new Date(), phoneDark = false } = {}) {
  if (night?.on) {
    const s = minutes(night.start, 21 * 60), e = minutes(night.end, 7 * 60), m = now.getHours() * 60 + now.getMinutes();
    if (s !== e && (s < e ? m >= s && m < e : m >= s || m < e)) return night.theme || "ink";
  }
  if (!theme || theme === "system") return (phoneDark ? dark || "ink" : light || "standard");
  return theme;
}

export async function migrateTheme() {
  if (await deviceGet("themeSettled")) return;
  const [theme, light, dark, night] = await Promise.all(["theme", "themeLight", "themeDark", "themeNight"].map((k) => deviceGet(k)));
  let phoneDark = false;
  try { phoneDark = matchMedia("(prefers-color-scheme: dark)").matches; } catch { /* old browsers */ }
  await deviceSet("theme", showingTheme({ theme, light, dark, night }, { phoneDark }));
  await deviceSet("themeSettled", true);
}
