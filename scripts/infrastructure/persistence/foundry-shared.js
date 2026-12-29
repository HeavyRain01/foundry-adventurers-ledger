import { DELIVERY_OPTION } from "../../domains/notifications/notification-options-core.js";
import { supportedShared } from "../../domains/transactions/shared/terms/shared-quote-core.js";
import { SHARED_FLAG } from "./journals/journal-records-core.js";
import { MODULE_ID } from "../../core/identity.js";
import { invoiceJournalFolder, isGmJournal } from "../foundry/journals/foundry-journals.js";
import { publicKeys } from "./invoice-vault.js";
import { sealRecord } from "./sealed-record.js";

export const SHARED_ACTION = "sharedAction";

export function sharedEnvelope(document) {
  return document?.getFlag(MODULE_ID, SHARED_FLAG);
}

function keysFor(users) {
  return users.flatMap((user) => publicKeys(user).map(([keyId, key]) => ({ keyId, key })));
}

export function gmUsers() {
  return game.users.filter((user) => user.isGM);
}

function audience(record) {
  const managers = gmUsers();
  const addressed = new Set(record.shares.map((share) => share.recipientId));
  const players =
    record.deferredQuote || (record.timer && record.issuedAt == null)
      ? []
      : game.users.filter((user) => !user.isGM && addressed.has(user.id));

  return { managers: keysFor(managers), players: keysFor(players) };
}

function keyList({ managers, players }) {
  return [...managers, ...players].map(({ keyId }) => keyId).sort();
}

export function needsKeys(record, document) {
  return (
    JSON.stringify(keyList(audience(record))) !== JSON.stringify(sharedEnvelope(document)?.keys)
  );
}

function playerRecord({ plans, tenders, activeWrite, notices, initialBalance, ...record }) {
  const { snapshot } = record;
  const rewards = snapshot.rewards.map(({ data: source, ...line }) => ({
    ...line,
    img: line.img ?? source?.img,
  }));
  const exchange = snapshot.exchange && { ...snapshot.exchange, grants: undefined };

  return { ...record, snapshot: { ...snapshot, rewards, ...(exchange && { exchange }) } };
}

async function targetedNotices({ notices = [], id: quoteId, revision }) {
  const messages = [];

  for (const note of notices) {
    const users = note.targets.map((target) => game.users.get(target.recipientId)).filter(Boolean);
    const keys = keysFor(users).map(({ key }) => key);

    if (keys.length) messages.push(await sealRecord({ id: quoteId, revision, note }, keys));
  }

  return messages;
}

async function personalNotices(record, envelope, vault) {
  const messages = await Promise.all((envelope.messages ?? []).map(vault.openParty));

  return messages
    .filter((entry) => entry?.id === record.id && entry.revision === record.revision)
    .map((entry) => entry.note);
}

function privateWallets(record) {
  if (record.status === "paid") return record.plans ?? [];
  if (record.status !== "pending" || !record.tenders) return [];

  return record.shares
    .filter((share) => record.votes.includes(share.recipientId))
    .map(({ actorId, recipientId }) => ({
      actorId,
      recipientId,
      tender: record.tenders[actorId],
    }));
}

async function receipts(record) {
  const values = [];

  for (const plan of privateWallets(record)) {
    if (!plan.receipt && !plan.tender) continue;

    const user = game.users.get(plan.recipientId);
    const keys = user && keysFor([user]).map((entry) => entry.key);

    if (!keys?.length) continue;

    const { id: quoteId, revision } = record;

    values.push(
      await sealRecord(
        {
          id: quoteId,
          revision,
          actorId: plan.actorId,
          receipt: plan.receipt,
          tender: plan.tender,
        },
        keys,
      ),
    );
  }

  return values;
}

async function encode(record) {
  const keys = audience(record);

  if (!keys.managers.length) throw Error("No registered Ledger GM");

  const manager = await sealRecord(
    record,
    keys.managers.map(({ key }) => key),
  );
  const party = keys.players.length
    ? await sealRecord(
        playerRecord(record),
        keys.players.map(({ key }) => key),
      )
    : null;

  return {
    manager,
    party,
    keys: keyList(keys),
    messages: await targetedNotices(record),
    receipts: await receipts(record),
  };
}

export async function readSharedDocument(document, vault) {
  const envelope = sharedEnvelope(document);

  if (!envelope || !isGmJournal(document)) return null;

  const payload = game.user.isGM ? envelope.manager : envelope.party;

  if (!payload) return null;

  const record = await vault.openParty(payload);

  if (record?.id !== document.id || !supportedShared(record)) return null;
  if (!game.user.isGM && !record.shares.some((share) => share.recipientId === game.user.id))
    return null;
  if (!game.user.isGM) {
    record.notices = await personalNotices(record, envelope, vault);

    const entries = await Promise.all((envelope.receipts ?? []).map(vault.openParty));

    record.receipts = entries.filter(
      (row) => row?.id === record.id && row.revision === record.revision,
    );
  }

  return record;
}

export async function saveSharedDocument(document, record, name, authority, publishing, reminding) {
  const envelope = await encode(record);

  if (document) {
    if (!authority()) return false;

    return document.update(
      {
        [`flags.${MODULE_ID}.${SHARED_FLAG}`]:
          foundry.data.operators.ForcedReplacement.create(envelope),
      },
      { [DELIVERY_OPTION.ISSUED]: publishing, [DELIVERY_OPTION.REMINDER]: reminding },
    );
  }

  const folder = await invoiceJournalFolder("history");

  if (!authority()) return false;

  return foundry.documents.JournalEntry.create(
    {
      _id: record.id,
      name,
      folder,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      flags: { [MODULE_ID]: { [SHARED_FLAG]: envelope } },
    },
    { keepId: true },
  );
}

export async function sendSharedAction(action, content, roll) {
  const managers = gmUsers();
  const keys = keysFor(managers);

  if (!keys.length) return null;

  const sealed = await sealRecord(
    action,
    keys.map(({ key }) => key),
  );

  return foundry.documents.ChatMessage.create(
    {
      ...(roll ?? { content, whisper: managers.map((user) => user.id) }),
      author: game.user.id,
      flags: { [MODULE_ID]: { [SHARED_ACTION]: sealed } },
    },
    { notify: !!roll, scroll: !!roll },
  );
}
