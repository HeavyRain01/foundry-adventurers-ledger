import { currencySystem } from "../systems/currencies/currency-system.js";
import { currencyViewer } from "./foundry-currencies.js";
import { reportingSettings } from "./reporting-currencies.js";
import {
  currencySetting,
  configuredCurrencyDefinitions,
  clearLegacyCurrency,
  writeCurrencySetting,
} from "./currency-setting.js";

export const currencyRepository = {
  viewer: currencyViewer,
  system: currencySystem,
  read: currencySetting,
  definitions: configuredCurrencyDefinitions,
  rates: () => reportingSettings({ editing: true }),
  clearLegacy: clearLegacyCurrency,
  store: writeCurrencySetting,
  makeId: () => crypto.randomUUID(),
  now: () => Date.now(),
};
