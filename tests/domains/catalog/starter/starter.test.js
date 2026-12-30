import { starterPricing } from "../../../../scripts/infrastructure/systems/currencies/currency-system.js";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  buildRecords,
  priceOptions,
  priceSlots,
} from "../../../../scripts/domains/catalog/starter/preset-core.js";
import {
  conflicts,
  reserveIds,
  reviewDraft,
} from "../../../../scripts/domains/catalog/starter/review-core.js";
import { prepareRollTerms } from "../../../../scripts/domains/transactions/quotes/roll-quote-core.js";
import { catalogRecords } from "../../../../scripts/domains/catalog/catalog-records-core.js";
import { validPlaceLinks } from "../../../../scripts/domains/catalog/places/place-links-core.js";

const read = (name) =>
  JSON.parse(
    readFileSync(new URL("../../../../examples/everyday/" + name + ".json", import.meta.url)),
  );
const preset = read("preset");
const dictionaries = Object.fromEntries(
  preset.languages.map((lang) => [lang, read("lang/" + lang)]),
);
const actor = (unit) => ({ kind: "actor", path: "system.currency." + unit, label: unit });
const coins = ["gp", "sp", "cp"];
const profiles = {
  dnd5e: coins.map(actor),
  TheWitcherTRPG: [actor("crown")],
  pf2e: coins.map((value) => ({
    kind: "item",
    path: "system.quantity",
    match: { type: "pf2eCoin", value },
  })),
  generic: [actor("credits")],
};

function compile(profile, language) {
  const options = priceOptions(preset, starterPricing(profile), profiles[profile]);
  const slots = priceSlots(options, profile, options.generic[0].id);
  let index = 0;
  const ids = reserveIds(preset, {}, () => String(++index));
  const rows = buildRecords(preset, dictionaries[language], {
    profile,
    slots,
    ids,
    names: {},
    mapping: {},
  });

  return { rows, slots, ids };
}

test("all prices, language dictionaries and nested links compile to catalog records", () => {
  for (const profile of Object.keys(profiles))
    for (const language of preset.languages) {
      const { rows, ids, slots } = compile(profile, language);

      assert.equal(rows.length, 31);
      assert.equal(rows[0].key, "General");

      const catalog = catalogRecords(
        rows.filter((row) => row.entry.kind !== "place").map(({ id, entry }) => ({ ...entry, id })),
      );

      assert.equal(catalog.filter((row) => row.kind === "variant").length, 13);
      for (const { entry } of rows.filter((row) => row.entry.kind === "place"))
        assert.ok(validPlaceLinks(catalog, [], entry.links));

      const find = (key) => rows.find((row) => row.key === key).entry;

      assert.equal(find("job").parameters[0].tableId, ids.tasks);

      const tenders = new Map(Object.values(slots).map((id) => [id, { id, precision: 0 }]));
      const bed = find("bed");
      const quote = prepareRollTerms(bed.terms, bed.parameters, { nights: 3 }, tenders);

      assert.equal(
        quote.selections[0].amount,
        Number(preset.prices[profile].bed[0].split(" ")[0]) * 3,
      );

      const job = find("job");
      const payout = prepareRollTerms(job.terms, job.parameters, {}, tenders);

      assert.equal(payout.rollPlan.rewards[0].name, "total");
    }
});

test("providers retain starter price labels and hint keys alongside the generic fallback", () => {
  for (const [profile, label, hint] of [
    ["dnd5e", "D&D 5e", "Coins"],
    ["pf2e", "Pathfinder 2e", "Coins"],
    ["TheWitcherTRPG", "The Witcher TRPG", "Crown"],
    ["unknown", null, "Coins"],
  ]) {
    const pricing = starterPricing(profile);

    assert.equal(pricing.label, label);
    assert.equal(pricing.hint, hint);
  }
});

test("incomplete denominations fall back to eligible generic currency identities", () => {
  const owned = { kind: "item", match: { type: "owned", value: "test" } };
  const options = priceOptions(preset, starterPricing("dnd5e"), [actor("gp"), owned]);

  assert.equal(options.system, undefined);
  assert.equal(options.generic.length, 1);
  assert.equal(priceSlots(options, "generic", "gp"), null);
  assert.ok(priceSlots(options, "generic", options.generic[0].id));
  assert.equal(priceOptions(preset, starterPricing("unknown"), [owned]).generic.length, 0);
});

test("translated category matches and colliding incoming names require review", () => {
  const entries = [
    { id: "room", kind: "category", name: dictionaries.uk.Lodging },
    { kind: "service", name: "Overnight stay" },
    { kind: "service", name: "Overnight stay (starter)" },
  ];
  const draft = reviewDraft(preset, dictionaries, "en", entries, "starter");

  assert.equal(draft.mapping.Lodging, "room");
  assert.equal(draft.names.bed, "Overnight stay (starter) 2");
  for (const name of [" ", " overnight stay ", "Hot meal"]) {
    draft.names.bed = name;
    assert.ok(conflicts(preset, dictionaries.en, draft, entries).some((row) => row.invalid));
  }
});
