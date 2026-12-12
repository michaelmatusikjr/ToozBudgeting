# toozbudgeting-bank

Household accounts, shared budget sync, and Plaid bank sync for ToozBudgeting. It runs on its own Worker with its own D1 database, separate from `toozbudgeting-push`, so a problem here can't affect reminders.

- **Live URL:** `https://toozbudgeting-bank.michael-matusik-jr.workers.dev`
- **D1:** `toozbudgeting-bank` (schema in `schema.sql`)
- **Cron:** `0 11,23 * * *` (twice a day, as a backup to Plaid's webhooks; also cleans expired sessions)

## How it works

**Household accounts**

1. The app shows Google's Sign in with Google button (Google Identity Services) and sends the ID token to `POST /auth/google`.
2. The Worker checks it against Google's published keys (`https://www.googleapis.com/oauth2/v3/certs`, cached by `max-age`): RS256 signature, `aud` = `GOOGLE_CLIENT_ID`, `iss` = accounts.google.com, not expired, verified email.
3. It finds the person's household: an existing membership, else a pending invite for that email, else an owner email from `ALLOWED_OWNER_EMAILS` (the first one creates the household). Anyone else gets 403 `NOT_INVITED`.
4. It returns a session token (`s_<id>.<secret>`, 180 days, sliding). Only a SHA-256 of the secret is stored. The app sends it as `Authorization: Bearer`.
5. The installed iPhone app uses Google's redirect mode: Google posts to `/auth/google/redirect`, the Worker redirects back to `APP_URL#signin=<code>`, and the app trades the one-time code (2 minutes) at `POST /auth/redeem`.

**Username and password** (`src/auth/password.js`, server 2.4.0): the app asks `POST /auth/password/salt` for the login's salt (unknown names get a steady made-up one), runs PBKDF2-SHA-256 with 600,000 rounds on the phone, and sends the 256-bit result (`authKey`) to `POST /auth/password`. The password never leaves the phone. The server keeps `SHA-256("tooz-login|" + userId + "|" + authKey)` in `logins`. Wrong tries count per network (20 an hour, shared with Google) and per username (10 an hour). A person who joins with a password alone gets `users.google_sub = 'pw:' + id` and no email. Tooz data is not end-to-end encrypted: the server can read records, as before.

**Link invites** (`src/auth/links.js`): an owner makes a link for a named person with budget roles (`POST /household/invites` with `link: true`, 7 days). The answer's `code` is `<inviteId>.<secret>`; the app puts it after `#join=` so it never reaches a web server log, and the server keeps only a SHA-256 of the secret. Whoever opens it first picks a username and password (`POST /auth/join`) or signs in with Google (`join` on `/auth/google`, or `?join=` on `/auth/google/start`). An owner can also send one person a new sign-in link (`POST /household/members/:id/reset-link`, 24 hours): it sets a new username and password and signs out their other devices.

**Roles** (`src/roles.js`) come in two layers:

- **Household role** (`memberships.role`): `owner` manages people, invites and banks, and is Owner of every budget in the household. Everyone else is a `member`. (Older `viewer` memberships read as members.)
- **Budget role** (`budget_access`, one row per person per budget): `owner`, `member` (reads and writes that budget), `spender` (reads the budget, adds transactions and new payees, and changes or deletes only transactions they added, tracked in `records.created_by`), or `viewer` (View only, read-only, enforced on the server). A member sees only the budgets they have a row for. Only a budget's owners change its access (`PUT /budgets/:id/access`), its `bankLinks`, or delete it (a tombstone on the budget header record; the server keeps it restorable and lists it at `/budgets/deleted`).

Category scopes are gone (decision D11): the server never reads `scopes`, and migration 0005 stops if any are still set. Changing someone's access bumps their `access_rev`, and their app re-pulls from the start and drops budgets it may no longer see (never on a household owner's device).

**Shared budget** (`src/sync.js`): the app's records (budget header, account, card, group, category, transaction, payee, month marker, month-and-category amount, note, reminder; `inflow` is still accepted for older devices, but the app now works income out from transactions) are stored one row per record per household in `records`. Each has the edit time `t` and device `dev`. Last write wins per record by `(t, dev)`, and deletes are tombstones. Each push bumps the household's `seq` and writes the rows in one D1 batch (a single transaction), so `GET /sync/pull?since=<seq>` never skips a change. A push answers with any record the server kept instead (a newer edit by someone else, a clamped future clock, or owner-only fields), so the device converges right away. Permission is checked against the budget a record is already stored under, so a push can't move a record into another budget or change its kind; refused records come back in `denied` (and unreadable ones in `invalidIds`), and the app keeps those pending instead of marking them saved.

**Bank sync**

1. An owner asks for a Plaid Link token (`POST /bank/link-token`) and opens Plaid Link. The bank sign-in goes to Plaid only.
2. The app sends the `public_token` to `POST /bank/exchange`. The Worker swaps it for an access token, encrypts that with `TOKEN_ENC_KEY` (AES-GCM, bound to the item id), and stores it with the household.
3. Plaid calls `POST /bank/webhook` with `SYNC_UPDATES_AVAILABLE`. The Worker checks the signed JWT (ES256 key from `/webhook_verification_key/get`, `iat` within 5 minutes, and the SHA-256 of the body), then follows `/transactions/sync` from the saved cursor.
4. Changes go into the household's bank inbox, encrypted at rest with `TOKEN_ENC_KEY`. The cursor moves only after the inbox write, so a failure re-sends rather than loses.
5. A signed-in owner or member's app claims waiting batches (`GET /bank/inbox`, a 2-minute claim so two devices don't apply the same ones), applies them to the shared budget in one undoable commit, pushes the budget, then acks (`POST /bank/ack`). Batches for bank accounts nobody has mapped yet go back in the inbox (`held`) for whichever device maps them first. Transaction ids are `plaid-<transaction_id>`, so applying twice never duplicates.

The free Plaid Trial allows **10 Items (bank logins) for the life of the account**. Removing one does not give the slot back, so:

- `POST /bank/link-token` refuses a new login once `items_created` reaches `ITEM_CAP`. Reconnect (update mode) still works.
- The app closes Link when you pick a bank that's already connected, before a login is created.
- `POST /bank/exchange` refuses a second login at the same institution and removes it.

## Endpoints

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/health` | none | Up check: version, time, database reachable, Plaid environment, sign-in configured. A household owner's session also gets the full config and last-error details. |
| GET | `/auth/config` | none | The Google client ID for the button (public) |
| POST | `/auth/google` | Google ID token | Sign in, get a session (20 bad tries per IP per hour) |
| GET | `/auth/google/start` | none | Redirect sign-in: sends the installed iPhone app to Google, with a 10-minute `tz_signin` cookie that binds the answer to this browser |
| POST | `/auth/google/redirect` | Google form post + `tz_signin` cookie | Redirect sign-in for the installed iPhone app |
| GET | `/auth/invite/:id` | none | Who sent an invite link (the email is masked) |
| POST | `/auth/redeem` | one-time code | Trade the redirect code for a session |
| POST | `/auth/password/salt` | none | The salt for a username (made up for unknown names) |
| POST | `/auth/password` | username + authKey | Sign in with a username and password (10 bad tries per username per hour) |
| POST | `/auth/invite/peek` | link code | What a link invite or new sign-in link is for |
| POST | `/auth/join` | link code | Join with a username and password, or set a new one from a sign-in link |
| PUT | `/me/login` | session | Add or change your username and password (changing needs the current one, or a sign-in in the last 15 minutes) |
| POST | `/auth/logout` | session | Sign out this device (`?all=1` for every device) |
| GET, PATCH | `/me` | session | Who's signed in, household, role; change display name |
| PATCH | `/household` | owner | Rename the household |
| GET | `/household/members` | session | People (and pending invites, for owners) |
| GET | `/household/log` | owner | People and access changes |
| PATCH, DELETE | `/household/members/:userId` | owner | Change household role or display name; remove (anyone can remove themselves) |
| POST | `/household/invites` | owner | Invite an email with a role (14 days), or make a link invite (`link: true`, 7 days) |
| POST | `/household/members/:userId/reset-link` | owner | A new sign-in link for one person (24 hours) |
| DELETE | `/household/invites/:id` | owner | Cancel an invite |
| GET | `/budgets/deleted` | session | Deleted budgets this person owned, to restore |
| GET, PUT | `/budgets/:id/access` | budget owner | Who can see or edit this budget |
| GET | `/budgets/:id/activity` | budget access | Who changed what (`.csv` to download) |
| POST | `/sync/push` | budget owner or member | Upload changed records |
| GET | `/sync/pull?since=` | session | Records changed since a seq |
| POST | `/bank/link-token` | owner | New Link token, or `{ itemId }` for Reconnect |
| POST | `/bank/exchange` | owner | Swap a `public_token`, store the encrypted access token |
| GET | `/bank/items` | session | Banks, status, accounts, and `used`/`cap` |
| POST | `/bank/items/:id/repaired` | owner | After Reconnect: clear flags and sync |
| DELETE | `/bank/items/:id` | owner | `/item/remove` (the slot is not returned) |
| POST | `/bank/sync` | owner, member | Sync now |
| GET | `/bank/inbox` | owner, member | Claim waiting batches (2 minutes; batches for budgets this person can't write are skipped, not claimed) |
| POST | `/bank/ack` | owner, member | Done, release, or hold batches. Only batches this session claimed; held batches can only keep transactions they already had |
| POST | `/bank/webhook` | Plaid JWT | Plaid webhooks |

Status flags: `ok`, `login_required` (ITEM_LOGIN_REQUIRED and similar), `expiring` (PENDING_EXPIRATION / PENDING_DISCONNECT), `error`. `NEW_ACCOUNTS_AVAILABLE` sets `newAccounts`.

CORS allows only `ALLOWED_ORIGINS`. A request with any other `Origin` gets 403.

## Settings

Vars (in `wrangler.toml`): `ALLOWED_ORIGINS`, `APP_URL`, `PLAID_ENV`, `REDIRECT_URI`, `DAYS_REQUESTED`, `ITEM_CAP`.

Set in the dashboard (Workers → toozbudgeting-bank → Settings → Variables and Secrets):

- `GOOGLE_CLIENT_ID` (Text): the OAuth **Web application** client ID from Google Cloud. It is public. `keep_vars = true` keeps it across `wrangler deploy`.
- Secrets: `PLAID_CLIENT_ID`, `PLAID_SECRET`, `TOKEN_ENC_KEY` (32 random bytes, base64url), `ALLOWED_OWNER_EMAILS` (comma-separated Google emails that become owners on first sign-in).

`PAIRING_SECRET` is no longer used and can be deleted.

Google Cloud: the OAuth client needs **Authorized JavaScript origin** `https://michaelmatusikjr.github.io` and **Authorized redirect URI** `https://toozbudgeting-bank.michael-matusik-jr.workers.dev/auth/google/redirect` (the second is only for the installed iPhone app).

`REDIRECT_URI` must also be listed under **Allowed redirect URIs** in the Plaid dashboard (Developers > API). Until it is, the Worker retries without it and tells the app. Banks that sign in on their own site (OAuth) may then not finish on a phone.

## Deploy

Use GitHub Actions › **Deploy server** (it runs these steps after the tests and a D1 restore point; see `CLAUDE.md`). By hand:

```
# every time (safe to repeat; creates tables that don't exist yet):
npx wrangler d1 execute toozbudgeting-bank --remote --file=schema.sql
npx wrangler deploy
```

Migrations change tables that already exist. Each runs **once**, in order, with
`npx wrangler d1 execute toozbudgeting-bank --remote --file=migrations/<file>`:

| File | What it does | When |
| --- | --- | --- |
| `0002_households.sql` | v1 → households | done |
| `0003_webhooks.sql` | Plaid webhook columns | done |
| `0004_link_sessions.sql` | Plaid Link sessions | done |
| `0005_budget_roles_activity.sql` | per-budget roles (`budget_access`), activity log, deleted budgets. Stops with nothing changed if any category scopes are set (D11). A second run stops at "duplicate column name". | right before deploying Worker 2.2.0 (the 2.2.0 code needs its tables) |
| `0006_drop_app_links.sql` | drops the old Daily Tracker bridge tables | after 2.2.0 is live |

## Tests

```
node --test worker-bank/test/*.test.mjs
```

The tests run the real handlers against an in-memory SQLite D1, a mocked Plaid, and a fake Google that signs ID tokens with a test RSA key, so no real bank logins or Google accounts are used.


## v2.0.1: sign-in reason codes and Plaid webhooks

- **Installed iPhone app sign-in** uses `GET /auth/google/start`, which sends the app to Google's OpenID Connect page
  (`response_type=id_token`, `response_mode=form_post`). Google posts `id_token` + `state` to `/auth/google/redirect`;
  the state is sealed with `TOKEN_ENC_KEY` and carries a nonce the ID token must repeat. The Sign in with Google button's
  own redirect post (`credential`) is still accepted.
- **Reason codes.** Every sign-in failure returns `{ error, code }` (JSON) or `#signin-error=…&signin-code=CODE` (redirect),
  and the app shows "Message (CODE)". Codes: `NO_CREDENTIAL`, `BAD_TOKEN`, `BAD_ALG`, `UNKNOWN_KEY`, `BAD_SIGNATURE`,
  `WRONG_ISSUER`, `WRONG_AUDIENCE`, `EXPIRED`, `CLOCK`, `BAD_NONCE`, `BAD_STATE`, `STATE_EXPIRED`, `EMAIL_UNVERIFIED`,
  `NOT_INVITED`, `JWKS_UNREACHABLE`, `GOOGLE_<error>`, `CODE_EXPIRED`. `/health` shows `lastSignInError`
  (time, code, flow, form field names, device family; never tokens). Worker logs are on (Workers Observability).
- **Plaid webhooks** go to `POST /plaid/webhook` (`/bank/webhook` still works). Link tokens set it; Items registered with
  another URL get `/item/webhook/update` from the cron or Sync now. Every webhook is verified (ES256 `Plaid-Verification`
  JWT from `/webhook_verification_key/get`, fresh `iat`, body SHA-256). `SYNC_UPDATES_AVAILABLE` runs
  `/transactions/sync` for that Item; `ITEM` `ERROR`, `PENDING_EXPIRATION`, `PENDING_DISCONNECT`, `USER_PERMISSION_REVOKED`,
  `LOGIN_REPAIRED`, `NEW_ACCOUNTS_AVAILABLE` update the Item's status for the app. The twice-daily cron stays as a backup.
- Migration: `migrations/0003_webhooks.sql` (adds `items.webhook_url`, `items.last_webhook_code`). `PUBLIC_URL` is set in `wrangler.toml`.
