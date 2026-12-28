import { asCoins } from "../../../invoices/exchange-terms-core.js";
import { sharedMovements } from "../../../invoices/shared-reports-core.js";
import { exactHundredths, validAmount } from "../../../core/amount.js";
import { contributionTerms } from "../../../invoices/contribution-core.js";
import { tenderKey } from "../../../invoices/tender-core.js";
import { statusEvents } from "../../../invoices/status-history-core.js";

const worldSeconds = (event) => event.worldSeconds ?? event.gameTime?.worldSeconds;
function movementLines(invoice, time, lines, amounts) {
  const { snapshot } = invoice;
  if (!Number.isFinite(time)) return [];
  return lines.flatMap((line, index) => {
    const quantity = amounts ? amounts[index] : line.amount;
    if (!validAmount(quantity, line.precision)) return [];
    if (line.pieceMinimums)
      return movementLines(invoice, time, asCoins(snapshot.exchange, line, quantity));
    const owner = line.match?.type === "owned" ? snapshot.actorId : "";
    const currency =
      line.kind === "actor" || line.unit === "currency" || line.match?.type === "pf2eCoin";
    const source =
      line.sourceId ?? (line.match?.type === "source" ? line.match.value : tenderKey(line));
    const tender = JSON.stringify([source, currency || line.kind === "currency", owner]);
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

export function confirmedPayments(invoices, eventTime = worldSeconds) {
  return invoices.flatMap(sharedMovements).flatMap((invoice) => {
    const events = statusEvents(invoice).filter((event) =>
      ["fulfilled", "partiallyFulfilled"].includes(event.type),
    );
    return events.flatMap((event, index) =>
      movementLines(
        invoice,
        eventTime(event),
        contributionTerms(invoice.snapshot, invoice.contributions?.[index]?.amounts),
        invoice.contributions?.[index]?.amounts?.units ?? invoice.contributions?.[index]?.amounts,
      ),
    );
  });
}

export function confirmedRewards(invoices, eventTime = worldSeconds) {
  return invoices.flatMap(sharedMovements).flatMap((invoice) => {
    if (invoice.status !== "paid") return [];
    const event = statusEvents(invoice).find((event) => event.type === "fulfilled");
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
  if (group === "user") return snapshot.recipientId;
  if (group === "actor") return snapshot.actorId;
  if (group === "type") return catalog?.service ? "service" : "custom";
  if (group === "place") return catalog?.place?.id ?? "";
  return (snapshot.category ?? catalog?.categories?.[0])?.id ?? "";
}

export function percentage(quantity, total) {
  return total ? Number((quantity * 10000n + total / 2n) / total) / 100 : 0;
}
