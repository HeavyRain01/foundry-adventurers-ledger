import { HISTORY_LINK } from "./history-reference-core.js";
import { receiptRows } from "../../domains/reporting/history/history-receipts-core.js";
import { walletPayment } from "../currencies/wallet-payment.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import {
  rateParts,
  rateText,
  relativeRate,
} from "../../domains/currencies/conversion/rates-core.js";

import { individualTip, sharedTipDisplay } from "../currencies/payment-tip.js";

function rules({ exchange, currencyPolicy }) {
  if (!exchange) return currencyPolicy && translate("Conversion.Off");

  const mode = translate(exchange.change ? "Conversion.WithChange" : "Conversion.ExactOnly");
  const [base, ...other] = exchange.coins;
  const rates = other.map((coin) => {
    const ratio = relativeRate(rateParts(base.rate), rateParts(coin.rate));

    return "1 " + base.label + " = " + rateText(ratio) + " " + coin.label;
  });

  return [mode, ...rates].join(" · ");
}

export function historyPayments(invoice) {
  const snapshot = invoice.shared?.snapshot ?? invoice.snapshot;
  const receipts = receiptRows(invoice, game.user).map(({ receipt, name, actorId }) => ({
    ...walletPayment(snapshot, receipt.terms, null, receipt),
    name,
    actorId,
  }));

  const paymentTip = invoice.shared
    ? invoice.shared.tip && sharedTipDisplay(invoice.shared)
    : individualTip(invoice);

  return { receipts, paymentTip, paymentRules: rules(snapshot) };
}

export function seriesReference(series) {
  if (!game.user.isGM || !series) return;

  const label = series.revision
    ? series.name + " · " + translate("ScheduleVersion", { number: series.revision })
    : series.name;

  return {
    label,
    version: series.revision,
    link: game.user.isGM && game.journal.has(series.id) && HISTORY_LINK.SERIES + series.id,
  };
}
