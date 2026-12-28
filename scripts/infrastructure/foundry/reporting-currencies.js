import {
  conversionSettings,
  currencyLabel,
} from "../../domains/currencies/conversion/conversion-settings-core.js";
import { configuredCurrencyDefinitions, currencySetting } from "./currency-setting.js";
import { currencySystem } from "../systems/currencies/currency-system.js";

export const DISPLAY_FLAG = "statisticsCurrencyDisplay";

export function reportingLabel(definition) {
  return currencyLabel(definition, currencySystem());
}

export function reportingSettings(options) {
  const system = currencySystem();
  const saved = currencySetting().reporting;

  return conversionSettings(configuredCurrencyDefinitions(system), system, saved, options);
}
