import { MODULE_ID, LOCALE_PREFIX } from "../../../core/identity.js";
import { withActorLock, fetchWorldDocuments } from "../payment-lock.js";
import { encodeNative, decodeNative, journalTypes, isNative } from "./native-core.js";
import { issuedFields } from "./native-journal.js";
import { CATALOG_FLAG, storedCatalogEntry } from "./journal-records-core.js";
import { VERSION_FLAG, readVersions } from "../catalog/catalog-versions.js";
import { isGmJournal } from "../../foundry/journals/foundry-journals.js";

const pendingCheck = "pendingJournalCheck";

export const active = () => game.user.isGM && game.users.activeGM?.id === game.user.id;

const typesOf = (doc) =>
  [CATALOG_FLAG, ...journalTypes].filter((type) => doc.getFlag(MODULE_ID, type) != null);
const local = (key, values) => game.i18n.format(LOCALE_PREFIX + "." + key, values ?? {});

export function needsMigration() {
  return game.journal.some((doc) => {
    const flags = doc.flags[MODULE_ID];

    return (
      flags?.[pendingCheck] ||
      typeof flags?.[CATALOG_FLAG] === "string" ||
      (flags?.[CATALOG_FLAG] && typeof flags[VERSION_FLAG] === "string") ||
      (flags && journalTypes.some((type) => flags[type] != null && !isNative(type, flags[type])))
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

  return fields;
}

function source(doc, type) {
  const raw = doc.getFlag(MODULE_ID, type);

  if (type !== CATALOG_FLAG) return raw;

  return { catalogEntry: raw, entityVersions: doc.getFlag(MODULE_ID, VERSION_FLAG) ?? undefined };
}

function catalogData(doc, raw) {
  const catalogEntry = storedCatalogEntry(raw.catalogEntry);

  if (!catalogEntry || !isGmJournal(doc)) throw Error("Unreadable catalog entry " + doc.id);
  if (raw.entityVersions == null) return { catalogEntry };

  const entityVersions = readVersions(doc);

  if (!entityVersions || typeof entityVersions !== "object" || Array.isArray(entityVersions))
    throw Error("Unreadable catalog revisions " + doc.id);

  return { catalogEntry, entityVersions };
}

async function prepare(vault, doc, type, raw) {
  if (type === CATALOG_FLAG) {
    if (typeof raw.catalogEntry !== "string" && typeof raw.entityVersions !== "string") return;

    return { stored: catalogData(doc, raw), changes: {} };
  }
  if (isNative(type, raw)) return;

  const record = await vault.readGM(doc, type);

  if (!record) throw Error("Unreadable Ledger record " + doc.id);
  // String records already have their journal pages, ownership, and display names.
  if (typeof raw === "string") return { stored: JSON.parse(raw), changes: {} };

  const stored = encodeNative(type, record);

  return { stored, changes: attributes(doc, type, stored) };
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

    if (check) await verify(doc, type, check);

    const raw = source(doc, type);
    const next = await prepare(vault, doc, type, raw);

    if (!next) {
      if (check) plans.push({ id: doc.id, type, check });
      continue;
    }

    const fields = { ...doc.toObject(), ...next.changes };
    const digest = await fingerprint(doc.id, type, next.stored, fields);

    plans.push({ id: doc.id, type, ...next, check: digest, original: JSON.stringify(raw) });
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
    (await fingerprint(doc.id, type, source(doc, type), doc.toObject())) !== check
  )
    throw Error("Ledger conversion verification failed.");
}

async function convert(plan) {
  const { JournalEntry } = foundry.documents;
  const [doc] = await fetchWorldDocuments(JournalEntry, { _id: plan.id });

  if (!active() || !doc) throw Error("Ledger migration interrupted.");
  if (plan.changes) {
    if (JSON.stringify(source(doc, plan.type)) !== plan.original)
      throw Error("Ledger record changed.");

    const { ForcedReplacement } = foundry.data.operators;
    const updates = { ...plan.changes, [`flags.${MODULE_ID}.${pendingCheck}`]: plan.check };

    if (updates.ownership) updates.ownership = ForcedReplacement.create(updates.ownership);

    const flags = plan.type === CATALOG_FLAG ? plan.stored : { [plan.type]: plan.stored };

    for (const [key, stored] of Object.entries(flags))
      updates[`flags.${MODULE_ID}.${key}`] = ForcedReplacement.create(stored);
    if (!(await doc.update(updates, { ledgerMigration: true })))
      throw Error("Ledger write cancelled.");
  }

  const [saved] = await fetchWorldDocuments(JournalEntry, { _id: plan.id });

  await verify(saved, plan.type, plan.check);
  if (!active() || !(await saved.unsetFlag(MODULE_ID, pendingCheck)))
    throw Error("Ledger verification interrupted.");
}

export async function migrateJournals(vault, onProgress) {
  if (!active()) throw Error("Only the active GM can migrate Ledger records.");
  await withActorLock("migration:journal-v1", local("MigrationTitle"), active, async () => {
    const plans = await planMigration(
      vault,
      await fetchWorldDocuments(foundry.documents.JournalEntry),
    );

    // Reserve the last step for verifying the whole migration.
    for (const [index, plan] of plans.entries()) {
      await convert(plan);
      onProgress?.((index + 1) / (plans.length + 1));
    }
    // Completion is derived from the durable records, never a separate, possibly stale switch.
    if (
      !active() ||
      (await planMigration(vault, await fetchWorldDocuments(foundry.documents.JournalEntry))).length
    )
      throw Error("Ledger migration is incomplete.");
  });
}
