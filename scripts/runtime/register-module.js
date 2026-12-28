import { registerStarter } from "../starter/foundry-starter.js";
import { registerDefaultCategory } from "../catalog/default-category.js";
import { resolveServiceTerms } from "../catalog/service-terms-core.js";
import { MODULE_ID } from "../core/identity.js";
import { registerCurrencySetting } from "../invoices/currency-setting.js";
import { registerGameTime } from "../invoices/foundry-game-time.js";
import { refreshCurrencyPickers } from "../ui/currency-picker.js";
import { refreshCurrencyReports } from "../ui/statistics/statistics.js";
import { createInvoiceRuntime } from "./invoice-runtime.js";

export function registerModule() {
  Hooks.once("init", () => {
    registerCurrencySetting(() => {
      refreshCurrencyReports();
      refreshCurrencyPickers();
    });
    registerDefaultCategory();
    registerStarter();
    const time = registerGameTime();
    const invoices = createInvoiceRuntime(time.capture);
    game.modules.get(MODULE_ID).api = Object.freeze({
      resolveServiceTerms,
      openComposer: invoices.compose,
      openCatalog: invoices.catalog,
      openHistory: invoices.history,
      openStatistics: invoices.statistics,
      openManager: invoices.manager,
      listInvoices: invoices.list,
      listSeries: invoices.listSeries,
      issueOccurrence: invoices.issueOccurrence,
      registerGameTimeProvider: time.register,
      listGameTimeProviders: time.list,
      getGameTime: time.capture,
    });
    invoices.register();
  });
}
