import assert from "node:assert/strict";
import { test } from "node:test";
import {
  paymentAvailability,
  planPayment,
} from "../../../../scripts/domains/transactions/settlement/payment-core.js";
import {
  collectPrice,
  normalizeTender,
} from "../../../../scripts/domains/currencies/tenders/tender-core.js";
import { priceLines } from "../../../../scripts/domains/transactions/invoices/invoice-core.js";

const quantityPath = "system.quantity";
const gp = { kind: "actor", path: "system.currency.gp", label: "gp" };
const voucher = { type: "source", value: "Item.Voucher" };
const owned = (value) => ({ type: "owned", value });
const itemLine = (match, amount, path = quantityPath) => ({ kind: "item", match, amount, path });
const stack = (id, quantity) => ({
  id,
  name: "Voucher",
  sourceId: voucher.value,
  source: { system: { quantity } },
  quantityPath,
});
const state = {
  actorSource: { system: { currency: { gp: 12 } } },
  inventory: [stack("first", 3), stack("second", 4), { id: "single", name: "Token", source: {} }],
};

test("item stack counts accept decimal digits and reject malformed or unsafe text", () => {
  const available = (quantity) =>
    paymentAvailability({ ...state, inventory: [stack("powder", quantity)] }, [
      itemLine(voucher, 1),
    ])[0];

  assert.equal(available("4"), 4);
  assert.equal(available("0"), 0);
  for (const invalid of ["", " ", "-1", "1.5", "2e1", "0x20", "9007199254740992"])
    assert.equal(available(invalid), null);
});

test("quotes aggregate repeated tender definitions and accept version-one prices", () => {
  const tenders = new Map([
    ["base", gp],
    ["alias", { ...gp, label: "Gold" }],
  ]);
  const lines = collectPrice(
    [
      { tenderId: "base", amount: "2" },
      { tenderId: "alias", amount: "3" },
    ],
    tenders,
  );

  assert.deepEqual(lines, [{ ...gp, amount: 5 }]);
  assert.deepEqual(priceLines({ version: 2, lines }), lines);
  assert.deepEqual(
    priceLines({ version: 1, price: { path: gp.path, label: gp.label, amount: 5 } }),
    lines,
  );
  assert.equal(collectPrice([{ tenderId: "base", amount: "1.5" }], tenders), null);
});

test("mixed quotes reserve specific stacks before pooled items and share underlying balances", () => {
  const plan = planPayment(state, [
    { ...gp, amount: 2 },
    itemLine(voucher, 4),
    itemLine(owned("first"), 2),
    { ...gp, amount: 5 },
    itemLine(owned("single"), 1, null),
  ]);

  assert.deepEqual(
    plan.steps.map(({ itemId, before, after }) => [itemId, before, after]),
    [
      [undefined, 12, 5],
      ["first", 3, 0],
      ["single", 1, 0],
      ["second", 4, 1],
    ],
  );
  assert.equal(state.inventory[0].source.system.quantity, 3);
});

test("an invalid or insufficient line returns no write plan for the rest of the quote", () => {
  assert.deepEqual(planPayment(state, [{ ...gp, amount: 1 }, itemLine(voucher, 8)]), {
    status: "insufficient",
  });
  assert.deepEqual(planPayment(state, [{ ...gp, amount: 1 }, itemLine(voucher, 1, null)]), {
    status: "invalidCurrency",
  });
  assert.deepEqual(planPayment(state, [{ ...gp, amount: 1, path: "system.missing" }]), {
    status: "invalidCurrency",
  });
  assert.equal(normalizeTender({ ...gp, path: "system.constructor.amount" }), null);
  assert.equal(
    normalizeTender({ kind: "item", label: "Voucher", path: quantityPath, match: voucher })?.match
      .value,
    voucher.value,
  );
});

test("recipient availability reserves owned stacks, distinguishes unknown inventory and preserves line order", () => {
  const lines = [
    itemLine(voucher, 6),
    itemLine(owned("first"), 2),
    { ...gp, path: "system.missing", amount: 1 },
    itemLine(owned("absent"), 1, null),
  ];

  assert.deepEqual(paymentAvailability(state, lines), [5, 3, null, 0]);
  assert.deepEqual(paymentAvailability(null, lines), [null, null, null, null]);
  assert.equal(state.inventory[0].source.system.quantity, 3);
});
