// Sheet for choosing a drawing.
import { h, btn, openSheet, textInput } from "../ui.js";
import { searchIcons, iconSvg } from "../icons/library.js";

/** onPick gets a drawing's name, or "" for none (the name's own emoji shows again). */
export function openIconPicker(current, onPick) {
  const grid = h("div", { class: "icon-grid" });
  const search = textInput({ placeholder: "Search: car, gift, phone..." });
  search.type = "search";
  search.setAttribute("aria-label", "Search drawings");
  const choose = (name) => { sheet.close(); onPick(name); };
  const fill = () => {
    const found = searchIcons(search.value);
    grid.replaceChildren(...found.map((name) => h("button", {
      type: "button",
      class: name === current ? "icon-opt on" : "icon-opt",
      "aria-label": name.replace(/-/g, " "),
      "aria-pressed": String(name === current),
      onclick: () => choose(name),
    }, iconSvg(name))));
    if (!found.length) grid.append(h("p", { class: "muted", text: "No drawing for that. Try another word, or keep your emoji." }));
  };
  search.addEventListener("input", fill);
  const sheet = openSheet({
    title: "Choose a drawing",
    noKeyboard: true,
    body: (host) => {
      host.append(search);
      if (current) host.append(btn("Remove drawing", { kind: "ghost", block: true, onClick: () => choose("") }));
      host.append(grid);
      fill();
    },
  });
}
