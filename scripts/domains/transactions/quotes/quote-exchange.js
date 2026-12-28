import { conversionsEnabled } from "../../currencies/conversion/conversion-options-core.js";
import { splitExchange } from "../../currencies/conversion/coin-pieces-core.js";
import { exchangeTable, convertibleCurrency } from "../../currencies/conversion/exchange-core.js";
import { tenderKey } from "../../currencies/tenders/tender-core.js";

function accepted(choice, details, terms, visible) {
  if (!convertibleCurrency(choice)) return false;

  return (
    visible(choice.definition) ||
    details.extraCurrencies?.includes(choice.key) ||
    terms.some((line) =>
      line.kind === "currency" ? choice.uuid === line.sourceId : tenderKey(line) === choice.key,
    )
  );
}

/** Freeze accepted rates and grant sources. Disabled or unavailable exchange has no snapshot. */
export async function quoteExchange(
  details,
  terms,
  tenders,
  { settings, visible, resolveRewards },
) {
  if (!conversionsEnabled(details.conversions, settings)) return;

  const coins = [];
  const grants = [];
  const choices = settings.choices.filter((choice) => accepted(choice, details, terms, visible));

  for (const entry of choices) {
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
