import assert from "node:assert/strict";
import test from "node:test";
import { createCurrencyService } from "../../../scripts/domains/currencies/currency-service.js";
import { definitionBaseline } from "../../../scripts/domains/currencies/tenders/definitions-core.js";
import { versionFields } from "../../../scripts/core/revisions.js";

const cash = { kind: "actor", path: "system.cash", label: "Coins", visible: false };
const rates = {
  choices: [
    { key: "first", rate: "1", excluded: false },
    { key: "other", rate: "1/3", excluded: true },
  ],
  reference: "first",
  display: "first",
  conversions: false,
  allowChange: false,
};

function fixture(overrides = {}) {
  const calls = [];
  const viewer = { id: "gm", isGM: true };
  let saved = { ids: ["stable"], definitions: [cash], reporting: { conversions: false } };
  const service = createCurrencyService({
    viewer: () => ({ ...viewer }),
    system: () => ({ currency: () => ({}) }),
    read: () => saved,
    definitions: () => saved.definitions,
    rates: () => structuredClone(rates),
    makeId: () => "new",
    now: () => 55,
    clearLegacy: async () => calls.push("legacy"),
    store: async (next) => {
      calls.push("store");
      saved = next;
    },
    ...overrides,
  });

  return { service, calls, viewer, read: () => saved };
}

test("A definition save keeps stable IDs, revisions, explicit visibility and other settings", async () => {
  const { service, calls, read } = fixture();
  const added = { ...cash, path: "system.purse", label: "Marks" };
  const previous = read();

  assert.deepEqual(calls, []);
  assert.equal(
    await service.saveCurrencies([cash, added], ["stable"], definitionBaseline([cash])),
    null,
  );
  assert.deepEqual(read().ids, ["stable", "new"]);
  assert.deepEqual(read().reporting, previous.reporting);
  assert.deepEqual(versionFields(read().versions.stable, 1), cash);
  assert.equal(read().versions.new[0].author, "gm");
  assert.equal(read().versions.new[0].timestamp, 55);
  assert.equal(previous.versions, undefined);
  await service.saveCurrencies([added, { ...cash, label: "New name" }], ["new", "stable"]);
  assert.equal(read().versions.new.length, 1);
  assert.equal(versionFields(read().versions.stable, 2).label, "New name");
  assert.deepEqual(calls, ["store", "store"]);
});

test("Stale, excessive and invalid currency drafts cannot replace the saved list or conversion rules", async () => {
  const { service, calls } = fixture();

  assert.equal(await service.saveCurrencies([cash], [], "[]"), "CurrencySettingsChanged");
  assert.equal(await service.saveCurrencies(Array(25).fill(cash)), "InvalidDefinition");
  assert.equal(await service.saveCurrencies([{ ...cash, path: "flags.bad" }]), "InvalidDefinition");
  assert.equal(await service.saveReportingSettings(rates, "{}"), "CurrencySettingsChanged");
  for (const draft of [
    { display: "other" },
    { reference: "other" },
    { choices: [{ key: "first", rate: "0" }] },
  ]) {
    assert.equal(
      await service.saveReportingSettings({ ...rates, ...draft }, JSON.stringify(rates)),
      "ReportingInvalid",
    );
  }
  assert.deepEqual(calls, []);
});

test("Saving rates keeps excluded values, false switches and the list without simulator state", async () => {
  const { service, read } = fixture();
  const draft = { ...rates, wallets: [12], actors: ["sample"] };

  await service.saveReportingSettings(draft, JSON.stringify(rates));
  assert.deepEqual(read().reporting, {
    reference: "first",
    display: "first",
    rates: { first: "1", other: "1/3" },
    excluded: { first: false, other: true },
    conversions: false,
    allowChange: false,
  });
  assert.deepEqual(read().definitions, [cash]);
});

test("Write authority belongs to the opening GM and is rechecked between Restore writes", async () => {
  const { service, viewer, calls } = fixture();
  const reset = service.resetCurrencies();

  viewer.isGM = false;
  assert.equal(await reset, "Forbidden");
  assert.equal(await service.saveCurrencies([cash]), "Forbidden");
  viewer.id = "different-gm";
  viewer.isGM = true;
  assert.equal(await service.saveReportingSettings(rates, JSON.stringify(rates)), "Forbidden");
  assert.equal(await service.resetCurrencies(), "Forbidden");
  assert.deepEqual(calls, ["legacy"]);
});

test("Restore keeps the version history after clearing the legacy setting", async () => {
  const { service, calls, read } = fixture();

  await service.saveCurrencies([cash]);

  const { versions } = read();

  assert.equal(await service.resetCurrencies(), null);
  assert.deepEqual(calls, ["store", "legacy", "store"]);
  assert.deepEqual(read(), { versions });
});

test("Failed storage propagates its cause and leaves the original definition and revisions intact", async () => {
  const failure = new Error("storage");
  const { service, read } = fixture({
    store: async () => {
      throw failure;
    },
  });
  const original = structuredClone(read());

  await assert.rejects(service.saveCurrencies([{ ...cash, label: "Retry" }]), failure);
  assert.deepEqual(read(), original);
});
