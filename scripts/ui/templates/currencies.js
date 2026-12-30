import { MODULE_ID } from "../../core/identity.js";

export const currencyTemplates = {
  "converted-amount": `modules/${MODULE_ID}/templates/currencies/converted-amount.hbs`,
  "currency-coins": `modules/${MODULE_ID}/templates/currencies/currency-coins.hbs`,
  "preview-amounts": `modules/${MODULE_ID}/templates/compose/quotes/preview-amounts.hbs`,
  "conversion-result": `modules/${MODULE_ID}/templates/currencies/conversion-result.hbs`,
  "conversion-shares": `modules/${MODULE_ID}/templates/currencies/conversion-shares.hbs`,
  "currency-picker": `modules/${MODULE_ID}/templates/currencies/currency-picker.hbs`,
  "currency-options": `modules/${MODULE_ID}/templates/currencies/currency-options.hbs`,
  "currency-choices": `modules/${MODULE_ID}/templates/currencies/currency-choices.hbs`,
  "quote-conversion-menu": `modules/${MODULE_ID}/templates/compose/quotes/quote-conversion-menu.hbs`,
  "payment-tip": `modules/${MODULE_ID}/templates/currencies/payment-tip.hbs`,
  "wallet-payment": `modules/${MODULE_ID}/templates/currencies/wallet-payment.hbs`,
};

export const currencyPartials = {
  ledgerPreviewAmounts: currencyTemplates["preview-amounts"],
  ledgerCurrencyOptions: currencyTemplates["currency-options"],
  ledgerCurrencyPicker: currencyTemplates["currency-picker"],
  ledgerConvertedAmount: currencyTemplates["converted-amount"],
  ledgerCurrencyCoins: currencyTemplates["currency-coins"],
  ledgerPaymentTip: currencyTemplates["payment-tip"],
  ledgerWalletPayment: currencyTemplates["wallet-payment"],
};
