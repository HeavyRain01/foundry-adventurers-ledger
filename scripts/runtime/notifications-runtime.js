import { createArrivalController } from "../controllers/arrival-controller.js";
import { createReminderController } from "../controllers/reminder-controller.js";
import { legacyReminderController } from "../controllers/legacy-reminder-controller.js";
import { createArrivalService } from "../domains/notifications/arrival-service.js";
import {
  reminderSender,
  sendMassReminders,
  sendSharedReminder,
} from "../domains/notifications/reminder-service.js";
import { createReminderRecorder } from "../domains/transactions/invoices/record-reminder-service.js";
import { observe } from "../infrastructure/foundry/client-messages.js";
import {
  currentGM,
  isGM,
  viewer,
  playChime,
  registerNotificationHooks,
  whisper,
} from "../infrastructure/foundry/foundry-notifications.js";
import {
  browserCheckpoint,
  receipts,
  saveReceipts,
} from "../infrastructure/persistence/notification-receipts.js";
import { readResponse } from "../infrastructure/persistence/foundry-invoices.js";
import { sharedEnvelope } from "../infrastructure/persistence/foundry-shared.js";
import { bindWhisper, playerNotices, whisperContent } from "../ui/notifications/invoice-notice.js";
import { renderResponseWhisper } from "../ui/notifications/response-whisper.js";

function reminderDialogs({ repository, service, shared }) {
  const record = createReminderRecorder(repository, service.runExclusive);
  const send = reminderSender(record, {
    now: Date.now,
    captureGameTime: () => repository.captureGameTime(),
    reminderToken: repository.reminderToken,
  });

  return {
    single: (invoiceId) => createReminderController(currentGM(), (draft) => send(invoiceId, draft)),
    shared: (quote) =>
      createReminderController(currentGM(), (draft) =>
        sendSharedReminder(quote, draft, shared.submit),
      ),
    mass(targets) {
      const current = currentGM();
      const sendBatch = (draft, rows) => sendMassReminders(rows, draft, send, current);

      return createReminderController(current, sendBatch, targets);
    },
  };
}

function arrivals({ vault, shared }, actions) {
  const read = (document) =>
    sharedEnvelope(document) ? shared.read(document) : vault.read(document);
  const repository = { read, viewer, isGM, receipts, saveReceipts, list: actions.list };
  const sendWhisper = async (group, current) => {
    const content = await whisperContent(group);

    if (current()) await whisper(group, content);
  };
  let session;

  return () => {
    if (!session?.current()) {
      const view = playerNotices({ ...actions, shared }, playChime);

      session = createArrivalController(
        createArrivalService(repository),
        { ...view, whisper: sendWhisper },
        observe,
      );
    }

    return session;
  };
}

function register(runtime, actions) {
  const session = arrivals(runtime, actions);

  registerNotificationHooks({
    issued: (...args) => session().issued(...args),
    shared: sharedEnvelope,
    arrival: (ids, element) => bindWhisper(element, ids, session().visit),
    async response(message, element, current) {
      const response = await readResponse(message, runtime.vault.openResponse);

      if (!current() || !response || response.decision === "view") return;
      await renderResponseWhisper(response, element, actions.openOccurrence, current);
    },
  });

  return () => session().resume();
}

export function notificationsRuntime(runtime, list, reopen) {
  const current = (recipientId) => {
    const user = viewer();

    return !!recipientId && user.id === recipientId && user.isGM === false;
  };
  const reminders = reminderDialogs(runtime);

  runtime.shared.reminders = reminders;

  return {
    reminders,
    showReminder: legacyReminderController({ current, checkpoint: browserCheckpoint }, reopen),
    register: (manager, openOccurrence) =>
      register(runtime, { manager, openOccurrence, list, reopen }),
  };
}
