import { walletPayment } from "./wallet-payment.js";
import { translate } from "./dialogs.js";
import { rateParts, rateText, relativeRate } from "../invoices/reporting-rates-core.js";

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
function receiptRows(invoice) {
  const { shared, snapshot } = invoice;
  if (shared) {
    if (shared.status !== "paid") return [];
    return (shared.plans ?? shared.receipts ?? []).flatMap(({ actorId, receipt }) => {
      const actor = shared.shares.find((row) => row.actorId === actorId);
      if (!receipt || !actor || (!game.user.isGM && actor.recipientId !== game.user.id)) return [];
      return [{ name: actor.actorName, actorId, receipt }];
    });
  }
  if (!game.user.isGM && snapshot.recipientId !== game.user.id) return [];
  const payments = invoice.contributions?.length
    ? invoice.contributions
    : invoice.status === "paid"
      ? [invoice.payment]
      : [];
  return payments.flatMap((entry, index) =>
    entry?.receipt
      ? [
          {
            receipt: entry.receipt,
            name:
              payments.length > 1 || invoice.status !== "paid"
                ? "#" + (index + 1)
                : snapshot.actorName,
          },
        ]
      : [],
  );
}
export function historyPayments(invoice) {
  const snapshot = invoice.shared?.snapshot ?? invoice.snapshot;
  const receipts = receiptRows(invoice).map(({ receipt, name, actorId }) => ({
    ...walletPayment(snapshot, receipt.terms, null, receipt),
    name,
    actorId,
  }));
  return { receipts, paymentRules: rules(snapshot) };
}

export function seriesReference(series) {
  if (!game.user.isGM || !series) return;
  const label = series.revision
    ? series.name + " · " + translate("ScheduleVersion", { number: series.revision })
    : series.name;
  return {
    label,
    version: series.revision,
    link: game.user.isGM && game.journal.has(series.id) && "series:" + series.id,
  };
}
