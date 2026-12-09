export const ALL_TENDERS = "all";
export const OTHER_TENDERS = "other";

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
      compare(first.row.line.label, second.row.line.label) ||
      (first.key < second.key ? -1 : first.key > second.key ? 1 : 0),
  );
}

export function tenderRanking(rows, selectedKey, locale) {
  const all = rankGroups(rows, locale);
  const top = all.slice(0, 10);
  const tail = all.slice(10);
  const other = tail.length && {
    key: OTHER_TENDERS,
    amount: tail.reduce((sum, group) => sum + group.amount, 0n),
  };
  if (selectedKey === ALL_TENDERS) {
    const amount = all.reduce((sum, group) => sum + group.amount, 0n);
    return { all, top, other, selected: { key: ALL_TENDERS, amount }, rows };
  }
  const selected =
    (selectedKey === OTHER_TENDERS ? other : all.find((group) => group.key === selectedKey)) ||
    top[0];
  const keys = new Set(selected === other ? tail.map((group) => group.key) : [selected?.key]);
  return { all, top, other, selected, rows: rows.filter((row) => keys.has(row.tender)) };
}
