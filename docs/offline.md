# Offline use (1.33.0, Dec 15 2026)

The app opens and works with no connection and syncs what was done offline once it's back.

- **Opening** (`sw.js`): every app file is in `SHELL` and saved at install (fetched with `cache: "reload"`). Requests go to the network first, but after `NET_WAIT_MS` (3 s) or a network failure the saved copy is served. Once a page load falls back, the rest of that load is served from the cache (`fromCache`, by client id) so one version of the app runs. Before 1.33.0 a dead or half-working connection (Wi-Fi with no internet, one bar) left the app waiting with no time limit: this was the "never loads offline" report.
- `tests/sw-shell.test.mjs` fails when an app file, font, icon or CSS `url()` is missing from `SHELL`, or a `SHELL` entry doesn't exist.
- **Saving offline**: every change is a record marked dirty in IndexedDB (`js/store.js`); `pendingCount()` counts them. Sync (`js/sync.js`) skips while `navigator.onLine` is false and runs on `online`, focus, visibility and every minute. A sync that can't reach the server is retried after 4, 12 and 30 s. Callers that join a running sync share one retry plan (several triggers on one hung push used to cancel each other's retry). The server keeps one copy per id, so resending is safe.
- `js/account.js` `api()` gives up after 30 s so a hung request can't block sync for good.
- **Header line** (`js/netline.js`): "Offline · N changes waiting to sync", "Offline · changes save on this device", or online "N changes waiting to sync" only after a failed sync. Guests see nothing.
- **Needs internet**: sign-in screen says so offline; Activity keeps the last 8 filters × 100 events in device storage (`activityCache`, cleared on sign-out) and shows them offline with their time; sign-out warns when changes haven't been sent.
- **Browser check**: `tests/browser/offline.mjs` (GitHub Actions, after the smoke check) uses a stand-in server: cold start offline, every main screen, offline edits (confirm a category, reconcile edit and delete, fund a goal), reopen offline at desktop size, reopen on a connection that never answers, then back online: every offline change sent exactly once, the delete as a delete, header line gone.
- Not checked by the test: a real iPhone Home Screen install, bank screens offline, budget picker, Move money.

## Status bar (Dec 17, 1.56.3)
iOS 26.1+ draws a blur/fade over `black-translucent` status bars in Home Screen apps (hidden by Reduce Transparency, which is why it was missed). Fix: `apple-mobile-web-app-status-bar-style` is `default`; the opaque sticky `.topbar` (theme navy, no backdrop-filter) is what iOS samples for the bar color. The status-bar style is read only when the icon is added, so each phone must remove and re-add the app.

## Scrolling (Dec 17, 1.56.4)
Settings repaint held `#app` min-height at the old tab's height and never released it, so a shorter tab scrolled past its last item; it is released after the swap. `body.modal-open` (overflow hidden) could stay set if a sheet was removed without `dismiss`; a pointerdown now clears it when no `.scrim` exists.
