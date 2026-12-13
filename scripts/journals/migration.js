import { MODULE_ID, LOCALE_PREFIX } from "../core/identity.js";
import { withActorLock, fetchWorldDocuments } from "../invoices/payment-lock.js";
import { encodeNative, decodeNative, journalTypes } from "./native-core.js";
import { issuedFields } from "./native-journal.js";

const pendingCheck = "pendingJournalCheck";
const active = () => game.user.isGM && game.users.activeGM?.id === game.user.id;
const typesOf = (doc) => journalTypes.filter((type) => doc.getFlag(MODULE_ID, type) != null);
const local = (key, values) => game.i18n.format(LOCALE_PREFIX + "." + key, values ?? {});
export function needsMigration() {
  return game.journal.some((doc) => {
    const flags = doc.flags[MODULE_ID];
    return (
      flags?.[pendingCheck] ||
      (flags && journalTypes.some((type) => flags[type] != null && typeof flags[type] !== "string"))
    );
  });
}

function attributes(doc, type, stored) {
  const record = decodeNative(type, stored);
  const fields =
    type === "invoice"
      ? issuedFields(stored, local("Record"))
      : { name: record.name || doc.name, ownership: { default: 0 } };
  if (fields.pages) {
    fields.pages = [
      ...doc.pages.map((page) => page.toObject()),
      ...fields.pages.map((page) => ({ ...page, _id: foundry.utils.randomID() })),
    ];
  }
  return { ...fields, [`flags.${MODULE_ID}.${type}`]: stored };
}

export async function planMigration(vault, documents = game.journal.contents) {
  if (!active()) throw Error("Only the active GM can migrate Ledger records.");
  const plans = [];
  for (const doc of documents) {
    const types = typesOf(doc);
    const check = doc.getFlag(MODULE_ID, pendingCheck);
    if (!types.length && !check) continue;
    if (types.length !== 1) throw Error("Conflicting Ledger record types.");
    const [type] = types;
    const raw = doc.getFlag(MODULE_ID, type);
    const record = await vault.readGM(doc, type);
    if (!record) throw Error("Unreadable Ledger record " + doc.id);
    if (typeof raw === "string") {
      if (check) {
        await verify(doc, type, check);
        plans.push({ id: doc.id, type, check });
      }
      continue;
    }
    const stored = encodeNative(type, record);
    const changes = attributes(doc, type, stored);
    const digest = await fingerprint(doc.id, type, stored, changes);
    plans.push({ id: doc.id, type, changes, check: digest, original: JSON.stringify(raw) });
  }
  return plans;
}

// Keep a check on the entry until a fresh server read verifies it. A crash
// after the update resumes verification without recreating any pages.
async function fingerprint(documentId, type, stored, { name, ownership, pages }) {
  const members = Object.entries(ownership).sort();
  const pageIds = type === "invoice" ? pages.map((page) => page._id).sort() : [];
  const bytes = new TextEncoder().encode(
    JSON.stringify([documentId, type, stored, name, members, pageIds]),
  );
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.digest("SHA-256", bytes))));
}

async function verify(doc, type, check) {
  if (
    !doc ||
    doc.getFlag(MODULE_ID, pendingCheck) !== check ||
    (await fingerprint(doc.id, type, doc.getFlag(MODULE_ID, type), doc.toObject())) !== check
  )
    throw Error("Ledger conversion verification failed.");
}

async function convert(plan) {
  const { JournalEntry } = foundry.documents;
  const [doc] = await fetchWorldDocuments(JournalEntry, { _id: plan.id });
  if (!active() || !doc) throw Error("Ledger migration interrupted.");
  if (plan.changes) {
    if (JSON.stringify(doc.getFlag(MODULE_ID, plan.type)) !== plan.original)
      throw Error("Ledger record changed.");
    const ownership = foundry.data.operators.ForcedReplacement.create(plan.changes.ownership);
    const updates = {
      ...plan.changes,
      ownership,
      [`flags.${MODULE_ID}.${pendingCheck}`]: plan.check,
    };
    if (!(await doc.update(updates, { ledgerMigration: true })))
      throw Error("Ledger write cancelled.");
  }
  const [saved] = await fetchWorldDocuments(JournalEntry, { _id: plan.id });
  await verify(saved, plan.type, plan.check);
  if (!active() || !(await saved.unsetFlag(MODULE_ID, pendingCheck)))
    throw Error("Ledger verification interrupted.");
}

export async function migrateJournals(vault) {
  if (!active()) throw Error("Only the active GM can migrate Ledger records.");
  await withActorLock("migration:journal-v1", local("MigrationTitle"), active, async () => {
    const plans = await planMigration(
      vault,
      await fetchWorldDocuments(foundry.documents.JournalEntry),
    );
    for (const plan of plans) await convert(plan);
    // Completion is derived from the durable records, never a separate, possibly stale switch.
    if (
      !active() ||
      (await planMigration(vault, await fetchWorldDocuments(foundry.documents.JournalEntry))).length
    )
      throw Error("Ledger migration is incomplete.");
  });
}

function prompt(plans) {
  const count = (type) => plans.filter((plan) => plan.type === type).length;
  const content = plans.length
    ? local("MigrationWarning", {
        invoices: count("invoice"),
        series: count("invoiceSeries"),
        batches: count("invoiceBatch"),
        rolls: count("pendingRoll"),
      })
    : local("MigrationRecovery");
  return foundry.applications.api.DialogV2.confirm({
    window: { title: local("MigrationTitle") },
    content,
    yes: { label: local(plans.length ? "MigrationStart" : "MigrationRetry") },
    no: { label: local("MigrationLater") },
    defaultYes: false,
    rejectClose: false,
  });
}

export async function offerMigration(vault) {
  if (!active() || !needsMigration()) return;
  let retry = false;
  while (active() && (retry || needsMigration())) {
    try {
      if (retry && !(await prompt([]))) return;
      const plans = await planMigration(vault);
      if (!plans.length || !(await prompt(plans))) return;
      await migrateJournals(vault);
      return;
    } catch (error) {
      console.error(MODULE_ID, error);
      retry = true;
    }
  }
}
