import { HISTORY_TYPE } from "../../reporting/history/history-options-core.js";
import { invoicePair, pairKey } from "../issuance/issuance-core.js";

export function groupCopy(entry) {
  if (!entry || ![HISTORY_TYPE.MASS, HISTORY_TYPE.COMBINED].includes(entry.type)) return;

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
