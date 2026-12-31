import { asCoins } from "../../domains/currencies/conversion/exchange-terms-core.js";
import {
  offerTipImpact,
  partyTip,
} from "../../domains/transactions/shared/split/party-tip-core.js";
import {
  TIP_PERCENTAGES,
  tipBreakdown,
  tipTerms,
} from "../../domains/transactions/settlement/payment-tip-core.js";
import { isWalletCurrency } from "../../domains/currencies/tenders/tender-core.js";
import { coinStep } from "../../core/denominations.js";
import { coinInputs } from "./converted-amount.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

export const CUSTOM_TIP = "custom";

function moneyText(exchange, lines) {
  return (
    lines
      .flatMap((line) => asCoins(exchange, line))
      .map((coin) => coin.amount + " " + coin.label)
      .join(" + ") || "0"
  );
}

export function tipSummary(exchange, breakdown) {
  return {
    price: moneyText(exchange, breakdown.price),
    tip: breakdown.tips.some((line) => line.amount)
      ? moneyText(exchange, breakdown.tips)
      : breakdown.tips.length === 1 && !breakdown.tips[0].pieceMinimums
        ? "0 " + breakdown.tips[0].label
        : "0",
    total: moneyText(exchange, breakdown.totals),
  };
}

export function partyTipContext(record, context, sides) {
  const paymentTip = !context.preview && sharedTipDisplay(record, context);

  return { paymentTip, lockedOffers: lockedOffers(context, paymentTip, sides) };
}

function lockedOffers(context, paymentTip, sides) {
  if (!paymentTip?.tipped || !context.approved || !context.pending || context.gm) return;

  return sides[0].editors.filter((row) => row.coins.length);
}

function offerNote(record, context, breakdown, total) {
  if (!breakdown) return translate("Tip.Explain");

  const recipient = context.own[0]?.recipientId;

  if (context.gm || !recipient) return translate("Tip.Consent", { amount: total });

  const impact = offerTipImpact(record, recipient, breakdown);

  if (!impact.some((line) => line.amount)) return translate("Tip.NoImpact");

  const amount = moneyText(record.snapshot.exchange, impact);

  return translate(context.approved ? "Tip.Waiting" : "Tip.Offer", { amount });
}

export function sharedTipDisplay(record, context) {
  const { snapshot, status, tip } = record;
  const price = snapshot.lines.filter(isWalletCurrency);
  const settled = status === "paid";
  const proposed = status === "pending" && !record.autoBalance && record.version === 2;
  const breakdown =
    settled && tip ? tipBreakdown(price, tip.amounts) : proposed && partyTip(record);

  if (!breakdown && (!proposed || !price.length)) return;

  const values = tipSummary(
    snapshot.exchange,
    breakdown ||
      tipBreakdown(
        price,
        price.map(() => 0),
      ),
  );

  return {
    ...values,
    tipped: !!breakdown,
    party: true,
    settled,
    note: !settled && offerNote(record, context, breakdown, values.tip),
  };
}

export function individualTip(invoice, editable = false) {
  const { snapshot, status, payment } = invoice;
  const settled = status === "paid" && payment?.tip;

  if (!game.user.isGM && snapshot.recipientId !== game.user.id) return;
  if (!settled && (!editable || invoice.contributions?.length)) return;

  const price = tipTerms(snapshot);

  if (!price.length) return;

  const breakdown = tipBreakdown(price, settled ? payment.tip.amounts : price.map(() => 0));

  if (!breakdown) return;

  const values = tipSummary(snapshot.exchange, breakdown);

  if (settled) return { ...values, settled: true };

  const choices = TIP_PERCENTAGES.map((percent) => ({
    value: percent,
    label: percent ? percent + "%" : translate("Tip.None"),
  }));
  const fields = price.map((line) => ({
    inputs: (line.pieceMinimums && coinInputs(snapshot.exchange, line, 0)) || [
      { label: line.label, step: coinStep(line.precision) },
    ],
  }));

  choices.push({ value: CUSTOM_TIP, label: translate("Tip.Custom") });

  return { ...values, choices, fields, id: invoice.id };
}
