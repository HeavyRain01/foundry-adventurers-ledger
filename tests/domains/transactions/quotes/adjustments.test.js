import { createCatalogService } from "../../../../scripts/domains/transactions/quotes/catalog-service.js";
import test from "node:test";
import assert from "node:assert/strict";
import { adjustedAmount, adjustmentShade } from "../../../../scripts/core/adjustments.js";
import {
  selectedTerms,
  placeAdjustments,
} from "../../../../scripts/domains/transactions/quotes/adjustment-core.js";
import { prepareRollTerms } from "../../../../scripts/domains/transactions/quotes/roll-quote-core.js";
import {
  freezeRollTerms,
  resolvedRollInvoice,
} from "../../../../scripts/domains/transactions/issuance/roll-delivery-core.js";

const tenders = new Map([["gold", { id: "gp", precision: 0 }]]);
const price = [{ tender: "gold", amount: 8 }];
const rewards = [
  { uuid: "Item.potion", amount: 1 },
  { uuid: "ActiveEffect.blessing", amount: 1 },
];
const service = { terms: { price, rewards } };
const place = { adjustments: { price: { percent: -50 }, rewards: { percent: 100, items: true } } };

test("signed adjustment thresholds and exact manual increases", () => {
  assert.deepEqual([-100, -51, -50, -1, 0, 1, 50, 51, 100, 101].map(adjustmentShade), [
    "low",
    "low",
    "decrease",
    "decrease",
    "neutral",
    "increase",
    "increase",
    "high",
    "high",
    "manual",
  ]);
  assert.equal(adjustedAmount(8, 0, [200]), 24);
  assert.equal(adjustedAmount(0.03, 2, [-50]), 0.02);
  assert.equal(adjustedAmount(1, 0, [-50, 50]), 2);
  assert.equal(adjustedAmount(1, 0, [-75]), 0);
  assert.equal(adjustedAmount(Number.MAX_SAFE_INTEGER, 0, [100]), null);
  for (const invalid of [-101, 0.5, NaN, Infinity, "0"])
    assert.equal(adjustedAmount(8, 0, [invalid]), null);
});

test("explicit Place terms are fixed per side and service variation terms remain eligible", () => {
  const selection = { place, service, attachment: { terms: { price: [] } } };

  assert.deepEqual(selectedTerms(selection).price, []);
  selection.variant = { terms: { price } };

  const terms = selectedTerms(selection);

  assert.equal(terms.price[0].amount, 8);
  assert.equal(placeAdjustments(selection).price.percent, -50);
  assert.deepEqual(
    terms.rewards.map((line) => line.amount),
    [1, 1],
  );
  selection.placeVariant = { terms: { price } };
  assert.deepEqual(selectedTerms(selection).price, price);
  assert.equal(placeAdjustments(selection).price.percent, 0);
});

test("legacy attachment percentages never replace Place or fixed terms", () => {
  const selection = {
    place,
    service,
    variant: { terms: { price } },
    attachment: {},
    placeVariant: { terms: { price } },
  };

  selection.attachment.adjustments = { price: { percent: 30 } };
  assert.equal(placeAdjustments(selection).price.percent, 0);
  selection.placeVariant.adjustments = { price: { percent: 15 } };
  assert.deepEqual(placeAdjustments(selection).price, {
    origin: "Fixed",
    percent: 0,
    items: false,
  });
  delete selection.placeVariant;
  assert.equal(placeAdjustments(selection).price.percent, -50);
  selection.placeVariant = { adjustments: { price: { percent: 0 } } };
  assert.equal(placeAdjustments(selection).price.percent, -50);
  selection.variant.local = true;
  assert.equal(placeAdjustments(selection).price.percent, 0);
  assert.equal(price[0].amount, 8);
  assert.equal(rewards[0].amount, 1);
});

test("quote applies once to Place amounts, edited amounts and calculated terms", () => {
  const selection = { place, service };
  const terms = selectedTerms(selection);

  terms.price.push({ tender: "gold", amount: 10 }, { tender: "gold", expression: "@count * 2" });

  const settings = {
    quote: { price: { percent: 50 }, rewards: { percent: -100 } },
  };
  const quote = prepareRollTerms(
    terms,
    [{ name: "count", type: "number" }],
    { count: 4 },
    tenders,
    settings,
  );

  assert.deepEqual(
    quote.selections.map((line) => line.amount),
    [12, 15, 12],
  );
  assert.deepEqual(quote.rewardSelections, terms.rewards);
});

test("zeroed items and currency are omitted without removing the editable source or effects", () => {
  const quote = { price: { percent: -100 }, rewards: { percent: -75, items: true } };
  const result = prepareRollTerms(service.terms, [], {}, tenders, { quote });

  assert.deepEqual(result.selections, []);
  assert.deepEqual(result.rewardSelections, [rewards[1]]);
  assert.equal(service.terms.rewards.length, 2);
});

test("delayed rolls freeze one replacement percentage, skip zero and reject an empty result", () => {
  const terms = { price: [{ tender: "gold", parameter: "count" }] };
  const parameters = [{ name: "count", type: "inlineRoll", formula: "1d8" }];
  const quote = { price: { percent: -75 } };
  const { rollPlan } = prepareRollTerms(terms, parameters, {}, tenders, {
    quote,
  });
  const currency = { kind: "actor", path: "system.currency.gp", label: "Gold" };
  const catalog = freezeRollTerms({ rollPlan }, new Map([["gp", currency]]), []);
  const snapshot = { description: "{{count}}", catalog, lines: [] };

  quote.price.percent = 100;
  assert.equal(resolvedRollInvoice(snapshot, { count: 1 }), null);

  const resolved = resolvedRollInvoice(snapshot, { count: 8 });

  assert.equal(resolved.lines[0].amount, 2);
  assert.equal(resolved.description, "8");
  assert.deepEqual(catalog.rollPlan.charges[0].steps, [-75]);
});

function quoteFixture() {
  const local = { kind: "place", id: "hall", name: "Hall", ...structuredClone(place) };
  const entries = [
    {
      kind: "service",
      id: "delivery",
      name: "Delivery",
      parameters: [],
      terms: { price, rewards, source: { type: "text", text: "Deliver." } },
    },
    local,
    { kind: "attachment", id: "link", placeId: local.id, serviceId: "delivery", terms: {} },
  ];
  const issued = [];
  const catalog = {
    list: () => entries,
    tenders: () => tenders,
    rewardSource: async () => ({ documentName: "Item", type: "effect" }),
  };
  const quotes = createCatalogService(catalog, {
    preview: async (details) => ({ snapshot: structuredClone(details) }),
    issue: async (details, snapshot) => issued.push(snapshot),
  });
  const fields = { serviceId: "delivery", attachmentId: "link" };

  return { local, fields, issued, quotes };
}

test("effective Place terms and the transient quote preserve Item-backed effects and stale snapshots", async () => {
  const { local, fields, issued, quotes } = quoteFixture();
  const effective = await quotes.termsFor(fields);

  assert.equal(effective.price[0].amount, 8);
  assert.deepEqual(effective.rewards, rewards);
  assert.equal((await quotes.preview(fields, {})).details.selections[0].amount, 4);

  const direct = await quotes.termsFor({ serviceId: fields.serviceId });

  assert.deepEqual(direct.price, price);

  const draft = {
    ...fields,
    completeTerms: true,
    selections: [{ tenderId: "gold", amount: "8" }],
    rewardSelections: rewards,
    adjustments: { price: { percent: 50 }, rewards: { percent: -100, items: true } },
  };
  const preview = await quotes.preview(draft, {});

  await quotes.issue(preview);
  local.adjustments.price.percent = 100;
  assert.equal(await quotes.issue(preview), "CatalogPreviewChanged");
  assert.equal(issued.length, 1);
  assert.equal(issued[0].selections[0].amount, 12);
  assert.deepEqual(issued[0].rewardSelections, rewards);
});

test("consenting to item charges scales them independently from rewards", () => {
  const item = {
    kind: "item",
    path: "system.quantity",
    label: "Seal",
    match: { type: "source", value: "Item.seal" },
  };
  const terms = { price: [{ item, amount: 1 }], rewards: [{ uuid: "Item.potion", amount: 2 }] };
  const quote = { price: { percent: -75, items: true }, rewards: { percent: 100, items: false } };
  const adjusted = prepareRollTerms(terms, [], {}, tenders, { quote });

  assert.deepEqual(adjusted.selections, []);
  assert.deepEqual(adjusted.rewardSelections, terms.rewards);
});
