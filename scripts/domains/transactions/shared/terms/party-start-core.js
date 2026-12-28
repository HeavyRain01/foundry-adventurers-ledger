import { sharedLines, validShare } from "./shared-quote-core.js";
import { isCoin } from "../../../currencies/tenders/tender-core.js";

// Copy only proposed quantities and explicit currency choices, never review decisions.
export function initialOffers(record, offers) {
  if (offers === undefined) return true;
  if (record.version !== 2 || !Array.isArray(offers) || offers.length !== record.shares.length)
    return false;

  const lines = sharedLines(record);
  const rows = [];

  for (const share of record.shares) {
    const offer = offers.find(
      (row) => row?.actorId === share.actorId && row.recipientId === share.recipientId,
    );

    if (!offer || !validShare(lines, offer.amounts)) return false;

    const fixed = offer.fixed ?? [];

    if (
      !Array.isArray(fixed) ||
      !fixed.every((index) => Number.isInteger(index) && lines[index] && isCoin(lines[index]))
    )
      return false;

    const state = offer.amounts.some(Boolean) ? "offered" : "passed";

    rows.push({ ...share, amounts: [...offer.amounts], fixed: [...new Set(fixed)], state });
  }
  record.shares = rows;

  return true;
}
