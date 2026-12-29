import assert from "node:assert/strict";
import { test } from "node:test";
import { createCatalogService } from "../../../../scripts/domains/transactions/quotes/catalog-service.js";
import {
  interpolateDescription,
  parseParameters,
  parseTerms,
  resolveQuoteSelections,
} from "../../../../scripts/domains/catalog/catalog-terms-core.js";

test("interpolating rich descriptions escapes inputs and preserves legacy text", () => {
  const inputs = { guest: '<Cora> & "company"' };

  assert.equal(
    interpolateDescription("<p>For <strong>{{guest}}</strong></p>", inputs, "html"),
    "<p>For <strong>&lt;Cora&gt; &amp; &quot;company&quot;</strong></p>",
  );
  assert.equal(interpolateDescription("For {{guest}}", inputs), 'For <Cora> & "company"');
});

function fixture(rollText = (number) => `Menu ${number} for {{guests}}`) {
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
    roll: async () => rollText(++rolls),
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

test("a service with blank static text can be reviewed and issued", async () => {
  const { service, records, issued } = fixture();

  records[0].terms = parseTerms(
    { sourceType: "text", description: "  " },
    [{ tender: "gold", quantity: "2" }],
    [],
    true,
  );

  const quote = await service.preview({ serviceId: "dinner" }, { guests: "2" });

  assert.equal(quote.snapshot.description, "");
  assert.equal(await service.issue(quote), null);
  assert.equal(issued[0].description, "");
});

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

test("named table inputs roll once per preview and escape the same result at every token", async () => {
  const { service, records, rolls, issued } = fixture((number) =>
    number === 3 ? null : `<Gate ${number}> {{guests}}`,
  );
  const [record] = records;

  record.parameters.push({ name: "note", type: "rollTable", tableId: "menus" });
  record.terms.source = { type: "text", format: "html", text: "<p>{{note}} / {{note}}</p>" };

  const fields = { serviceId: "dinner" };
  const first = await service.preview(fields, { guests: "2", note: "Client input" });

  assert.equal(
    first.snapshot.description,
    "<p>&lt;Gate 1&gt; {{guests}} / &lt;Gate 1&gt; {{guests}}</p>",
  );
  assert.equal(first.canReroll, true);
  assert.equal(rolls(), 1);

  const second = await service.preview(fields, { guests: "3" });

  assert.deepEqual(second.snapshot.catalog.inputs, { guests: 3, note: "<Gate 2> {{guests}}" });
  assert.equal(await service.issue(second), null);
  assert.equal(rolls(), 2);
  assert.equal(issued[0].description, second.snapshot.description);
  assert.deepEqual(await service.preview(fields, { guests: "3" }), {
    error: "CatalogTableUnavailable",
  });
});

test("review and issue reuse independent pre-review draws and reject a changed table", async () => {
  const { service, records, issued, rolls } = fixture((number) => "draw " + number);
  const [record] = records;

  record.parameters.push(
    ...["route", "note"].map((name) => ({ name, type: "rollTable", tableId: "menus" })),
  );
  record.terms.source = { type: "text", text: "{{route}}: {{note}} / {{note}}" };

  const fields = { serviceId: record.id };
  const draws = {};

  for (const name of ["route", "note", "note"])
    draws[name] = { tableId: "menus", value: await service.draw("menus") };

  const quote = await service.preview(fields, { guests: "2" }, draws);

  assert.equal(quote.snapshot.description, "draw 1: draw 3 / draw 3");
  assert.equal(await service.issue(quote), null);
  assert.equal(issued[0].catalog.inputs.note, "draw 3");
  record.parameters[1].tableId = "other";
  assert.deepEqual(await service.preview(fields, { guests: "2" }, draws), {
    error: "CatalogTableUnavailable",
  });
  assert.equal(rolls(), 3);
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
  records.pop();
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
