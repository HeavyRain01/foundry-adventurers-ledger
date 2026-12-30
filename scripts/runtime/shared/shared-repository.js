import { SharedStatus } from "../../domains/transactions/shared/shared-options-core.js";
import { rollInputs } from "../roll-deliveries.js";
import { settlementTerms } from "../../domains/transactions/shared/shared-settlement-core.js";
import { postLootReset, postRoll } from "./shared-roll-chat.js";
import { SHARED_FLAG } from "../../infrastructure/persistence/journals/journal-records-core.js";
import {
  readSharedDocument,
  saveSharedDocument,
  sharedEnvelope,
} from "../../infrastructure/persistence/foundry-shared.js";
import { cachedRecordReader } from "../../infrastructure/persistence/record-read-cache.js";
import { visibleRewardSource } from "../../infrastructure/foundry/foundry-rewards.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

function permissions(repository, userId) {
  const calendar = repository.scheduleCalendar();

  return {
    userId,
    userName: repository.user(userId)?.name,
    isGM: repository.user(userId)?.isGM === true,
    now: calendar?.now() ?? repository.worldSeconds(),
    key: calendar?.key,
    ownsActor: (recipientId, actorId) =>
      repository.owns(repository.actor(actorId), repository.user(recipientId)),
    paymentState: (actorId) =>
      repository.actor(actorId) && repository.paymentState(repository.actor(actorId)),
    makeId: () => foundry.utils.randomID(),
    sourcesAvailable: (snapshot) =>
      snapshot.rewards.every(
        (line) => !line.sourceId?.startsWith("Item.") || game.items.has(line.sourceId.slice(5)),
      ),
  };
}

async function sources(record) {
  const terms =
    record.status === SharedStatus.SETTLING || record.plans
      ? settlementTerms(record)
      : record.snapshot;

  for (const reward of terms.rewards) {
    if (reward.sourceId && !(await visibleRewardSource(reward.sourceId))) return false;
  }

  return true;
}

async function rollD100(count) {
  const dice = [];

  for (let index = 0; index < count; index++) {
    const roll = await new foundry.dice.Roll("1d100").evaluate();

    dice.push(roll);
  }

  return dice;
}

function sharedReader(repository, vault) {
  const cached = cachedRecordReader((envelope, document) => readSharedDocument(document, vault));

  function read(document) {
    const envelope = sharedEnvelope(document);

    return envelope ? cached(document, SHARED_FLAG, envelope) : null;
  }

  return {
    read,
    readShared: async (quoteId) => read(await repository.freshDocument(quoteId)),
    async list() {
      const entries = game.journal.filter((entry) => sharedEnvelope(entry));

      return (await Promise.all(entries.map(read))).filter(Boolean);
    },
  };
}

function stamp(repository, record, prior, plans) {
  const timestamp = Date.now();
  const gameTime = repository.captureGameTime();
  const next = { ...record, updatedAt: timestamp };
  const reset = next.lootResets?.at(-1);

  if (reset?.revision === record.revision && !reset.timestamp)
    Object.assign(reset, { timestamp, gameTime });
  if (prior?.votes.length !== record.votes.length) {
    next.approvedAt = record.votes.map(
      (userId) =>
        prior?.approvedAt?.find((entry) => entry.userId === userId) ?? {
          userId,
          timestamp,
          gameTime,
        },
    );
  }
  if (plans) next.plans = plans;
  if (!prior) next.createdAt = timestamp;
  if (record.status === SharedStatus.PENDING && prior?.status !== SharedStatus.PENDING) {
    next.issuedAt = record.issuedAt ?? repository.worldSeconds();
    next.issue = { timestamp, gameTime };
  }
  if (record.status === "paid" && prior?.status !== "paid") next.settled = { timestamp, gameTime };

  return next;
}

async function save(repository, reader, record, expected, plans) {
  const document = await repository.freshDocument(record.id);
  const prior = document && (await reader.read(document));

  if ((document && !prior) || (prior?.revision ?? null) !== expected) return false;

  const publishing =
    record.status === SharedStatus.PENDING && prior?.status !== SharedStatus.PENDING;

  if (publishing || plans || !prior) {
    const valid = await sources(record);

    if (
      !valid ||
      !record.shares.every((row) =>
        repository.owns(repository.actor(row.actorId), repository.user(row.recipientId)),
      )
    ) {
      if (!publishing || !prior?.timer || prior.status === SharedStatus.PAUSED) return false;
      record.status = SharedStatus.PAUSED;
      delete record.issuedAt;
    }
  }

  const next = stamp(repository, record, prior, plans);

  if (publishing && next.status === SharedStatus.PENDING) next.arrivalToken = crypto.randomUUID();

  return saveSharedDocument(
    document,
    next,
    translate("Shared.Title"),
    repository.isAuthority,
    publishing && next.status === SharedStatus.PENDING,
    next.notices?.length > (prior?.notices?.length ?? 0),
  );
}

export function sharedRepository(repository, vault) {
  const reader = sharedReader(repository, vault);

  return {
    ...repository,
    ...reader,
    rollD100,
    rollInputs,
    postRoll,
    postLootReset,
    verifySources: sources,
    access: (userId) => permissions(repository, userId),
    saveShared: (record, expected, plans) => save(repository, reader, record, expected, plans),
  };
}
