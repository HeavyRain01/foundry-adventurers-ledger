import assert from "node:assert/strict";
import test from "node:test";
import { OTHER_TENDERS, tenderRanking } from "../../scripts/invoices/statistics-tenders-core.js";

test("Other starts at eleven and sums the exact quantities outside the frequency ranking", () => {
  const rows = Array.from({ length: 12 }, (_, index) => ({
    transaction: "first",
    tender: String(index).padStart(2, "0"),
    line: { label: "Seal" },
    quantity: index === 10 ? 9007199254740992n : 1n,
  }));
  assert.equal(tenderRanking(rows.slice(0, 10), OTHER_TENDERS).selected.key, "00");
  assert.equal(tenderRanking(rows.slice(0, 11), OTHER_TENDERS).rows.length, 1);
  const repeated = [...rows, rows[11], rows[11]];
  const tail = tenderRanking(repeated, OTHER_TENDERS);
  assert.deepEqual(
    tail.rows.map((row) => row.tender),
    ["10", "11", "11", "11"],
  );
  assert.equal(tail.selected.amount, 9007199254740995n);
  const promoted = tenderRanking([...repeated, { ...rows[11], transaction: "second" }], "11");
  assert.equal(promoted.top[0].key, "11");
  assert.equal(promoted.selected.amount, 4n);
  assert.equal(tenderRanking(rows, "11").selected.key, "11");
});
