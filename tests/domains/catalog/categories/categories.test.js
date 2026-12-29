import assert from "node:assert/strict";
import test from "node:test";
import {
  removalPlan,
  singleCategory,
} from "../../../../scripts/domains/catalog/categories/categories-core.js";

test("category removal respects explicit clearing and the first legacy assignment", () => {
  const category = { kind: "category", id: "food", name: "Food" };
  const alternative = { kind: "category", id: "travel", name: "Travel" };
  const service = { kind: "service", id: "meal", categoryIds: ["", "food", "travel"] };
  const cleared = { ...singleCategory(service), id: "removed", categoryId: "" };
  const entries = [category, service, alternative, cleared];

  assert.deepEqual(
    removalPlan(entries, "food", (categories) => categories[0]),
    {
      entry: category,
      services: [service],
      alternatives: [{ id: "travel", name: "Travel" }],
      isDefault: true,
    },
  );
  assert.equal(removalPlan(entries, "missing", assert.fail), null);
  assert.deepEqual(service.categoryIds, ["", "food", "travel"]);
});
