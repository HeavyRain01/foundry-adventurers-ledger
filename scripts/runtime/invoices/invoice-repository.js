import { INVOICE_STATUS } from "../../domains/transactions/invoices/invoice-options-core.js";
import { needsMigration } from "../../infrastructure/persistence/journals/migration.js";
import {
  currencyRevisions,
  currencyTenders,
  currencyVisible,
} from "../../infrastructure/foundry/currency-setting.js";
import { reportingSettings } from "../../infrastructure/foundry/reporting-currencies.js";
import {
  ownsActor,
  saveInvoice,
  writeInvoice,
} from "../../infrastructure/persistence/foundry-invoices.js";
import {
  applyPaymentStep,
  canApplyPayment,
  paymentState,
} from "../../infrastructure/foundry/foundry-payment.js";
import {
  resolveFoundryLoot,
  resolveRewards,
} from "../../infrastructure/foundry/foundry-rewards.js";
import {
  fetchWorldDocuments,
  tryWorldLock,
  withActorLock,
} from "../../infrastructure/persistence/payment-lock.js";
import {
  CREATED_EVENT,
  appendStatusEvent,
} from "../../domains/transactions/invoices/status-history-core.js";
import { publicScheduleLink } from "../../infrastructure/foundry/calendar/recipient-schedule.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { rollDeliveries } from "../roll-deliveries.js";

const ITEM_ID_LENGTH = 16;

export const isAuthority = () =>
  game.user.isGM && game.users.activeGM?.id === game.user.id && !needsMigration();

async function fetchDocument(documentClass, documentId) {
  const records = await fetchWorldDocuments(documentClass, { _id: documentId });

  return records.find((record) => record.id === documentId);
}

async function issueRecord(vault, snapshot, invoiceId, gameTime) {
  const invoice = appendStatusEvent(
    { snapshot, status: INVOICE_STATUS.PENDING, arrivalToken: crypto.randomUUID() },
    CREATED_EVENT,
    {
      timestamp: Date.now(),
      userId: game.user.id,
      gameTime,
    },
  );

  return saveInvoice(translate("Record"), await vault.encode(invoice), invoiceId);
}

function currentUser() {
  return { isGM: () => game.user.isGM, currentUserId: () => game.user.id };
}

export function createRepository(vault, { capture: captureGameTime, scheduleCalendar }) {
  const rolls = rollDeliveries(vault, captureGameTime, isAuthority);

  return {
    rolls,
    ...currentUser(),
    ...worldClock(captureGameTime, scheduleCalendar),
    isAuthority,
    tenders: currencyTenders,
    exchangeSettings: reportingSettings,
    currencyVisible,
    currencyRevisions,
    paymentState,
    resolveRewards,
    canApplyPayment,
    applyStep: applyPaymentStep,
    ...reservationLocks(),
    actor: (actorId) => game.actors.get(actorId),
    user: (userId) => game.users.get(userId),
    document: (invoiceId) => game.journal.get(invoiceId),
    freshDocument: (invoiceId) => fetchDocument(foundry.documents.JournalEntry, invoiceId),
    freshActor: (actorId) => fetchDocument(foundry.documents.Actor.implementation, actorId),
    owns: ownsActor,
    read: vault.read,
    save: saveRecord(vault, rolls, captureGameTime),
    ...recordIdentifiers(),
    async outcome(document, { id: invoiceId, ...invoice }, options) {
      return writeInvoice(document, await vault.encode(invoice), options);
    },
  };
}

function recordIdentifiers() {
  const makeId = () => crypto.randomUUID();

  return {
    reminderToken: makeId,
    retryKey: makeId,
    itemId: () => makeId().replaceAll("-", "").slice(0, ITEM_ID_LENGTH),
  };
}

function worldClock(captureGameTime, scheduleCalendar) {
  return {
    captureGameTime,
    now: () => Date.now(),
    publicScheduleLink,
    worldSeconds: () => game.time.worldTime,
    scheduleCalendar,
    scheduleKey: () => scheduleCalendar()?.key,
  };
}

function reservationLocks() {
  return {
    withActorLock: (actorId, task) =>
      withActorLock(actorId, translate("PaymentReservation"), isAuthority, task),
    tryIssuanceLock: (scope, task) =>
      isAuthority() && tryWorldLock(scope, translate("IssuanceReservation"), task),
    withIssuanceLock: (scope, task) =>
      withActorLock(scope, translate("IssuanceReservation"), isAuthority, task),
  };
}

function saveRecord(vault, rolls, captureGameTime) {
  return async (snapshot, invoiceId) => {
    if (needsMigration()) return { error: "IssuanceAuthority" };
    if (snapshot.rewards?.some((line) => line.kind === "loot")) {
      snapshot = await resolveFoundryLoot(snapshot);
      if (!snapshot) return { error: "RewardSourceUnavailable" };
      if (!isAuthority()) return { error: "IssuanceAuthority" };
      if (!ownsActor(game.actors.get(snapshot.actorId), game.users.get(snapshot.recipientId)))
        return { error: "InvalidRecipient" };
    }
    if (snapshot.catalog?.rollPlan) return rolls.save(snapshot, invoiceId);

    return issueRecord(vault, snapshot, invoiceId, captureGameTime());
  };
}
