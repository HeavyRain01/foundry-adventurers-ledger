import {
  configuredCurrencies,
  currencyIds,
  currencyVersions,
} from "../infrastructure/foundry/currency-setting.js";
import { currencyId } from "../domains/currencies/tenders/definitions-core.js";

export function linkedVersions(details) {
  const links = [...(details.catalog?.versions ?? [])];
  if (details.category) links.push({ ...details.category, kind: "category" });
  const selected = new Set(
    [
      ...details.selections,
      ...(details.rewardSelections ?? []),
      ...(details.catalog?.rollPlan?.charges ?? []),
      ...(details.catalog?.rollPlan?.rewards ?? []),
    ]
      .map((line) => line.tenderId)
      .filter(Boolean),
  );
  if (!selected.size) return links;
  const ids = currencyIds();
  const versions = currencyVersions();
  configuredCurrencies().forEach((currency, index) => {
    const currencyKey = ids[index];
    if (selected.has(currencyId(currency)))
      links.push({
        kind: "currency",
        id: currencyKey ?? null,
        name: currency.label,
        number: versions[currencyKey]?.at(-1)?.number ?? null,
      });
  });
  return links;
}
