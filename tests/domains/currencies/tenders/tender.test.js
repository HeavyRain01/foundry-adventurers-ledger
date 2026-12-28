import assert from "node:assert/strict";
import test from "node:test";
import {
  COIN_UNITS,
  TENDER_MATCH,
  isCoin,
  isWalletCurrency,
  normalizeTender,
  selectedCurrency,
  tenderKey,
} from "../../../../scripts/domains/currencies/tenders/tender-core.js";
import { currencyId } from "../../../../scripts/domains/currencies/tenders/definitions-core.js";
import {
  movementCurrency,
  isCurrencyMovement,
} from "../../../../scripts/domains/currencies/conversion/reporting-rates-core.js";
import { equivalent } from "../../../../scripts/domains/currencies/conversion/exchange-core.js";

const token = {
  kind: "item",
  path: "system.quantity",
  label: "Coin",
  match: { type: "source", value: "Item.coin" },
};
const key = '["item","system.quantity","source","Item.coin"]';

test("Tender identity distinguishes storage and selectors independently of display and precision", () => {
  const saved = { ...token, icon: "custom", visible: false, precision: 0, denominations: [] };

  assert.equal(currencyId(saved), JSON.stringify(token));
  assert.equal(tenderKey({ ...saved, label: "Renamed" }), key);
  assert.notEqual(tenderKey({ ...token, path: null }), key);
  assert.notEqual(tenderKey({ ...token, match: { type: "source", value: "Item.other" } }), key);
  assert.notEqual(tenderKey({ ...token, match: { type: "owned", value: "Item.coin" } }), key);

  const choices = new Map([[currencyId(token), token]]);

  assert.equal(selectedCurrency(choices, JSON.stringify(normalizeTender(token))), token);
  assert.equal(
    selectedCurrency(choices, JSON.stringify({ ...token, label: "Changed" })),
    undefined,
  );
});

test("Existing coin selectors remain valid without a current provider", () => {
  assert.deepEqual(Object.values(TENDER_MATCH), ["owned", "source", "pf2eCoin"]);
  assert.deepEqual(COIN_UNITS, ["pp", "gp", "sp", "cp"]);
  for (const unit of ["pp", "gp", "sp", "cp"]) {
    const saved = { ...token, match: { type: "pf2eCoin", value: unit } };

    assert.deepEqual(normalizeTender(saved), saved);
    assert.ok(isWalletCurrency(saved));
    assert.ok(isCoin(saved));
  }
  assert.equal(normalizeTender({ ...token, match: { type: "pf2eCoin", value: "ep" } }), null);
});

test("An ordinary Item with the same source as a currency cannot convert or merge into the coin", () => {
  const charge = { ...token, unit: "currency" };
  const reward = { kind: "currency", sourceId: "Item.coin" };
  const choice = { key, uuid: "Item.coin" };
  const coin = { ...charge, sourceId: "Item.coin" };
  const exchange = { coins: [coin] };

  for (const line of [token, { kind: "item", sourceId: "Item.coin" }]) {
    assert.equal(isCoin(line), false);
    assert.equal(isCurrencyMovement(line), false);
    assert.equal(equivalent(exchange, line), undefined);
    assert.equal(movementCurrency(line, [choice]), undefined);
  }
  for (const line of [charge, reward]) {
    assert.equal(equivalent(exchange, line), coin);
    assert.equal(movementCurrency(line, [choice]), choice);
  }
  assert.equal(isWalletCurrency(charge), true);
  assert.equal(isWalletCurrency(reward), false);
  assert.equal(movementCurrency(reward, [{ key }]), undefined);
  assert.equal(equivalent(exchange, { ...reward, sourceId: "Item.other" }), undefined);
});
