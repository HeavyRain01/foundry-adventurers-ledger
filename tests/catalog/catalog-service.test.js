import assert from "node:assert/strict";
import { test } from "node:test";
import { createCatalogService } from "../../scripts/catalog/catalog-service.js";
import {
  interpolateDescription,
  parseParameters,
  parseTerms,
  resolveQuoteSelections,
} from "../../scripts/catalog/catalog-terms-core.js";

test("interpolating rich descriptions escapes inputs and preserves legacy text", () => {
  const inputs = { guest: '<Cora> & "company"' };
  assert.equal(
    interpolateDescription("<p>For <strong>{{guest}}</strong></p>", inputs, "html"),
    "<p>For <strong>&lt;Cora&gt; &amp; &quot;company&quot;</strong></p>",
  );
  assert.equal(interpolateDescription("For {{guest}}", inputs), 'For <Cora> & "company"');
});

function fixture() {
  const records = [
    {
      id: "dinner",
      kind: "service",
      name: "Dinner",
      parameters: [{ name: "guests", type: "number" }],
      terms: {
        source: { type: "table", tableId: "menus" },
        price: [{ tender: "gold", parameter: "guests" }],
      },
    },
  ];
  let rolls = 0;
  const issued = [];
  const catalog = {
    list: () => records,
    tenders: () => new Map([["gold", "gp"]]),
    roll: async () => `Menu ${++rolls} for {{guests}}`,
  };
  const invoices = {
    preview: (details) => ({ snapshot: structuredClone(details) }),
    issue: async (details, snapshot) => {
      issued.push(snapshot);
      return null;
    },
  };
  return { service: createCatalogService(catalog, invoices), records, issued, rolls: () => rolls };
}

test("sending keeps the rerolled preview and the typed values without rolling again", async () => {
  const { service, issued, rolls } = fixture();
  const fields = { serviceId: "dinner", actorId: "actor", recipientId: "payer" };
  const first = await service.preview(fields, { guests: "2" });
  const rerolled = await service.preview(fields, { guests: "2" });
  assert.equal(first.snapshot.description, "Menu 1 for 2");
  assert.equal(rerolled.snapshot.description, "Menu 2 for 2");
  assert.equal(await service.issue(rerolled), null);
  assert.equal(rolls(), 2);
  assert.deepEqual(issued[0].catalog.inputs, { guests: 2 });
  assert.deepEqual(issued[0].selections, [{ tenderId: "gp", amount: 2 }]);
});

test("invalid quantities and changes to a previewed listing cannot issue a quote", async () => {
  const { service, records, issued, rolls } = fixture();
  const fields = { serviceId: "dinner" };
  assert.deepEqual(await service.preview(fields, { guests: "0.5" }), {
    error: "CatalogInvalidQuantity",
  });
  assert.equal(rolls(), 0);
  const preview = await service.preview(fields, { guests: "2" });
  records[0].archived = true;
  assert.equal(await service.issue(preview), "CatalogPreviewChanged");
  assert.deepEqual(issued, []);
});

test("sparse overrides inherit all unspecified terms and only number inputs can set quantities", () => {
  const parameters = parseParameters([
    { name: "guests", type: "number" },
    { name: "menu", type: "choice", choices: "soup, stew" },
  ]);
  const inherit = { sourceType: "", description: "unused" };
  assert.deepEqual(parseTerms(inherit, [], parameters, false), {});
  assert.deepEqual(
    parseTerms(inherit, [{ tender: "gold", quantity: "@guests" }], parameters, false),
    {
      price: [{ tender: "gold", parameter: "guests" }],
    },
  );
  assert.equal(
    parseTerms(inherit, [{ tender: "gold", quantity: "@menu" }], parameters, false),
    null,
  );
});

test("catalog currency rewards resolve by storage selector after a display label changes", () => {
  const terms = {
    rewards: [
      { tenderId: "gold", amount: "2" },
      { uuid: "Item.prize", amount: "1" },
    ],
  };
  assert.deepEqual(resolveQuoteSelections(terms, {}, new Map([["gold", "renamed-definition"]])), {
    selections: [],
    rewardSelections: [
      { tenderId: "renamed-definition", amount: "2" },
      { uuid: "Item.prize", amount: "1" },
    ],
  });
  assert.deepEqual(resolveQuoteSelections(terms, {}, new Map()), {
    error: "CatalogRewardTenderUnavailable",
  });
});
