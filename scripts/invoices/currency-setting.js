import { currencySystem } from "./currency-system.js";
import { currencyPathParts } from "./invoice-core.js";
import { denominations } from "../core/denominations.js";
import { saveVersion } from "../core/revisions.js";
import { MODULE_ID } from "../core/identity.js";
import { normalizeTender, tenderKey } from "./tender-core.js";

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

export function supportsFractionalCurrency(kind, path, system = currencySystem()) {
  return (
    kind === "actor" &&
    !!currencyPathParts(path) &&
    system.currency({ kind, path }).fractional !== false
  );
}

export function currencyVisible(tender) {
  return tender.visible ?? currencySystem().currency(tender).visible ?? true;
}

export function configuredCurrencyDefinitions() {
  const system = currencySystem();
  const setting = game.settings.get(MODULE_ID, CURRENCY_SETTING);
  if (Array.isArray(setting.definitions))
    return setting.definitions.map((entry) => normalizeCurrency(entry, system)).filter(Boolean);
  const legacy = game.settings.get(MODULE_ID, LEGACY_SETTING);
  if (legacy.path || legacy.label) {
    const definition = normalizeCurrency({ ...legacy, kind: "actor" }, system);
    return definition ? [definition] : [];
  }
  return system.definitions;
}

export function configuredCurrencies() {
  return configuredCurrencyDefinitions().map(
    ({ icon, visible, denominations, ...tender }) => tender,
  );
}

function normalizeCurrency(definition, system) {
  const tender = normalizeTender(definition);
  if (!tender) return null;
  if (typeof definition.visible === "boolean") tender.visible = definition.visible;
  if (supportsFractionalCurrency(tender.kind, tender.path, system)) {
    if (definition.denominations) {
      const pieces = denominations(definition.denominations);
      if (!pieces) return null;
      tender.denominations = pieces;
      tender.precision = pieces.at(-1)?.value ?? 0;
    } else {
      const legacy = system.currency(tender).legacyPrecision;
      if (legacy) tender.precision = definition.precision === 0 ? 0 : legacy;
    }
  }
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
  const system = currencySystem();
  const normalized = definitions?.map((entry) => normalizeCurrency(entry, system));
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

export function currencyId({ precision, visible, icon, denominations, ...identity }) {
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
