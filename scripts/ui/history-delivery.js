import { pairKey } from "../invoices/issuance-core.js";
import { chargeProgress } from "../invoices/contribution-core.js";
import { translate } from "./dialogs.js";
import { lineIcon } from "./recipient-invoice.js";
import { historyOutcomeLabel } from "./history-record.js";
import { historyOutcome } from "../invoices/history-core.js";

export function portrait(snapshot) {
  const actor = game.actors.get(snapshot.actorId);
  return {
    portrait: actor?.visible && actor.img,
    initial: Array.from(snapshot.actorName || "?")[0],
  };
}

export function previousRow(entry, display) {
  const snapshot = entry.invoices[0].snapshot;
  return {
    id: entry.id,
    title: display.title,
    subtitle: display.issued,
    status: display.status,
    badge: display.badge,
    ...(entry.type === "combined" ? { portrait: display.artwork } : portrait(snapshot)),
  };
}

export function recipientRow(invoice) {
  const { snapshot } = invoice;
  const actor = game.actors.get(snapshot.actorId);
  const amounts = chargeProgress(invoice).flatMap(({ line, remaining, paid }) => {
    const due = invoice.status !== "denied" && remaining;
    if (!due && !paid) return [];
    return [
      {
        icon: lineIcon(line, actor),
        label: translate(due ? "GroupDueAmount" : "GroupPaidAmount", {
          label: line.label,
          amount: String(due || paid),
        }),
      },
    ];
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

export function deliveryList(entry, all, state) {
  const scheduled = entry.type === "scheduled";
  const total = all.find((row) => row.id === entry.id)?.unsent.length ?? 0;
  const attempt = state.deliveryAttempts?.get(entry.id);
  const inProgress = attempt?.pending;
  const retry =
    game.user.isGM &&
    entry.record &&
    !scheduled &&
    total > 0 &&
    (entry.type === "mass" || entry.invoices[0]?.snapshot.series?.occurrence);
  const unsent = entry.unsent.map((pair) => ({
    title: pair.actorName,
    subtitle: pair.recipientName,
    ...portrait(pair),
    badge: scheduled ? "scheduled" : "unsent",
    status: translate(scheduled ? "HistoryTypescheduled" : "Unsent"),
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

export async function retryHistoryDelivery(state, button, render) {
  const entryId = state.current;
  const attempts = (state.deliveryAttempts ??= new Map());
  if (!game.user.isGM || !entryId || attempts.get(entryId)?.pending) return;
  attempts.set(entryId, { pending: true });
  const originalLabel = button.textContent;
  button.disabled = true;
  button.textContent = translate("HistoryRetrying");
  try {
    const outcome = await state.actions.retryHistory(entryId);
    attempts.set(entryId, deliveryOutcome(outcome));
  } catch {
    attempts.set(entryId, { notice: translate("HistoryRetryUnconfirmed") });
  } finally {
    try {
      await refreshDelivery(state, entryId, render);
    } catch {
      button.disabled = false;
      button.textContent = originalLabel;
      ui.notifications.warn(translate("HistoryRetryUnconfirmed"));
    }
  }
}

async function refreshDelivery(state, entryId, render) {
  const [invoices, records] = await Promise.all([
    state.actions.list(),
    state.actions.historyRoster(),
  ]);
  state.invoices = invoices;
  state.records = records;
  if (state.results.isConnected && state.requested === entryId) {
    await render(state, entryId, "live");
    if (state.current === entryId && !state.results.contains(document.activeElement))
      state.results.querySelector("[data-history-retry], [data-history-recipient]")?.focus();
  }
}
