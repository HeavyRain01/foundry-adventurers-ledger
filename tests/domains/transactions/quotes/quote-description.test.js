import assert from "node:assert/strict";
import test from "node:test";
import { resolveDescription } from "../../../../scripts/domains/transactions/quotes/quote-description.js";

const source = { type: "text", text: "For {{guest}}" };
const tables = [{ name: "guest", tableId: "names" }];
const guest = { tableId: "names", value: "Mira", html: "<b>Mira</b>" };

test("cached draws reach the formatter without rerolling and retain their original HTML", async () => {
  const resolved = { description: "For <b>Mira</b>", descriptionFormat: "html" };
  const catalog = {
    resolveDrawDescription(text, inputs, format, rich) {
      assert.equal(text, source.text);
      assert.deepEqual(inputs, { guest: guest.value });
      assert.deepEqual(rich, { guest });

      return resolved;
    },
  };
  const result = await resolveDescription(catalog, source, tables, {}, { guest });

  assert.deepEqual(result, { resolved, inputHtml: { guest: guest.html } });
});

test("a cached draw from a replaced table cannot be reused or silently rerolled", async () => {
  const draws = { guest: { ...guest, tableId: "old" } };

  assert.deepEqual(await resolveDescription({}, source, tables, {}, draws), {
    error: "CatalogTableUnavailable",
  });
});
