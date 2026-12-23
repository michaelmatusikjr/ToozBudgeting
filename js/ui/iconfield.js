// The category forms' Drawing row.
import { h, field } from "../ui.js";
import { hasIcon, iconSvg } from "../icons/library.js";
import { openIconPicker } from "./iconpicker.js";

export function iconField(current, onChange) {
  const button = h("button", { type: "button", class: "icon-field" });
  const show = (name) => {
    button.replaceChildren(...(hasIcon(name) ? [iconSvg(name), "Change drawing"] : ["Choose a drawing"]));
  };
  button.addEventListener("click", () => openIconPicker(current, (name) => {
    current = name;
    show(name);
    onChange(name);
    button.dispatchEvent(new Event("change", { bubbles: true })); // so Cancel asks before discarding it
  }));
  show(current);
  return field("Drawing", button);
}
