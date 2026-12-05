import { test } from "node:test";
import assert from "node:assert/strict";
import { buildMergeGroups, merchantWords } from "../js/payees.js?v=1111";

const together = (names, a, b) => buildMergeGroups(names).some((g) => g.includes(a) && g.includes(b));

test("filler words, card masks, reference numbers and processor tags are ignored", () => {
  assert.deepEqual(merchantWords("TST* THE OLD IRON POST"), ["old", "iron", "post"]);
  assert.deepEqual(merchantWords("RBC MCKINNEY RBC MCKINN ***********E3D8"), ["rbc", "mckinney", "rbc", "mckinn"]);
  assert.deepEqual(merchantWords("ONLINE TRANSFER TO CHK ...7137 TRANSACTION#: 31206608488 10/14"), ["transaction"]);
  assert.deepEqual(merchantWords("TOPGOLF ALLEN 007-2"), ["topgolf", "allen"]);
  assert.deepEqual(merchantWords("7-Eleven"), ["7eleven"], "a brand with one digit stays");
});

test("words like 'the' and 'and', or a shared common word, don't make two merchants the same", () => {
  const names = ["The Home Depot", "The Salt Lick", "The Yard", "One and Only Burger", "Lion And Crown",
    "Texas Roadhouse", "Texas Rangers", "Texas.gov", "Tacos", "Tacos El Gordo", "Zelle: Mark Matusik", "Zelle: Chris",
    "Christ Fellowship", "Apple", "Applebee's", "Cash", "Cash Back", "Cash Cow", "Dollar Tree", "Dollar General"];
  for (const [a, b] of [["The Home Depot", "The Salt Lick"], ["The Salt Lick", "The Yard"], ["One and Only Burger", "Lion And Crown"],
    ["Texas Roadhouse", "Texas Rangers"], ["Texas.gov", "Texas Roadhouse"], ["Tacos", "Tacos El Gordo"], ["Zelle: Mark Matusik", "Zelle: Chris"],
    ["Zelle: Chris", "Christ Fellowship"], ["Apple", "Applebee's"], ["Cash", "Cash Back"], ["Cash Back", "Cash Cow"], ["Dollar Tree", "Dollar General"]]) {
    assert.ok(!together(names, a, b), `${a} / ${b}`);
  }
});

test("the same merchant written differently is still suggested", () => {
  const pairs = [["Macy's", "Macy’s"], ["Shein", "SHEIN.COM"], ["Chipotle", "Chipotle Mexican Grill"], ["ThriftBooks", "Thrift Books"],
    ["Raising Cane's", "Raisin' Cane's"], ["Rudy's", "TST* RUDY'S COUNTRY STORE"], ["Steak 'n Shake", "STEAK-N-SHAKE"],
    ["WELL WITHIN CHIROPRACTIC", "Well Within Chiroprac"], ["RBC McKinney", "RBC MCKINNEY RBC MCKINN ***********E3D8"], ["H-E-B", "HEB"]];
  for (const [a, b] of pairs) assert.ok(together([a, b, "Unrelated Name"], a, b), `${a} / ${b}`);
});

test("a card payment, transfer or paycheck isn't merged with a store of the same name", () => {
  assert.ok(!together(["Target", "TARGET CARD SRVC PAYMENT ***********7293"], "Target", "TARGET CARD SRVC PAYMENT ***********7293"));
  assert.ok(!together(["USAA", "USAA FUNDS TRANSFER CR"], "USAA", "USAA FUNDS TRANSFER CR"));
  assert.ok(!together(["McKinney ISD", "Mckinney Isd Payroll"], "McKinney ISD", "Mckinney Isd Payroll"));
});

test("every name in a group matches every other, and rejected pairs stay apart", () => {
  const names = ["Murphy", "Murphy USA", "Murphy Express"];
  assert.deepEqual(buildMergeGroups(names), [["Murphy", "Murphy USA", "Murphy Express"]]);
  const g = buildMergeGroups(names, ["Murphy|||Murphy Express"]);
  assert.ok(!g.some((x) => x.includes("Murphy") && x.includes("Murphy Express")));
});
