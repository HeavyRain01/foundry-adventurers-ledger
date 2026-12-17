import { categoryImages, restoreCategoryArtwork } from "../invoices/category-artwork.js";
import { INVOICE_VERSION } from "../invoices/invoice-core.js";
import { registerJournalNavigation } from "../ui/journal-navigation.js";
import { offerMigration } from "./migration.js";
import { correctHeld } from "./roll-deliveries.js";
import { openLedgerPage, scheduleOpener } from "../ui/ledger-page.js";
import { historyServices } from "./history-services.js";

import { calendariaTriggers } from "../invoices/foundry-calendaria.js";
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
import { openStatistics } from "../ui/statistics.js";
import { openHistory } from "../ui/history.js";
import { registerResponseWhispers } from "../ui/response-whisper.js";
import { statusText } from "../ui/invoice-windows.js";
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

function reservations(service, responses) {
  return () =>
    openPaymentReservations(async () => {
      const releaseStatus = await service.runExclusive(releaseAbandonedLocks);
      if (releaseStatus === "ReservationsReleased") observe(responses.catchUp());
      return releaseStatus;
    });
}

async function restoreLegacyIcons({ repository, catalog, service }) {
  if (!isAuthority()) return;
  const images = categoryImages(catalog.historyEntries());
  const restore = (snapshot) =>
    snapshot.version < INVOICE_VERSION ? restoreCategoryArtwork(snapshot, images) : snapshot;
  await service.runExclusive(async () => {
    for (const invoice of await listInvoices(repository.read)) {
      if (restore(invoice.snapshot) === invoice.snapshot) continue;
      await repository
        .withActorLock(invoice.snapshot.actorId, async () => {
          const doc = await repository.freshDocument(invoice.id);
          const latest = await repository.read(doc);
          if (!latest || !isAuthority()) return;
          const snapshot = restore(latest.snapshot);
          if (snapshot !== latest.snapshot) await repository.outcome(doc, { ...latest, snapshot });
        })
        .catch(reportError);
    }
  });
}

function initialize(runtime, { responses, list, presenter, showReminder }) {
  const { catalog, vault } = runtime;
  return async () => {
    if (!(await vault.register())) return;
    if (game.user.isGM) {
      await offerMigration(vault);
      await catalog.initialize().catch(reportError);
      await organizeInvoiceJournals(isAuthority).catch(reportError);
      await restoreLegacyIcons(runtime).catch(reportError);
      await responses.catchUp();
    } else
      for (const invoice of await list()) {
        await presenter.show(invoice.id, true);
        await showReminder(invoice);
      }
  };
}

function invoiceActions({ service, responses, list, historyActions, series, catalog }) {
  const managerActions = {
    start: (selection, origin) => openLedgerPage(manager, catalog, "compose", selection, origin),
    reservations: reservations(service, responses),
  };
  historyActions.start = managerActions.start;
  historyActions.reservations = managerActions.reservations;
  const manager = managerOpener(
    { service, catalog, list, canRespond, historyActions, series },
    managerActions,
  );
  historyActions.openSchedule = scheduleOpener(manager, series);
  historyActions.openOccurrence = (invoiceId, source) =>
    openResponseHistory(manager, invoiceId, list, source);
  return {
    compose: () => openLedgerPage(manager, catalog, "compose"),
    catalog: () => openLedgerPage(manager, catalog, "catalog"),
    history: async () => openHistory(await list(), canRespond, { ...historyActions, manager }),
    statistics: async () =>
      openStatistics(await list(), game.user.isGM ? catalog.historyEntries() : [], {
        ...historyActions,
        manager,
      }),
    ...managerActions,
    manager,
  };
}

export function createInvoiceRuntime(captureGameTime) {
  const vault = createVault();
  const repository = createRepository(vault, captureGameTime);
  const service = createInvoiceService(repository);
  const records = issuanceRecords(vault);
  const issuance = createIssuanceService(records, repository, service);
  const calendar = calendariaTriggers(records, repository, issuance.listSeries);
  const schedules = worldSchedules(records, repository, service, issuance, calendar);
  const management = scheduleManagement(records, repository, service, schedules.drive, calendar);
  const receiptLinks = {};
  const catalog = createCatalogRuntime(service, isAuthority, {
    receiptLinks,
    sendBatch: issuance.sendBatch,
    queue: schedules.queue,
    save: management.save,
  });
  return runtimeViews({
    receiptLinks,
    vault,
    repository,
    service,
    issuance,
    calendar,
    schedules,
    management,
    catalog,
  });
}

function runtimeViews(runtime) {
  const { vault, service, issuance, calendar, schedules, catalog } = runtime;
  const presenter = createPresenter(vault.read);
  const responses = createResponseHandler(service, vault);

  const list = () => listInvoices(vault.read);
  const showReminder = reminderPresenter(presenter.show);
  const ready = initialize(runtime, { responses, list, presenter, showReminder });
  const historyActions = reminderHistory(runtime, list, presenter);
  const series = scheduleWorkspace(runtime.management, catalog, list, (invoiceId, source) =>
    historyActions.openOccurrence(invoiceId, source),
  );
  const actions = invoiceActions({ service, responses, list, catalog, series, historyActions });
  runtime.receiptLinks.schedule = historyActions.openSchedule;
  runtime.receiptLinks.transaction = historyActions.openOccurrence;
  const whispers = () => registerResponseWhispers(vault.openResponse, actions.manager, list);
  const changed = invoiceChangeHandler(vault, presenter, showReminder);
  const hooks = { ...actions, list, changed, responses, ready, calendar, whispers };
  return {
    ...actions,
    list,
    listSeries: issuance.listSeries,
    issueOccurrence: issuance.issueOccurrence,
    register: () => {
      registerJournalNavigation({ ...hooks, catalog, openSchedule: historyActions.openSchedule });
      registerHooks(hooks, schedules);
    },
  };
}

function reminderHistory({ repository, service, issuance, catalog }, list, presenter) {
  const sendReminder = reminderSender(repository, service.runExclusive);
  return {
    ...historyServices(issuance, list, sendReminder, catalog),
    captureGameTime: repository.captureGameTime,
    reopen: presenter.show,
    listHeld: repository.rolls.list,
    correctHeld: (invoiceId, values) => correctHeld(repository, invoiceId, values),
  };
}
