import { INVOICE_STATUS } from "../domains/transactions/invoices/invoice-options-core.js";
import { createCurrencyPanes } from "./currencies-runtime.js";
import { notificationsRuntime } from "./notifications-runtime.js";
import { createSharedRuntime } from "./shared/shared-runtime.js";
import { sharedHistory } from "../domains/reporting/shared-reports-core.js";
import { restoreLegacyIcons } from "./invoices/legacy-icons.js";
import { registerJournalNavigation } from "../ui/workspace/journal-navigation.js";
import { offerMigration } from "./migration.js";
import { correctHeld } from "./roll-deliveries.js";
import { openLedgerPage, scheduleOpener } from "../ui/workspace/ledger-page.js";
import { historyRuntime } from "./history-runtime.js";

import { calendariaTriggers } from "../infrastructure/foundry/calendar/foundry-calendaria.js";
import {
  listInvoices,
  loadResponses,
  readResponse,
} from "../infrastructure/persistence/foundry-invoices.js";
import { openResponseHistory } from "../ui/history/history.js";
import { schedulingRuntime } from "./scheduling-runtime.js";
import { issuanceRecords } from "../infrastructure/persistence/foundry-issuance.js";
import { createInvoiceService } from "../domains/transactions/invoices/invoice-service.js";
import { createIssuanceService } from "../domains/transactions/issuance/issuance-service.js";
import { createVault } from "../infrastructure/persistence/invoice-vault.js";
import { releaseAbandonedLocks } from "../infrastructure/persistence/payment-lock.js";
import { organizeInvoiceJournals } from "../infrastructure/foundry/journals/foundry-journals.js";
import { registerHooks } from "./invoices/invoice-hooks.js";
import { observe, reportError, translate } from "../infrastructure/foundry/client-messages.js";
import { statisticsRuntime } from "./statistics-runtime.js";
import { statusText } from "../ui/individual/invoice-windows.js";
import { connectInvoicePanes } from "../ui/individual/invoice-pane.js";
import { managerOpener } from "../ui/workspace/manager.js";
import { openPaymentReservations } from "../ui/individual/payment-reservations.js";
import { createCatalogRuntime } from "./catalog-runtime.js";
import { canRespond, createPresenter } from "./invoices/invoice-presenter.js";
import { createRepository, isAuthority } from "./invoices/invoice-repository.js";
import { createResponseHandler } from "./invoices/invoice-responses.js";

function invoiceChangeHandler(vault, presenter, showReminder) {
  const notifications = new Map();

  return async (document) => {
    const invoice = await vault.read(document);

    if (!invoice) return;
    if (!game.user.isGM) {
      await presenter.refresh(invoice);

      return showReminder(invoice);
    }

    const stamp = JSON.stringify([invoice.status, invoice.retryKey]);

    if (
      [INVOICE_STATUS.PENDING, INVOICE_STATUS.PROCESSING].includes(invoice.status) ||
      notifications.get(invoice.id) === stamp
    )
      return;
    notifications.set(invoice.id, stamp);
    ui.notifications.info(
      translate("Outcome", {
        actor: invoice.snapshot.actorName,
        status: statusText(invoice.status),
      }),
    );
  };
}

function reservations(service, responses, shared) {
  return () =>
    openPaymentReservations(async () => {
      const releaseStatus = await service.runExclusive(releaseAbandonedLocks);

      if (releaseStatus === "ReservationsReleased")
        observe(Promise.all([responses.catchUp(), shared.catchUp()]));

      return releaseStatus;
    });
}

function initialize(runtime, { responses, showReminder }) {
  const { catalog, vault } = runtime;

  return async () => {
    if (!(await vault.register())) return;
    if (game.user.isGM) await offerMigration(vault);
    await runtime.shared.ready();
    if (game.user.isGM) {
      await catalog.initialize().catch(reportError);
      await organizeInvoiceJournals(isAuthority).catch(reportError);
      await restoreLegacyIcons(runtime).catch(reportError);
      await responses.catchUp();
    } else
      for (const invoice of await listInvoices(vault.read)) {
        await showReminder(invoice);
      }
  };
}

function copyShared(actions) {
  return (record) =>
    actions.start({ copy: { shared: true, snapshot: record.snapshot, recipients: record.shares } });
}

function invoiceActions({ service, responses, list, historyActions, series, catalog }) {
  const managerActions = {
    start: (selection, origin) => openLedgerPage(manager, catalog, "compose", selection, origin),
    reservations: reservations(service, responses, historyActions.shared),
  };

  historyActions.start = managerActions.start;
  historyActions.shared.copy = copyShared(managerActions);
  historyActions.reservations = managerActions.reservations;

  const statistics = statisticsRuntime(list, catalog, historyActions.calendar.clock);
  const hosts = { service, catalog, canRespond, historyActions, series, createCurrencyPanes };
  const manager = managerOpener({ ...hosts, statistics: statistics.pane }, managerActions);

  connectInvoicePanes(manager);
  historyActions.openSchedule = scheduleOpener(manager, series);
  historyActions.openOccurrence = (invoiceId, source, batch) =>
    openResponseHistory(manager, invoiceId, historyActions.history.canOpen, source, batch);

  return {
    compose: () => openLedgerPage(manager, catalog, "compose"),
    catalog: () => openLedgerPage(manager, catalog, "catalog"),
    history: () => historyActions.history.open(canRespond, { ...historyActions, manager }),
    statistics: () => statistics.open({ ...historyActions, manager }),
    ...managerActions,
    manager,
  };
}

export function createInvoiceRuntime(time) {
  const vault = createVault();
  const repository = createRepository(vault, time);
  const service = createInvoiceService(repository);
  const records = issuanceRecords(vault);
  const issuance = createIssuanceService(records, repository, service);
  const calendar = calendariaTriggers(records, repository, issuance.listSeries);
  const schedules = schedulingRuntime(records, repository, service, issuance, calendar);
  const receiptLinks = {},
    shared = createSharedRuntime(repository, vault, service);
  const catalog = createCatalogRuntime(service, isAuthority, {
    shared,
    receiptLinks,
    sendBatch: issuance.sendBatch,
    queue: schedules.queue,
    save: schedules.save,
    scheduleCalendar: time.scheduleCalendar,
  });
  const base = { shared, receiptLinks, vault, repository, service, reports: time.reports };

  return runtimeViews({ ...base, issuance, calendar, schedules, catalog });
}

async function listAll({ vault, shared }) {
  return [
    ...(await listInvoices(vault.read)),
    ...sharedHistory(await shared.list(), game.user.isGM ? null : game.user.id),
  ];
}

function links(actions) {
  return { schedule: actions.openSchedule, transaction: actions.openOccurrence };
}

function responseHandler(service, vault) {
  return createResponseHandler(service, {
    isAuthority,
    loadResponses,
    reportError,
    readResponse: (message) => readResponse(message, vault.openResponse),
  });
}

function runtimeViews(runtime) {
  const { vault, service, issuance, calendar, schedules, catalog } = runtime;
  const presenter = createPresenter(vault.read);
  const responses = responseHandler(service, vault);

  const list = () => listAll(runtime);
  const { reminders, showReminder, register } = notificationsRuntime(runtime, list, presenter.show);
  const ready = initialize(runtime, { responses, showReminder });
  const historyActions = reminderHistory(runtime, list, presenter, reminders);
  const series = schedules.workspace(runtime.shared, catalog, list, (invoiceId, source) =>
    historyActions.openOccurrence(invoiceId, source),
  );
  const actions = invoiceActions({ service, responses, list, catalog, series, historyActions });

  Object.assign(runtime.receiptLinks, links(historyActions));

  const whispers = () => register(actions.manager, historyActions.openOccurrence);
  const changed = invoiceChangeHandler(vault, presenter, showReminder);
  const hooks = { ...actions, list, changed, responses, ready, calendar, whispers };

  return {
    ...actions,
    list,
    listSeries: issuance.listSeries,
    issueOccurrence: issuance.issueOccurrence,
    register: () => {
      runtime.shared.register();
      registerJournalNavigation(navigation(hooks, runtime, historyActions));
      registerHooks(hooks, schedules);
    },
  };
}

function reminderHistory(runtime, list, presenter, reminders) {
  const { repository, issuance, catalog, shared, reports } = runtime;

  return {
    history: historyRuntime(runtime, list),
    series: issuance.listSeries,
    reminders,
    catalog,
    shared,
    calendar: reports,
    captureGameTime: repository.captureGameTime,
    reopen: presenter.show,
    listHeld: repository.rolls.list,
    correctHeld: (invoiceId, values) => correctHeld(repository, invoiceId, values),
  };
}

function navigation(hooks, { catalog, shared }, { openSchedule, openOccurrence }) {
  return { ...hooks, shared, catalog, openSchedule, openOccurrence };
}
