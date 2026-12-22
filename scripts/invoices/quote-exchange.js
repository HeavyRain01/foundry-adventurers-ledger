import { splitExchange } from "./coin-pieces-core.js";
import { currencyVisible } from "./currency-setting.js";
import { reportingSettings } from "./reporting-currencies.js";
import { exchangeTable, convertibleCurrency } from "./exchange-core.js";
import { resolveRewards } from "./foundry-rewards.js";
import { tenderKey } from "./tender-core.js";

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
  const enabled =
    details.conversions === "on" || (details.conversions !== "off" && settings.conversions);
  if (!enabled) return;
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
