import { isCoin } from "../../currencies/tenders/tender-core.js";

export const ALL_TENDERS = "all";

export const TOP_TENDER_LIMIT = 10;

function rankGroups(rows, locale) {
  const groups = new Map();
  const compare = new Intl.Collator(locale).compare;

  for (const row of rows) {
    const group = groups.get(row.tender) ?? {
      key: row.tender,
      row,
      amount: 0n,
      transactions: new Set(),
    };

    group.amount += row.quantity;
    group.transactions.add(row.transaction);
    groups.set(row.tender, group);
  }

  return [...groups.values()].sort(
    (first, second) =>
      second.transactions.size - first.transactions.size ||
      Number(isCoin(second.row.line)) - Number(isCoin(first.row.line)) ||
      compare(first.row.line.label, second.row.line.label) ||
      (first.key < second.key ? -1 : first.key > second.key ? 1 : 0),
  );
}

export function tenderRanking(rows, selectedKey, locale, targetKey) {
  const all = rankGroups(rows, locale);
  const top = all.slice(0, TOP_TENDER_LIMIT);
  const chart =
    all.find((group) => group.key === selectedKey) ??
    all.find((group) => group.key === targetKey) ??
    top[0];
  const chartRows = rows.filter((row) => row.tender === chart?.key);
  const unfiltered = selectedKey === ALL_TENDERS;

  return {
    all,
    top,
    chart,
    chartRows,
    selected: unfiltered ? { key: ALL_TENDERS } : chart,
    rows: unfiltered ? rows : chartRows,
  };
}
