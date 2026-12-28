import assert from "node:assert/strict";
import test from "node:test";
import { createInvoiceService } from "../../../../scripts/domains/transactions/invoices/invoice-service.js";
import { quoteExchange } from "../../../../scripts/domains/transactions/quotes/quote-exchange.js";
import { currencyId } from "../../../../scripts/domains/currencies/tenders/definitions-core.js";
import { tenderKey } from "../../../../scripts/domains/currencies/tenders/tender-core.js";

const gold = { kind: "actor", path: "system.gp", label: "Gold" };
const silver = { kind: "actor", path: "system.sp", label: "Silver" };
const seal = {
  kind: "item",
  path: "system.quantity",
  label: "Seal",
  match: { type: "source", value: "Item.seal" },
};
const tenders = new Map(
  [gold, silver, seal].map((coin) => [
    currencyId(coin),
    { ...coin, precision: 0, unit: "currency" },
  ]),
);

function settings() {
  return {
    conversions: true,
    allowChange: true,
    choices: [gold, silver, seal].map((definition, index) => ({
      definition,
      key: tenderKey(definition),
      rate: ["10", "1", "2"][index],
      uuid: definition.match?.value,
    })),
  };
}

function fixture() {
  const rates = settings();
  const revisions = {
    ids: ["gp", "sp"],
    currencies: [gold, silver],
    versions: { gp: [{ number: 2 }] },
  };
  const service = createInvoiceService({
    isGM: () => true,
    actor: (id) => ({ id, name: "Hero" }),
    user: (id) => ({ id, name: "Player" }),
    owns: () => true,
    tenders: () => tenders,
    exchangeSettings: () => rates,
    currencyVisible: (definition) => definition === silver,
    currencyRevisions: () => revisions,
    save: assert.fail,
  });
  const details = {
    actorId: "hero",
    recipientId: "player",
    selections: [{ tenderId: currencyId(gold), amount: 3 }],
    allowChange: false,
  };

  return { rates, revisions, service, details };
}

test("preview freezes selected hidden coins and explicit change policy before confirming terms", async () => {
  const { service, details, rates, revisions } = fixture();
  const { snapshot } = await service.preview(details);

  assert.equal(snapshot.version, 8);
  assert.equal(snapshot.exchange.change, false);
  assert.deepEqual(
    snapshot.exchange.coins.map(({ label, rate }) => [label, rate]),
    [
      ["Gold", "10"],
      ["Silver", "1"],
    ],
  );
  assert.deepEqual(snapshot.linkedVersions, [
    { kind: "currency", id: "gp", name: "Gold", number: 2 },
  ]);
  assert.deepEqual(await service.confirmQuote(details, snapshot), { snapshot });
  rates.choices[0].rate = "11";
  assert.equal(await service.issue(details, snapshot), "CatalogPreviewChanged");
  assert.equal(snapshot.exchange.coins[0].rate, "10");
  rates.choices[0].rate = "10";
  revisions.versions.gp.push({ number: 3 });
  assert.equal(await service.issue(details, snapshot), "CatalogPreviewChanged");
  assert.equal(snapshot.linkedVersions[0].number, 2);
});

test("an absent exchange leaves the issued tender lines intact and resolves no grant", async () => {
  const { service, details } = fixture();
  const { snapshot } = await service.preview({ ...details, conversions: "off" });

  assert.equal(Object.hasOwn(snapshot, "exchange"), false);
  assert.equal(snapshot.lines[0].amount, 3);
  assert.equal(snapshot.lines[0].path, "system.gp");
});

test("an extra Item coin requires a frozen grant source and an eligible rate", async () => {
  const details = { extraCurrencies: [tenderKey(seal)] };
  const grant = { sourceId: "Item.seal", amount: 1 };
  const options = { settings: settings(), visible: () => false, resolveRewards: () => null };
  const exchange = () => quoteExchange(details, [], tenders, options);

  assert.equal(await exchange(), undefined);
  options.resolveRewards = (lines, source) => {
    assert.deepEqual(lines, [{ tenderId: currencyId(seal), amount: 1 }]);
    assert.equal(source, tenders);

    return [grant];
  };

  const issued = await exchange();

  assert.deepEqual(issued.grants, [grant]);
  assert.equal(issued.coins[0].sourceId, "Item.seal");
  options.settings.choices[2].excluded = true;
  options.resolveRewards = assert.fail;
  assert.equal(await exchange(), undefined);
});
