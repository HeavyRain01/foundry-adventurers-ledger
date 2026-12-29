import assert from "node:assert/strict";
import test from "node:test";
import { initializeCategories } from "../../../../scripts/infrastructure/foundry/catalog/default-category.js";
import { createSnapshot } from "../../../../scripts/domains/transactions/invoices/invoice-core.js";
import { categoryManagement } from "../../../../scripts/infrastructure/foundry/catalog/foundry-categories.js";

function world(context, entries = []) {
  const settings = new Map();

  globalThis.game = {
    user: { isGM: true },
    settings: {
      get: (_, key) => settings.get(key),
      set: (_, key, value) => {
        settings.set(key, value);

        return value;
      },
    },
    journal: { get: () => ({ canUserModify: () => true }) },
  };
  context.after(() => {
    delete globalThis.game;
  });

  const list = () => entries;
  const save = (entry) => {
    entries.push({ ...entry, id: entry.name });
  };
  const remove = ([entry]) => {
    entries.splice(entries.indexOf(entry), 1);

    return true;
  };

  return { entries, settings, catalog: { list, ...categoryManagement(list, save, remove) } };
}

test("empty catalogs stay empty even after interrupted legacy setup", async (context) => {
  const { entries, catalog, settings } = world(context);

  await initializeCategories(catalog);
  settings.set("defaultCategoryId", "initializing-starter-categories");
  await initializeCategories(catalog);
  assert.deepEqual(entries, []);
  assert.equal(settings.get("defaultCategoryId"), "");
});

test("first save wins until the GM changes or deletes the default", async (context) => {
  const { catalog, settings } = world(context);
  const add = (name) => catalog.saveCategory({ kind: "category", name }, null);

  await add("Travel");
  assert.equal(settings.get("defaultCategoryId"), "Travel");
  await add("General");
  await initializeCategories(catalog);
  assert.equal(settings.get("defaultCategoryId"), "Travel");
  settings.set("defaultCategoryId", "General");
  await initializeCategories(catalog);
  assert.equal(settings.get("defaultCategoryId"), "General");
  assert.equal(await catalog.deleteCategory(catalog.categoryRemoval("Travel")), null);
  assert.equal(await catalog.deleteCategory(catalog.categoryRemoval("General")), null);
  assert.equal(settings.get("defaultCategoryId"), "");
  await initializeCategories(catalog);
  assert.deepEqual(catalog.list(), []);
  await add("Meals");
  assert.equal(settings.get("defaultCategoryId"), "Meals");
});

test("deleting the default requires a surviving replacement and keeps existing categories", async (context) => {
  const { catalog, settings } = world(
    context,
    ["Other", "Travel"].map((name) => ({ id: name, name, kind: "category" })),
  );

  await initializeCategories(catalog);

  const plan = catalog.categoryRemoval("Other");

  assert.equal(await catalog.deleteCategory(plan, "missing"), "CatalogRemoveChanged");
  assert.equal(settings.get("defaultCategoryId"), "Other");
  assert.equal(await catalog.deleteCategory(plan, "Travel"), null);
  assert.equal(settings.get("defaultCategoryId"), "Travel");
  assert.equal(catalog.list().length, 1);
});

test("issued one-off terms retain the selected category after a catalog rename", () => {
  const category = { id: "water", name: "Water" };
  const snapshot = createSnapshot({
    actor: { id: "actor" },
    recipient: { id: "user" },
    category,
    lines: [],
  });

  category.name = "Transport";
  assert.deepEqual(snapshot.category, { id: "water", name: "Water" });
});
