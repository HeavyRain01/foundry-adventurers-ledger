import {
  SharedStatus,
  SharedAction,
} from "../../domains/transactions/shared/shared-options-core.js";
import { SHARED_REMINDER } from "../../domains/notifications/notification-options-core.js";
import { JOURNAL_EVENT } from "../../infrastructure/foundry/history-hooks.js";
import {
  pendingResponse,
  replayShared,
} from "../../domains/transactions/shared/shared-replay-service.js";
import { playerDie, observedDie } from "./shared-roll-chat.js";
import { MODULE_ID } from "../../core/identity.js";
import { loadResponses } from "../../infrastructure/persistence/foundry-invoices.js";
import {
  needsKeys,
  sendSharedAction,
  sharedEnvelope,
  SHARED_ACTION,
} from "../../infrastructure/persistence/foundry-shared.js";
import { createSharedQuoteService } from "../../domains/transactions/shared/shared-quote-service.js";
import { sharedNotice } from "../../domains/transactions/shared/split/shared-pending-core.js";
import { prepareGroup } from "../../domains/transactions/issuance/issuance-service.js";
import { resolveSchedule } from "../../domains/scheduling/schedule-core.js";
import { observe, reportError, translate } from "../../infrastructure/foundry/client-messages.js";
import { sharedWindows } from "../../ui/shared/shared-window.js";
import { sharedRepository } from "./shared-repository.js";
import { finishShared } from "./shared-settlement.js";

function command(record, type, fields = {}) {
  return { ...fields, type, quoteId: record.id, revision: record.revision };
}

async function manageRecord(repository, record, type, draft) {
  let saved = false;

  await repository.withIssuanceLock("shared:" + record.id, async () => {
    const current = await repository.readShared(record.id);

    if (!current || current.revision !== record.revision || !repository.isAuthority()) return;
    if (type === "keys") {
      if (!needsKeys(current, repository.document(current.id))) return;
    } else {
      if (current.status !== SharedStatus.PENDING) return;
      if (type === "cancelQuote") current.status = SharedStatus.CANCELLED;
      else {
        const notice = sharedNotice(
          current,
          command(record, type),
          repository.access(game.user.id),
          draft,
          { timestamp: Date.now(), gameTime: repository.captureGameTime() },
        );

        if (!notice) return;
        current.notices ??= [];
        current.notices.push({ ...notice, alertToken: crypto.randomUUID() });
      }
      current.revision++;
    }
    saved = await repository.saveShared(current, record.revision);
  });

  return saved;
}

function sharedActions(repository, service, invoices) {
  async function issue(quote, pairs, settings, draft) {
    const prepared = await prepareGroup(invoices, quote.details, pairs, quote.snapshot);

    if (prepared.error) return prepared;

    const timer = draft ? resolveSchedule(repository.scheduleCalendar(), draft) : undefined;

    if (timer?.error) return timer;

    return service.issue(
      { ...prepared, ...settings, id: foundry.utils.randomID() },
      game.user.id,
      timer,
    );
  }

  async function submit(record, type, fields = {}) {
    const action = command(record, type, fields);
    const roll = type === SharedAction.ROLL_LOOT ? await playerDie(record, action) : undefined;

    if (!game.user.isGM) return sendSharedAction(action, translate("Shared.Response"), roll);
    if (!repository.isAuthority()) return null;
    if (["check", "resume"].includes(type)) return finishShared(repository, record, type);
    if (["cancelQuote", SHARED_REMINDER].includes(type))
      return manageRecord(repository, record, type, fields);

    const score = roll?.rolls[0].total;

    if (roll) await foundry.documents.ChatMessage.create(roll);

    const saved = await service.submit(action, game.user.id, score);

    if (saved?.status === SharedStatus.SETTLING) await finishShared(repository, saved, "start");

    return saved;
  }

  return { issue, submit, list: repository.list, captureGameTime: repository.captureGameTime };
}

async function receive(repository, service, vault, message, creatorId) {
  const sealed = message.getFlag(MODULE_ID, SHARED_ACTION);
  const author = message.author;

  if (
    !sealed ||
    !repository.isAuthority() ||
    !author ||
    author.isGM ||
    author.id !== creatorId ||
    !message.whisper.includes(game.user.id)
  )
    return;

  const action = await vault.openResponse(sealed);

  if (!action || !/^[a-zA-Z0-9]{16}$/.test(action.quoteId)) return;

  const current = await repository.read(repository.document(action.quoteId));

  if (!pendingResponse(current, action)) return;

  const saved = await service.submit(action, author.id, observedDie(message));

  if (saved?.status === SharedStatus.SETTLING) await finishShared(repository, saved, "start");
}

async function scan(repository, service, keys) {
  if (!repository.isAuthority()) return;
  for (const record of await repository.list()) {
    if (keys && needsKeys(record, repository.document(record.id)))
      await manageRecord(repository, record, "keys");
    if ([SharedStatus.SCHEDULED, SharedStatus.PAUSED].includes(record.status))
      await service.submit(command(record, "due"), game.user.id);
  }
}

function registerChanges(repository, windows) {
  async function changed(document) {
    if (!game.ready || !sharedEnvelope(document)) return;

    const record = await repository.read(document);

    if (record) await windows.refresh(record);
    Hooks.callAll(MODULE_ID + ".sharedChanged", document.id);
  }

  for (const hook of [JOURNAL_EVENT.CREATE, JOURNAL_EVENT.UPDATE])
    Hooks.on(hook, (document) => observe(changed(document)));
}

export function createSharedRuntime(base, vault, invoices) {
  const repository = sharedRepository(base, vault);
  const service = createSharedQuoteService(repository);
  const actions = sharedActions(repository, service, invoices);
  const windows = sharedWindows(actions, repository.scheduleCalendar);
  let queue = Promise.resolve();

  function enqueue(task) {
    queue = queue.then(task).catch(reportError);

    return queue;
  }

  const receiveAction = (message, creatorId) =>
    receive(repository, service, vault, message, creatorId);
  const catchUp = () =>
    enqueue(async () => {
      await scan(repository, service, true);
      if (!repository.isAuthority()) return;
      if (game.journal.some((entry) => sharedEnvelope(entry)))
        await replayResponses(repository, vault, enqueue);
    });
  const register = () =>
    registerSharedHooks({ repository, windows, service, receiveAction, catchUp, enqueue });

  async function ready() {
    await catchUp();
    if (!game.user.isGM)
      for (const record of await repository.list()) await windows.refresh(record, true);
  }

  return Object.assign(actions, { register, ready, catchUp, ...windowAccess(windows, repository) });
}

function registerSharedHooks({ repository, windows, service, receiveAction, catchUp, enqueue }) {
  registerChanges(repository, windows);
  Hooks.on("createChatMessage", (message, options, creatorId) => {
    if (message.getFlag(MODULE_ID, SHARED_ACTION)) enqueue(() => receiveAction(message, creatorId));
  });
  Hooks.on("userConnected", (user) => {
    if (user.isGM) catchUp();
  });
  Hooks.on("updateActor", (actor, changes) => {
    if (changes.ownership) enqueue(() => scan(repository, service, false));
  });
  Hooks.on("updateUser", (user, changes) => {
    if (changes.flags?.[MODULE_ID]?.publicKeys) enqueue(() => scan(repository, service, true));
  });
  Hooks.on("updateWorldTime", () => enqueue(() => scan(repository, service, false)));
}

async function replayResponses(repository, vault, enqueue) {
  const messages = (await loadResponses()).filter((message) =>
    message.getFlag(MODULE_ID, SHARED_ACTION),
  );

  messages.sort((first, second) => first.timestamp - second.timestamp);

  const process = (batch) =>
    replayShared(repository, batch, (service, message) =>
      receive(repository, service, vault, message, message.author?.id),
    );
  const pending = await process(messages);

  if (!pending.length) return;
  setTimeout(
    () =>
      enqueue(async () => {
        if ((await process(pending)).length) console.warn(MODULE_ID, translate("ReservationHelp"));
      }),
    15000,
  );
}

function windowAccess(windows, repository) {
  async function openById(quoteId, opener) {
    const record = await repository.read(repository.document(quoteId));

    if (record) return windows.open(record, opener);
    ui.notifications.warn(translate("HistoryEntryUnavailable"));
  }

  return { open: windows.open, openById, read: repository.read };
}
