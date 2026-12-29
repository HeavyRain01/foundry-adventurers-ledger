import assert from "node:assert/strict";
import { test } from "node:test";
import { effectiveInputs } from "../../../../scripts/domains/catalog/services/input-overrides-core.js";

test("Place input overrides resolve per field and the Place variation takes precedence", () => {
  const choice = (option) => ({ name: "dish", type: "choice", options: [option] });
  const table = (tableId) => ({ name: "menu", type: "rollTable", tableId });
  const layer = (...inputs) => ({ terms: { inputs } });
  const service = { parameters: [choice("base"), table("base")] };
  const variant = layer(choice("variation"), table("variation"));
  const attachment = layer(choice("place"));
  const placeVariant = layer(table("specific"));

  assert.deepEqual(effectiveInputs({ service, variant, attachment, placeVariant }), [
    choice("place"),
    table("specific"),
  ]);
  assert.deepEqual(service.parameters, [choice("base"), table("base")]);
});
