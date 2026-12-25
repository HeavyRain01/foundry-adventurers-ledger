import { MODULE_ID } from "../../core/identity.js";

export const composeTemplates = {
  "quote-input": `modules/${MODULE_ID}/templates/quote-input.hbs`,
  "input-destinations": `modules/${MODULE_ID}/templates/input-destinations.hbs`,
  "input-summary": `modules/${MODULE_ID}/templates/input-summary.hbs`,
  "formula-preview": `modules/${MODULE_ID}/templates/formula-preview.hbs`,
  "guided-compose": `modules/${MODULE_ID}/templates/guided-compose.hbs`,
  "guided-footer": `modules/${MODULE_ID}/templates/guided-footer.hbs`,
  "guided-purpose": `modules/${MODULE_ID}/templates/guided-purpose.hbs`,
  "guided-summary": `modules/${MODULE_ID}/templates/guided-summary.hbs`,
  "quote-picker": `modules/${MODULE_ID}/templates/quote-picker.hbs`,
  "quote-browser": `modules/${MODULE_ID}/templates/quote-browser.hbs`,
  "quote-table-input": `modules/${MODULE_ID}/templates/quote-table-input.hbs`,
  "compose-panel": `modules/${MODULE_ID}/templates/compose-panel.hbs`,
  "transaction-host": `modules/${MODULE_ID}/templates/transaction-host.hbs`,
  "transaction-review": `modules/${MODULE_ID}/templates/transaction-review.hbs`,
};

export const quotePartials = {
  ledgerQuoteInput: composeTemplates["quote-input"],
  ledgerInputDestinations: composeTemplates["input-destinations"],
  ledgerQuotePicker: composeTemplates["quote-picker"],
  ledgerQuoteBrowser: composeTemplates["quote-browser"],
};
