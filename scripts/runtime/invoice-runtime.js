import { LOCALE_PREFIX, MODULE_ID } from "../core/identity.js";
import { calendariaTriggers } from "../invoices/foundry-calendaria.js";
import { listInvoices, loadResponses, readResponse } from "../invoices/foundry-invoices.js";
import { issuanceRecords, shareIssuanceRecords } from "../invoices/foundry-issuance.js";
import { createInvoiceService } from "../invoices/invoice-service.js";
import { createIssuanceService } from "../invoices/issuance-service.js";
import { createVault, KEY_FLAG, missingRecipientKeys } from "../invoices/invoice-vault.js";
import { releaseAbandonedLocks } from "../invoices/payment-lock.js";
import { reminderSender } from "../invoices/reminder-service.js";
import { organizeInvoiceJournals } from "../journals/foundry-journals.js";
import { INVOICE_FLAG } from "../journals/journal-records-core.js";
import { openComposer } from "../ui/composer.js";
import { openCurrencyEditor } from "../ui/currency-editor.js";
import { addInvoiceActions, observe, reportError, translate } from "../ui/dialogs.js";
import { groupedIssuanceViews } from "../ui/grouped-issuance.js";
import { openHistory, openStatistics } from "../ui/history.js";
import { statusText } from "../ui/invoice-windows.js";
import { managerOpener } from "../ui/manager.js";
import { openPaymentReservations } from "../ui/payment-reservations.js";
import { createCatalogRuntime } from "./catalog-runtime.js";
import { canRespond, createPresenter } from "./invoice-presenter.js";
import { createRepository, isAuthority } from "./invoice-repository.js";
import { reminderPresenter } from "./reminder-presenter.js";

function createResponseHandler(service, vault) {
  let incoming = Promise.resolve();
  async function read(message, creatorId) {
    if (!isAuthority()) return;
    const response = await readResponse(message, vault.openResponse);
    if (response && (!creatorId || response.authorId === creatorId)) {
      return service.enqueue(response);
    }
  }

  function receive(message, creatorId) {
    const next = incoming.then(() => read(message, creatorId));
    incoming = next.catch(() => {});
    return next;
  }

  async function catchUp() {
    if (!isAuthority()) return;
    const messages = await loadResponses();
    for (const message of messages.sort((first, second) => first.timestamp - second.timestamp))
      await receive(message).catch(reportError);
  }
  return { receive, catchUp };
}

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

function registerHooks({ actions, changed, responses, ready, shareWith, calendar }) {
  Hooks.on("renderSettings", (application, element) => {
    observe(addInvoiceActions(element, actions));
  });
  Hooks.on("createJournalEntry", (document) => observe(changed(document)));
  Hooks.on("updateJournalEntry", (document, updates) => {
    if (updates.flags?.[MODULE_ID]?.[INVOICE_FLAG]) observe(changed(document));
  });
  Hooks.on("createChatMessage", (message, options, userId) => {
    observe(responses.receive(message, userId));
  });
  Hooks.on("updateUser", (user, updates) => {
    if (game.ready && updates.flags?.[MODULE_ID]?.[KEY_FLAG]) observe(shareWith([user]));
  });
  Hooks.on("userConnected", (user) => {
    if (user.isGM) observe(responses.catchUp());
  });
  Hooks.on("calendaria.eventTriggered", (event) => {
    observe(
      calendar.triggered(event).then((outcome) => {
        if (outcome?.error) ui.notifications.warn(translate(outcome.error));
      }),
    );
  });
  Hooks.once("ready", () => observe(ready()));
}

function shareInvoices(repository, service, records) {
  return (users) =>
    service.runExclusive(async () => {
      if (!isAuthority()) return;
      for (const invoice of await listInvoices(repository.read)) {
        if (!users.some((user) => missingRecipientKeys(invoice, user))) continue;
        await repository
          .withActorLock(invoice.snapshot.actorId, async () => {
            const document = await repository.freshDocument(invoice.id);
            const latest = await repository.read(document);
            if (!latest || !isAuthority()) return;
            if (users.some((user) => missingRecipientKeys(latest, user)))
              await repository.outcome(document, latest);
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

function initialize({ vault, shareWith, responses, list, presenter, showReminder }) {
  return async () => {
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

function invoiceActions({ service, responses, list, historyActions, groupedViews, catalog }) {
  const compose = () =>
    globalThis.isSecureContext
      ? openComposer(service)
      : ui.notifications.warn(`${LOCALE_PREFIX}.SecureContext`, { localize: true });
  const history = async () => openHistory(await list(), canRespond, historyActions);
  const configuration = {
    currencies: openCurrencyEditor,
    reservations: reservations(service, responses),
  };
  return {
    compose,
    catalog: catalog.open,
    history,
    statistics: async () => openStatistics(await list()),
    ...configuration,
    manager: managerOpener(
      { service, catalog, list, canRespond, historyActions, ...groupedViews },
      configuration,
    ),
  };
}

export function createInvoiceRuntime(captureGameTime) {
  const vault = createVault();
  const repository = createRepository(vault, captureGameTime);
  const service = createInvoiceService(repository);
  const records = issuanceRecords(vault);
  const issuance = createIssuanceService(records, repository, service);
  const calendar = calendariaTriggers(records, repository, issuance.listSeries);
  const presenter = createPresenter(vault.read);
  const responses = createResponseHandler(service, vault);
  const shareWith = shareInvoices(repository, service, records);
  const list = () => listInvoices(vault.read);
  const showReminder = reminderPresenter(presenter.show);
  const ready = initialize({ vault, shareWith, responses, list, presenter, showReminder });
  const catalog = createCatalogRuntime(service);
  const groupedViews = groupedIssuanceViews(issuance, calendar, list, catalog, service.preview);
  const sendReminder = reminderSender(repository, service.runExclusive);
  const historyActions = { reopen: presenter.show, sendReminder };
  const dependencies = { service, responses, list, catalog, groupedViews };
  const actions = invoiceActions({ ...dependencies, historyActions });
  const changed = invoiceChangeHandler(vault, presenter, showReminder);
  return {
    ...actions,
    list,
    listSeries: issuance.listSeries,
    issueOccurrence: issuance.issueOccurrence,
    register: () => registerHooks({ actions, changed, responses, ready, shareWith, calendar }),
  };
}
