import { reportingTransfers } from "../../domains/reporting/history/shared-history-core.js";
import { HISTORY_LINK } from "./history-reference-core.js";
import { SERIES } from "../../domains/scheduling/series-summary.js";
import {
  HISTORY_SIDE,
  HISTORY_TYPE,
} from "../../domains/reporting/history/history-options-core.js";
import { sharedHistoryCard } from "./shared-history-card.js";
import { sharedHistoryDetail } from "./shared-history-detail.js";
import { sharedCard } from "../shared/shared-cards.js";
import { totalLines } from "./history-totals.js";
import { groupedHistory } from "./history-grouping.js";
import { massRecipients } from "../../domains/notifications/mass-reminder-core.js";

import { cardRecipients } from "../compose/recipients/card-recipients.js";
import { historyParticipants } from "../../domains/reporting/history/history-core.js";
import { deliveryList } from "./history-delivery.js";

import { translate } from "../../infrastructure/foundry/client-messages.js";
import { historyRange } from "./history-dates.js";
import { historyLookups } from "./history-references.js";
import { historyCard, historyDetail } from "./history-record.js";

function sharedGridCard(invoice, base, lookup) {
  if (reportingTransfers(invoice.shared)) return sharedHistoryCard(invoice, base, lookup);

  return {
    ...pendingCard(invoice, base),
    ...cardRecipients(historyParticipants(invoice), [], true),
  };
}

function pendingCard(invoice, base) {
  const card = sharedCard(invoice.shared, base);
  const { next, summary, progress } = card.shared;
  const active = invoice.shared.status === "pending";
  const cells = Object.values(HISTORY_SIDE).flatMap((side) => {
    const entries = base[side];
    const heading = translate(side === HISTORY_SIDE.PRICE ? "CatalogPrice" : "Rewards");

    return entries.length ? [{ side, heading, entries }] : [];
  });

  return {
    ...card,
    sharedReport: { summary, cells, exchange: true, next: active && next, progress },
  };
}

function card(entry, lookup) {
  const { invoices, record, type, id: entryId } = entry;
  const first = invoices[0] ?? { snapshot: record.quote, status: "pending" };
  const base = historyCard(first, lookup);

  if (first.shared) return sharedGridCard(first, base, lookup);

  const label = type !== HISTORY_TYPE.REGULAR && translate("HistoryType" + type);

  if (entry.individual || type === HISTORY_TYPE.REGULAR || type === HISTORY_TYPE.RECURRING)
    return { ...base, typeLabel: label };

  const statuses = new Set(invoices.map((row) => row.status));
  const count = invoices.length;

  return {
    ...base,
    id: entryId,
    overview: true,
    ...cardRecipients(
      invoices.map((invoice) => invoice.snapshot),
      entry.unsent,
    ),
    partialDelivery: entry.unsent.length > 0,
    typeLabel: label,
    title: record?.name || first.snapshot.series?.name || base.title,
    status: !count ? null : statuses.size === 1 ? base.status : translate("HistoryMixedStatus"),
    badge: statuses.size === 1 ? base.badge : "",
    context: translate("GroupDelivery", { count, total: count + entry.unsent.length }),
    ...totalLines(invoices, lookup),
  };
}

function field(key, contents) {
  return {
    label: translate(key),
    values: Array.isArray(contents) ? contents : [{ label: contents }],
  };
}

function balanceSection(display) {
  return {
    heading: translate("HistoryTerms"),
    fields: [
      {
        ...field("HistoryIssuedPrice", display.price),
        termSide: HISTORY_SIDE.PRICE,
      },
      field("ConfirmedChargeLabel", display.paid),
      field("HistoryOutstanding", display.remaining),
      ...(display.rewards.length
        ? [{ ...field("Rewards", display.rewards), termSide: HISTORY_SIDE.REWARDS }]
        : []),
    ],
  };
}

function overviewSections(entry, display) {
  const { invoices } = entry;
  const summary = {
    heading: translate("HistoryBatchOverview"),
    fields: [
      field("HistoryDeliveryLabel", display.context),
      field("GroupIssuedRows", String(invoices.length)),
    ],
  };

  return { sections: [summary, balanceSection(display)] };
}

function overview(entry, complete, lookup, state) {
  const display = card(entry, lookup);
  const snapshot = entry.invoices[0]?.snapshot;
  const series = snapshot?.series;
  const schedule = series ?? (entry.record?.kind === SERIES && entry.record);

  return {
    ...display,
    ...overviewSections(entry, display),
    isGM: game.user.isGM,
    canRemindGroup: game.user.isGM && massRecipients(complete).length > 0,
    seriesRef: game.user.isGM &&
      schedule &&
      game.journal.has(schedule.id) && {
        label: schedule.name,
        version: series?.revision,
        link: HISTORY_LINK.SERIES + schedule.id,
      },
    delivery: deliveryList(entry, complete, state),
  };
}

function individualRecord(state, invoice, owner, lookup) {
  return {
    record: {
      ...historyDetail(invoice, state.canRespond, lookup),
      parent: owner &&
        owner.id !== invoice.id &&
        owner.type !== HISTORY_TYPE.REGULAR && { id: owner.id, name: card(owner, lookup).title },
      deliveryType:
        owner && owner.type !== HISTORY_TYPE.REGULAR && translate("HistoryType" + owner.type),
      ...(owner?.record?.next && {
        nextLabel: translate("InvoiceNext"),
        nextTime: owner.record.next,
      }),
    },
  };
}

export function historyPage(state, entryId) {
  const lookup = historyLookups(state.actions);
  const provider = historyRange(state);
  const { range, custom, filters } = state;
  const fields = Object.fromEntries(
    Array.from(
      filters.querySelectorAll("select:not([name=range],[name=clock],[name=groupBy])"),
      (select) => [select.name, select.value],
    ),
  );
  const model = state.query.page(
    {
      entryId,
      fields,
      range,
      custom,
      clock: filters.querySelector("[name=clock]").value,
      unit: filters.querySelector("[name=groupBy]")?.value,
      order: filters.querySelector("[data-history-order]")?.value,
    },
    provider,
  );
  const { invoice, owner, entry, complete } = model;

  if (invoice?.shared) return { record: sharedHistoryDetail(invoice, lookup) };
  if (invoice) return individualRecord(state, invoice, owner, lookup);
  if (entry) return { overview: overview(entry, complete, lookup, state) };

  return historyGrid(model, lookup);
}

function historyGrid(model, lookup) {
  const missing = translate("HistoryDateMissing");
  const display = ({ entry, dates }) => ({
    ...card(entry, lookup),
    modifiedPrice:
      game.user.isGM &&
      entry.invoices.some((invoice) => invoice.snapshot.catalog?.changedTerms?.price),
    gameDate: dates.display || missing,
    realDate: Number.isFinite(dates.real)
      ? new Date(dates.real).toLocaleString(game.i18n.lang)
      : missing,
  });

  return {
    total: model.shown.length,
    groups: groupedHistory(model, display),
    filtered: model.filtered,
    excluded: model.excluded,
  };
}

export function historyBreadcrumb(detail, pending) {
  return {
    collection: pending
      ? translate(game.user.isGM ? "InvoiceTab" : "PendingNavigation")
      : translate(game.user.isGM ? "ManagerHistory" : "MyHistory"),
    current: detail?.title,
    ancestors: detail?.parent ? [detail.parent] : [],
  };
}
