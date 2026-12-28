import { asCoins } from "../../domains/currencies/conversion/exchange-terms-core.js";
import { tokens } from "./wallet-payment.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

export function displayColumns(line, exchange) {
  if (!line.quoted || !exchange) return [line];

  const coins = (amount) => tokens(asCoins(exchange, line, amount));
  const values = line.values.map((cell) => ({ ...cell, coins: coins(cell.value) }));

  return [
    {
      ...line,
      entity: null,
      icon: null,
      values,
      label: translate("CatalogCurrencyLabel"),
      coins: coins(line.assigned),
      expectedCoins: line.unbalanced && coins(line.amount),
    },
  ];
}
