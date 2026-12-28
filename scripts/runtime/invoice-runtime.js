import { registerInvoiceAlerts } from "./invoice-alerts.js";
import { createSharedRuntime } from "./shared-runtime.js";
import { sharedHistory } from "../invoices/shared-reports-core.js";
import { restoreLegacyIcons } from "./legacy-icons.js";
import { registerJournalNavigation } from "../ui/journal-navigation.js";
import { offerMigration } from "./migration.js";
import { correctHeld } from "./roll-deliveries.js";
import { openLedgerPage, scheduleOpener } from "../ui/ledger-page.js";
import { historyServices } from "./history-services.js";

import { calendariaTriggers } from "../infrastructure/foundry/calendar/foundry-calendaria.js";
import { listInvoices } from "../invoices/foundry-invoices.js";
import { scheduleWorkspace } from "../ui/schedules.js";
import { openResponseHistory } from "../ui/history-view.js";
import { scheduleManagement } from "./schedule-management.js";
import { worldSchedules } from "./world-schedules.js";
import { issuanceRecords } from "../invoices/foundry-issuance.js";
import { createInvoiceService } from "../invoices/invoice-service.js";
import { createIssuanceService } from "../invoices/issuance-service.js";
import { createVault } from "../invoices/invoice-vault.js";
import { releaseAbandonedLocks } from "../invoices/payment-lock.js";
import { reminderSender } from "../invoices/reminder-service.js";
import { organizeInvoiceJournals } from "../journals/foundry-journals.js";
import { registerHooks } from "./invoice-hooks.js";
import { observe, reportError, translate } from "../ui/dialogs.js";
import { statisticsRuntime } from "./statistics-runtime.js";
import { openHistory } from "../ui/history.js";
import { registerResponseWhispers } from "../ui/response-whisper.js";
import { statusText } from "../ui/invoice-windows.js";
import { connectInvoicePanes } from "../ui/invoice-pane.js";
import { managerOpener } from "../ui/manager.js";
import { openPaymentReservations } from "../ui/payment-reservations.js";
import { createCatalogRuntime } from "./catalog-runtime.js";
import { canRespond, createPresenter } from "./invoice-presenter.js";
import { createRepository, isAuthority } from "./invoice-repository.js";
import { createResponseHandler } from "./invoice-responses.js";
import { reminderPresenter } from "./reminder-presenter.js";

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
      ["pending", "processing"].includes(invoice.status) ||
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
  const manager = managerOpener(
    { service, catalog, list, canRespond, historyActions, series, statistics: statistics.pane },
    managerActions,
  );

  connectInvoicePanes(manager);
  historyActions.openSchedule = scheduleOpener(manager, series);
  historyActions.openOccurrence = (invoiceId, source) =>
    openResponseHistory(manager, invoiceId, list, source);

  return {
    compose: () => openLedgerPage(manager, catalog, "compose"),
    catalog: () => openLedgerPage(manager, catalog, "catalog"),
    history: async () => openHistory(await list(), canRespond, { ...historyActions, manager }),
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
  const schedules = worldSchedules(records, repository, service, issuance, calendar);
  const management = scheduleManagement(records, repository, service, schedules.drive, calendar);
  const receiptLinks = {},
    shared = createSharedRuntime(repository, vault, service);
  const catalog = createCatalogRuntime(service, isAuthority, {
    shared,
    receiptLinks,
    sendBatch: issuance.sendBatch,
    queue: schedules.queue,
    save: management.save,
  });
  const base = { shared, receiptLinks, vault, repository, service, reports: time.reports };

  return runtimeViews({ ...base, issuance, calendar, schedules, management, catalog });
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

function runtimeViews(runtime) {
  const { vault, service, issuance, calendar, schedules, catalog } = runtime;
  const presenter = createPresenter(vault.read);
  const responses = createResponseHandler(service, vault);

  const list = () => listAll(runtime);
  const showReminder = reminderPresenter(presenter.show);
  const ready = initialize(runtime, { responses, showReminder });
  const historyActions = reminderHistory(runtime, list, presenter);
  const management = { ...runtime.management, shared: runtime.shared };
  const series = scheduleWorkspace(management, catalog, list, (invoiceId, source) =>
    historyActions.openOccurrence(invoiceId, source),
  );
  const actions = invoiceActions({ service, responses, list, catalog, series, historyActions });

  Object.assign(runtime.receiptLinks, links(historyActions));

  const whispers = () => registerWhispers(runtime, actions.manager, list, presenter.show);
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

function reminderHistory(runtime, list, presenter) {
  const { repository, service, issuance, catalog, shared, reports } = runtime;
  const sendReminder = reminderSender(repository, service.runExclusive);

  return {
    ...historyServices(issuance, list, sendReminder, catalog),
    shared,
    calendar: reports,
    captureGameTime: repository.captureGameTime,
    reopen: presenter.show,
    listHeld: repository.rolls.list,
    correctHeld: (invoiceId, values) => correctHeld(repository, invoiceId, values),
  };
}

function navigation(hooks, { catalog, shared }, { openSchedule }) {
  return { ...hooks, shared, catalog, openSchedule };
}

function registerWhispers(runtime, manager, list, reopen) {
  registerResponseWhispers(runtime.vault.openResponse, manager, list);

  return registerInvoiceAlerts(runtime, { manager, list, reopen });
}
