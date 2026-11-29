import { REWARD_ON_FULFILLMENT } from "./invoice-core.js";
import { priceLines } from "./tender-core.js";

export function supportsContributions(snapshot) {
  return (
    snapshot.version >= 6 &&
    snapshot.rewardRelease === REWARD_ON_FULFILLMENT &&
    priceLines(snapshot).length > 0
  );
}

export function chargeProgress(invoice) {
  const contributions = invoice.contributions ?? [];
  const tracksContributions = supportsContributions(invoice.snapshot);
  return priceLines(invoice.snapshot).map((line, index) => {
    const paid = tracksContributions
      ? contributions.reduce((sum, contribution) => sum + contribution.amounts[index], 0)
      : invoice.status === "paid"
        ? line.amount
        : 0;
    return { line, index, paid, remaining: line.amount - paid };
  });
}

export function planContribution(invoice, selection) {
  const progress = chargeProgress(invoice);
  const acceptsSelection = supportsContributions(invoice.snapshot);
  const amounts = selection === undefined ? progress.map(({ remaining }) => remaining) : selection;
  if (selection !== undefined && (!acceptsSelection || !validSelection(progress, amounts)))
    return null;
  return {
    lines: progress.flatMap(({ line, index }) =>
      amounts[index] > 0 ? [{ ...line, amount: amounts[index] }] : [],
    ),
    amounts: acceptsSelection ? amounts : undefined,
    final: progress.every(({ index, remaining }) => remaining === amounts[index]),
  };
}

function validSelection(progress, amounts) {
  return (
    Array.isArray(amounts) &&
    amounts.length === progress.length &&
    progress.every(
      ({ index, remaining }) =>
        Number.isSafeInteger(amounts[index]) && amounts[index] >= 0 && amounts[index] <= remaining,
    ) &&
    amounts.some((amount) => amount > 0)
  );
}
