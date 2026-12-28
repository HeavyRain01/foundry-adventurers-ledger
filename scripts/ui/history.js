import { REPORT_RANGE } from "../domains/reporting/report-options-core.js";
import { createdEvent } from "../invoices/history-entries-core.js";
import { pendingInvoices } from "../invoices/pending-core.js";
import { documentFilterOptions } from "./document-filter-options.js";
import { historyParticipants, historyStatus } from "../invoices/history-core.js";
import { historyOutcomeLabel } from "./history-record.js";
import { fillHistory, refreshHistory, visibleHistory } from "./history-view.js";
import { watchHistory } from "./history-refresh.js";
import { dialog, observe, translate } from "./dialogs.js";
import { STATUS_KEYS } from "./invoice-windows.js";
import { renderDialogContent } from "./templates/dom.js";
import { showHeldInvoices } from "./held-invoices.js";

function historySubjects(invoices, records) {
  const issuedSeries = new Set(invoices.map((invoice) => invoice.snapshot.series?.id));

  return [
    ...invoices.flatMap(historyParticipants),
    ...records
      .filter((record) => record.kind !== "series" || issuedSeries.has(record.id))
      .flatMap((record) => record.pairs),
  ];
}

function historyOutcomes(pending) {
  return pending
    ? ["pending", "partial"]
    : Object.keys(STATUS_KEYS).flatMap((status) =>
        status === "paid" ? ["paid", "accepted"] : historyStatus(status),
      );
}

const HISTORY_RANGES = Object.freeze([
  REPORT_RANGE.LIFETIME,
  REPORT_RANGE.LAST_7_DAYS,
  REPORT_RANGE.LAST_4_WEEKS,
  REPORT_RANGE.LAST_3_MONTHS,
  REPORT_RANGE.PAST_YEAR,
  REPORT_RANGE.CUSTOM,
]);

function historyContext(invoices, records, calendar, pending = false) {
  const subjects = historySubjects(invoices, records);

  return {
    isGM: game.user.isGM,
    pending,
    showStatus: game.user.isGM || !pending,
    recovery: game.user.isGM && !pending,
    pendingTitle: translate(game.user.isGM ? "PendingInvoices" : "MyPendingInvoices"),
    gameClock:
      calendar.hasGameTime() &&
      (!pending ||
        invoices.every((row) => Number.isFinite(createdEvent(row)?.gameTime?.worldSeconds))),
    types: (game.user.isGM
      ? ["regular", "mass", "recurring", "shared"]
      : ["regular", "recurring", "shared"]
    ).map((key) => ({ id: key, label: translate("HistoryType" + key) })),
    ranges: HISTORY_RANGES.map((key) => ({
      id: key,
      label: translate("StatsRange" + key),
    })),
    actors: documentFilterOptions(subjects, "actorId", "actorName", game.actors),
    recipients: game.user.isGM
      ? documentFilterOptions(subjects, "recipientId", "recipientName", game.users)
      : [],
    statuses: Array.from(new Set(historyOutcomes(pending)), (outcome) => ({
      id: outcome,
      name: historyOutcomeLabel(outcome),
    })),
  };
}

export async function mountHistory(target, invoices, canRespond, actions) {
  const pending = Boolean(
    target.closest('[data-manager-panel="pending"],[data-manager-panel="invoice"]'),
  );

  invoices = pending
    ? pendingInvoices(invoices, game.user.id, game.user.isGM)
    : visibleHistory(invoices);

  const records = game.user.isGM && !pending ? await actions.historyRoster() : [];
  const body = await renderDialogContent(
    "history",
    historyContext(invoices, records, actions.calendar, pending),
  );

  if (await refreshHistory(target.firstElementChild, body, invoices, records, "pane"))
    return showHeldInvoices(target, actions);
  target.replaceChildren(body);
  await fillHistory(body, invoices, canRespond, actions, records);
  await showHeldInvoices(body, actions);
  watchRecords(body, actions, pending);
}

function watchRecords(element, actions, pending = false) {
  return watchHistory(element, async () => {
    const all = await actions.list();
    const invoices = pending
      ? pendingInvoices(all, game.user.id, game.user.isGM)
      : visibleHistory(all);
    const records = game.user.isGM && !pending ? await actions.historyRoster() : [];
    const header = await renderDialogContent(
      "history",
      historyContext(invoices, records, actions.calendar, pending),
    );

    if (element.isConnected) await refreshHistory(element, header, invoices, records, true);
  });
}

export async function openHistory(invoices, canRespond, actions) {
  invoices = visibleHistory(invoices);

  const records = game.user.isGM ? await actions.historyRoster() : [];
  let stop;

  return dialog(
    "history",
    translate(game.user.isGM ? "History" : "MyHistory"),
    historyContext(invoices, records, actions.calendar),
    [{ action: "done", label: translate("Close") }],
    {
      classes: ["invoices-dialog"],
      position: { width: 640 },
      close: () => stop?.(),
      render: (event, application) =>
        observe(
          fillHistory(application.element, invoices, canRespond, actions, records).then(() => {
            stop?.();
            if (application.rendered) {
              application.setPosition({ height: "auto" });
              stop = watchRecords(application.element, actions);
            }
          }),
        ),
    },
  );
}
