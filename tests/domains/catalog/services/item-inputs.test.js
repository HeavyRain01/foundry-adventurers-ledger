import test from "node:test";
import assert from "node:assert/strict";
import { createCatalogService } from "../../../../scripts/domains/transactions/quotes/catalog-service.js";
import {
  parseParameters,
  parseTerms,
} from "../../../../scripts/domains/catalog/catalog-terms-core.js";
import { validRewardTerm } from "../../../../scripts/domains/catalog/services/reward-terms-core.js";
import {
  editedTerms,
  changedTerms,
} from "../../../../scripts/domains/transactions/quotes/quote-edits-core.js";

const parameters = parseParameters([
  { name: "edition", type: "item" },
  { name: "copies", type: "number" },
]);
const fields = { sourceType: "text", description: "Read {{edition}}." };
const price = [{ itemInput: "edition", quantity: "@copies" }];

test("Item references require a declared Item and a separate numeric quantity", () => {
  assert.ok(parseTerms(fields, price, parameters, true));
  for (const quantity of ["@edition", "0", "0.5"]) {
    assert.equal(parseTerms(fields, [{ ...price[0], quantity }], parameters, true), null);
  }
  assert.equal(parseTerms(fields, [], [], true), null);
  assert.equal(parseTerms({}, price, parameters.slice(1), false), null);

  const reward = { itemInput: "edition", parameter: "copies" };

  assert.ok(validRewardTerm(reward, parameters, new Map()));
  assert.equal(validRewardTerm(reward, parameters.slice(1), new Map()), false);
  assert.equal(validRewardTerm({ ...reward, parameter: "edition" }, parameters, new Map()), false);
});

test("Edits retain the source independently of quantity and detect source changes", () => {
  const terms = parseTerms(fields, price, parameters, true);
  const edited = editedTerms({
    selections: [{ itemInput: "edition", amount: "@copies" }],
    rewardSelections: [],
  });

  assert.equal(changedTerms(terms, edited).price, false);
  edited.price[0].itemInput = "other";
  assert.equal(changedTerms(terms, edited).price, true);
});

test("Accessible editions resolve by UUID and keep the catalog template unchanged", async () => {
  const terms = parseTerms(fields, [], parameters, true);

  terms.rewards = [{ itemInput: "edition", parameter: "copies" }];

  const entry = { id: "news", name: "Newspaper", kind: "service", terms, parameters };
  const catalog = {
    list: () => [entry],
    tenders: () => new Map(),
    itemSource: (uuid) => (uuid === "Item.dawn" ? { uuid, name: "Dawn & Co." } : null),
  };
  const service = createCatalogService(catalog, {
    preview: (details) => ({ snapshot: structuredClone(details) }),
  });
  const preview = (edition) => service.preview({ serviceId: entry.id }, { copies: "2", edition });

  for (const value of ["", "Item.missing", "Actor.actor"])
    assert.equal((await preview(value)).error, "ItemInputUnavailable");

  const { snapshot } = await preview("Item.dawn");

  assert.equal(snapshot.description, "Read @UUID[Item.dawn]{Dawn & Co.}.");
  assert.deepEqual(snapshot.rewardSelections, [{ uuid: "Item.dawn", amount: 2 }]);
  assert.equal(snapshot.catalog.inputs.edition, "Dawn & Co.");
  assert.equal(snapshot.catalog.itemInputs.edition, "Item.dawn");
  assert.equal(terms.source.text, fields.description);
  assert.equal(terms.rewards[0].itemInput, "edition");
});
