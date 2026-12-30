import { starterPricing } from "../../systems/currencies/currency-system.js";
import { MODULE_ID } from "../../../core/identity.js";
import { initializeCategories } from "./default-category.js";
import { configuredCurrencies } from "../currency-setting.js";
import { tryWorldLock } from "../../persistence/payment-lock.js";
import { priceOptions, STARTER_KIND } from "../../../domains/catalog/starter/preset-core.js";

const STATE = "starterImport";
const DISMISSED = "starterDismissed";
const state = () => JSON.parse(game.settings.get(MODULE_ID, STATE) || "null");
const persist = (plan) => game.settings.set(MODULE_ID, STATE, JSON.stringify(plan));
const IMPORT_LOCK = "starter:everyday";

function options(preset) {
  const pricing = starterPricing();
  const choices = priceOptions(preset, pricing, configuredCurrencies());

  return { ...choices, label: pricing.label, hint: pricing.hint };
}

export function registerStarter() {
  const hidden = { scope: "world", config: false };

  game.settings.register(MODULE_ID, STATE, { ...hidden, type: String, default: "" });
  game.settings.register(MODULE_ID, DISMISSED, { ...hidden, type: Boolean, default: false });
}

async function resource(name) {
  const path = foundry.utils.getRoute(
    "modules/" + MODULE_ID + "/examples/everyday/" + name + ".json",
  );
  const response = await fetch(path);

  if (!response.ok) throw Error("Unavailable preset: " + name);

  return response.json();
}

async function load() {
  const preset = await resource("preset");
  const pairs = await Promise.all(
    preset.languages.map(async (lang) => [lang, await resource("lang/" + lang)]),
  );

  return { preset, dictionaries: Object.fromEntries(pairs) };
}

function inventory(catalog) {
  const tables = game.tables.contents.map(({ id: tableId, name }) => ({
    id: tableId,
    name,
    kind: STARTER_KIND.TABLE,
  }));

  return [...catalog.list(), ...tables];
}

async function create(catalog, { entry, id: reservedId }) {
  if (entry.kind === STARTER_KIND.TABLE) {
    const { name, image, formula, results } = entry;
    const table = await foundry.documents.RollTable.create(
      {
        _id: reservedId,
        name,
        img: image,
        formula,
        results,
        replacement: true,
        displayRoll: false,
        ownership: { default: 0 },
      },
      { keepId: true },
    );

    if (table?.id !== reservedId) throw Error("Cannot create table");

    return;
  }

  const { links, variations, ...fields } = entry;
  const next = links ?? variations;
  const error = await catalog.createReserved(fields, reservedId, next && { original: [], next });

  if (error) throw Error(error);
  if (entry.kind === STARTER_KIND.CATEGORY) await initializeCategories(catalog);
}

/** Live world reads, exclusive import, and writes using the IDs reserved by Catalog. */
export function createStarterRepository(catalog, isAuthority) {
  return {
    isAuthority,
    isGM: () => game.user.isGM,
    dismissed: () => game.settings.get(MODULE_ID, DISMISSED),
    dismiss: () => game.settings.set(MODULE_ID, DISMISSED, true),
    state,
    persist,
    load,
    options,
    entries: () => inventory(catalog),
    allocate: () => foundry.utils.randomID(),
    lock: (label, task) => tryWorldLock(IMPORT_LOCK, label, task),
    create: (row) => create(catalog, row),
    initialize: () => initializeCategories(catalog),
  };
}
