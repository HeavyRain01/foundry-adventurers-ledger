import { restoreRollPlan } from "../../../../scripts/domains/transactions/quotes/copy-rolls-core.js";
import test from "node:test";
import assert from "node:assert/strict";
import { copyQuote } from "../../../../scripts/domains/transactions/quotes/copy-quote-core.js";
import { tenderKey } from "../../../../scripts/domains/currencies/tenders/tender-core.js";

const gold = { kind: "actor", path: "system.currency.gp", label: "Gold" };
const currencies = new Map([[tenderKey(gold), { id: JSON.stringify(gold) }]]);
const entries = [
  { kind: "service", id: "service", name: "New name", terms: { price: [] } },
  { kind: "place", id: "place" },
  { kind: "attachment", id: "link", placeId: "place", serviceId: "service" },
  { kind: "variant", id: "fast", serviceId: "service" },
  { kind: "placeVariant", id: "local", attachmentId: "link", variantId: "fast" },
  { kind: "category", id: "transport" },
];
const snapshot = {
  version: 2,
  title: "Courier",
  description: "Bring the parcel to Mira.",
  actorId: "actor",
  recipientId: "player",
  series: { id: "weekly", occurrence: "third", schedule: { days: 7 } },
  listReference: { id: "group" },
  lines: [{ ...gold, amount: 5 }],
  rewards: [{ sourceId: "Item.receipt", amount: 2 }],
  catalog: {
    service: { id: "service" },
    place: { id: "place" },
    attachmentId: "link",
    variant: { id: "fast" },
    placeVariantId: "local",
    categories: [{ id: "transport" }],
    inputs: { count: 3, contact: "Mira" },
    inputHtml: { contact: "<b>Mira</b>" },
    itemInputs: { parcel: "Item.parcel" },
  },
};

test("a recurring occurrence copies only issued terms and the individual recipient", () => {
  const original = structuredClone(snapshot);
  const fields = copyQuote(snapshot, entries, currencies);

  assert.equal(fields.serviceId, "service");
  assert.equal(fields.variantId, "fast");
  assert.equal(fields.attachmentId, "link");
  assert.equal(fields.categoryId, "transport");
  assert.equal(fields.title, "Courier");
  assert.deepEqual(fields.inputs, { count: 3, contact: "Mira", parcel: "Item.parcel" });
  assert.equal(fields.tableDraws.contact.html, "<b>Mira</b>");
  assert.deepEqual(fields.recipients, [{ actorId: "actor", recipientId: "player" }]);
  assert.deepEqual(fields.selections, [{ tenderId: tenderKey(gold), amount: 5 }]);
  assert.deepEqual(fields.rewardSelections, [{ uuid: "Item.receipt", amount: 2 }]);
  assert.equal(fields.adjustments.price.percent, 0);
  assert.equal(fields.adjustments.rewards.percent, 0);
  assert.equal(fields.series, undefined);
  assert.equal(fields.listReference, undefined);
  assert.deepEqual(snapshot, original);
});

test("removed links and unavailable documents retain full issued amounts in Custom", () => {
  for (const removed of [...entries, null]) {
    const fields = copyQuote(
      snapshot,
      entries.filter((row) => row !== removed),
      currencies,
      !removed,
    );

    assert.equal(fields.serviceId, undefined);
    assert.equal(fields.description, snapshot.description);
    assert.deepEqual(fields.selections, [{ tenderId: JSON.stringify(gold), amount: 5 }]);
    assert.deepEqual(fields.rewardSelections, [{ uuid: "Item.receipt", amount: 2 }]);
  }
});

test("legacy single-price and rewards-only transactions can be copied", () => {
  const legacy = copyQuote({ version: 1, price: { ...gold, amount: 7 } }, [], currencies);

  assert.equal(legacy.selections[0].amount, 7);

  const reward = copyQuote({ ...snapshot, catalog: null, lines: [] }, [], currencies);

  assert.deepEqual(reward.selections, []);
  assert.equal(reward.rewardSelections[0].uuid, "Item.receipt");
});

test("an Item currency reward stays in its configured currency field", () => {
  const coin = {
    kind: "item",
    path: "system.quantity",
    match: { type: "source", value: "Item.coin" },
  };
  const coinKey = tenderKey(coin);
  const choices = new Map([
    ...currencies,
    [coinKey, { id: JSON.stringify(coin), sourceId: "Item.coin" }],
  ]);
  const rewards = [{ kind: "currency", sourceId: "Item.coin", amount: 2 }];
  const fields = copyQuote({ ...snapshot, rewards }, entries, choices);

  assert.deepEqual(fields.rewardSelections, [{ tenderId: coinKey, amount: 2 }]);
});

test("group rolls restore linked terms, historical dice and adjustments without changing the saved plan", () => {
  const plan = {
    formulas: [{ name: "fee", type: "inlineRoll", formula: "1d6" }],
    charges: [{ tender: gold, name: "fee", steps: [15] }],
    rewards: [{ reward: { sourceId: "Item.reward" }, expression: "@fee + 1", steps: [10] }],
  };
  const draft = copyQuote(
    { ...snapshot, catalog: { ...snapshot.catalog, rollPlan: plan } },
    entries,
    currencies,
  );

  assert.equal(draft.selections[0].amount, 5);
  assert.equal(draft.selections[1].amount, "@fee");
  assert.equal(draft.rewardSelections[1].amount, "@fee + 1");

  const live = {
    formulas: [{ name: "fee", type: "inlineRoll", formula: "1d12" }],
    charges: [{ tenderId: JSON.stringify(gold), name: "fee" }],
    rewards: [{ uuid: "Item.reward", expression: "@fee + 1", steps: [20] }],
  };

  restoreRollPlan(live, draft.copiedRolls);
  assert.equal(live.formulas[0].formula, "1d6");
  assert.deepEqual(live.charges[0].steps, [15]);
  assert.deepEqual(live.rewards[0].steps, [20]);
  assert.deepEqual(plan.rewards[0].steps, [10]);
});
