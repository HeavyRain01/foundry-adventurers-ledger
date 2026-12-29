import assert from "node:assert/strict";
import test from "node:test";
import {
  recordVersions,
  versionOwner,
} from "../../../scripts/domains/catalog/catalog-versions-core.js";

test("inline revisions share an author and timestamp and restore only the selected override", () => {
  const attachment = { id: "link", kind: "attachment", placeId: "inn" };
  const override = { id: "cost", kind: "placeVariant", attachmentId: "link", price: [] };
  const place = { id: "inn", kind: "place", links: [{ attachment, overrides: [override] }] };
  const entries = [place, attachment, override];
  const versions = recordVersions({}, place, undefined, "gm", 10);

  assert.equal(versionOwner(override, entries), place);
  assert.equal(versionOwner(override, [attachment, override]), override);
  assert.deepEqual(Object.keys(versions), ["record", "link", "cost"]);
  for (const [first] of Object.values(versions)) {
    assert.equal(first.author, "gm");
    assert.equal(first.timestamp, 10);
  }
  override.price = [1];
  recordVersions(versions, place, undefined, "gm", 20);
  override.price = [];
  recordVersions(versions, place, { key: "cost", number: 1 }, "gm", 30);
  assert.equal(versions.cost.at(-1).restoredFrom, 1);
  assert.equal(versions.record.at(-1).restoredFrom, undefined);
  assert.equal(versions.link.length, 1);
});

test("only inline service variations use the parent revision history", () => {
  const variant = { id: "rush", kind: "variant", serviceId: "post" };
  const service = { id: "post", kind: "service", variations: [variant] };

  assert.equal(versionOwner(variant, [service]), service);
  assert.equal(versionOwner(variant, [{ ...service, variations: [] }]), variant);
});
