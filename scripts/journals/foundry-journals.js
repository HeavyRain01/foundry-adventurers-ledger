import { LOCALE_PREFIX, MODULE_ID } from "../core/identity.js";
import { journalFolderRole } from "./journal-records-core.js";

const FOLDER_FLAG = "journalFolder";
const folderDefinitions = {
  root: ["0", "JournalFolderRoot"],
  categories: ["1", "JournalFolderCategories"],
  services: ["2", "JournalFolderServices"],
  places: ["3", "JournalFolderPlaces"],
  variants: ["4", "JournalFolderVariants"],
  attachments: ["5", "JournalFolderAttachments"],
  history: ["6", "JournalFolderHistory"],
  reservations: ["7", "JournalFolderReservations"],
  series: ["8", "JournalFolderSeries"],
  batches: ["9", "JournalFolderBatches"],
  recipients: ["A", "JournalFolderRecipients"],
};
const colors = {
  root: "#9d7942",
  history: "#38855d",
  series: "#c18a32",
  batches: "#c18a32",
  reservations: "#72777e",
  recipients: "#785ca6",
};
const folderColor = (role) => colors[role] ?? "#447ba7";
const folderRequests = new Map();
const oldFolderTitles = { root: ["Invoices", "Transactions"], batches: ["Invoice Batches"] };
const oldCatalogTitle = ["Invoice catalog entry", "CatalogRecord"];
const oldRecordTitles = {
  categories: oldCatalogTitle,
  services: oldCatalogTitle,
  places: oldCatalogTitle,
  variants: oldCatalogTitle,
  attachments: oldCatalogTitle,
  history: ["Invoice", "Record"],
  series: ["Recurring invoice series", "SeriesRecord"],
  batches: ["Invoice batch", "BatchRecord"],
};

const localTitle = (localeKey) => game.i18n.localize(`${LOCALE_PREFIX}.${localeKey}`);

export function isGmJournal(document) {
  const writer = game.users.get(document.toObject()._stats.lastModifiedBy);
  return Boolean(writer?.isGM);
}

async function findCreatedFolder(Folder, folderId) {
  const folders = await Folder.database.get(Folder, { query: { _id: folderId } }, game.user);
  return folders.find((folder) => folder.id === folderId);
}

async function createFolder(folderId, localeKey, role, parentId) {
  const { Folder } = foundry.documents;
  const folderData = {
    _id: folderId,
    type: "JournalEntry",
    color: folderColor(role),
    name: localTitle(localeKey),
    folder: parentId,
    flags: { [MODULE_ID]: { [FOLDER_FLAG]: role } },
  };
  try {
    return (
      (await Folder.create(folderData, { keepId: true })) ?? findCreatedFolder(Folder, folderId)
    );
  } catch (error) {
    // Two GM clients can provision the same deterministic ID at the same time.
    const existing = await findCreatedFolder(Folder, folderId);
    if (!existing) throw error;
    return existing;
  }
}

async function ensureFolder(role) {
  if (!game.user.isGM) throw Error("Only a GM can provision invoice folders.");
  const [suffix, localeKey] = folderDefinitions[role];
  // Foundry document IDs are 16 characters, so this uses a fixed prefix.
  const folderId = `advLedgrJournal${suffix}`;
  const parentId = role === "root" ? null : await invoiceJournalFolder("root");
  const folder =
    game.folders.get(folderId) ?? (await createFolder(folderId, localeKey, role, parentId));
  if (folder?.type !== "JournalEntry" || folder.getFlag(MODULE_ID, FOLDER_FLAG) !== role)
    throw Error(`Invoice Journal folder ${folderId} is unavailable or occupied.`);
  const changes = {};
  if ((folder.folder?.id ?? null) !== parentId) changes.folder = parentId;
  if (folder.color?.toString()?.toLowerCase() !== folderColor(role))
    changes.color = folderColor(role);
  if (oldFolderTitles[role]?.includes(folder.name)) changes.name = localTitle(localeKey);
  if (Object.keys(changes).length && !(await folder.update(changes)))
    throw Error(`Could not update transaction Journal folder ${folderId}.`);
  return folderId;
}

export function invoiceJournalFolder(role) {
  if (!folderRequests.has(role)) {
    const pending = ensureFolder(role).finally(() => folderRequests.delete(role));
    folderRequests.set(role, pending);
  }
  return folderRequests.get(role);
}

function journalUpdate(journal, role, folder) {
  const changes = {};
  if (journal.folder?.id !== folder) changes.folder = folder;
  const [oldTitle, localeKey] = oldRecordTitles[role] ?? [];
  if (journal.name === oldTitle) changes.name = localTitle(localeKey);
  return Object.keys(changes).length ? { _id: journal.id, ...changes } : null;
}

export async function organizeInvoiceJournals(isAuthority) {
  if (!isAuthority()) return;
  const folders = new Map();
  for (const role of Object.keys(folderDefinitions)) {
    if (!isAuthority()) return;
    folders.set(role, await invoiceJournalFolder(role));
  }
  const updates = [];
  for (const journal of game.journal) {
    const role = journalFolderRole(journal.flags[MODULE_ID]);
    const folder = folders.get(role);
    if (!folder || !isGmJournal(journal)) continue;
    const changes = journalUpdate(journal, role, folder);
    if (changes) updates.push(changes);
  }
  if (updates.length && isAuthority())
    await foundry.documents.JournalEntry.updateDocuments(updates);
}
