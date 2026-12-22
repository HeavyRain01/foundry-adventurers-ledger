import { asCoins } from "../invoices/exchange-terms-core.js";
import { historyPayments, seriesReference } from "./history-wallets.js";
import { tableName } from "./table-reference.js";
import { applyIssuedVersions } from "./issued-revisions.js";
import { categoryColor } from "../core/category-color.js";
import { historyOutcome } from "../invoices/history-core.js";
import { chargeProgress } from "../invoices/contribution-core.js";
import { configuredCurrencyDefinitions } from "../invoices/currency-setting.js";
import { historyRewards, presentedCatalog } from "../invoices/reward-visibility-core.js";
import { canRemind, statusEvents } from "../invoices/status-history-core.js";
import { tenderKey } from "../invoices/tender-core.js";
import { CATEGORY_FALLBACK_IMAGE, PLACE_FALLBACK_IMAGE } from "./catalog-cards.js";
import { descriptionExcerpt } from "./descriptions.js";
import { translate } from "./dialogs.js";
import { displayInvoice, statusText } from "./invoice-windows.js";
import { lineIcon, scheduleContext } from "./recipient-invoice.js";
import { displayStatusHistory } from "./status-history.js";

export function historyLookups(actions) {
  return {
    catalog: new Map(
      (game.user.isGM ? (actions.catalog?.historyEntries() ?? []) : []).map((row) => [row.id, row]),
    ),
    currencies: new Map(configuredCurrencyDefinitions().map((row) => [tenderKey(row), row])),
  };
}

function catalogEntity(entry, lookup, fallback) {
  if (!entry) return null;
  const current = lookup.catalog.get(entry.id);
  return {
    recordId: entry.id,
    label: entry.name,
    icon: entry.image || current?.image || fallback,
    link: current && "catalog:" + entry.id,
  };
}

export function documentEntity(document, label, icon) {
  return {
    label,
    icon,
    link:
      (game.user.isGM || (document?.documentName === "Actor" && document.isOwner)) &&
      document?.sheet &&
      "uuid:" + document.uuid,
  };
}

export function termReference(line, actor, lookup, tender = false) {
  const currency = lookup.currencies.get(tenderKey(line));
  const uuid =
    line.sourceId ||
    (line.match?.type === "source" && line.match.value) ||
    (line.match?.type === "owned" && actor?.items.get(line.match.value)?.uuid);
  return {
    label: line.label,
    icon: lineIcon(line, actor),
    link:
      (game.user.isGM || tender) && uuid
        ? "uuid:" + uuid
        : game.user.isGM && currency && "currency:" + tenderKey(currency),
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
    paid: charges("paid"),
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
  if (outcome === "paid") return translate("HistoryPaid");
  if (outcome === "accepted") return translate("HistoryAccepted");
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
  const issued = statusEvents(invoice).find((event) => event.type === "created");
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

export function historyDetail(invoice, canRespond, lookup) {
  const { snapshot } = invoice;
  const card = historyCard(invoice, lookup);
  if (game.user.isGM) applyIssuedVersions(card, lookup);
  const events = displayStatusHistory(invoice).map((event) => ({
    ...event,
    author: documentEntity(
      game.users.get(event.userId),
      !game.user.isGM && event.userId === game.user.id ? translate("HistoryYou") : event.user,
    ),
  }));
  const reminder = events.findLast((event) => event.type === "reminder" && event.description);
  return {
    ...displayInvoice(invoice, canRespond),
    ...historyPayments(invoice),
    modifiedPrice: game.user.isGM && snapshot.catalog?.changedTerms?.price,
    reminder,
    ...card,
    failureReason: game.user.isGM && card.statusId === "paymentIssue" && statusText(invoice.status),
    events: events.map((event) => (event === reminder ? { ...event, description: null } : event)),
    isGM: game.user.isGM,
    recipient: documentEntity(game.users.get(snapshot.recipientId), snapshot.recipientName),
    fulfilled: invoice.status === "paid",
    seriesRef: seriesReference(snapshot.series),
    ...scheduleContext(snapshot.series, snapshot.recipientId),
    canRemind: game.user.isGM && canRemind(invoice),
  };
}
