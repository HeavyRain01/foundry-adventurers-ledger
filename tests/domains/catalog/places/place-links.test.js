import assert from "node:assert/strict";
import test from "node:test";
import { catalogSelection } from "../../../../scripts/domains/transactions/quotes/catalog-selection-core.js";
import { catalogRecords } from "../../../../scripts/domains/catalog/catalog-records-core.js";
import {
  placeLinks,
  validPlaceLinks,
} from "../../../../scripts/domains/catalog/places/place-links-core.js";
import { resolveServiceTerms } from "../../../../scripts/domains/catalog/services/service-terms-core.js";

const place = { kind: "place", id: "guild" };
const service = {
  kind: "service",
  id: "courier",
  terms: { source: { type: "text", text: "Catalog description" }, price: [{ amount: 5 }] },
};
const variant = {
  kind: "variant",
  id: "express",
  serviceId: service.id,
  terms: { price: [{ amount: 8 }] },
};
const attachment = {
  kind: "attachment",
  id: "link",
  serviceId: service.id,
  placeId: place.id,
  terms: { source: { type: "text", text: "Local description" } },
};
const override = {
  kind: "placeVariant",
  id: "local",
  variantId: variant.id,
  attachmentId: attachment.id,
  terms: { price: [], rewards: [] },
};
const standalone = [place, service, variant, attachment, override];

test("inline place links preserve legacy quote identities and take precedence over standalone records", () => {
  const migrated = { ...place, links: placeLinks(standalone, place.id) };
  const entries = catalogRecords([migrated, ...standalone.slice(1)]);

  assert.equal(entries.filter((entry) => entry.id === attachment.id).length, 1);

  const selection = catalogSelection(entries, {
    serviceId: service.id,
    attachmentId: attachment.id,
    variantId: variant.id,
  });

  assert.equal(selection.placeVariant.id, override.id);
  assert.deepEqual(
    resolveServiceTerms(service.terms, {
      placeTerms: selection.attachment.terms,
      variantTerms: selection.variant.terms,
      placeVariantTerms: selection.placeVariant.terms,
    }),
    { source: attachment.terms.source, price: [], rewards: [] },
  );

  const unlinked = catalogRecords([{ ...migrated, links: [] }, ...standalone.slice(1)]);

  assert.deepEqual(placeLinks(unlinked, place.id), []);
});

test("a place draft rejects duplicate or newly archived links and foreign variants", () => {
  const original = placeLinks(standalone, place.id);
  const archived = { ...service, archived: true };
  const entries = [place, archived, variant];

  assert.equal(validPlaceLinks(entries, original, original), true);
  assert.equal(validPlaceLinks(entries, [], original), false);
  assert.equal(validPlaceLinks(entries, original, [...original, ...original]), false);
  assert.equal(validPlaceLinks([place, archived], original, original), false);

  const duplicates = [{ attachment, overrides: [override, override] }];

  assert.equal(validPlaceLinks(entries, original, duplicates), false);
});

test("inline place records hide links or overrides after their catalog targets are deleted", () => {
  const migrated = { ...place, links: placeLinks(standalone, place.id) };

  assert.deepEqual(placeLinks(catalogRecords([migrated, variant]), place.id), []);
  assert.deepEqual(placeLinks(catalogRecords([migrated, service]), place.id), [
    { attachment, overrides: [] },
  ]);
});

test("legacy link adjustments leave no phantom override or changes to saved terms", () => {
  const adjustments = { price: { percent: 30, items: true } };
  const linked = { ...attachment, adjustments };
  const empty = { ...override, terms: {}, adjustments };
  const current = { ...place, adjustments, links: [{ attachment: linked, overrides: [empty] }] };
  const entries = catalogRecords([current, service, variant]);

  assert.deepEqual(placeLinks(entries, place.id), [{ attachment, overrides: [] }]);
  assert.deepEqual(entries.find((row) => row.kind === "place").adjustments, adjustments);
  assert.equal(empty.adjustments, adjustments);
  assert.equal(linked.adjustments, adjustments);

  const old = catalogRecords([place, service, variant, linked, { ...override, adjustments }]);

  assert.deepEqual(placeLinks(old, place.id), [{ attachment, overrides: [override] }]);
});
