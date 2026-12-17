import { invoicePair, pairKey } from "./issuance-core.js";

export function groupCopy(entry) {
  if (!entry || !["mass", "combined"].includes(entry.type)) return;
  const { record, invoices } = entry;
  const example = invoices[0]?.snapshot;
  const snapshot = record?.quote ?? example;
  if (!snapshot) return;
  const pairs = record?.pairs?.length
    ? record.pairs
    : invoices.map((row) => invoicePair(row.snapshot));
  const recipients = [...new Map(pairs.map((pair) => [pairKey(pair), pair])).values()];
  return { snapshot, recipients, example };
}
