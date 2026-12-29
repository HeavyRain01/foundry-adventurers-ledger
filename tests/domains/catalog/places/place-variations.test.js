import { createCatalogService } from "../../../../scripts/domains/transactions/quotes/catalog-service.js";
import test from "node:test";
import assert from "node:assert/strict";
import {
  catalogSelection,
  catalogSnapshot,
} from "../../../../scripts/domains/transactions/quotes/catalog-selection-core.js";
import { catalogRecords } from "../../../../scripts/domains/catalog/catalog-records-core.js";
import {
  placeDetailEntry,
  localServiceProfile,
  placeVariationRoute,
} from "../../../../scripts/domains/catalog/places/place-detail-core.js";
import { validPlaceLinks } from "../../../../scripts/domains/catalog/places/place-links-core.js";
import {
  copyVariation,
  toggleAvailability,
  linkedVariations,
} from "../../../../scripts/domains/catalog/places/place-variations-core.js";

const service = {
  kind: "service",
  id: "service",
  name: "Rooms",
  terms: { price: [1], rewards: [1] },
  variations: [{ id: "room", name: "Room", terms: { price: [2] } }],
};

function fixture() {
  const row = {
    attachment: { id: "inn", serviceId: service.id, terms: { rewards: [3] } },
    overrides: [
      { variantId: "room", id: "custom", name: "Room", terms: { price: [4] } },
      { variantId: "suite", id: "exclusive", local: true, name: "Suite", terms: { price: [] } },
    ],
  };
  const records = [
    service,
    { kind: "place", name: "Inn", id: "first", links: [row] },
    {
      kind: "place",
      id: "second",
      name: "Other",
      links: [{ attachment: { id: "other", serviceId: service.id }, overrides: [] }],
    },
  ];
  const list = () => catalogRecords(records);
  const select = (attachmentId, variantId) =>
    catalogSelection(list(), { serviceId: service.id, attachmentId, variantId });

  return { list, row, select };
}

test("a local option resolves only on its link and inherits independent fields", () => {
  const { select, list } = fixture();

  assert.equal(select("other", "suite"), null);
  assert.equal(select("", "suite"), null);

  const entry = placeDetailEntry(list(), placeVariationRoute("inn", "suite"));

  assert.deepEqual(localServiceProfile(entry, list()).terms, { price: [], rewards: [3] });
  assert.equal(select("inn", "suite").variant.name, "Suite");
  assert.equal(select("inn", "").service.id, "service");
});
test("exclusion keeps custom terms and does not change snapshots or other Places", () => {
  const { row, select, list } = fixture();
  const variant = service.variations[0];
  const snapshot = catalogSnapshot(select("inn", "room"), {}, null);

  toggleAvailability(row, variant);
  assert.equal(select("inn", "room"), null);
  assert.equal(placeDetailEntry(list(), placeVariationRoute("inn", "room")), undefined);
  assert.ok(select("other", "room"));
  assert.ok(select("", "room"));
  assert.equal(snapshot.variant.name, "Room");
  toggleAvailability(row, variant);
  assert.deepEqual(select("inn", "room").placeVariant.terms.price, [4]);
});
test("excluded variations follow available and local rows in Service order", () => {
  const { row, list } = fixture();
  const extra = (id) => ({ kind: "variant", serviceId: service.id, id, name: id });
  const entries = [...list(), extra("loft"), extra("cabin")];
  const order = () => linkedVariations(entries, row).map((variant) => variant.id);

  toggleAvailability(row, extra("cabin"));
  toggleAvailability(row, service.variations[0]);
  assert.deepEqual(order(), ["loft", "suite", "room", "cabin"]);
  toggleAvailability(row, service.variations[0]);
  assert.deepEqual(order(), ["room", "loft", "suite", "cabin"]);
});

test("copy is independent and local names must be distinct", () => {
  const { row, list } = fixture();
  const draft = copyVariation(row, service.variations[0]);

  assert.deepEqual(draft.terms.price, [4]);
  draft.terms.price.push(5);
  assert.deepEqual(row.overrides[0].terms.price, [4]);
  assert.ok(validPlaceLinks(list(), [], [row]));
  row.overrides[1].name = " room ";
  assert.equal(validPlaceLinks(list(), [], [row]), false);
  assert.equal(
    linkedVariations([...list(), { kind: "variant", serviceId: "service", id: "new" }], row).length,
    3,
  );
});

test("issued local terms survive deletion and a stale preview cannot issue again", async () => {
  const { row, list } = fixture();
  const suite = row.overrides[1];

  suite.terms = {
    source: { type: "text", text: "Suite" },
    price: [{ tender: "gp", amount: 10 }],
    rewards: [],
  };

  const issued = [];
  const quotes = quoteService(list, issued);
  const fields = { serviceId: "service", attachmentId: "inn", variantId: "suite" };
  const preview = await quotes.preview(fields, {});

  await quotes.issue(preview);
  row.overrides.pop();
  assert.equal(await quotes.issue(preview), "CatalogPreviewChanged");
  assert.equal(issued.length, 1);
  assert.equal(issued[0].catalog.variant.name, "Suite");
  assert.equal(issued[0].description, "Suite");
  assert.equal(issued[0].selections[0].amount, 10);
  assert.equal((await quotes.preview(fields, {})).error, "CatalogUnavailable");
});

function quoteService(list, issued) {
  const catalog = {
    list,
    tenders: () => new Map([["gp", "gp"]]),
    revisionOf: (entry) => {
      assert.ok(entry.kind);

      return 1;
    },
  };
  const invoices = {
    preview: (details) => ({ snapshot: structuredClone(details) }),
    issue: (_details, snapshot) => issued.push(snapshot),
  };

  return createCatalogService(catalog, invoices);
}
