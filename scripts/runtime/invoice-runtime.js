import { correctHeld } from "./roll-deliveries.js";
import { openLedgerPage, scheduleOpener } from "../ui/ledger-page.js";
import { historyEntries } from "../invoices/history-entries-core.js";
import { historyRoster } from "../invoices/foundry-history-roster.js";
import { categoryImages, restoreCategoryArtwork } from "../invoices/category-artwork.js";
import { calendariaTriggers } from "../invoices/foundry-calendaria.js";
import { listInvoices } from "../invoices/foundry-invoices.js";
import { scheduleWorkspace } from "../ui/schedules.js";
import { openResponseHistory } from "../ui/history-view.js";
import { scheduleManagement } from "./schedule-management.js";
import { worldSchedules } from "./world-schedules.js";
import { issuanceRecords, shareIssuanceRecords } from "../invoices/foundry-issuance.js";
import { createInvoiceService } from "../invoices/invoice-service.js";
import { createIssuanceService } from "../invoices/issuance-service.js";
import { createVault, missingRecipientKeys } from "../invoices/invoice-vault.js";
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

function shareInvoices(repository, service, records, catalog) {
  return (users) =>
    service.runExclusive(async () => {
      if (!isAuthority()) return;
      const images = categoryImages(catalog.historyEntries());
      const needsKeys = (invoice) => users.some((user) => missingRecipientKeys(invoice, user));
      for (const invoice of await listInvoices(repository.read)) {
        if (
          !needsKeys(invoice) &&
          restoreCategoryArtwork(invoice.snapshot, images) === invoice.snapshot
        )
          continue;
        await repository
          .withActorLock(invoice.snapshot.actorId, async () => {
            const document = await repository.freshDocument(invoice.id);
            const latest = await repository.read(document);
            if (!latest || !isAuthority()) return;
            const snapshot = restoreCategoryArtwork(latest.snapshot, images);
            if (snapshot !== latest.snapshot || needsKeys(latest))
              await repository.outcome(document, { ...latest, snapshot });
          })
          .catch(reportError);
      }
      await shareIssuanceRecords(records, repository, users, reportError);
    });
}

function reservations(service, responses) {
  return () =>
    openPaymentReservations(async () => {
      const releaseStatus = await service.runExclusive(releaseAbandonedLocks);
      if (releaseStatus === "ReservationsReleased") observe(responses.catchUp());
      return releaseStatus;
    });
}

function initialize({ catalog, vault, shareWith, responses, list, presenter, showReminder }) {
  return async () => {
    await catalog.initialize().catch(reportError);
    if (!(await vault.register())) return;
    if (game.user.isGM) {
      await organizeInvoiceJournals(isAuthority).catch(reportError);
      await shareWith(game.users.contents);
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

function historyServices(issuance, list, sendReminder, catalog) {
  return {
    list,
    sendReminder,
    catalog,
    series: issuance.listSeries,
    historyRoster: () => historyRoster(issuance),
    async retryHistory(entryId) {
      if (!game.user.isGM) return { error: "Forbidden" };
      const [invoices, roster] = await Promise.all([list(), historyRoster(issuance)]);
      const entry = historyEntries(invoices, {}, roster, true).find((row) => row.id === entryId);
      return entry ? issuance.retryMissing(entry) : { error: "HistoryEntryUnavailable" };
    },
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
  const catalog = createCatalogRuntime(service, isAuthority, {
    sendBatch: issuance.sendBatch,
    queue: schedules.queue,
    save: management.save,
  });
  return runtimeViews({
    vault,
    repository,
    service,
    records,
    issuance,
    calendar,
    schedules,
    management,
    catalog,
  });
}

function runtimeViews(runtime) {
  const { vault, repository, service, records, issuance, calendar, schedules, catalog } = runtime;
  const presenter = createPresenter(vault.read);
  const responses = createResponseHandler(service, vault);
  const shareWith = shareInvoices(repository, service, records, catalog);
  const list = () => listInvoices(vault.read);
  const showReminder = reminderPresenter(presenter.show);
  const ready = initialize({ catalog, vault, shareWith, responses, list, presenter, showReminder });
  const sendReminder = reminderSender(repository, service.runExclusive);
  const historyActions = historyServices(issuance, list, sendReminder, catalog);
  historyActions.listHeld = repository.rolls.list;
  historyActions.correctHeld = (invoiceId, values) => correctHeld(repository, invoiceId, values);
  const series = scheduleWorkspace(runtime.management, catalog, list, (invoiceId, source) =>
    historyActions.openOccurrence(invoiceId, source),
  );
  const views = { service, responses, list, catalog, series };
  const actions = invoiceActions({ ...views, historyActions });
  const whispers = () => registerResponseWhispers(vault.openResponse, actions.manager, list);
  const changed = invoiceChangeHandler(vault, presenter, showReminder);
  const hooks = { ...actions, changed, responses, ready, shareWith, calendar, whispers };
  return {
    ...actions,
    list,
    listSeries: issuance.listSeries,
    issueOccurrence: issuance.issueOccurrence,
    register: () => registerHooks(hooks, schedules),
  };
}
