import { MODULE_ID } from "../../core/identity.js";

export const composeTemplates = {
  "quote-input": `modules/${MODULE_ID}/templates/compose/quotes/quote-input.hbs`,
  "input-destinations": `modules/${MODULE_ID}/templates/catalog/services/input-destinations.hbs`,
  "input-summary": `modules/${MODULE_ID}/templates/catalog/services/input-summary.hbs`,
  "formula-preview": `modules/${MODULE_ID}/templates/compose/guided/formula-preview.hbs`,
  "guided-compose": `modules/${MODULE_ID}/templates/compose/guided/guided-compose.hbs`,
  "guided-footer": `modules/${MODULE_ID}/templates/compose/guided/guided-footer.hbs`,
  "guided-purpose": `modules/${MODULE_ID}/templates/compose/guided/guided-purpose.hbs`,
  "guided-summary": `modules/${MODULE_ID}/templates/compose/guided/guided-summary.hbs`,
  "quote-picker": `modules/${MODULE_ID}/templates/compose/quotes/quote-picker.hbs`,
  "quote-browser": `modules/${MODULE_ID}/templates/compose/quotes/quote-browser.hbs`,
  "quote-table-input": `modules/${MODULE_ID}/templates/compose/quotes/quote-table-input.hbs`,
  "compose-panel": `modules/${MODULE_ID}/templates/compose/compose-panel.hbs`,
  "transaction-host": `modules/${MODULE_ID}/templates/compose/transaction-host.hbs`,
  "transaction-review": `modules/${MODULE_ID}/templates/compose/transaction-review.hbs`,
};

export const quotePartials = {
  ledgerQuoteInput: composeTemplates["quote-input"],
  ledgerInputDestinations: composeTemplates["input-destinations"],
  ledgerQuotePicker: composeTemplates["quote-picker"],
  ledgerQuoteBrowser: composeTemplates["quote-browser"],
};
