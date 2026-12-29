import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveServiceTerms } from "../../../../scripts/domains/catalog/services/service-terms-core.js";

test("copies the base terms when no variant or place is selected", () => {
  const baseTerms = { name: "Dinner", price: [{ currencyId: "gp", amount: 5 }] };
  const snapshot = resolveServiceTerms(baseTerms);

  assert.deepEqual(snapshot, baseTerms);
  snapshot.price[0].amount = 8;
  assert.equal(baseTerms.price[0].amount, 5);
});

test("applies place defaults, selected variant, and place-specific variant terms in order", () => {
  const baseTerms = {
    name: "Dinner",
    description: "Soup",
    price: [{ currencyId: "gp", amount: 5 }],
  };
  const placeTerms = { description: "Daily menu", price: [{ currencyId: "gp", amount: 6 }] };
  const variantTerms = { name: "Good Dinner", price: [{ currencyId: "gp", amount: 9 }] };
  const placeVariantTerms = { price: [{ currencyId: "gp", amount: 11 }] };

  assert.deepEqual(resolveServiceTerms(baseTerms, { placeTerms }), {
    ...baseTerms,
    ...placeTerms,
  });
  assert.deepEqual(resolveServiceTerms(baseTerms, { placeTerms, variantTerms }), {
    ...placeTerms,
    ...variantTerms,
  });
  assert.deepEqual(
    resolveServiceTerms(baseTerms, { placeTerms, variantTerms, placeVariantTerms }),
    {
      name: "Good Dinner",
      description: "Daily menu",
      price: [{ currencyId: "gp", amount: 11 }],
    },
  );
});

test("replaces the entire price and keeps deliberately empty values", () => {
  const baseTerms = { description: "Soup", price: [{ currencyId: "gp", amount: 5 }] };

  assert.deepEqual(resolveServiceTerms(baseTerms, { placeTerms: { description: "", price: [] } }), {
    description: "",
    price: [],
  });
});

test("place and variant reward lists replace inherited grants, including an explicit empty list", () => {
  const reward = (amount) => [{ tenderId: "gold", amount }];
  const base = { rewards: reward(1) };
  const placeTerms = { rewards: reward(2) };
  const variantTerms = { rewards: reward(3) };

  assert.deepEqual(resolveServiceTerms(base, { placeTerms, variantTerms }).rewards, reward(3));

  const placeVariantTerms = { rewards: [] };

  assert.deepEqual(
    resolveServiceTerms(base, { placeTerms, variantTerms, placeVariantTerms }).rewards,
    [],
  );
});
