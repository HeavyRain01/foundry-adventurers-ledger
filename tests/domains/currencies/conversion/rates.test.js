import test from "node:test";
import assert from "node:assert/strict";
import {
  gcd,
  commonScale,
  rateParts,
  rateText,
  relativeRate,
} from "../../../../scripts/domains/currencies/conversion/rates-core.js";
import {
  cost,
  exchangeTable,
} from "../../../../scripts/domains/currencies/conversion/exchange-core.js";
import { convertMovements } from "../../../../scripts/domains/currencies/conversion/reporting-rates-core.js";
import { tenderKey } from "../../../../scripts/domains/currencies/tenders/tender-core.js";
import {
  CONVERSION_MODE,
  conversionsEnabled,
} from "../../../../scripts/domains/currencies/conversion/conversion-options-core.js";

test("Exact weights start at zero and reduce fractions without floating point", () => {
  assert.equal(gcd(0n, 0n), 0n);
  assert.equal(gcd(93n, 0n), 93n);
  assert.equal([93n, 62n, 155n].reduce(gcd, 0n), 31n);
  assert.equal(commonScale(15n, 9n), 45n);
  assert.equal(commonScale(45n, 3n), 45n);
  assert.equal(rateText(rateParts("0.5 / 1.500")), "1/3");
  assert.equal(rateText(relativeRate(rateParts("1/3"), rateParts("1/6"))), "2");
  assert.equal(rateText(rateParts("9007199254740993/2")), "9007199254740993/2");
  assert.equal(rateParts("1".repeat(101)), null);
  assert.deepEqual(exchangeTable([], false), { version: 1, change: false, coins: [] });
});

test("Payment weights use the minimum piece while reporting preserves the exact total", () => {
  const third = { kind: "actor", path: "system.third", rate: "1/3", precision: 0.25 };
  const half = { kind: "actor", path: "system.half", rate: "1/2", precision: 0.5 };
  const table = exchangeTable([third, half], false);
  const choices = [third, half].map((definition) => ({
    definition,
    key: tenderKey(definition),
    rate: definition.rate,
  }));
  const rows = [
    { line: third, quantity: 75n, quantityScale: 100n },
    { line: half, quantity: 1n },
  ];
  const report = convertMovements(rows, choices, choices[1]);

  assert.deepEqual(
    table.coins.map((coin) => coin.weight),
    ["3", "1"],
  );
  assert.equal(cost(table.coins[1], 0.75), cost(table.coins[0], 0.5));
  assert.throws(() => cost(table.coins[1], 0.1), /increment/);
  assert.equal(report.rows.reduce((sum, row) => sum + row.quantity, 0n) * 2n, 3n * report.scale);
  assert.deepEqual(
    rows.map((row) => row.quantity),
    [75n, 1n],
  );
});

test("The saved policy choices stay in menu order and explicit settings beat defaults", () => {
  assert.deepEqual(Object.values(CONVERSION_MODE), ["auto", "on", "off"]);
  for (const conversions of [false, true]) {
    const defaults = { conversions };

    assert.equal(conversionsEnabled(undefined, defaults), conversions);
    assert.equal(conversionsEnabled("auto", defaults), conversions);
    assert.equal(conversionsEnabled("on", defaults), true);
    assert.equal(conversionsEnabled("off", defaults), false);
  }
});
