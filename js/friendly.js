// Plain-language dates and error sentences shared by every screen. No DOM.
import { todayKey, addDays } from "./util.js";

const parse = (date) => new Date(`${date}T12:00:00`);

/** "Today", "Yesterday", "Mon, Dec 14"; the year only when it is not this year. */
export function friendlyDate(date, today = todayKey()) {
  if (!date) return "";
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  const d = parse(date);
  if (Number.isNaN(d.getTime())) return String(date);
  const opts = { weekday: "short", month: "short", day: "numeric" };
  if (date.slice(0, 4) !== today.slice(0, 4)) opts.year = "numeric";
  return d.toLocaleDateString("en-US", opts);
}

/** One calm sentence that says what happened and what to do; never a raw system message. */
export function friendlyError(e, fallback = "Something went wrong. Please try again.") {
  const m = String(e?.message || e || "").replace(/\s*\([A-Z_0-9]+\)$/, "").trim();
  const status = e?.status;
  if (status === 0 || e?.code === "OFFLINE" || /failed to fetch|networkerror|load failed/i.test(m)) {
    return typeof navigator !== "undefined" && navigator.onLine === false
      ? "You’re offline. Your changes are saved here and will sync when you’re back online."
      : "Can’t reach the server right now. Your changes are saved here and will sync when it’s back.";
  }
  if (e?.data?.code === "SIGNED_OUT" || status === 401) return "You’ve been signed out. Sign in again in Settings.";
  if (status === 403) return "You don’t have access to that.";
  if (status === 429) return "Too many tries in a row. Wait a minute and try again.";
  if (status >= 500) return "The server had a problem. Try again in a few minutes.";
  if (/Origin not allowed/.test(m)) return "The server doesn’t allow this app’s address yet.";
  if (/JSON|Unexpected token/i.test(m)) return "That file couldn’t be read. Make sure it’s a ToozBudgeting backup (.json).";
  return m && m.length < 140 && !/^[A-Z][A-Za-z]*Error\b|undefined|is not |cannot read|null/i.test(m) ? m : fallback;
}
