import { INVOICE_STATUS } from "../invoices/invoice-options-core.js";
import { supportedShare } from "../../currencies/conversion/coin-pieces-core.js";
import { amountUnits, combineAmounts } from "../../../core/amount.js";
import { REWARD_ON_FULFILLMENT } from "../invoices/invoice-core.js";
import { installmentLines } from "../../currencies/conversion/exchange-terms-core.js";
import { priceLines } from "../invoices/invoice-core.js";

export function supportsContributions(snapshot) {
  return (
    snapshot.version >= 6 &&
    snapshot.rewardRelease === REWARD_ON_FULFILLMENT &&
    priceLines(snapshot).length > 0
  );
}

export function contributionTerms(snapshot, selection) {
  const original = priceLines(snapshot);

  return selection?.version === 1 ? installmentLines(snapshot.exchange, original) : original;
}

export function progressBasis(invoice, selection) {
  return (
    selection?.version === 1 || invoice.contributions?.some((entry) => entry.amounts?.version === 1)
  );
}

function normalizedAmounts(snapshot, amounts, converted) {
  if (amounts?.version === 1) return amounts.units;
  if (!converted) return amounts;

  const paid = priceLines(snapshot).map((line, index) => ({ ...line, amount: amounts[index] }));

  return installmentLines(snapshot.exchange, paid).map((line) => line.amount);
}

export function chargeProgress(invoice, selection) {
  const converted = progressBasis(invoice, selection);
  const contributions = (invoice.contributions ?? []).map(({ amounts }) =>
    normalizedAmounts(invoice.snapshot, amounts, converted),
  );
  const lines = contributionTerms(invoice.snapshot, converted ? { version: 1 } : undefined);
  const tracksContributions = supportsContributions(invoice.snapshot);

  return lines.map((line, index) => {
    const paid = tracksContributions
      ? contributions.reduce(
          (sum, contribution) => combineAmounts(sum, contribution[index], line.precision),
          0,
        )
      : invoice.status === INVOICE_STATUS.PAID
        ? line.amount
        : 0;

    return {
      line,
      index,
      paid,
      remaining: combineAmounts(line.amount, paid, line.precision, true),
    };
  });
}

export function planContribution(invoice, selection) {
  const converted = progressBasis(invoice, selection);

  if (
    converted &&
    (!invoice.snapshot.exchange || (selection !== undefined && selection?.version !== 1))
  )
    return null;

  const progress = chargeProgress(invoice, selection);
  const acceptsSelection = supportsContributions(invoice.snapshot);
  const amounts =
    selection === undefined
      ? progress.map(({ remaining }) => remaining)
      : converted
        ? selection.units
        : selection;

  if (selection !== undefined && (!acceptsSelection || !validSelection(progress, amounts)))
    return null;

  return {
    lines: progress.flatMap(({ line, index }) =>
      amounts[index] > 0 ? [{ ...line, amount: amounts[index] }] : [],
    ),
    amounts: acceptsSelection ? (converted ? { version: 1, units: amounts } : amounts) : undefined,
    final: progress.every(({ index, remaining }) => remaining === amounts[index]),
  };
}

function validSelection(progress, amounts) {
  return (
    Array.isArray(amounts) &&
    amounts.length === progress.length &&
    progress.every(
      ({ index, remaining, line }) =>
        typeof amounts[index] === "number" &&
        amountUnits(amounts[index], line.precision) !== null &&
        amounts[index] >= 0 &&
        supportedShare(line, amounts[index], remaining) &&
        amounts[index] <= remaining,
    ) &&
    amounts.some((amount) => amount > 0)
  );
}
