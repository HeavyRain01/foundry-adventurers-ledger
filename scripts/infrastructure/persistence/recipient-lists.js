import { fetchWorldDocuments, withActorLock } from "./payment-lock.js";
import { isGmJournal, invoiceJournalFolder } from "../foundry/journals/foundry-journals.js";
import { MODULE_ID } from "../../core/identity.js";
import { eligibleRecipients } from "./foundry-invoices.js";

const FLAG = "recipientList";

function listFrom(document) {
  if (!document || !isGmJournal(document)) return null;

  const record = document.getFlag(MODULE_ID, FLAG);

  return record?.version === 1
    ? {
        id: document.id,
        name: document.name,
        revision: record.revision,
        pairs: record.pairs,
        selectedOnly: record.selectedOnly === true,
      }
    : null;
}

export function recipientLists() {
  return game.user.isGM
    ? game.journal.contents
        .map(listFrom)
        .filter(Boolean)
        .sort((first, second) => first.name.localeCompare(second.name))
    : [];
}

export function eligiblePair(pair) {
  const actor = game.actors.get(pair.actorId);

  return actor && eligibleRecipients(actor).some((user) => user.id === pair.recipientId);
}

async function persist(document, name, pairs, selectedOnly) {
  if (!pairs) {
    return (await document.delete()) ? {} : { error: "ListChanged" };
  }
  if (!name.trim() || name.length > 100 || !pairs.length || !pairs.every(eligiblePair))
    return { error: "RecipientRequired" };

  const members = pairs.map(({ actorId, recipientId }) => ({
    actorId,
    recipientId,
    actorName: game.actors.get(actorId).name,
    userName: game.users.get(recipientId).name,
  }));
  const record = { version: 1, revision: foundry.utils.randomID(), pairs: members, selectedOnly };
  const attributes = { name: name.trim(), flags: { [MODULE_ID]: { [FLAG]: record } } };

  if (document?.getFlag(MODULE_ID, FLAG)?.versions)
    attributes.flags[MODULE_ID][FLAG]["-=versions"] = null;

  const saved = document
    ? await document.update(attributes)
    : await foundry.documents.JournalEntry.create({
        ...attributes,
        folder: await invoiceJournalFolder("recipients"),
        ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      });

  return saved ? listFrom(saved) : { error: "ListChanged" };
}

export async function writeRecipientList(original, name, pairs, selectedOnly = false) {
  if (!game.user.isGM) return { error: "Forbidden" };
  if (!original) return persist(null, name, pairs, selectedOnly);

  let outcome = { error: "ListChanged" };

  await withActorLock(
    "recipient-list:" + original.id,
    game.i18n.localize("INVOICES.EditRecipientList"),
    () => game.user.isGM,
    async () => {
      const [document] = await fetchWorldDocuments(foundry.documents.JournalEntry, {
        _id: original.id,
      });

      if (listFrom(document)?.revision === original.revision)
        outcome = await persist(document, name, pairs, selectedOnly);
    },
  );

  return outcome;
}

const DEFAULT_LIST = "defaultRecipientList";

export function defaultListId() {
  return game.user.isGM ? game.user.getFlag(MODULE_ID, DEFAULT_LIST) : null;
}

export async function setDefaultList(listId) {
  if (!game.user.isGM) return false;
  if (listId && !recipientLists().some((list) => list.id === listId)) return false;
  if (listId) await game.user.setFlag(MODULE_ID, DEFAULT_LIST, listId);
  else await game.user.unsetFlag(MODULE_ID, DEFAULT_LIST);

  return (defaultListId() ?? "") === listId;
}
