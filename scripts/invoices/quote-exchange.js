import { conversionsEnabled } from "../domains/currencies/conversion/conversion-options-core.js";
import { splitExchange } from "../domains/currencies/conversion/coin-pieces-core.js";
import { currencyVisible } from "../infrastructure/foundry/currency-setting.js";
import { reportingSettings } from "../infrastructure/foundry/reporting-currencies.js";
import {
  exchangeTable,
  convertibleCurrency,
} from "../domains/currencies/conversion/exchange-core.js";
import { resolveRewards } from "../infrastructure/foundry/foundry-rewards.js";
import { tenderKey } from "../domains/currencies/tenders/tender-core.js";

function accepted(choice, details, terms) {
  if (!convertibleCurrency(choice)) return false;

  const def = choice.definition;

  return (
    currencyVisible(def) ||
    details.extraCurrencies?.includes(choice.key) ||
    terms.some((line) =>
      line.kind === "currency" ? choice.uuid === line.sourceId : tenderKey(line) === choice.key,
    )
  );
}

export async function quoteExchange(details, terms, tenders) {
  const settings = reportingSettings();

  if (!conversionsEnabled(details.conversions, settings)) return;

  const coins = [];
  const grants = [];

  for (const entry of settings.choices.filter((currency) => accepted(currency, details, terms))) {
    const [tenderId, tender] =
      [...tenders].find(([, currency]) => tenderKey(currency) === entry.key) ?? [];

    if (!tender) continue;
    if (tender.kind === "item") {
      const resolved = await resolveRewards([{ tenderId, amount: 1 }], tenders);

      if (!resolved) continue;
      grants.push(resolved[0]);
    }
    coins.push({ ...tender, rate: entry.rate, ...(entry.uuid && { sourceId: entry.uuid }) });
  }
  if (!coins.length) return;

  return {
    ...splitExchange(exchangeTable(coins, details.allowChange ?? settings.allowChange)),
    ...(grants.length && { grants }),
  };
}
