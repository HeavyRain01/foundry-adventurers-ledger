import { starterPricing } from "../infrastructure/systems/currencies/currency-system.js";
import { MODULE_ID } from "../core/identity.js";
import { initializeCategories } from "../infrastructure/foundry/catalog/default-category.js";
import { configuredCurrencies } from "../infrastructure/foundry/currency-setting.js";
import { tryWorldLock } from "../infrastructure/persistence/payment-lock.js";
import { buildRecords, priceOptions, priceSlots } from "./preset-core.js";
import { catalogSignature, conflicts, nameMatches, reserveIds } from "./review-core.js";

const STATE = "starterImport";
const DISMISSED = "starterDismissed";
const state = () => JSON.parse(game.settings.get(MODULE_ID, STATE) || "null");
const persist = (plan) => game.settings.set(MODULE_ID, STATE, JSON.stringify(plan));
const options = (preset) => priceOptions(preset, starterPricing(), configuredCurrencies());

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
    kind: "table",
  }));

  return [...catalog.list(), ...tables];
}

function planFor(model, entries) {
  const { preset, draft, dictionaries } = model;
  const { language, profile, currency, mapping, names } = draft;
  const slots = priceSlots(options(preset), profile, currency);

  if (!slots || catalogSignature(entries) !== catalogSignature(model.entries)) return null;
  if (conflicts(preset, dictionaries[language], draft, entries).some((row) => row.invalid))
    return null;

  const ids = reserveIds(preset, mapping, () => foundry.utils.randomID());

  return {
    version: preset.version,
    language,
    profile,
    currency,
    mapping,
    names,
    slots,
    ids,
    done: [],
  };
}

function verify(plan, preset, entries) {
  const available = priceSlots(options(preset), plan.profile, plan.currency);

  if (
    !game.user.isGM ||
    plan.version !== preset.version ||
    JSON.stringify(available) !== JSON.stringify(plan.slots)
  )
    throw Error("Starter settings changed");
  for (const categoryId of Object.values(plan.mapping))
    if (categoryId && !entries.some((row) => row.kind === "category" && row.id === categoryId))
      throw Error("Category unavailable");
}

async function create(catalog, { entry, id: reservedId }) {
  if (entry.kind === "table") {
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
  if (entry.kind === "category") await initializeCategories(catalog);
}

async function writeRows(catalog, model, plan, progress) {
  const rows = buildRecords(model.preset, model.dictionaries[plan.language], plan);

  plan.total = rows.length;
  verify(plan, model.preset, inventory(catalog));
  if (!state()) await persist(plan);
  for (const row of rows) {
    const entries = inventory(catalog);

    verify(plan, model.preset, entries);

    const exists = entries.some((record) => record.id === row.id && record.kind === row.entry.kind);

    if (!exists) {
      if (
        plan.done.includes(row.key) ||
        nameMatches(entries, row.entry.kind, row.entry.name).length
      )
        throw Error("Import destination changed");
      await create(catalog, row);
    }
    if (!plan.done.includes(row.key)) {
      plan.done.push(row.key);
      await persist(plan);
    }
    progress(plan.done.length, rows.length);
  }
  await initializeCategories(catalog);
  await persist({ ...plan, complete: true });

  return "success";
}

async function run(catalog, model, progress, label) {
  let outcome = "busy";

  if (!game.user.isGM) return outcome;
  await tryWorldLock("starter:everyday", label, async () => {
    const saved = state();

    if (saved?.complete) {
      outcome = "installed";

      return;
    }
    if (saved && !model.saved) {
      outcome = "retry";

      return;
    }
    if (!game.user.isGM) return;

    const plan = saved ?? planFor(model, inventory(catalog));

    if (!plan) {
      outcome = "changed";

      return;
    }
    outcome = await writeRows(catalog, model, plan, progress);
  });

  return outcome;
}

export function createStarter(catalog, isAuthority) {
  let seen = false;

  return {
    invite() {
      if (seen || !isAuthority()) return false;
      seen = true;

      return !state()?.complete && !game.settings.get(MODULE_ID, DISMISSED);
    },
    dismiss: () => game.user.isGM && game.settings.set(MODULE_ID, DISMISSED, true),
    state,
    load,
    options,
    entries: () => inventory(catalog),
    run: (...args) => run(catalog, ...args),
  };
}
