// Unlocks page scrolling when no sheet is open.
// A sheet removed by anything other than its own close would leave body.modal-open (overflow hidden) set for good.
export function installUnlock() {
  document.addEventListener("pointerdown", () => {
    if (document.body.classList.contains("modal-open") && !document.querySelector(".scrim")) document.body.classList.remove("modal-open");
  }, true);
}
