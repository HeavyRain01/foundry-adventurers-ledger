import { currencyId } from "../../currencies/tenders/definitions-core.js";

/** Append selected currency revisions in definition order, including unrolled terms. */
export function linkedVersions(details, readRevisions) {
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

  const { ids, versions, currencies } = readRevisions();

  currencies.forEach((currency, index) => {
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
