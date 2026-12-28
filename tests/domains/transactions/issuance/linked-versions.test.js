import assert from "node:assert/strict";
import test from "node:test";
import { linkedVersions } from "../../../../scripts/domains/transactions/issuance/linked-versions.js";

test("catalog and category links survive without a currency lookup", () => {
  const service = { kind: "service", id: "room", number: 4 };
  const details = { selections: [], catalog: { versions: [service] }, category: { id: "inn" } };

  assert.deepEqual(linkedVersions(details, assert.fail), [
    service,
    { kind: "category", id: "inn" },
  ]);
  assert.deepEqual(details.catalog.versions, [service]);
});

test("direct and unrolled charges and rewards link once in currency definition order", () => {
  const currencies = ["A", "B", "C", "D", "E"].map((label) => ({
    kind: "actor",
    path: "system." + label,
    label,
  }));
  const [first, second, third, fourth] = currencies.map((row) => ({
    tenderId: JSON.stringify(row),
  }));
  const details = {
    selections: [fourth],
    rewardSelections: [second],
    catalog: { rollPlan: { charges: [first, fourth], rewards: [third] } },
  };
  const versions = { a: [{ number: 1 }, { number: 5 }] };
  const links = linkedVersions(details, () => ({ ids: ["a", "b"], versions, currencies }));

  assert.deepEqual(links, [
    { kind: "currency", name: "A", id: "a", number: 5 },
    { kind: "currency", name: "B", id: "b", number: null },
    { kind: "currency", name: "C", id: null, number: null },
    { kind: "currency", name: "D", id: null, number: null },
  ]);
});
