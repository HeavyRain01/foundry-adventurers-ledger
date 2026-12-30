import { sharedProgress, SHARED_QUOTE_VERSION } from "../terms/shared-quote-core.js";
import { isWalletCurrency } from "../../../currencies/tenders/tender-core.js";
import { tipBreakdown } from "../../settlement/payment-tip-core.js";

// Only the net manual price offers are eligible. Never inspect gross tender or change.
export function partyTip(record, progress = sharedProgress(record)) {
  const { snapshot } = record;

  if (
    record.version !== SHARED_QUOTE_VERSION ||
    record.autoBalance ||
    snapshot.approval !== "everyone"
  )
    return null;

  const price = snapshot.lines.filter(isWalletCurrency);
  const amounts = snapshot.lines.flatMap((line, index) =>
    isWalletCurrency(line) ? [progress[index].excess] : [],
  );

  if (!amounts.some(Boolean)) return null;

  return tipBreakdown(price, amounts);
}

export function splitProgress(record) {
  const progress = sharedProgress(record);

  if (!partyTip(record, progress)) return progress;

  return progress.map((row, index) => {
    const line = record.snapshot.lines[index];

    return line && isWalletCurrency(line) && row.excess
      ? { ...row, tip: row.excess, excess: 0 }
      : row;
  });
}

export function consentedTip(record) {
  const tip = partyTip(record);

  if (!tip) return true;
  if (
    record.proxies?.length ||
    record.shares.some((row) => !record.votes.includes(row.recipientId))
  )
    return false;
  record.tip = { version: 1, amounts: tip.tips.map((line) => line.amount) };

  return true;
}
