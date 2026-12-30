import { DELIVERY_OPTION } from "../domains/notifications/notification-options-core.js";
import { issuedFields } from "../infrastructure/persistence/journals/native-journal.js";
import { MODULE_ID } from "../core/identity.js";
import { invoiceJournalFolder } from "../infrastructure/foundry/journals/foundry-journals.js";
import { INVOICE_FLAG } from "../infrastructure/persistence/journals/journal-records-core.js";
import { resolvedRollInvoice } from "../domains/transactions/issuance/roll-delivery-core.js";
import {
  CREATED_EVENT,
  appendStatusEvent,
} from "../domains/transactions/invoices/status-history-core.js";
import { ownsActor } from "../infrastructure/persistence/foundry-invoices.js";
import { translate } from "../infrastructure/foundry/client-messages.js";

const HOLD = "pendingRoll";

export async function rollInputs(snapshot) {
  const rolls = [];

  for (const { name, formula } of snapshot.catalog.rollPlan.formulas) {
    try {
      const evaluated = await new foundry.dice.Roll(formula).evaluate();

      rolls.push([name, Number.isFinite(evaluated.total) ? evaluated.total : null]);
    } catch {
      rolls.push([name, null]);
    }
  }

  return Object.fromEntries(rolls);
}

async function checkpoint(vault, snapshot, invoiceId) {
  const rolls = await rollInputs(snapshot);
  const pending = { snapshot, rolls };
  const stored = await vault.encodeGM(pending, HOLD);
  const document = await foundry.documents.JournalEntry.create(
    {
      _id: invoiceId,
      name: translate("Record"),
      folder: await invoiceJournalFolder("history"),
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      flags: { [MODULE_ID]: { [HOLD]: stored } },
    },
    { keepId: true },
  );

  if (!document) throw Error("Could not checkpoint invoice rolls.");

  return { document, pending };
}

export function rollDeliveries(vault, clock, authority) {
  const readHold = (document) => vault.readGM(document, HOLD);
  const complete = (...args) => completeRoll({ vault, clock, authority }, ...args);

  return {
    readHold,
    complete,
    async save(snapshot, invoiceId = foundry.utils.randomID()) {
      if (!authority()) return { error: "IssuanceAuthority" };

      const { document, pending } = await checkpoint(vault, snapshot, invoiceId);
      const outcome = await complete(document, pending);

      if (outcome.held && snapshot.series) ui.notifications.warn(translate("HeldRoll"));

      return outcome;
    },
    async list() {
      if (!game.user.isGM) return [];

      const records = await Promise.all(
        game.journal.map(async (document) => {
          const pending = await readHold(document);

          return pending && { ...pending, id: document.id };
        }),
      );

      return records.filter(Boolean);
    },
  };
}

async function completeRoll({ vault, clock, authority }, document, pending, corrections) {
  if (!authority()) return { error: "IssuanceAuthority" };

  const snapshot = resolvedRollInvoice(pending.snapshot, pending.rolls, corrections);

  if (!snapshot) return { id: document.id, held: true };
  if (!ownsActor(game.actors.get(snapshot.actorId), game.users.get(snapshot.recipientId)))
    return { id: document.id, held: true };

  const invoice = appendStatusEvent(
    { snapshot, status: "pending", arrivalToken: crypto.randomUUID() },
    CREATED_EVENT,
    {
      timestamp: Date.now(),
      userId: game.user.id,
      gameTime: clock(),
    },
  );
  const encoded = await vault.encode(invoice);

  if (!authority()) return { error: "IssuanceAuthority" };

  const saved = await document.update(
    {
      ...issuedFields(encoded, translate("Record")),
      [`flags.${MODULE_ID}.${INVOICE_FLAG}`]:
        foundry.data.operators.ForcedReplacement.create(encoded),
      [`flags.${MODULE_ID}.-=${HOLD}`]: null,
    },
    { [DELIVERY_OPTION.ISSUED]: true },
  );

  if (!saved) throw Error("Could not issue the checkpointed invoice.");

  return { id: saved.id };
}

export async function correctHeld(repository, invoiceId, values) {
  let outcome = { error: "IssuanceAuthority" };

  if (!repository.isAuthority()) return outcome;
  await repository.withIssuanceLock("issuance:" + invoiceId, async () => {
    const document = await repository.freshDocument(invoiceId);
    const pending = await repository.rolls.readHold(document);

    outcome = pending
      ? await repository.rolls.complete(document, pending, values)
      : { error: "HistoryEntryUnavailable" };
  });

  return outcome;
}
