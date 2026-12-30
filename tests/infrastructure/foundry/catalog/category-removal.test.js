import assert from "node:assert/strict";
import test from "node:test";
import { attach } from "../../../../scripts/ui/catalog/catalog-relations.js";
import { singleCategory } from "../../../../scripts/domains/catalog/categories/categories-core.js";
import { categoryManagement } from "../../../../scripts/infrastructure/foundry/catalog/foundry-categories.js";

function categoryFixture(context) {
  const category = { id: "travel", kind: "category", name: "Travel" };
  const ferry = {
    id: "ferry",
    kind: "service",
    categoryId: "travel",
    categoryIds: ["travel", "water"],
  };
  const guide = { id: "guide", kind: "service", categoryId: "", categoryIds: ["travel", "land"] };
  const records = new Map(
    [category, { id: "water", kind: "category", name: "Water" }, ferry, guide].map((entry) => [
      entry.id,
      entry,
    ]),
  );
  const access = fixtureUser(context);
  const fault = { active: true };
  const save = (next, previous) => {
    if (previous === guide && fault.active) return "CatalogEditChanged";
    records.set(previous.id, next);
  };
  const catalog = categoryManagement(
    () => [...records.values()],
    save,
    ([entry]) => records.delete(entry.id),
  );

  return { catalog, category, guide, ferry, records, access, fault };
}

test("category removal checks current references and can resume after an interrupted unlink", async (context) => {
  const { catalog, category, guide, ferry, records, access, fault } = categoryFixture(context);
  const plan = catalog.categoryRemoval(category.id);

  assert.equal(await catalog.deleteCategory(plan), "Forbidden");
  access.isGM = true;
  records.set(guide.id, { ...guide, name: "Changed" });
  assert.equal(await catalog.deleteCategory(plan), "CatalogRemoveChanged");
  records.set(guide.id, guide);
  assert.equal(await catalog.deleteCategory(plan), "CatalogEditChanged");
  assert.deepEqual(records.get(ferry.id), { id: ferry.id, kind: "service", categoryId: "" });
  assert.equal(records.get(category.id), category);
  fault.active = false;
  assert.equal(await catalog.deleteCategory(catalog.categoryRemoval(category.id)), null);
  assert.deepEqual(records.get(guide.id), { id: guide.id, kind: "service", categoryId: "" });
  assert.equal(records.has(category.id), false);
});

test("legacy services keep their primary category or first tag when converted", () => {
  const old = { kind: "service", categoryId: "water", categoryIds: ["land", "travel"] };

  assert.deepEqual(singleCategory(old), { kind: "service", categoryId: "water" });
  assert.deepEqual(singleCategory({ ...old, categoryId: "" }), {
    kind: "service",
    categoryId: "land",
  });
});

test("assigning a dropped category replaces the current relation and ignores repeat drops", async (context) => {
  globalThis.game = { i18n: { localize: (key) => key } };
  context.after(() => {
    delete globalThis.game;
  });

  const travel = { id: "travel", kind: "category" };
  const courier = { id: "courier", kind: "service", categoryId: "land", categoryIds: ["old"] };
  const records = [travel, courier];
  let writes = 0;
  const catalog = {
    list: () => records,
    save: (next) => {
      records[1] = next;
      writes++;
    },
  };

  await attach(catalog, courier, travel.id, () => {});
  assert.deepEqual(records[1], { id: "courier", kind: "service", categoryId: travel.id });
  await attach(catalog, records[1], travel.id, () => {});
  assert.equal(writes, 1);
});

function fixtureUser(context) {
  let defaultId = "water";
  const access = { isGM: false };

  globalThis.game = {
    settings: { get: () => defaultId, set: (scope, key, value) => (defaultId = value) },
    user: access,
    journal: { get: () => ({ canUserModify: () => true }) },
  };
  context.after(() => {
    delete globalThis.game;
  });

  return access;
}
