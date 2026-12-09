import assert from "node:assert/strict";
import test from "node:test";
import { initializeCategories } from "../../scripts/catalog/default-category.js";
import { createSnapshot } from "../../scripts/invoices/invoice-core.js";
import { categoryManagement } from "../../scripts/catalog/foundry-categories.js";

function world(context, entries = [], used = false) {
  const settings = new Map();
  globalThis.game = {
    user: { isGM: true },
    i18n: { localize: (key) => key.split(".Starter").pop() },
    settings: {
      get: (_, key) => settings.get(key),
      set: (_, key, value) => {
        settings.set(key, value);
        return value;
      },
    },
    folders: { get: () => used },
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

test("new worlds seed once and keep the GM's choice on reload", async (context) => {
  const { entries, catalog, settings } = world(context);
  await initializeCategories(catalog);
  assert.deepEqual(
    entries.map((entry) => entry.name),
    ["General", "Transport", "Deliveries", "Lodging"],
  );
  assert.equal(settings.get("defaultCategoryId"), "General");
  settings.set("defaultCategoryId", "Transport");
  await initializeCategories(catalog);
  assert.equal(entries.length, 4);
  assert.equal(settings.get("defaultCategoryId"), "Transport");
});

test("empty used worlds recover General and protect the final category", async (context) => {
  const { entries, catalog } = world(context, [], true);
  await initializeCategories(catalog);
  assert.equal(entries.length, 1);
  assert.equal(await catalog.deleteCategory(catalog.categoryRemoval("General")), "LastCategory");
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
