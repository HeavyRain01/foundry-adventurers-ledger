import { amountUnits, combineAmounts } from "../../../core/amount.js";
import { amountScale } from "../../../core/denominations.js";
import { installmentLines, asCoins } from "../../currencies/conversion/exchange-terms-core.js";
import { supportedAmount } from "../../currencies/conversion/coin-pieces-core.js";
import { isWalletCurrency } from "../../currencies/tenders/tender-core.js";
import { priceLines } from "../invoices/invoice-core.js";
import { INVOICE_STATUS } from "../invoices/invoice-options-core.js";
import { planContribution } from "./contribution-core.js";

export const TIP_PERCENTAGES = Object.freeze([0, 5, 10, 15, 20]);

export function tipTerms(snapshot) {
  return installmentLines(snapshot.exchange, priceLines(snapshot)).filter(isWalletCurrency);
}

// Each reachable residue can be increased by any number of the cheapest coin.
export function roundedTip(line, percent) {
  const units = BigInt(amountUnits(line.amount, line.precision));
  const target = Number((units * BigInt(percent)) / 100n);
  const costs = line.pieceMinimums;

  if (!costs) return target / amountScale(line.precision);

  return costs.reduce(
    (best, low) => (low > target ? best : Math.max(best, target - ((target - low) % costs.length))),
    0,
  );
}

export function tipBreakdown(lines, amounts) {
  if (!Array.isArray(amounts) || amounts.length !== lines.length) return null;

  const totals = [];
  const tips = [];

  for (const [index, line] of lines.entries()) {
    const tip = amounts[index];
    const total = combineAmounts(line.amount, tip, line.precision);

    if (typeof tip !== "number" || total === null || !supportedAmount(line, tip)) return null;
    totals.push({ ...line, amount: total });
    tips.push({ ...line, amount: tip });
  }

  return { price: lines, tips, totals };
}

// Only accept amounts. Rebuild currency definitions and eligibility from the issued invoice.
export function paymentSelection(invoice, selection, tip) {
  const contribution = planContribution(invoice, selection);

  if (tip === undefined) return contribution;
  if (
    !contribution?.final ||
    selection !== undefined ||
    invoice.contributions?.length ||
    tip?.version !== 1
  )
    return null;

  const breakdown = tipBreakdown(tipTerms(invoice.snapshot), tip.amounts);

  if (!breakdown || !tip.amounts.some(Boolean)) return null;

  const items = contribution.lines.filter((line) => !isWalletCurrency(line));

  return {
    ...contribution,
    price: contribution.lines.filter(isWalletCurrency),
    lines: [...breakdown.totals, ...items],
    tip: { version: 1, amounts: [...tip.amounts] },
  };
}

export function tippedPayment(invoice) {
  const { snapshot, payment, status } = invoice;

  if (status !== INVOICE_STATUS.PAID || payment?.tip?.version !== 1) return;

  const plan = paymentSelection({ snapshot }, undefined, payment.tip);

  return plan?.lines.flatMap((line) => asCoins(snapshot.exchange, line));
}

export function confirmedTips(invoice) {
  const { snapshot, payment, status } = invoice;

  if (status !== INVOICE_STATUS.PAID || payment?.tip?.version !== 1) return [];

  const breakdown = tipBreakdown(tipTerms(snapshot), payment.tip.amounts);

  return breakdown?.tips.flatMap((line) => asCoins(snapshot.exchange, line)) ?? [];
}
