import { normalizeMerge, uid, fixApostropheCaps, signedValue, RTA } from "./util.js";

export const wordsMatch = (a, b) => {
  if (!a || !b || a.length < 3 || b.length < 3) return false;
  return a === b || a.startsWith(b) || b.startsWith(a);
};

export function getSharedWordsDefault(names) {
  if (!names || names.length < 2) return "";
  const normWords = (n) => normalizeMerge(n).split(" ").filter((w) => w.length >= 3);
  const firstWords = normWords(names[0]);
  const shared = firstWords.filter((fw) => names.slice(1).every((n) => normWords(n).some((w) => wordsMatch(fw, w))));
  if (!shared.length) return "";
  const firstNameWords = names[0].split(" ");
  return shared.map((sw) => firstNameWords.find((w) => normalizeMerge(w) === sw) || sw).join(" ");
}

export const nameKey = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "");
export const namesClose = (x, y) => {
  const a = nameKey(x), c = nameKey(y);
  return a.length >= 3 && c.length >= 3 && (a.includes(c) || c.includes(a) || a.slice(0, 5) === c.slice(0, 5));
};

let mergeMemo = null;

// Words that say nothing about which merchant it is. They never count as a match, and a name made only of them
// (like "Cash" or "Transfer") is never suggested.
const FILLER = new Set(("a an and the of at for in on to by n y de el la " +
  "payment paymnt pymt pmt transfer xfer ach debit credit pos purchase online card srvc svc deposit withdrawal recurring " +
  "autopay mobile bill pay cash back bank checking savings chk sav ref id memo fee atm funds cr dr new " +
  "inc llc co corp company ltd www com net org us usa gov tx").split(" "));
// Everyday words that are a merchant's name only together with another word. On its own, one of these
// ("Tacos", "Texas", "Home") can't claim a longer name ("Tacos El Gordo", "Texas Roadhouse", "Home Depot").
const COMMON = new Set(("texas dallas mckinney plano frisco allen collin american national great united first city county " +
  "north south east west central royal golden blue red green little big best super happy good old home house " +
  "taco tacos pizza coffee cafe grill bar burger burgers sushi bbq kitchen restaurant cantina donut donuts bakery " +
  "market store shop shops center club golf school church park pet pets auto car gas food foods sport sports " +
  "nails nail salon spa hair beauty dental medical health pharmacy hotel airlines express plus depot outlet " +
  "supply supplies books book toys fitness gym zoo travel insurance interest wire rewards").split(" "));

// Payment-processor tags in front of the merchant ("TST* Rudy's", "SQ *Coffee", "PY *McKinney Baseball").
const PROCESSOR = new Set(["tst", "sq", "py", "sp", "cl", "dd", "pp", "paypal", "zelle", "venmo"]);

/** The words that identify the merchant: noise, card masks, reference numbers, dates, filler and processor tags removed. */
export function merchantWords(name, exclude = new Set()) {
  const raw = String(name || "").split(/\s+/).filter(Boolean)
    .filter((t) => !t.includes("**") && !t.startsWith("#") && !/^\$/.test(t));
  const words = [];
  for (const t of raw) {
    const w = normalizeMerge(t.replace(/\.(com|net|org|us|gov|co)\b/gi, ""));
    if (!w) continue;
    if ((w.match(/\d/g) || []).length >= 3) continue; // reference numbers, card digits, dates, store numbers
    if (/^\d+$/.test(w)) continue;
    for (const part of w.split(" ")) words.push(part);
  }
  while (words.length && PROCESSOR.has(words[0])) words.shift();
  if (words[0] === "apple" && words[1] === "cash") words.splice(0, 2);
  return words.filter((w) => !FILLER.has(w) && !exclude.has(w));
}

// A card payment, transfer or paycheck is a different thing from shopping at the same name
// ("TARGET CARD SRVC PAYMENT" is not "Target").
const KIND_WORDS = { payment: "pay", paymnt: "pay", pymt: "pay", pmt: "pay", autopay: "pay", transfer: "xfer", xfer: "xfer", payroll: "payroll" };
function nameKind(name) {
  const kinds = new Set();
  for (const w of normalizeMerge(name).split(" ")) if (KIND_WORDS[w]) kinds.add(KIND_WORDS[w]);
  return [...kinds].sort().join(",");
}

function editDistanceAtMostOne(a, b) {
  if (a === b) return true;
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, edits = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++edits > 1) return false;
    if (a.length > b.length) i++;
    else if (b.length > a.length) j++;
    else { i++; j++; }
  }
  return edits + (a.length - i) + (b.length - j) <= 1;
}

/** Same merchant: equal once noise is gone, one name is the start of the other, or one typo apart on a long name. */
function sameMerchant(a, b) {
  if (!a.words.length || !b.words.length) return false;
  if (a.kind !== b.kind) return false;
  if (a.compact === b.compact) return true;
  const [s, l] = a.words.length <= b.words.length ? [a, b] : [b, a];
  if (s.words.length === 1 && l.words.length > 1 && COMMON.has(s.words[0])) return false;
  // A cut-off last word counts only after a whole word, so "Apple" never matches "Applebee's".
  if (s.words.every((w, i) => w === l.words[i] || (i > 0 && i === s.words.length - 1 && w.length >= 4 && l.words[i]?.startsWith(w)))) return true;
  return Math.min(a.compact.length, b.compact.length) >= 8 && editDistanceAtMostOne(a.compact, b.compact);
}

// Every member of a group matches every other, so a short name like "Zelle" can't pull unrelated names together.
export function buildMergeGroups(canonicals, rejected = [], excludeWords = []) {
  if (!canonicals || canonicals.length < 2) return [];
  const memoKey = JSON.stringify([canonicals, rejected, excludeWords]);
  if (mergeMemo?.key === memoKey) return mergeMemo.groups.map((g) => [...g]);
  const rejectedSet = pairKeys(rejected);
  const isPairRejected = (a, b) => rejectedSet.has([a, b].sort().join("|||"));
  const exclude = new Set(excludeWords.map((w) => normalizeMerge(w)).filter(Boolean));
  const items = canonicals.map((n, idx) => {
    const words = merchantWords(n, exclude);
    return { canonical: n, words, compact: words.join(""), kind: nameKind(n), idx };
  }).filter((x) => x.words.length && x.compact.length >= 3);
  // Matches share their first three letters, so only names with the same start are compared.
  const byStart = new Map();
  for (const x of items) {
    const k = x.compact.slice(0, 3);
    let l = byStart.get(k); if (!l) byStart.set(k, (l = [])); l.push(x);
  }
  // Shorter names first, so "Chipotle" anchors "Chipotle Mexican Grill".
  const order = [...items].sort((a, b) => a.words.length - b.words.length || a.compact.length - b.compact.length || a.idx - b.idx);
  const assigned = new Set();
  const groups = [];
  for (const a of order) {
    if (assigned.has(a.idx)) continue;
    const group = [a];
    for (const b of byStart.get(a.compact.slice(0, 3)) || []) {
      if (b === a || assigned.has(b.idx)) continue;
      if (group.every((m) => sameMerchant(m, b) && !isPairRejected(m.canonical, b.canonical))) group.push(b);
    }
    if (group.length > 1) {
      group.forEach((m) => assigned.add(m.idx));
      groups.push(group.sort((x, y) => x.idx - y.idx).map((m) => m.canonical));
    }
  }
  groups.sort((g1, g2) => canonicals.indexOf(g1[0]) - canonicals.indexOf(g2[0]));
  mergeMemo = { key: memoKey, groups };
  return groups.map((g) => [...g]);
}

function pairKeys(rejected) {
  const set = new Set();
  for (const raw of rejected || []) {
    const parts = String(raw).split("|||").filter(Boolean);
    for (let i = 0; i < parts.length; i++) {
      for (let j = i + 1; j < parts.length; j++) set.add([parts[i], parts[j]].sort().join("|||"));
    }
  }
  return set;
}

const accountKeys = new WeakMap();

function accountKeySet(budget) {
  let set = accountKeys.get(budget);
  if (set) return set;
  set = new Set();
  const add = (name) => {
    const raw = String(name || "").trim().toLowerCase();
    if (!raw) return;
    set.add(raw);
    const key = normalizeMerge(name);
    if (key) set.add(key);
  };
  for (const a of budget?.accounts || []) add(a.name);
  for (const c of budget?.creditCards || []) add(c.name);
  accountKeys.set(budget, set);
  return set;
}

/** True when this string is an account or card, including "Transfer : Checking". Never a payee. */
export function isAccountPayee(budget, name) {
  if (!name || !budget) return false;
  const set = accountKeySet(budget);
  const raw = String(name).trim().toLowerCase();
  const key = normalizeMerge(name);
  if (set.has(raw) || (key && set.has(key))) return true;
  const stripped = raw.replace(/^transfer\s*(:|to|from)\s+/, "").trim();
  if (!stripped || stripped === raw) return false;
  const sk = normalizeMerge(stripped);
  return set.has(stripped) || (!!sk && set.has(sk));
}

const MOVED = /^transfer(\s*:.*|\s+(to|from)\b.*)?$/i;
/** Uses per payee. Moved money isn't one; "Transfer Station" is. */
export function payeeCounts(budget) {
  const n = new Map();
  for (const t of budget.transactions || []) {
    if (t.subtype === "starting_balance" || t.transferAccountId || ["transfer", "payment"].includes(t.type)) continue;
    const name = displayName(budget, t.originalPayee || t.payee);
    if (name && !MOVED.test(name.trim())) n.set(name, (n.get(name) || 0) + 1);
  }
  return n;
}

export function payeeDirectory(budget) {
  return canonicalNames(budget).filter((n) => n && !isAccountPayee(budget, n));
}

const payeeByName = new WeakMap();

function payeeMap(budget) {
  let map = payeeByName.get(budget);
  if (map) return map;
  map = new Map();
  // Two phones can each save one name; the merged one counts.
  for (const p of budget?.payees || []) if (p?.name && !(map.has(p.name) && (p.canonicalName || p.name) === p.name)) map.set(p.name, p);
  payeeByName.set(budget, map);
  return map;
}

export function displayName(budget, original) {
  if (!original) return original || "";
  const rec = budget ? payeeMap(budget).get(original) : null;
  return fixApostropheCaps(rec?.canonicalName || original);
}

const shownName = (p) => fixApostropheCaps(p.canonicalName || p.name);

export function payeeUseCount(budget, name, exceptId) {
  if (!name) return 0;
  return (budget.transactions || []).reduce((n, t) => n + (t.id !== exceptId && t.subtype !== "starting_balance"
    && displayName(budget, t.originalPayee || t.payee) === name ? 1 : 0), 0);
}

export function canonicalNames(budget) {
  const set = new Set();
  for (const tx of budget.transactions || []) {
    if (tx.subtype === "starting_balance") continue;
    const n = displayName(budget, tx.originalPayee);
    if (n) set.add(n);
  }
  for (const p of budget.payees || []) if (p.canonicalName) set.add(shownName(p));
  return [...set];
}

const originalsIndex = new WeakMap();

/** Original payee names shown as `canonical`: payee records first, then transactions, each once. Indexed once per budget. */
export function originalsForCanonical(budget, canonical) {
  let index = originalsIndex.get(budget);
  if (!index) {
    index = new Map();
    const add = (key, name) => { let s = index.get(key); if (!s) index.set(key, (s = new Set())); s.add(name); };
    for (const p of budget.payees || []) if (p.canonicalName) add(shownName(p), p.name);
    for (const tx of budget.transactions || []) if (tx.originalPayee) add(displayName(budget, tx.originalPayee), tx.originalPayee);
    originalsIndex.set(budget, index);
  }
  return [...(index.get(canonical) || [])];
}

function storedCategory(budget, canonical, ok = () => true) {
  if (!canonical) return "";
  for (const p of budget?.payees || []) {
    if (shownName(p) === canonical && p.suggestedCategoryId && ok(p.suggestedCategoryId)) return p.suggestedCategoryId;
  }
  return "";
}

// Never an archived or deleted category.
export function payeeSuggestedCategory(budget, canonical) {
  const cats = budget?.categories;
  return storedCategory(budget, canonical, (id) => id === RTA || !cats || cats.some((c) => c.id === id && !c.archived));
}

/** The payee's suggestion now, so two waiting purchases agree. */
export function suggestionFor(budget, tx) {
  const s = payeeSuggestedCategory(budget, displayName(budget, tx.originalPayee || tx.payee));
  const live = (budget.categories || []).some((c) => c.id === s && !c.archived && !c.creditCardId);
  return tx.type === "expense" && live ? s : tx.categoryId || "";
}

/** The category this payee's confirmed, unsplit expenses use most (ties go to the latest), so one odd purchase can't stick. */
export function mostUsedCategory(budget, canonical, txs) {
  const cats = new Set((budget.categories || []).filter((c) => !c.creditCardId && !c.archived).map((c) => c.id));
  const counts = new Map();
  let best = "";
  for (const t of txs || []) {
    if (t.type !== "expense" || t.splits || t.categoryConfirmed === false || !cats.has(t.categoryId)) continue;
    if (displayName(budget, t.originalPayee || t.payee) !== canonical) continue;
    const n = (counts.get(t.categoryId) || 0) + 1;
    counts.set(t.categoryId, n);
    if (!best || n >= counts.get(best)) best = t.categoryId;
  }
  return best;
}

export function payeeCategoryState(budget, name) {
  const catId = storedCategory(budget, name);
  return { mode: catId ? "suggested" : "none", catId };
}

export function ensurePayee(list, originalName) {
  if (!originalName || list.some((p) => p.name === originalName)) return list;
  return [...list, { id: uid(), name: originalName, suggestedCategoryId: "", canonicalName: originalName }];
}

// Merged names stay unused: a dropped pending charge can come back.
export function prunePayees(list, transactions) {
  const used = new Set((transactions || []).map((tx) => tx.originalPayee));
  return (list || []).filter((p) => p.added || used.has(p.name) || (p.canonicalName && p.canonicalName !== p.name));
}

const fromOutside = (t) => !!(t.bankId || t.fromFile);

/** Two stores only when a bank or file may have spelled one differently. */
export function couldRepeat(budget, a, b) {
  if (signedValue(budget, a) < 0 !== signedValue(budget, b) < 0) return false;
  const [x, y] = [a, b].map((t) => displayName(budget, t.originalPayee || t.payee || "").trim().toLowerCase());
  return !x || !y || x === y || fromOutside(a) || fromOutside(b);
}

// Files from before 2.58.0 left no mark.
export function duplicatePairs(budget) {
  const byId = new Map((budget.transactions || []).map((t) => [t.id, t]));
  return (budget.pendingDuplicates || []).filter((p) => {
    const a = byId.get(p.newTxId), b = byId.get(p.existingTxId);
    if (!a || !b) return false;
    return couldRepeat(budget, a, budget.csvMappings?.[a.accountId] ? { ...b, fromFile: true } : b);
  });
}

export function findFuzzyDuplicates(budget, newTx, existing) {
  if (newTx.subtype === "starting_balance") return [];
  const matches = [];
  for (const ex of existing) {
    if (ex.id === newTx.id) continue;
    if (ex.subtype === "starting_balance") continue;
    if (ex.accountId !== newTx.accountId) continue;
    if (Math.abs(Math.abs(ex.amount) - Math.abs(newTx.amount)) > 0.05) continue;
    const a = new Date(ex.date + "T00:00:00").getTime();
    const b = new Date(newTx.date + "T00:00:00").getTime();
    if (Math.abs(a - b) / 86400000 > 2 || !couldRepeat(budget, newTx, ex)) continue;
    matches.push({ newTxId: newTx.id, existingTxId: ex.id });
  }
  return matches;
}

export function runPaymentMatchScan(transactions, creditCards, accounts, categories) {
  const isCard = (id) => creditCards.some((c) => c.id === id);
  const isBank = (id) => accounts.some((a) => a.id === id);
  const ccSide = transactions.filter((tx) => tx.type === "payment" && !tx.categoryId && isCard(tx.accountId));
  const bankSide = transactions.filter((tx) => tx.type === "payment" && tx.categoryId && isBank(tx.accountId));
  const catCard = new Map((categories || []).filter((c) => c.creditCardId).map((c) => [c.id, c.creditCardId]));
  const payCardOf = (bTx) => catCard.get(bTx.categoryId);
  const linked = new Map();
  const used = new Set();
  // From a bank account since deleted: that money did leave the budget.
  const byId = new Map(transactions.filter((t) => t.type === "payment").map((t) => [t.id, t]));
  for (const tx of byId.values()) {
    const other = tx.paymentLinkStatus === "linked" ? byId.get(tx.paymentLinkId) : null;
    if (other && other.paymentLinkId === tx.id && !isBank((tx.categoryId ? tx : other).accountId)) { linked.set(tx.id, other.id); used.add(tx.id); }
  }
  for (const ccTx of ccSide) {
    if (linked.has(ccTx.id)) continue;
    const preferred = ccTx.paymentFromAccountId;
    const candidates = bankSide.filter((bTx) =>
      !used.has(bTx.id) && !linked.has(bTx.id) && (!categories || payCardOf(bTx) === ccTx.accountId) &&
      Math.abs(ccTx.amount - bTx.amount) < 0.01 &&
      Math.abs(new Date(ccTx.date) - new Date(bTx.date)) <= 5 * 86400000
    ).sort((a, b) => {
      if (!preferred) return 0;
      if (a.accountId === preferred && b.accountId !== preferred) return -1;
      if (b.accountId === preferred && a.accountId !== preferred) return 1;
      return 0;
    });
    const match = candidates[0];
    if (match) {
      linked.set(ccTx.id, match.id);
      linked.set(match.id, ccTx.id);
      used.add(match.id);
    }
  }
  return transactions.map((tx) => {
    if (tx.type !== "payment") return tx;
    const cc = !tx.categoryId && isCard(tx.accountId);
    const bank = tx.categoryId && isBank(tx.accountId);
    if (!cc && !bank) return tx;
    const partnerId = linked.get(tx.id);
    const status = partnerId ? "linked" : "broken";
    if (tx.paymentLinkStatus === status && tx.paymentLinkId === partnerId) return tx;
    const next = { ...tx, paymentLinkStatus: status };
    if (partnerId) next.paymentLinkId = partnerId;
    else delete next.paymentLinkId;
    return next;
  });
}
