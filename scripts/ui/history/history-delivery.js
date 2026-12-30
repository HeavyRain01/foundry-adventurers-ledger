import { tippedPayment } from "../../domains/transactions/settlement/payment-tip-core.js";
import { HISTORY_TYPE } from "../../domains/reporting/history/history-options-core.js";
import { asCoins } from "../../domains/currencies/conversion/exchange-terms-core.js";
import { pairKey } from "../../domains/transactions/issuance/issuance-core.js";
import { chargeProgress } from "../../domains/transactions/settlement/contribution-core.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { lineIcon } from "../currencies/line-icon.js";
import { historyOutcomeLabel } from "./history-record.js";
import { historyOutcome } from "../../domains/reporting/history/history-core.js";

export function portrait(snapshot) {
  const actor = game.actors.get(snapshot.actorId);

  return {
    portrait: actor?.visible && actor.img,
    initial: Array.from(snapshot.actorName || "?")[0],
  };
}

export function recipientRow(invoice) {
  const { snapshot } = invoice;
  const actor = game.actors.get(snapshot.actorId);
  const paidLines = tippedPayment(invoice);
  const progress =
    paidLines?.map((line) => ({ line, paid: line.amount, remaining: 0 })) ??
    chargeProgress(invoice);
  const amounts = progress.flatMap(({ line, remaining, paid }) => {
    const due = invoice.status !== "denied" && remaining;

    if (!due && !paid) return [];

    return asCoins(snapshot.exchange, line, due || paid).map((coin) => ({
      icon: lineIcon(coin, actor),
      label: translate(due ? "GroupDueAmount" : "GroupPaidAmount", {
        label: coin.label,
        amount: String(coin.amount),
      }),
    }));
  });
  const badge = historyOutcome(invoice);

  return {
    id: invoice.id,
    recipient: true,
    title: snapshot.actorName,
    subtitle: snapshot.recipientName,
    ...portrait(snapshot),
    amounts,
    badge,
    status: historyOutcomeLabel(badge),
  };
}

export function deliveryList(entry, complete, state) {
  const total = complete?.unsent.length ?? 0;
  const attempt = state.deliveryAttempts?.get(entry.id);
  const inProgress = attempt?.pending;
  const retry =
    game.user.isGM &&
    entry.record &&
    total > 0 &&
    (entry.type === HISTORY_TYPE.MASS || entry.invoices[0]?.snapshot.series?.occurrence);
  const unsent = entry.unsent.map((pair) => ({
    title: pair.actorName,
    subtitle: pair.recipientName,
    ...portrait(pair),
    badge: "unsent",
    status: translate("Unsent"),
    reason: attempt?.failures?.find((row) => row.pair === pairKey(pair))?.error,
  }));

  return {
    delivery: true,
    heading: translate("GroupRecipients"),
    rows: [...entry.invoices.map(recipientRow), ...unsent],
    retry:
      retry &&
      (inProgress ? translate("HistoryRetrying") : translate("HistoryRetry", { count: total })),
    inProgress,
    notice: attempt?.notice,
  };
}

function deliveryOutcome(outcome) {
  const failures = (outcome.failures ?? []).map((row) => ({
    ...row,
    error: translate(row.error),
  }));

  return {
    failures,
    notice: outcome.error
      ? translate(outcome.error)
      : failures.length
        ? translate("HistoryRetryRemaining", { count: failures.length })
        : translate("HistoryRetryComplete"),
  };
}

export async function retryHistoryDelivery(state, button, restore) {
  const entryId = state.current;
  const attempts = (state.deliveryAttempts ??= new Map());
  const originalLabel = button.textContent;
  const feedback = (outcome) => attempts.set(entryId, deliveryOutcome(outcome));

  if (!game.user.isGM || !entryId || attempts.get(entryId)?.pending) return;
  attempts.set(entryId, { pending: true });
  button.disabled = true;
  button.textContent = translate("HistoryRetrying");
  try {
    const shown = await state.controller.retry(entryId, feedback, restore);

    if (shown && state.current === entryId && !state.results.contains(document.activeElement))
      state.results.querySelector("[data-history-retry], [data-history-recipient]")?.focus();
  } catch {
    button.disabled = false;
    button.textContent = originalLabel;
    ui.notifications.warn(translate("HistoryRetryUnconfirmed"));
  } finally {
    if (attempts.get(entryId)?.pending) attempts.delete(entryId);
  }
}
