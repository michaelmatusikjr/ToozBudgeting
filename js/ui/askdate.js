// Asks before a date that looks like a typing slip is saved: "Is 2006 right?"
import { confirmModal, toast } from "../ui.js";
import { todayKey } from "../util.js";

const shift = (day, years) => `${Number(day.slice(0, 4)) + years}${day.slice(4)}`;
/** More than two years back, or more than a year ahead. */
export const oddDate = (d, today = todayKey()) => d < shift(today, -2) || d > shift(today, 1);
const valid = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d);

/** True when the dates are fine or the person says they are. */
export async function sureOfDates(dates, { yes = "Yes, save it", no = "Change it" } = {}) {
  if (dates.some((d) => !valid(d))) { toast("That date doesn't work. Check the year."); return false; }
  const odd = dates.filter((d) => oddDate(d));
  if (!odd.length) return true;
  const years = [...new Set(odd.map((d) => d.slice(0, 4)))].sort();
  const list = years.length > 1 ? `${years.slice(0, -1).join(", ")} and ${years.at(-1)}` : years[0];
  const long = new Date(`${odd[0]}T12:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });
  return confirmModal({ title: `${years.length > 1 ? "Are" : "Is"} ${list} right?`, body: dates.length === 1 ? `The date is ${long}.` : `${odd.length} of the ${dates.length} entries ${odd.length === 1 ? "is" : "are"} from ${list}.`, yes, no });
}
