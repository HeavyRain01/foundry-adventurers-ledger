import { CURRENCY_DISPLAY } from "../domains/reporting/report-options-core.js";
import { MODULE_ID } from "../core/identity.js";
import { configuredCurrencyDefinitions } from "./currency-setting.js";
import { TENDER_MATCH, tenderKey } from "./tender-core.js";
import { rateParts, rateText, relativeRate } from "./reporting-rates-core.js";
import { currencySystem } from "./currency-system.js";

const setting = "paymentCurrencies";

export const displayFlag = "statisticsCurrencyDisplay";

export function reportingLabel(definition, system = currencySystem()) {
  const coin = system.currency(definition);

  return coin.name && definition.label === coin.definition.label ? coin.name : definition.label;
}

function choice(definition, system, saved) {
  const key = tenderKey(definition);
  const defaults = system.currency(definition);
  const label = reportingLabel(definition, system);
  const source = definition.match?.type === TENDER_MATCH.SOURCE && definition.match.value;

  return {
    key,
    label,
    definition: { ...definition, label },
    uuid: defaults.uuid || source,
    rate: saved ? (saved.rates?.[key] ?? "") : (defaults.rate ?? ""),
    excluded: saved?.excluded?.[key] ?? defaults.excluded ?? false,
  };
}

function editorChoices(system, saved) {
  const entries = configuredCurrencyDefinitions().map((definition) =>
    choice(definition, system, saved),
  );

  return [...new Map(entries.map((entry) => [entry.key, entry])).values()];
}

// The rate base is just a unit of account. Exclusion removes a coin from
// all conversion consumers without erasing rates in the GM's editor.
export function reportingSettings({ editing = false } = {}) {
  const system = currencySystem();
  const saved = game.settings.get(MODULE_ID, setting).reporting;
  const entries = editorChoices(system, saved);
  const defaultBase = entries.find((entry) => system.currency(entry.definition).reference);
  const reference =
    entries.find((entry) => entry.key === saved?.reference) ??
    (defaultBase?.rate && defaultBase) ??
    entries.find((entry) => entry.rate) ??
    entries[0];
  const base = rateParts(reference?.rate);

  for (const entry of entries) {
    const rate = rateParts(entry.rate);

    entry.rate = entry === reference ? "1" : rate && base ? rateText(relativeRate(rate, base)) : "";
  }

  const active = entries.filter((entry) => !entry.excluded);
  const preferred = saved
    ? saved.display
    : active.find((entry) => system.currency(entry.definition).display)?.key;
  const display =
    active.find((entry) => entry.key === preferred && rateParts(entry.rate))?.key ??
    CURRENCY_DISPLAY.SEPARATE;

  return {
    choices: editing ? entries : active,
    reference: reference?.key,
    display,
    conversions: saved?.conversions ?? system.conversions,
    allowChange: saved?.allowChange ?? system.allowChange,
  };
}

export async function saveReportingSettings(config, baseline) {
  if (!game.user.isGM) return "Forbidden";
  if (JSON.stringify(reportingSettings({ editing: true })) !== baseline)
    return "CurrencySettingsChanged";

  const { choices, reference, display } = config;

  if (
    !choices.some((currency) => currency.key === reference && currency.rate === "1") ||
    choices.some((currency) => currency.rate && !rateParts(currency.rate))
  )
    return "ReportingInvalid";

  const displayed = choices.find((currency) => currency.key === display);

  if (display !== CURRENCY_DISPLAY.SEPARATE && (displayed?.excluded || !rateParts(displayed?.rate)))
    return "ReportingInvalid";

  const rates = Object.fromEntries(choices.map((currency) => [currency.key, currency.rate]));
  const existing = game.settings.get(MODULE_ID, setting);

  await game.settings.set(MODULE_ID, setting, {
    ...existing,
    reporting: {
      reference,
      display,
      rates,
      excluded: Object.fromEntries(choices.map((entry) => [entry.key, entry.excluded])),
      conversions: config.conversions,
      allowChange: config.allowChange,
    },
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
  if (
    !config.choices.some(
      (currency) => currency.key === config.display && !currency.excluded && currency.rate,
    )
  )
    config.display = CURRENCY_DISPLAY.SEPARATE;
}
