import assert from "node:assert/strict";
import { test } from "node:test";
import {
  convertMovements,
  formatQuantity,
} from "../../../../scripts/domains/currencies/conversion/reporting-rates-core.js";
import { rateParts } from "../../../../scripts/domains/currencies/conversion/rates-core.js";
import { reportingSettings } from "../../../../scripts/infrastructure/foundry/reporting-currencies.js";
import { switchReference } from "../../../../scripts/domains/currencies/conversion/conversion-settings-core.js";
import { tenderKey } from "../../../../scripts/domains/currencies/tenders/tender-core.js";
import { tenderRanking } from "../../../../scripts/domains/reporting/statistics/statistics-tenders-core.js";

function environment(context, id, definitions, reporting) {
  globalThis.game = {
    system: { id, version: "20.0.0" },
    settings: {
      get: (_module, key) => (key === "paymentCurrencies" ? { definitions, reporting } : {}),
    },
    i18n: { localize: (key) => key },
  };
  globalThis.CONFIG = {
    DND5E: {
      currencies: {
        gp: { conversion: 1, label: "Gold" },
        ep: { conversion: 2 },
        pp: { conversion: 0.1 },
        sp: { conversion: 10 },
        cp: { conversion: 100 },
      },
    },
    PF2E: { currencies: { gp: "Gold", pp: "Platinum", cp: "Copper", sp: "Silver" } },
    WITCHER: {
      currency: { crown: "Crown", floren: "Floren", ducat: "Ducat", falsecoin: "False coin" },
      currencyRates: { crown: 1, floren: 3, ducat: 1 / 3 },
      currencyConverter: { excluded: ["falsecoin"] },
    },
  };
  context.after(() => {
    delete globalThis.game;
    delete globalThis.CONFIG;
  });
}

const actorCoin = (unit) => ({ kind: "actor", path: "system.currency." + unit, label: unit });

function movement(line, quantity, transaction) {
  return { line, quantity: BigInt(quantity), transaction, tender: tenderKey(line), snapshot: {} };
}

test("dnd5e uses configured denominations including Electrum", (context) => {
  environment(context, "dnd5e", ["gp", "pp", "ep", "cp", "sp"].map(actorCoin));

  const config = reportingSettings();

  assert.equal(config.display, tenderKey(actorCoin("gp")));

  const rows = [
    ["pp", 1],
    ["sp", 5],
    ["cp", 2],
  ].map(([unit, n]) => movement(actorCoin(unit), n, "sale"));
  const display = (target) => {
    const result = convertMovements(
      rows,
      config.choices,
      config.choices.find((c) => c.key === tenderKey(actorCoin(target))),
    );

    return formatQuantity(
      result.rows.reduce((sum, r) => sum + r.quantity, 0n),
      result.scale,
      "en",
    );
  };

  assert.equal(display("gp"), "10.52");
  assert.equal(display("pp"), "≈1.05");
  assert.equal(config.choices.find((c) => c.definition.path.endsWith(".ep")).rate, "1/2");
});

test("PF2e maps historical coin grants by source identity", (context) => {
  environment(context, "pf2e");
  globalThis.game.pf2e = {
    Coins: class {
      constructor(denominations) {
        const unit = Object.keys(denominations)[0];

        this.copperValue = { gp: 100, pp: 1000, sp: 10, cp: 1 }[unit];
      }
    },
  };

  const coins = reportingSettings().choices;
  const copper = coins.find((c) => c.definition.match.value === "cp"),
    gold = coins.find((c) => c.definition.match.value === "gp");
  const grant = { kind: "currency", sourceId: copper.uuid, label: "Copper" };
  const converted = convertMovements([movement(grant, 125, "paid")], coins, gold);

  assert.equal(formatQuantity(converted.rows[0].quantity, converted.scale, "en"), "1.25");
});

test("custom fractional installments reconcile and preserve unrelated source units", (context) => {
  const definitions = ["reference", "third", "unrated"].map(actorCoin);
  const [reference, third, unrated] = definitions.map(tenderKey);

  environment(context, "custom", definitions, {
    reference,
    display: reference,
    rates: { [reference]: "1", [third]: "1/3" },
  });

  const config = reportingSettings();
  const items = [
    { kind: "item", label: "Seal", sourceId: "Item.seal" },
    actorCoin("retired"),
    definitions[2],
  ];
  const rows = [
    ...Array.from({ length: 3 }, () => movement(definitions[1], 1, "sale")),
    ...items.map((line) => movement(line, 2, "sale")),
  ];
  const result = convertMovements(rows, config.choices, config.choices[0], rows[0].tender);
  const ranking = tenderRanking(result.rows, result.selected, "en");

  assert.equal(ranking.selected.transactions.size, 1);
  assert.equal(formatQuantity(ranking.selected.amount, result.scale, "en"), "1");
  assert.equal(formatQuantity(result.rows[0].quantity * 2n, result.scale, "en"), "≈0.67");
  assert.equal(ranking.all.length, 4);
  assert.ok(ranking.all.some((group) => group.key === unrated));
  switchReference(config, third);

  const rates = config.choices.map((currency) => currency.rate);

  assert.deepEqual(rates, ["3", "1", ""]);
});

test("rates reject nonpositive values and malformed fractions", () => {
  for (const invalid of ["0", "1/0", "-1", "1/2/3", "NaN", ""])
    assert.equal(rateParts(invalid), null);
});

test("display rounds half a hundredth up and carries across whole units", () => {
  assert.equal(formatQuantity(1005n, 1000n, "en"), "≈1.01");
  assert.equal(formatQuantity(9995n, 1000n, "en"), "≈10");
  assert.equal(formatQuantity(1004n, 1000n, "en"), "≈1");
});

test("converting before ranking merges distinct currencies at the Other cutoff", (context) => {
  const units = ["gp", "ep", "sp"];

  environment(context, "dnd5e", units.map(actorCoin));

  const { choices } = reportingSettings();
  const coins = units.map((unit) => movement(actorCoin(unit), 1, "shared"));
  const items = Array.from({ length: 10 }, (_, index) => ({
    ...movement({ kind: "item", label: "Seal " + index }, index + 1, "shared"),
    tender: "seal-" + index,
  }));
  const converted = convertMovements([...coins, ...items], choices, choices[0]);
  const rank = tenderRanking(converted.rows, "all", "en", converted.targetKey);

  assert.equal(rank.all.length, 11);
  assert.equal(rank.all.find((group) => group.key === converted.targetKey).transactions.size, 1);
  assert.equal(rank.chart.key, converted.targetKey);
  assert.equal(formatQuantity(rank.all[10].amount, converted.scale, "en"), "10");

  const ten = tenderRanking(converted.rows.slice(0, -1), "all", "en");

  assert.equal(ten.all.length, 10);
  assert.equal(ten.top.length, 10);
});

test("Witcher starts separate and excludes false coins even with saved rates", (context) => {
  environment(context, "TheWitcherTRPG");

  const config = reportingSettings();

  assert.equal(config.display, "separate");
  assert.equal(config.conversions, false);
  assert.equal(config.allowChange, false);

  const [crown, floren] = ["crown", "floren"].map(actorCoin);
  const target = config.choices.find((c) => c.key === tenderKey(crown));

  assert.ok(!config.choices.some((c) => c.definition.path.endsWith(".falsecoin")));

  const result = convertMovements(
    [movement(crown, 48, "reward"), movement(floren, 48, "reward")],
    config.choices,
    target,
  );

  assert.equal(
    formatQuantity(result.rows[0].quantity + result.rows[1].quantity, result.scale, "en"),
    "192",
  );
});
