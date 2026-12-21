import { MODULE_ID } from "../core/identity.js";
import { configuredCurrencyDefinitions } from "./currency-setting.js";
import { tenderKey } from "./tender-core.js";
import { rateParts, rateText, relativeRate } from "./reporting-rates-core.js";
import { PF2E_COIN_IDS } from "./pf2e-coins-core.js";

const setting = "paymentCurrencies";
export const displayFlag = "statisticsCurrencyDisplay";

function systemRate(definition) {
  const unit =
    definition.kind === "actor" && /^system\.currency\.([^.]+)$/.exec(definition.path)?.[1];
  if (game.system.id === "dnd5e" && unit) {
    const rate = rateParts(CONFIG.DND5E.currencies[unit]?.conversion);
    return rate ? rateText(relativeRate([1n, 1n], rate)) : "";
  }
  if (game.system.id === "TheWitcherTRPG" && unit) {
    const rate = CONFIG.WITCHER.currencyRates?.[unit];
    return rate === 1 / 3 ? "1/3" : String(rate ?? "");
  }
  if (game.system.id === "pf2e" && definition.match?.type === "pf2eCoin") {
    const Coins = game.pf2e?.Coins;
    if (!Coins) return "";
    const unitCopper = new Coins({ [definition.match.value]: 1 }).copperValue;
    const goldCopper = new Coins({ gp: 1 }).copperValue;
    return unitCopper + "/" + goldCopper;
  }
  return "";
}

export function reportingLabel(definition) {
  const unit = definition.path?.split(".").at(-1);
  const denomination =
    game.system.id === "dnd5e" &&
    definition.path === "system.currency." + unit &&
    CONFIG.DND5E.currencies[unit];
  return denomination && definition.label === game.i18n.localize(denomination.abbreviation)
    ? game.i18n.localize(denomination.label)
    : definition.label;
}

function choice(definition) {
  const { match } = definition;
  const label = reportingLabel(definition);
  const uuid =
    match?.type === "pf2eCoin"
      ? "Compendium.pf2e.equipment-srd.Item." + PF2E_COIN_IDS[match.value]
      : match?.type === "source" && match.value;
  return {
    key: tenderKey(definition),
    label,
    definition: { ...definition, label },
    uuid,
    rate: systemRate(definition),
  };
}

function eligible(definition) {
  const exclusions = CONFIG.WITCHER?.currencyConverter?.excluded ?? ["falsecoin"];
  return (
    game.system.id !== "TheWitcherTRPG" ||
    !exclusions.some((unit) => definition.path === "system.currency." + unit)
  );
}

function availableChoices() {
  const definitions = configuredCurrencyDefinitions().filter(eligible);
  return [
    ...new Map(
      definitions.map((definition) => [tenderKey(definition), choice(definition)]),
    ).values(),
  ];
}

export function reportingSettings() {
  const choices = availableChoices();
  const saved = game.settings.get(MODULE_ID, setting).reporting;
  const defaultGold = choices.find(
    ({ definition }) =>
      (game.system.id === "dnd5e" && definition.path === "system.currency.gp") ||
      (game.system.id === "pf2e" && definition.match?.value === "gp"),
  );
  if (saved) for (const entry of choices) entry.rate = saved.rates?.[entry.key] ?? "";
  const reference =
    choices.find((currency) => currency.key === saved?.reference) ??
    ((defaultGold?.rate && defaultGold) || undefined) ??
    choices.find((currency) => currency.definition.path === "system.currency.crown") ??
    choices.find((currency) => currency.rate) ??
    choices[0];
  const base = rateParts(reference?.rate);
  for (const entry of choices) {
    const rate = rateParts(entry.rate);
    entry.rate = entry === reference ? "1" : rate && base ? rateText(relativeRate(rate, base)) : "";
  }
  const preferred = saved ? saved.display : defaultGold?.key;
  const display =
    choices.find((currency) => currency.key === preferred && rateParts(currency.rate))?.key ??
    "separate";
  return { choices, reference: reference?.key, display };
}

export async function saveReportingSettings(config, baseline) {
  if (!game.user.isGM) return "Forbidden";
  if (JSON.stringify(reportingSettings()) !== baseline) return "CurrencySettingsChanged";
  const { choices, reference, display } = config;
  if (
    !choices.some((currency) => currency.key === reference && currency.rate === "1") ||
    choices.some((currency) => currency.rate && !rateParts(currency.rate))
  )
    return "ReportingInvalid";
  if (
    display !== "separate" &&
    !choices.some((currency) => currency.key === display && rateParts(currency.rate))
  )
    return "ReportingInvalid";
  const rates = Object.fromEntries(choices.map((currency) => [currency.key, currency.rate]));
  const existing = game.settings.get(MODULE_ID, setting);
  await game.settings.set(MODULE_ID, setting, {
    ...existing,
    reporting: { reference, display, rates },
  });
}

export function switchReference(config, key) {
  const reference = config.choices.find((currency) => currency.key === key);
  const base = rateParts(reference?.rate);
  for (const entry of config.choices) {
    const rate = rateParts(entry.rate);
    entry.rate = base && rate ? rateText(relativeRate(rate, base)) : "";
  }
  reference.rate = "1";
  config.reference = key;
  if (!config.choices.some((currency) => currency.key === config.display && currency.rate))
    config.display = "separate";
}
