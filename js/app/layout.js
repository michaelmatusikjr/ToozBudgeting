// App shell layout: bar heights published as CSS variables.
const heightObservers = {};
/** Publish a bar's real height (safe area included) as a CSS variable, so bars docked to it sit flush. */
export function trackHeight(el, name) {
  heightObservers[name]?.disconnect();
  const set = () => { if (el.offsetHeight) document.documentElement.style.setProperty(name, `${el.offsetHeight}px`); };
  if (typeof ResizeObserver === "function") { heightObservers[name] = new ResizeObserver(set); heightObservers[name].observe(el); }
  requestAnimationFrame(set);
}
