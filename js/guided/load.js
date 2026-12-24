// Server data for Guide cards, which are built synchronously: paint what was last read, repaint when it changes.
const STALE_MS = 15000;
const cache = new Map();

/** `{ data, error }`; data is null until the first answer. Keys must name the person, so accounts never share. */
export function loaded(ctx, key, fetch) {
  let e = cache.get(key);
  if (!e) cache.set(key, (e = { data: null, error: "", at: 0, busy: false }));
  if (!e.busy && Date.now() - e.at > STALE_MS) {
    e.busy = true;
    const was = JSON.stringify([e.data, e.error]);
    fetch().then((data) => { e.data = data; e.error = ""; }, (x) => { e.error = x.message; }).finally(() => {
      e.busy = false;
      e.at = Date.now();
      if (ctx.nav === "guided" && JSON.stringify([e.data, e.error]) !== was) ctx.render();
    });
  }
  return e;
}

/** After a change: read again on the next paint, keeping the old answer on screen until then. */
export function stale(key) {
  const e = cache.get(key);
  if (e) e.at = 0;
}
