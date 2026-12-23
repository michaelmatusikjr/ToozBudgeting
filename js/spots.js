// Saved spots UI.
import { btn, confirmModal, field, h, openSheet, textInput, toast } from "./ui.js";
import { loadPlaces, removeSpot, renameSpot, spotsByPayee } from "./places.js";

/** The phone's own maps app. The coordinates leave the phone only when this is tapped. */
const mapLink = (spot) => h("a", { class: "btn ghost block", target: "_blank", rel: "noopener noreferrer", text: "Open in Maps",
  href: `https://maps.apple.com/?ll=${spot.lat},${spot.lng}&q=${encodeURIComponent(spot.label)}` });

/** Shown after a spot is saved; closing it keeps the numbered name. */
export function askSpotName(budget, spot) {
  const input = textInput({ placeholder: "e.g. Hwy 380" });
  const save = () => { renameSpot(budget, spot, input.value); sheet.close(); };
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") save(); });
  const sheet = openSheet({
    title: "Name this location",
    closeLabel: "Skip",
    body: (host) => host.append(h("p", { class: "lede", text: `Saved for ${spot.payee}. Which one is it?` }), field("Location name", input), btn("Save name", { block: true, onClick: save })),
  });
  input.focus();
}

export function openSpot(budget, spot, onDone) {
  const input = textInput({ value: spot.name, placeholder: spot.label });
  const sheet = openSheet({
    title: spot.label,
    closeLabel: "Done",
    onClose: onDone,
    body: (host) => host.append(
      h("p", { class: "lede", text: `${spot.payee}. Saved on this phone only.` }),
      field("Location name", input),
      btn("Save name", { block: true, onClick: () => { renameSpot(budget, spot, input.value); toast("Saved"); sheet.close(); } }),
      mapLink(spot),
      btn("Remove location", { block: true, kind: "danger", onClick: async () => {
        if (!await confirmModal({ title: `Remove ${spot.label}?`, body: `${spot.payee} won't be suggested there any more.`, yes: "Remove", danger: true })) return;
        removeSpot(budget, spot);
        sheet.close();
      } }),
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
    const groups = spotsByPayee(budget, loadPlaces(budget.id));
    sheet.content.replaceChildren(...(groups.length ? groups.map(([payee, spots]) => {
      const box = h("details", { open: groups.length === 1 || open.has(payee) },
        h("summary", { class: "pay-sheet-link" }, h("span", { class: "pay-sheet-link-l", text: payee }), h("span", { class: "pay-sheet-link-v", text: String(spots.length) })),
        h("div", { class: "pay-sheet-links" }, ...spots.map((s) => spotRow(s, () => openSpot(budget, s, paint)))));
      box.addEventListener("toggle", () => { if (box.open) open.add(payee); else open.delete(payee); });
      return box;
    }) : [h("p", { class: "lede", text: "No saved locations on this phone yet." })]));
  };
  sheet = openSheet({ title: "Saved locations", closeLabel: "Done", body: () => {} });
  paint();
}
