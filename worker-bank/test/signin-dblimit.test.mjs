import { test } from "node:test";
import assert from "node:assert/strict";
import { setup, idToken, OWNER } from "./helpers.mjs";

const LIMIT = "D1_ERROR: Your account has exceeded D1's free tier daily row write limit.";

/** Make D1 throw the daily-limit error for statements that match `when`. */
function failDb(t, when) {
  const prepare = t.env.DB.prepare.bind(t.env.DB);
  t.env.DB.prepare = (sql) => {
    if (!when(sql)) return prepare(sql);
    const boom = () => { throw new Error(LIMIT); };
    const stmt = { bind: () => stmt, first: boom, run: boom, all: boom, raw: boom };
    return stmt;
  };
}

test("sign-in still works when the Google key cache in D1 can't be read or written", async () => {
  const t = setup();
  failDb(t, (sql) => /\bmeta\b/.test(sql) && /google_jwks|SELECT v FROM meta|INSERT INTO meta/.test(sql));
  const r = await t.call("POST", "/auth/google", { credential: await idToken({ email: OWNER }), deviceName: "Test" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(t.google.certFetches, 1);
});

test("a used-up D1 quota is reported as SERVER_LIMIT, not as Google being unreachable", async () => {
  const t = setup();
  failDb(t, (sql) => /INSERT INTO users|UPDATE users|INSERT INTO sessions/.test(sql));
  const r = await t.call("POST", "/auth/google", { credential: await idToken({ email: OWNER }), deviceName: "Test" });
  assert.equal(r.status, 503);
  assert.equal(r.data.code, "SERVER_LIMIT");
  assert.match(r.data.error, /daily limit/);
});
