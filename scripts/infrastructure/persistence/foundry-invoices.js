import { RESPONSE_DECISION } from "../../domains/transactions/invoices/invoice-options-core.js";
import { isNative } from "./journals/native-core.js";
import { issuedFields } from "./journals/native-journal.js";
import { MODULE_ID } from "../../core/identity.js";
import { invoiceJournalFolder } from "../foundry/journals/foundry-journals.js";
import { INVOICE_FLAG } from "./journals/journal-records-core.js";
import { publicKeys } from "./invoice-vault.js";
import { sealRecord } from "./sealed-record.js";

const RESPONSE_FLAG = "response";

export function ownsActor(actor, user) {
  return Boolean(
    user &&
      !user.isGM &&
      actor?.id &&
      !actor.isToken &&
      actor.testUserPermission(user, CONST.DOCUMENT_OWNERSHIP_LEVELS.OWNER),
  );
}

export function eligibleRecipients(actor) {
  return game.users.filter((user) => ownsActor(actor, user));
}

export async function listInvoices(read) {
  const records = await Promise.all(game.journal.contents.map(read));

  return records.filter(Boolean).reverse();
}

export async function saveInvoice(name, stored, invoiceId) {
  return foundry.documents.JournalEntry.create(
    {
      ...(invoiceId && { _id: invoiceId }),
      ...issuedFields(stored, name),
      folder: await invoiceJournalFolder("history"),
      flags: { [MODULE_ID]: { [INVOICE_FLAG]: stored } },
    },
    { keepId: Boolean(invoiceId) },
  );
}

export function writeInvoice(document, stored, options) {
  if (!isNative(INVOICE_FLAG, document.getFlag(MODULE_ID, INVOICE_FLAG)))
    throw Error("Migrate this Ledger record first.");

  return document.update(
    {
      [`flags.${MODULE_ID}.${INVOICE_FLAG}`]:
        foundry.data.operators.ForcedReplacement.create(stored),
    },
    options,
  );
}

export async function readResponse(message, openResponse) {
  const sealed = message.getFlag(MODULE_ID, RESPONSE_FLAG);

  if (!sealed || !message.whisper.includes(game.user.id)) return null;

  const response = await openResponse(sealed);

  if (!response?.invoiceId || !Object.values(RESPONSE_DECISION).includes(response.decision))
    return null;

  return { ...response, authorId: message.author?.id, messageId: message.id };
}

export async function submitResponse(
  invoiceId,
  decision,
  content,
  retryKey,
  amounts,
  comment,
  tender,
  tip,
) {
  const gameMasters = game.users.filter((user) => user.isGM);
  const keys = gameMasters.flatMap((user) => publicKeys(user).map(([, publicKey]) => publicKey));

  if (!keys.length) return null;

  const sealed = await sealRecord(
    { invoiceId, decision, retryKey, amounts, comment, tender, tip },
    keys,
  );

  return foundry.documents.ChatMessage.create(
    {
      content,
      author: game.user.id,
      whisper: gameMasters.map((user) => user.id),
      flags: { [MODULE_ID]: { [RESPONSE_FLAG]: sealed } },
    },
    decision === RESPONSE_DECISION.VIEW ? { notify: false, scroll: false } : {},
  );
}

export function loadResponses() {
  const { ChatMessage } = foundry.documents;

  return ChatMessage.database.get(ChatMessage, { query: {} }, game.user);
}
