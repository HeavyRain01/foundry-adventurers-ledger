import { registerStarter } from "../infrastructure/foundry/catalog/foundry-starter.js";
import { registerDefaultCategory } from "../infrastructure/foundry/catalog/default-category.js";
import { resolveServiceTerms } from "../domains/catalog/services/service-terms-core.js";
import { MODULE_ID } from "../core/identity.js";
import { registerCurrencies } from "./currencies-runtime.js";
import { registerGameTime } from "./calendar-runtime.js";
import { createInvoiceRuntime } from "./invoice-runtime.js";

export function registerModule() {
  Hooks.once("init", () => {
    registerCurrencies();
    registerDefaultCategory();
    registerStarter();

    const time = registerGameTime();
    const invoices = createInvoiceRuntime(time);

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
