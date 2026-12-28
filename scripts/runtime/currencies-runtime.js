import { createCurrenciesController } from "../controllers/currencies-controller.js";
import { createCurrencyService } from "../domains/currencies/currency-service.js";
import { currencyRepository } from "../infrastructure/foundry/currency-repository.js";
import { registerCurrencySetting } from "../infrastructure/foundry/currency-setting.js";
import { currencyPanes } from "../ui/currencies/currency-panes.js";
import { refreshCurrencyPickers } from "../ui/currencies/currency-picker.js";
import { refreshCurrencyReports } from "../ui/statistics/statistics.js";

export function registerCurrencies() {
  registerCurrencySetting(() => {
    refreshCurrencyReports();
    refreshCurrencyPickers();
  });
}

export function createCurrencyPanes() {
  return currencyPanes(() => createCurrenciesController(createCurrencyService(currencyRepository)));
}
