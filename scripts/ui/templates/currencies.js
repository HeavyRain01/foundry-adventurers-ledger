import { MODULE_ID } from "../../core/identity.js";

export const currencyTemplates = {
  "converted-amount": `modules/${MODULE_ID}/templates/converted-amount.hbs`,
  "currency-coins": `modules/${MODULE_ID}/templates/currency-coins.hbs`,
  "preview-amounts": `modules/${MODULE_ID}/templates/preview-amounts.hbs`,
  "conversion-result": `modules/${MODULE_ID}/templates/conversion-result.hbs`,
  "conversion-shares": `modules/${MODULE_ID}/templates/conversion-shares.hbs`,
  "currency-picker": `modules/${MODULE_ID}/templates/currency-picker.hbs`,
  "currency-options": `modules/${MODULE_ID}/templates/currency-options.hbs`,
  "currency-choices": `modules/${MODULE_ID}/templates/currency-choices.hbs`,
  "quote-conversion-menu": `modules/${MODULE_ID}/templates/quote-conversion-menu.hbs`,
  "wallet-payment": `modules/${MODULE_ID}/templates/wallet-payment.hbs`,
};

export const currencyPartials = {
  ledgerPreviewAmounts: currencyTemplates["preview-amounts"],
  ledgerCurrencyOptions: currencyTemplates["currency-options"],
  ledgerCurrencyPicker: currencyTemplates["currency-picker"],
  ledgerConvertedAmount: currencyTemplates["converted-amount"],
  ledgerCurrencyCoins: currencyTemplates["currency-coins"],
  ledgerWalletPayment: currencyTemplates["wallet-payment"],
};
