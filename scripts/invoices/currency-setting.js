import { saveVersion } from "../core/revisions.js";
import { MODULE_ID } from "../core/identity.js";
import { normalizeTender, PF2E_COIN_UNITS, tenderKey } from "./tender-core.js";

const LEGACY_SETTING = "actorCurrency";
const CURRENCY_SETTING = "paymentCurrencies";
const MAX_CURRENCIES = 24;

export function registerCurrencySetting(onChange) {
  for (const setting of [LEGACY_SETTING, CURRENCY_SETTING]) {
    game.settings.register(MODULE_ID, setting, {
      scope: "world",
      config: false,
      type: Object,
      default: {},
      onChange,
    });
  }
}

function dnd5eDefaults() {
  const currencies = CONFIG.DND5E?.currencies ?? {};
  const keys = Object.keys(currencies).sort(
    (first, second) => Number(second === "gp") - Number(first === "gp"),
  );
  return keys.map((key) => ({
    kind: "actor",
    path: `system.currency.${key}`,
    label: game.i18n.localize(currencies[key].abbreviation),
  }));
}

function pf2eDefaults() {
  return PF2E_COIN_UNITS.map((unit) => ({
    kind: "item",
    match: { type: "pf2eCoin", value: unit },
    path: "system.quantity",
    label: game.i18n.localize(CONFIG.PF2E.currencies[unit]),
  }));
}

const witcherUnits = ["crown", "oren", "floren", "lintar", "ducat", "bizant", "falsecoin"];

export function supportsFractionalCurrency(kind, path) {
  return (
    game.system.id === "TheWitcherTRPG" &&
    kind === "actor" &&
    witcherUnits.some((unit) => path === "system.currency." + unit)
  );
}

function witcherDefaults() {
  const currencies = CONFIG.WITCHER?.currency ?? {};
  return witcherUnits
    .filter((unit) => typeof currencies[unit] === "string")
    .map((unit) => ({
      kind: "actor",
      path: `system.currency.${unit}`,
      precision: 2,
      label: game.i18n.localize(currencies[unit]),
    }));
}

export function configuredCurrencyDefinitions() {
  const setting = game.settings.get(MODULE_ID, CURRENCY_SETTING);
  if (Array.isArray(setting.definitions))
    return setting.definitions.map(normalizeCurrency).filter(Boolean);
  const legacy = game.settings.get(MODULE_ID, LEGACY_SETTING);
  if (legacy.path || legacy.label) {
    const definition = normalizeCurrency({ ...legacy, kind: "actor" });
    return definition ? [definition] : [];
  }
  if (game.system.id === "dnd5e") return dnd5eDefaults();
  if (game.system.id === "pf2e") return pf2eDefaults();
  if (game.system.id === "TheWitcherTRPG") return witcherDefaults();
  return [];
}

export function configuredCurrencies() {
  return configuredCurrencyDefinitions().map(({ icon, ...tender }) => tender);
}

function normalizeCurrency(definition) {
  const tender = normalizeTender(definition);
  if (!tender) return null;
  if (supportsFractionalCurrency(tender.kind, tender.path))
    tender.precision = definition.precision === 0 ? 0 : 2;
  const icon = typeof definition.icon === "string" && definition.icon.trim();
  return icon ? { ...tender, icon } : tender;
}

export function currencyIds() {
  return game.settings.get(MODULE_ID, CURRENCY_SETTING).ids ?? [];
}

export function currencyVersions() {
  return game.settings.get(MODULE_ID, CURRENCY_SETTING).versions ?? {};
}

export async function saveCurrencies(definitions, identities = currencyIds()) {
  if (!game.user.isGM) return "Forbidden";
  const normalized = definitions?.map(normalizeCurrency);
  if (!normalized || normalized.length > MAX_CURRENCIES || normalized.includes(null))
    return "InvalidDefinition";
  const current = game.settings.get(MODULE_ID, CURRENCY_SETTING);
  const versions = structuredClone(current.versions ?? {});
  const ids = normalized.map((definition, index) => {
    const key = identities[index] ?? crypto.randomUUID();
    versions[key] = saveVersion(versions[key], definition, game.user.id, Date.now());
    return key;
  });
  await game.settings.set(MODULE_ID, CURRENCY_SETTING, {
    ...current,
    definitions: normalized,
    versions,
    ids,
  });
  return null;
}

export async function resetCurrencies() {
  if (!game.user.isGM) return "Forbidden";
  await game.settings.set(MODULE_ID, LEGACY_SETTING, {});
  await game.settings.set(MODULE_ID, CURRENCY_SETTING, { versions: currencyVersions() });
  return null;
}

export function currencyId({ precision, ...identity }) {
  return JSON.stringify(identity);
}

export function currencyTenders() {
  // Keep existing selector IDs and use canonical field order for comparisons between quote previews.
  return new Map(
    configuredCurrencies().map((tender) => [
      currencyId(tender),
      {
        ...normalizeTender(tender),
        precision: tender.precision ?? 0,
        unit: "currency",
      },
    ]),
  );
}

export function catalogCurrencyChoices() {
  return new Map(
    configuredCurrencies().map((tender) => [
      tenderKey(tender),
      { id: currencyId(tender), precision: tender.precision ?? 0 },
    ]),
  );
}
