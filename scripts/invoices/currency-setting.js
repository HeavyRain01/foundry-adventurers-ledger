import { MODULE_ID } from "../core/identity.js";
import { normalizeTender, PF2E_COIN_UNITS } from "./tender-core.js";

const LEGACY_SETTING = "actorCurrency";
const CURRENCY_SETTING = "paymentCurrencies";
const MAX_CURRENCIES = 24;

export function registerCurrencySetting() {
  for (const setting of [LEGACY_SETTING, CURRENCY_SETTING]) {
    game.settings.register(MODULE_ID, setting, {
      scope: "world",
      config: false,
      type: Object,
      default: {},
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

function witcherDefaults() {
  const currencies = CONFIG.WITCHER?.currency ?? {};
  const units = ["crown", "oren", "floren", "lintar", "ducat", "bizant", "falsecoin"];
  return units
    .filter((unit) => typeof currencies[unit] === "string")
    .map((unit) => ({
      kind: "actor",
      path: `system.currency.${unit}`,
      label: game.i18n.localize(currencies[unit]),
    }));
}

export function configuredCurrencies() {
  const setting = game.settings.get(MODULE_ID, CURRENCY_SETTING);
  if (Array.isArray(setting.definitions))
    return setting.definitions.map(normalizeTender).filter(Boolean);
  const legacy = game.settings.get(MODULE_ID, LEGACY_SETTING);
  if (legacy.path || legacy.label) {
    const definition = normalizeTender({ ...legacy, kind: "actor" });
    return definition ? [definition] : [];
  }
  if (game.system.id === "dnd5e") return dnd5eDefaults();
  if (game.system.id === "pf2e") return pf2eDefaults();
  if (game.system.id === "TheWitcherTRPG") return witcherDefaults();
  return [];
}

export async function saveCurrencies(definitions) {
  if (!game.user.isGM) return "Forbidden";
  const normalized = definitions?.map(normalizeTender);
  if (!normalized || normalized.length > MAX_CURRENCIES || normalized.includes(null))
    return "InvalidDefinition";
  await game.settings.set(MODULE_ID, CURRENCY_SETTING, { definitions: normalized });
  return null;
}

export async function resetCurrencies() {
  if (!game.user.isGM) return "Forbidden";
  await game.settings.set(MODULE_ID, LEGACY_SETTING, {});
  await game.settings.set(MODULE_ID, CURRENCY_SETTING, {});
  return null;
}

export function currencyTenders() {
  return new Map(
    configuredCurrencies().map((tender) => [
      JSON.stringify(tender),
      { ...tender, unit: "currency" },
    ]),
  );
}
