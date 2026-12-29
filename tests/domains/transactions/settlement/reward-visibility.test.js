import assert from "node:assert/strict";
import { test } from "node:test";
import { catalogSnapshot } from "../../../../scripts/domains/transactions/quotes/catalog-selection-core.js";
import {
  changedTerms,
  refreshedTerms,
} from "../../../../scripts/domains/transactions/quotes/quote-edits-core.js";
import {
  cardRewards,
  historyRewards,
  hasSecretRewards,
  presentedCatalog,
  presentedRewards,
} from "../../../../scripts/domains/transactions/settlement/reward-visibility-core.js";

test("player views suppress all metadata and collapse each loot row independently until paid", () => {
  const ordinary = { label: "Gold", amount: 10 };
  const secret = { secret: true, label: "Seal", amount: 1, sourceId: "Item.seal", img: "seal.png" };
  const loot = [0, 0, 1, 1].map((lootGroup) => ({ ...secret, lootGroup }));
  const rewards = [ordinary, secret, ...loot];
  const snapshot = { rewards };
  const original = structuredClone(snapshot);

  assert.ok(hasSecretRewards({ snapshot }));
  for (const status of [
    "pending",
    "partial",
    "denied",
    "processing",
    "invalidReward",
    "ineligible",
    "insufficient",
  ]) {
    assert.deepEqual(presentedRewards({ snapshot, status }, true), [
      ordinary,
      { sealed: true },
      { sealed: true },
      { sealed: true },
    ]);
    assert.deepEqual(presentedRewards({ snapshot, status }, false), original.rewards);
  }
  assert.deepEqual(presentedRewards({ snapshot, status: "paid" }, true), original.rewards);
  assert.deepEqual(snapshot, original);
});

test("direct Item totals include only copies visible to the viewer", () => {
  const item = { kind: "item", documentType: "Item", sourceId: "Item.a", amount: 1 };
  const hidden = { ...item, amount: 4, secret: true };
  const currency = { ...item, kind: "currency" };
  const snapshot = { rewards: [hidden, item, { ...item, amount: 2 }, currency] };
  const visible = [{ sealed: true }, { ...item, amount: "3" }, currency];
  const totals = [{ ...hidden, amount: "7" }, currency];

  for (const status of ["pending", "partial", "processing", "denied", "invalidReward"]) {
    const invoice = { snapshot, status };

    assert.deepEqual(cardRewards(invoice, true), visible);
    assert.deepEqual(historyRewards(invoice, true), visible);
    assert.deepEqual(historyRewards(invoice, false), totals);
  }

  const paid = { snapshot, status: "paid" };

  assert.deepEqual(cardRewards(paid, true), totals);
  assert.deepEqual(historyRewards(paid, true), totals);
  assert.deepEqual(
    snapshot.rewards.map((line) => line.amount),
    [4, 1, 2, 1],
  );
});

test("paid player cards total direct and rolled Items by source in first appearance order", () => {
  const bead = { label: "Bead", documentType: "Item", sourceId: "Item.a", amount: 2, secret: true };
  const loot = { ...bead, lootTableUuid: "RollTable.a", lootGroup: 0 };
  const other = { ...loot, sourceId: "Item.b" };
  const unknown = { ...loot, sourceId: null };
  const rewards = [
    loot,
    bead,
    other,
    { ...loot, amount: 3, lootGroup: 1, lootTableUuid: "RollTable.b" },
    unknown,
    unknown,
  ];
  const invoice = { snapshot: { rewards }, status: "paid" };
  const original = structuredClone(invoice);
  const expected = [{ ...loot, amount: "7" }, other, unknown, unknown];

  assert.deepEqual(cardRewards(invoice, true), expected);
  assert.deepEqual(cardRewards(invoice, true), expected);
  assert.deepEqual(cardRewards(invoice, false), original.snapshot.rewards);
  assert.deepEqual(presentedRewards(invoice, true), original.snapshot.rewards);
  assert.deepEqual(cardRewards({ ...invoice, status: "partial" }, true), [
    { sealed: true },
    { sealed: true },
    { sealed: true },
  ]);
  assert.deepEqual(invoice, original);
});

test("History totals visible loot for GMs immediately and players only after fulfillment", () => {
  const item = {
    documentType: "Item",
    lootTableUuid: "RollTable.a",
    lootGroup: 0,
    sourceId: "Item.a",
    label: "Ring",
    amount: 2,
    secret: true,
  };
  const fixed = { documentType: "Item", sourceId: "Item.a", label: "Ring", amount: 1 };
  const other = { ...item, sourceId: "Item.b" };
  const snapshot = { rewards: [item, fixed, other, { ...item, amount: 4 }] };
  const original = structuredClone(snapshot);
  const totals = [{ ...item, amount: "7" }, other];

  for (const status of ["pending", "partial", "processing", "denied", "invalidReward"]) {
    assert.deepEqual(historyRewards({ snapshot, status }, false), totals);
    assert.deepEqual(historyRewards({ snapshot, status }, true), [{ sealed: true }, fixed]);
  }
  for (const player of [false, true])
    assert.deepEqual(historyRewards({ snapshot, status: "paid" }, player), totals);
  assert.deepEqual(snapshot, original);
});

test("catalog inputs and formulas used for secret rewards stay out of player summaries", () => {
  const inputs = { location: "North", treasure: "Jade ring", count: 2 };
  const catalog = catalogSnapshot(
    { service: { name: "Guild" } },
    inputs,
    null,
    [],
    [{ secret: true, itemInput: "treasure", expression: "@count + @bonus" }],
  );

  catalog.rollPlan = { formulas: [{ name: "bonus", formula: "1d4" }] };

  const invoice = { snapshot: { catalog }, status: "partial" };
  const view = presentedCatalog(invoice, true);

  assert.deepEqual(view.inputs, { location: "North" });
  assert.deepEqual(view.rollPlan.formulas, []);
  assert.equal(presentedCatalog(invoice, false), catalog);
  assert.equal(presentedCatalog({ ...invoice, status: "paid" }, true), catalog);
});

test("older invoices keep their existing reward visibility", () => {
  assert.equal(hasSecretRewards({ snapshot: {} }), false);
  assert.deepEqual(presentedRewards({ snapshot: {} }, true), []);

  const rewards = [{ label: "Silver", amount: 2 }];

  assert.deepEqual(presentedRewards({ snapshot: { rewards } }, true), rewards);
});

test("a local visibility change survives a quote refresh alongside a new table", () => {
  const item = { uuid: "Item.a", amount: 1 };
  const original = { rewards: [item] };
  const hidden = { ...item, secret: true };
  const loot = { lootTableUuid: "RollTable.b", amount: 2, secret: true };

  assert.deepEqual(changedTerms(original, { rewards: [hidden] }), { price: false, rewards: true });

  const fields = { selections: [], rewardSelections: [hidden] };

  assert.deepEqual(refreshedTerms(original, fields, { rewards: [item, loot] }).rewards, [
    hidden,
    loot,
  ]);
});
