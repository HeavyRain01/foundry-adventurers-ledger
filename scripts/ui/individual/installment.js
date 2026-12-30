import {
  chargeProgress,
  progressBasis,
} from "../../domains/transactions/settlement/contribution-core.js";
import { coinInputs, readCoins, coinText } from "../currencies/converted-amount.js";
import { asCoins } from "../../domains/currencies/conversion/exchange-terms-core.js";
import { combineAmounts } from "../../core/amount.js";
import { coinStep } from "../../core/denominations.js";
import { lineIcon } from "../currencies/line-icon.js";
import { quantityText } from "../compose/quotes/quote-display.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

export function installmentTerms(invoice) {
  const { exchange } = invoice.snapshot;

  return chargeProgress(invoice, exchange ? { version: 1 } : undefined);
}

export function installmentRows(invoice) {
  const { exchange } = invoice.snapshot;

  return installmentTerms(invoice)
    .filter((row) => row.remaining)
    .map((row) => ({
      ...row,
      icon: lineIcon(row.line, game.actors.get(invoice.snapshot.actorId)),
      step: coinStep(row.line.precision),
      parts: coinInputs(exchange, row.line, 0, invoice.snapshot.actorName),
      limit: coinText(exchange, row.line, row.remaining),
      maximum: row.remaining,
    }));
}

export function selection(root, invoice) {
  const { exchange } = invoice.snapshot;
  const rows = installmentTerms(invoice);
  const amounts = rows.map(({ index, line, remaining }) => {
    if (!remaining) return 0;

    const mixed = root.querySelector('[data-converted-amount="' + index + '"]');

    if (mixed) {
      const amount = readCoins(mixed, exchange, line);

      for (const field of mixed.querySelectorAll("input"))
        field.setAttribute("aria-invalid", String(amount === null || amount > remaining));

      return amount;
    }

    const input = root.querySelector('[name="contribution-' + index + '"]');

    return input?.valueAsNumber ?? 0;
  });

  return exchange && (rows.some((row) => row.line.quoted) || progressBasis(invoice))
    ? { version: 1, units: amounts }
    : amounts;
}

export function paymentSummary(root, invoice, planned) {
  const { exchange } = invoice.snapshot;
  const units = planned.amounts.units ?? planned.amounts;
  const remaining = installmentTerms(invoice).flatMap(({ line, index, remaining }) =>
    asCoins(exchange, line, combineAmounts(remaining, units[index], line.precision, true)),
  );
  const payment = planned.lines.flatMap((line) => asCoins(exchange, line));

  root.querySelector("[data-payment-feedback]").textContent = translate("PaymentSummary", {
    payment: quantityText(payment),
    remaining: quantityText(remaining) || translate("None"),
  });
}

export function syncMaximum(root, row) {
  const field = root.querySelector(`[name="contribution-${row.index}"]`);

  if (!field) return;

  const previousMax = Number(field.max);

  field.max = String(row.maximum);
  if (previousMax !== row.maximum && !field.validity.valid && root.contains(document.activeElement))
    field.focus();
  field.setAttribute("aria-invalid", String(!field.validity.valid));
  root.querySelector(`[data-line-limit="${row.index}"]`).textContent = translate(
    field.validity.valid
      ? "InvoiceMaximum"
      : row.line.precision
        ? "FractionalContributionError"
        : "InvoiceInvalidLine",
    {
      amount: row.maximum,
    },
  );
}
