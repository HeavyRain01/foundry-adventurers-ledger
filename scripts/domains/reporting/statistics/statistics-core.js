import { worldEventSeconds } from "../../calendar/game-time-core.js";
import { REPORT_GROUP, QUOTE_ORIGIN } from "./statistics-filters-core.js";
import { asCoins } from "../../currencies/conversion/exchange-terms-core.js";
import { sharedMovements } from "../shared-reports-core.js";
import { exactHundredths, validAmount } from "../../../core/amount.js";
import { contributionTerms } from "../../transactions/settlement/contribution-core.js";
import { isCurrencyMovement } from "../../currencies/conversion/reporting-rates-core.js";
import { TENDER_MATCH, tenderKey } from "../../currencies/tenders/tender-core.js";
import {
  FULFILLMENT_EVENT,
  statusEvents,
} from "../../transactions/invoices/status-history-core.js";

import { confirmedTips } from "../../transactions/settlement/payment-tip-core.js";

function movementLines(invoice, time, lines, amounts) {
  const { snapshot } = invoice;

  if (!Number.isFinite(time)) return [];

  return lines.flatMap((line, index) => {
    const quantity = amounts ? amounts[index] : line.amount;

    if (!validAmount(quantity, line.precision)) return [];
    if (line.pieceMinimums)
      return movementLines(invoice, time, asCoins(snapshot.exchange, line, quantity));

    const owner = line.match?.type === TENDER_MATCH.OWNED ? snapshot.actorId : "";
    const source =
      line.sourceId ??
      (line.match?.type === TENDER_MATCH.SOURCE ? line.match.value : tenderKey(line));
    const tender = JSON.stringify([source, isCurrencyMovement(line), owner]);

    return [
      {
        transaction: invoice.id ?? invoice,
        time,
        line,
        quantity: line.precision ? exactHundredths(quantity) : BigInt(quantity),
        ...(line.precision && { quantityScale: 100n }),
        snapshot,
        tender,
      },
    ];
  });
}

export function confirmedPayments(invoices, eventTime = worldEventSeconds) {
  return invoices.flatMap(sharedMovements).flatMap((invoice) => {
    const events = statusEvents(invoice).filter(
      ({ type }) => type === FULFILLMENT_EVENT.FULL || type === FULFILLMENT_EVENT.PARTIAL,
    );

    return events.flatMap((event, index) => [
      ...movementLines(
        invoice,
        eventTime(event),
        contributionTerms(invoice.snapshot, invoice.contributions?.[index]?.amounts),
        invoice.contributions?.[index]?.amounts?.units ?? invoice.contributions?.[index]?.amounts,
      ),
      ...(event.type === FULFILLMENT_EVENT.FULL
        ? movementLines(invoice, eventTime(event), confirmedTips(invoice))
        : []),
    ]);
  });
}

export function confirmedRewards(invoices, eventTime = worldEventSeconds) {
  return invoices.flatMap(sharedMovements).flatMap((invoice) => {
    if (invoice.status !== "paid") return [];

    const event = statusEvents(invoice).find((event) => event.type === FULFILLMENT_EVENT.FULL);

    return event ? movementLines(invoice, eventTime(event), invoice.snapshot.rewards ?? []) : [];
  });
}

export function groupedAmounts(rows, identify) {
  const groups = new Map();

  for (const row of rows) {
    const key = identify(row);
    const current = groups.get(key) ?? { key, row, amount: 0n };

    current.amount += row.quantity;
    groups.set(key, current);
  }

  return [...groups.values()].sort((first, second) =>
    first.amount === second.amount ? 0 : first.amount > second.amount ? -1 : 1,
  );
}

export function groupIdentity({ snapshot }, group) {
  const catalog = snapshot.catalog;

  if (group === REPORT_GROUP.USER) return snapshot.recipientId;
  if (group === REPORT_GROUP.ACTOR) return snapshot.actorId;
  if (group === REPORT_GROUP.TYPE)
    return catalog?.service ? QUOTE_ORIGIN.SERVICE : QUOTE_ORIGIN.CUSTOM;
  if (group === REPORT_GROUP.PLACE) return catalog?.place?.id ?? "";

  return (snapshot.category ?? catalog?.categories?.[0])?.id ?? "";
}

export function percentage(quantity, total) {
  return total ? Number((quantity * 10000n + total / 2n) / total) / 100 : 0;
}
