/** Two devices changed one record before syncing: keeps both changes where it can. Pure. See docs/sync-join.md. */
import { remoteWins } from "./syncmerge.js";
import { round2 } from "./util.js";

export const JOINED = new Set(["assignmentCell", "note", "budget", "category", "categoryGroup", "account", "creditCard", "payee"]);

export const deviceOf = (dev) => String(dev || "").split("~")[0];
const short = (dev) => deviceOf(dev).slice(0, 4).padEnd(4, "_");
// Came through an app version that doesn't say what it includes.
const UNKNOWN = "0000";
const MAX_SEEN = 3; // the server keeps 64 characters

function stamp(device, seen, own) {
  const list = Object.entries(seen).sort((a, b) => b[1] - a[1]).slice(0, MAX_SEEN);
  const typed = own.some((e) => e.set && e.t > (list[0]?.[1] || 0));
  return `${device}~${typed ? "t" : "m"}${list.map(([d, t]) => d + t.toString(36).padStart(8, "0")).join("")}`;
}
function readStamp(dev) {
  const s = String(dev || "").split("~")[1];
  if (s === undefined) return null;
  const d = {};
  for (let i = 1; i + 12 <= s.length; i += 12) d[s.slice(i, i + 4)] = parseInt(s.slice(i + 4, i + 12), 36) || 0;
  return { d, moved: s[0] === "m", full: Object.keys(d).length >= MAX_SEEN };
}
const seenIn = (r) => { const s = readStamp(r.dev); return s ? { ...s.d, [short(r.dev)]: r.t } : { [UNKNOWN]: r.t }; };
/** This device's edits up to this time are in `r`; Infinity when it can't tell. */
function includes(r, device, local) {
  const s = readStamp(r.dev);
  if (!s) return local.dirty ? local.sentT || 0 : Infinity;
  const at = Math.max(s.d[short(device)] || 0, s.d[UNKNOWN] || 0);
  return s.full && !s.d[short(device)] ? Infinity : at;
}

const plainObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
export function same(a, b) {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!plainObj(a) || !plainObj(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
}

const LISTS = new Set(["mergeExcludeWords", "rejectedMerges", "pendingDuplicates"]);
const MAPS = new Set(["csvMappings", "bankLinks", "notes"]);
const LOG = "moneyMoveLog", LOG_MAX = 200, SEP = "\n";

/** Every note, bank link, log line and list item as a field of its own. */
function flat(body) {
  const out = new Map();
  const spread = (k, m) => { for (const [x, v] of Object.entries(m)) if (v !== undefined) out.set(k + SEP + x, v); };
  for (const [k, v] of Object.entries(body || {})) {
    if (v === undefined) continue;
    if (k === LOG && Array.isArray(v)) for (const e of v) out.set(k + SEP + (e.id || e.ts), e);
    else if (LISTS.has(k) && Array.isArray(v)) for (const e of v) out.set(k + SEP + JSON.stringify(e), e);
    else if (MAPS.has(k) && plainObj(v)) { const { accounts, ...rest } = v; spread(k, k === "bankLinks" ? rest : v); if (k === "bankLinks") spread(`${k}${SEP}accounts`, accounts || {}); }
    else out.set(k, v);
  }
  return out;
}
function unflat(fields, like) {
  const out = {};
  for (const [k, v] of Object.entries(like || {})) out[k] = k === LOG || LISTS.has(k) ? [] : MAPS.has(k) ? (v?.accounts && k === "bankLinks" ? { accounts: {} } : {}) : undefined;
  for (const [key, v] of fields) {
    const [k, x, y] = key.split(SEP);
    if (x === undefined) out[k] = v;
    else if (k === LOG || LISTS.has(k)) (out[k] ||= []).push(v);
    else if (k === "bankLinks" && y !== undefined) ((out[k] ||= {}).accounts ||= {})[y] = v;
    else (out[k] ||= {})[x] = v;
  }
  if (out[LOG]) out[LOG] = out[LOG].sort((a, b) => String(a.ts || "").localeCompare(String(b.ts || ""))).slice(-LOG_MAX);
  for (const k of Object.keys(out)) if (out[k] === undefined) delete out[k];
  return out;
}
function changedFields(before, after) {
  const a = flat(before), b = flat(after);
  return [...new Set([...a.keys(), ...b.keys()])].filter((k) => !same(a.get(k), b.get(k))).map((k) => (a.has(k) ? [k, a.get(k)] : [k]));
}
/** When both changed one field, the later change stays. */
function putFields(edits, mine, theirs, at) {
  const now = flat(mine), out = flat(theirs), first = new Map(), last = new Map();
  for (const e of edits) for (const [k, was] of e.c) { if (!first.has(k)) first.set(k, was); last.set(k, e.t); }
  for (const [k, was] of first) {
    if (!same(out.get(k), was) && last.get(k) < at) continue;
    if (now.has(k)) out.set(k, now.get(k)); else out.delete(k);
  }
  return unflat(out, { ...mine, ...theirs });
}

const num = (b) => Number(b?.amount) || 0;

function joined(kind, unseen, local, r) {
  if (kind !== "assignmentCell") return putFields(unseen, local.body, r.body, r.t);
  const typed = unseen.findLastIndex((e) => e.set);
  const moves = unseen.slice(typed + 1).reduce((s, e) => s + e.n, 0);
  let amount = num(r.body) + moves;
  if (typed >= 0 && readStamp(r.dev)?.moved) amount = num(local.body) + num(r.body) - unseen[0].from;
  else if (typed >= 0 && unseen[typed].t > r.t) amount = num(local.body);
  return { ...r.body, amount: round2(amount) };
}

const KEEP = 60;
function trimmed(own) {
  if (own.length <= KEEP) return own;
  const [a, b, ...rest] = own;
  if (a.c) return [{ t: b.t, c: [...a.c, ...b.c] }, ...rest];
  return [{ t: b.t, from: a.from, n: b.set ? b.n : round2(a.n + b.n), ...(a.set || b.set ? { set: 1 } : {}) }, ...rest];
}

/** An edit made here on version `was`, stored over `old` (newer when a sync landed meanwhile). `moved`: money moved, null when typed. */
export function stackEdit(r, old, was, moved, device) {
  const cell = r.kind === "assignmentCell";
  const gone = !old || old.deleted;
  const next = { ...r, seen: old ? old.seen || { [UNKNOWN]: old.t } : {}, sentT: old?.sentT };
  const base = was && !was.deleted ? was.body : gone ? null : old.body;
  const edit = cell ? { from: gone ? 0 : num(base), n: moved ?? 0, ...(moved === null ? { set: 1 } : {}) } : { c: changedFields(base, r.body) };
  if (!gone && was && was.t !== old.t) {
    next.t = Math.max(r.t, old.t + 1);
    next.body = !cell ? putFields([{ ...edit, t: next.t }], r.body, old.body, 0) : moved === null ? r.body : { ...old.body, amount: round2(num(old.body) + moved) };
  }
  next.own = trimmed([...(old?.own || []), { ...edit, t: next.t }]);
  next.dev = stamp(device, next.seen, next.own);
  return next;
}

export const settled = (cur) => ({ ...cur, dirty: 0, sentT: cur.t });

/** What to store for a record from the server; null keeps what is here. */
export function joinRemote(local, r, device) {
  if (!JOINED.has(r.kind) || !local || local.deleted || r.deleted || !local.own) {
    return !remoteWins(local, r) ? null : JOINED.has(r.kind) ? { ...r, own: r.deleted || local?.deleted ? undefined : local?.own, seen: seenIn(r) } : r;
  }
  const taken = { ...r, own: local.own, seen: seenIn(r), sentT: local.sentT };
  if (deviceOf(r.dev) === device) return r.t === local.t ? { ...settled(local), body: r.body } : local.dirty ? null : taken;
  const known = local.seen || {};
  if (local.dirty && r.t <= (known[readStamp(r.dev) ? short(r.dev) : UNKNOWN] || 0)) return null;
  const at = includes(r, device, local);
  const unseen = local.own.filter((e) => e.t > at);
  if (!unseen.length) return taken;
  const body = joined(r.kind, unseen, local, r);
  if (same(body, r.body)) return taken;
  return { ...local, body, t: Math.max(Date.now(), r.t + 1, local.t + 1), dev: stamp(device, taken.seen, local.own), seen: taken.seen, dirty: 1 };
}

export const typedStamp = (r) => readStamp(r.dev)?.moved !== true;

const RTA_IDS = new Set([null, undefined, "", "rta", "__rta__"]);
/** What logged moves between two versions did, by "month category". Filling goals and covering from Ready to Assign count once on two phones. */
export function movedAmounts(before, after) {
  const id = (e) => e.id || e.ts;
  const out = new Map();
  const tail = (list, other) => { const ids = new Set((other || []).map(id)); const cut = []; for (let i = (list || []).length - 1; i >= 0 && !ids.has(id(list[i])); i--) cut.push(list[i]); return cut; };
  const add = (mk, cat, n) => { if (!RTA_IDS.has(cat)) out.set(`${mk} ${cat}`, round2((out.get(`${mk} ${cat}`) || 0) + n)); };
  const run = (e, sign) => {
    if (e.type === "assign") return;
    for (const r of e.entries || []) {
      const n = sign * (Number(r.amount) || 0);
      add(r.fromMonth || e.month, r.from, -n);
      if (!RTA_IDS.has(r.from) || (e.type !== "cover" && e.type !== "cover-future" && !e.fund)) add(r.toMonth || e.month, r.to, n);
    }
  };
  tail(after, before).forEach((e) => run(e, 1));
  tail(before, after).forEach((e) => run(e, -1));
  return out;
}

const BULK = 20;
const pairKey = (t) => (t?.type === "transfer" && t.transferLinkId ? `t:${t.transferLinkId}` : null);
const linkedTo = (t) => (t?.type === "payment" && t.paymentLinkStatus === "linked" ? t.paymentLinkId : null);

/** After a sync: halves left alone because one device deleted a transfer or payment while another edited one side. */
export function loneHalves(changes, live) {
  const remove = new Set(), restore = [];
  const byLink = new Map();
  for (const t of live.values()) { const k = pairKey(t); if (k) byLink.set(k, [...(byLink.get(k) || []), t]); }
  const alone = (t) => (pairKey(t) ? byLink.get(pairKey(t)).length < 2 : !!linkedTo(t) && !live.has(linkedTo(t)));
  const back = changes.filter((c) => !c.deleted && (c.wasDeleted || c.kept));
  // Many at once is a restored backup, not leftovers.
  if (back.length <= BULK) for (const c of back) { const t = live.get(c.id); if (t && alone(t)) remove.add(t.id); }
  for (const c of changes) {
    const t = live.get(c.id);
    if (c.deleted && !t) for (const other of byLink.get(pairKey(c.was)) || []) if (alone(other)) remove.add(other.id);
    // It had stopped being a transfer here.
    if (t && !c.wasDeleted && !c.deleted && pairKey(t) && alone(t) && c.was && !pairKey(c.was)) restore.push({ ...c.was, cleared: t.cleared, reconciled: t.reconciled });
  }
  for (const t of restore) remove.delete(t.id);
  return { remove: [...remove], restore };
}
