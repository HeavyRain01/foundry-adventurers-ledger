import { tippedPayment } from "../../domains/transactions/settlement/payment-tip-core.js";
import { REMINDER_EVENT } from "../../domains/notifications/notification-options-core.js";
import { documentEntity, termReference } from "./history-references.js";
import { HISTORY_LINK } from "./history-reference-core.js";
import { HISTORY_OUTCOME } from "../../domains/reporting/history/history-options-core.js";
import { createdEvent } from "../../domains/reporting/history/history-entries-core.js";
import { asCoins } from "../../domains/currencies/conversion/exchange-terms-core.js";
import { historyPayments, seriesReference } from "./history-wallets.js";
import { tableName } from "../blocks/table-reference/table-reference.js";
import { applyIssuedVersions } from "../individual/issued-revisions.js";
import { categoryColor } from "../../core/category-color.js";
import { historyOutcome } from "../../domains/reporting/history/history-core.js";
import { chargeProgress } from "../../domains/transactions/settlement/contribution-core.js";
import {
  historyRewards,
  presentedCatalog,
} from "../../domains/transactions/settlement/reward-visibility-core.js";
import { canRemind } from "../../domains/notifications/reminder-core.js";
import { CATEGORY_FALLBACK_IMAGE, PLACE_FALLBACK_IMAGE } from "../catalog/catalog-cards.js";
import { descriptionExcerpt } from "../blocks/rich-description/descriptions.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { displayInvoice, statusText } from "../individual/invoice-windows.js";
import { scheduleContext } from "../individual/recipient-invoice.js";
import { displayStatusHistory } from "../individual/status-history.js";

function catalogEntity(entry, lookup, fallback) {
  if (!entry) return null;

  const current = lookup.catalog.get(entry.id);

  return {
    recordId: entry.id,
    label: entry.name,
    icon: entry.image || current?.image || fallback,
    link: current && HISTORY_LINK.CATALOG + entry.id,
  };
}

function term(line, amount, actor, lookup) {
  if (line.kind === "loot") {
    const name = tableName(line.lootTableUuid.replace(/^RollTable\./, ""));
    const label = name ?? translate("CatalogTable");

    if (line.pulls > 1) amount = `${line.pulls} × ${amount}`;

    return { label: translate("PriceLine", { amount, label }) };
  }

  return {
    ...termReference(line, actor, lookup),
    label: translate("PriceLine", { amount, label: line.label }),
  };
}

function rewardTerms(invoice, actor, lookup) {
  const lines = historyRewards(invoice, !game.user.isGM);
  const visible = lines
    .filter((line) => !line.sealed)
    .map((line) => term(line, line.amount, actor, lookup));
  const count = lines.length - visible.length;

  if (count) visible.push({ label: translate("SealedCount", { count }) });

  return visible;
}

function terms(invoice, actor, lookup) {
  const progress = chargeProgress(invoice);
  const charges = (key) =>
    progress.flatMap((row) => {
      const amount = key === "issued" ? row.line.amount : row[key];

      if (key === "issued" && row.line.quoted)
        return row.line.quoted.map((coin) => term(coin, coin.amount, actor, lookup));

      return asCoins(invoice.snapshot.exchange, row.line, amount).map((coin) =>
        term(coin, coin.amount, actor, lookup),
      );
    });

  return {
    price: charges("issued"),
    paid:
      tippedPayment(invoice)?.map((coin) => term(coin, coin.amount, actor, lookup)) ??
      charges("paid"),
    remaining: charges("remaining"),
    rewards: rewardTerms(invoice, actor, lookup),
  };
}

function tableSource(source) {
  if (source?.type !== "table") return null;

  const doc = game.tables.get(source.tableId);

  if (!doc?.visible) return null;

  return documentEntity(doc, doc.name, doc.img);
}

function sources(invoice, lookup) {
  const catalog = presentedCatalog(invoice, !game.user.isGM);
  const categories = invoice.snapshot.category
    ? [invoice.snapshot.category]
    : (catalog?.categories ?? []);

  return {
    categories: categories.slice(0, 1).map((entry) => ({
      ...catalogEntity(entry, lookup, CATEGORY_FALLBACK_IMAGE),
      color: categoryColor(lookup.catalog.get(entry.id) ?? entry),
    })),
    service: catalogEntity(catalog?.service, lookup),
    variant: catalogEntity(catalog?.variant, lookup),
    place: catalogEntity(catalog?.place, lookup, PLACE_FALLBACK_IMAGE),
    journal:
      game.journal.get(catalog?.place?.journalId)?.visible &&
      documentEntity(
        game.journal.get(catalog.place.journalId),
        game.journal.get(catalog.place.journalId)?.name,
      ),
    table: tableSource(catalog?.source),
    inputs: Object.entries(catalog?.inputs ?? {}).map(([name, input]) => ({ name, value: input })),
  };
}

export function historyOutcomeLabel(outcome) {
  if (outcome === HISTORY_OUTCOME.PAID) return translate("HistoryPaid");
  if (outcome === HISTORY_OUTCOME.ACCEPTED) return translate("HistoryAccepted");

  return statusText(outcome);
}

function recordTitle(snapshot, refs) {
  return (
    snapshot.title ||
    refs.service?.label ||
    descriptionExcerpt(snapshot.description, snapshot.descriptionFormat) ||
    translate("InvoiceCustom")
  );
}

export function historyCard(invoice, lookup) {
  const { snapshot, id: invoiceId } = invoice;
  const outcome = historyOutcome(invoice);
  const actor = game.actors.get(snapshot.actorId);
  const issued = createdEvent(invoice);
  const refs = sources(invoice, lookup);
  const amounts = terms(invoice, actor, lookup);

  return {
    id: invoiceId,
    title: recordTitle(snapshot, refs),
    changedTerms: snapshot.catalog?.changedTerms,
    listReference: game.user.isGM && snapshot.listReference,
    linkedVersions: game.user.isGM && (snapshot.linkedVersions ?? snapshot.catalog?.versions),
    ...refs,
    ...amounts,
    statusId: outcome,
    badge: outcome,
    status: historyOutcomeLabel(outcome),
    actor: documentEntity(actor, snapshot.actorName),
    artwork:
      snapshot.image || refs.service?.icon || refs.categories[0]?.icon || CATEGORY_FALLBACK_IMAGE,
    issued:
      issued?.gameTime?.display ||
      (issued && new Date(issued.timestamp).toLocaleString(game.i18n.lang)),
    series: snapshot.series,
  };
}

function historyEvent(event) {
  const personal = !game.user.isGM && event.userId === game.user.id;
  const author = documentEntity(
    game.users.get(event.userId),
    personal ? translate("HistoryYou") : event.user,
  );

  return { ...event, author };
}

export function historyDetail(invoice, canRespond, lookup) {
  const { snapshot } = invoice;
  const card = historyCard(invoice, lookup);

  if (game.user.isGM) applyIssuedVersions(card, lookup);

  const events = displayStatusHistory(invoice).map(historyEvent);
  const reminder = events.findLast((event) => event.type === REMINDER_EVENT && event.description);

  return {
    ...displayInvoice(invoice, canRespond),
    ...historyPayments(invoice),
    modifiedPrice: game.user.isGM && snapshot.catalog?.changedTerms?.price,
    reminder,
    ...card,
    failureReason:
      game.user.isGM &&
      card.statusId === HISTORY_OUTCOME.PAYMENT_ISSUE &&
      statusText(invoice.status),
    events: events.map((event) => (event === reminder ? { ...event, description: null } : event)),
    isGM: game.user.isGM,
    recipient: documentEntity(game.users.get(snapshot.recipientId), snapshot.recipientName),
    fulfilled: invoice.status === "paid",
    seriesRef: seriesReference(snapshot.series),
    ...scheduleContext(snapshot.series, snapshot.recipientId),
    canRemind: game.user.isGM && canRemind(invoice),
  };
}
