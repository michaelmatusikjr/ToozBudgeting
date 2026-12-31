// Saved spots UI.
import { btn, confirmModal, field, h, openSheet, textInput, toast } from "./ui.js";
import { spotLocked } from "./spender.js";
import { loadPlaces, placesAt, removeSpot, renameSpot, savePlaces, sharePlace, sharedWith, spotsByPayee } from "./places.js";

/** The phone's own maps app. The coordinates leave the phone only when this is tapped. */
const mapLink = (spot) => h("a", { class: "btn ghost block", target: "_blank", rel: "noopener noreferrer", text: "Open in Maps",
  href: `https://maps.apple.com/?ll=${spot.lat},${spot.lng}&q=${encodeURIComponent(spot.label)}` });

function nameSheet(spot, save) {
  const input = textInput({ placeholder: "e.g. Hwy 380" });
  const done = () => { save(input.value.trim().slice(0, 40)); sheet.close(); };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") done(); });
  const sheet = openSheet({
    title: "Name this location",
    closeLabel: "Skip",
    body: (host) => host.append(h("p", { class: "lede", text: `Saved for ${spot.payee}. Which one is it?` }), field("Location name", input), btn("Save name", { block: true, onClick: done })),
  });
  input.focus();
}

const who = ({ spot, payees }) => spot.name || `${payees.join(", ")} (no name yet)`;

/** Shown after a spot is saved. Skipping keeps it separate, with a numbered name. */
export function askSpotName(ctx, budgetId, spot) {
  const current = () => ctx.state.budgets.find((b) => b.id === budgetId);
  const here = placesAt(current(), loadPlaces(current()), spot);
  const separate = () => nameSheet(spot, (name) => renameSpot(ctx, budgetId, spot, name));
  if (!here.length) { separate(); return; }
  const share = (other, name) => savePlaces(ctx, budgetId, sharePlace(current(), loadPlaces(current()), spot, other, name, (s) => spotLocked(ctx.account, budgetId, s)));
  const same = (at) => {
    sheet.close();
    if (at.spot.name) { share(at.spot, at.spot.name); toast(`Saved as ${at.spot.name}`); return; }
    // An unnamed location needs a name before two payees can share it.
    nameSheet(spot, (name) => { if (name) share(at.spot, name); });
  };
  const one = here.length === 1;
  const sheet = openSheet({
    title: one ? (here[0].spot.name ? `Is this ${here[0].spot.name}?` : "Same place?") : "Which place is this?",
    closeLabel: "Skip",
    body: (host) => host.append(
      h("p", { class: "lede", text: one ? `${here[0].payees.join(", ")} already ${here[0].payees.length > 1 ? "have" : "has"} a location here.` : "Other locations are already saved here." }),
      ...(one ? [btn("Yes, same place", { block: true, onClick: () => same(here[0]) })] : here.map((at) => btn(who(at), { block: true, onClick: () => same(at) }))),
      btn(one ? "No, name it separately" : "None of these", { block: true, kind: "ghost", onClick: () => { sheet.close(); separate(); } }),
    ),
  });
}

export function openSpot(ctx, spot, onDone) {
  const budget = ctx.budget();
  const input = textInput({ value: spot.name, placeholder: spot.label });
  const others = sharedWith(budget, loadPlaces(budget), spot);
  const locked = spotLocked(ctx.account, budget.id, spot);
  const sheet = openSheet({
    title: spot.label,
    closeLabel: "Done",
    onClose: onDone,
    body: (host) => host.append(
      h("p", { class: "lede", text: `${spot.payee}. Everyone on this budget has it.${others.length ? ` Also used by ${others.join(", ")}; a new name changes it for all.` : ""}` }),
      ...(locked ? [mapLink(spot)] : [
      field("Location name", input),
      btn("Save name", { block: true, onClick: () => { renameSpot(ctx, budget.id, spot, input.value); toast("Saved"); sheet.close(); } }),
      mapLink(spot),
      btn("Remove location", { block: true, kind: "danger", onClick: async () => {
        if (!await confirmModal({ title: `Remove ${spot.label}?`, body: `${spot.payee} won't be suggested there any more.`, yes: "Remove", danger: true })) return;
        removeSpot(ctx, budget.id, spot);
        sheet.close();
      } }),
      ]),
    ),
  });
}

export const spotRow = (spot, onClick) => h("button", { type: "button", class: "pay-sheet-link", onclick: onClick },
  h("span", { class: "pay-sheet-link-l", text: spot.label }),
  h("span", { class: "pay-chev", "aria-hidden": "true", text: "›" }));

export function openSavedLocations(ctx) {
  let sheet;
  const open = new Set();
  const paint = () => {
    const budget = ctx.budget();
    const groups = spotsByPayee(budget, loadPlaces(budget));
    sheet.content.replaceChildren(...(groups.length ? groups.map(([payee, spots]) => {
      const box = h("details", { open: groups.length === 1 || open.has(payee) },
        h("summary", { class: "pay-sheet-link" }, h("span", { class: "pay-sheet-link-l", text: payee }), h("span", { class: "pay-sheet-link-v", text: String(spots.length) })),
        h("div", { class: "pay-sheet-links" }, ...spots.map((s) => spotRow(s, () => openSpot(ctx, s, paint)))));
      box.addEventListener("toggle", () => { if (box.open) open.add(payee); else open.delete(payee); });
      return box;
    }) : [h("p", { class: "lede", text: "No saved locations in this budget yet." })]));
  };
  sheet = openSheet({ title: "Saved locations", closeLabel: "Done", body: () => {} });
  paint();
}
