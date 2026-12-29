import { LOCALE_PREFIX, MODULE_ID } from "../../../core/identity.js";
import { journalFolderRole } from "../../persistence/journals/journal-records-core.js";
import { journalPlacement } from "../../persistence/journals/journal-placement-core.js";

const FOLDER_FLAG = "journalFolder";
const folderDefinitions = {
  root: ["0", "JournalFolderRoot"],
  categories: ["1", "JournalFolderCategories"],
  services: ["2", "JournalFolderServices"],
  places: ["3", "JournalFolderPlaces"],
  history: ["6", "JournalFolderHistory"],
  reservations: ["7", "JournalFolderReservations"],
  series: ["8", "JournalFolderSeries"],
  batches: ["9", "JournalFolderBatches"],
  recipients: ["A", "JournalFolderRecipients"],
};
const retiredFolders = { advLedgrJournal4: "variants", advLedgrJournal5: "attachments" };
const colors = {
  root: "#9d7942",
  categories: "#396998",
  services: "#a34650",
  places: "#167574",
  history: "#38855d",
  series: "#a25425",
  batches: "#913f78",
  reservations: "#606975",
  recipients: "#785ca6",
};
const folderRequests = new Map();
const oldFolderTitles = { root: ["Invoices", "Transactions"], batches: ["Invoice Batches"] };
const oldCatalogTitle = ["Invoice catalog entry", "CatalogRecord"];
const oldRecordTitles = {
  categories: oldCatalogTitle,
  services: oldCatalogTitle,
  places: oldCatalogTitle,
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
    color: colors[role],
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

function roleId(role) {
  return "advLedgrJournal" + folderDefinitions[role][0];
}

export function existingJournalFolder(role) {
  const folder = game.folders.get(roleId(role));

  return folder?.type === "JournalEntry" && folder.getFlag(MODULE_ID, FOLDER_FLAG) === role
    ? folder
    : null;
}

async function ensureFolder(role) {
  if (!game.user.isGM) throw Error("Only a GM can provision invoice folders.");

  const [, localeKey] = folderDefinitions[role];
  // Foundry document IDs are 16 characters, so this uses a fixed prefix.
  const folderId = roleId(role);
  const parentId = role === "root" ? null : await invoiceJournalFolder("root");
  const folder =
    game.folders.get(folderId) ?? (await createFolder(folderId, localeKey, role, parentId));

  if (folder?.type !== "JournalEntry" || folder.getFlag(MODULE_ID, FOLDER_FLAG) !== role)
    throw Error(`Invoice Journal folder ${folderId} is unavailable or occupied.`);

  const changes = {};

  if ((folder.folder?.id ?? null) !== parentId) changes.folder = parentId;
  if (folder.color?.toString()?.toLowerCase() !== colors[role]) changes.color = colors[role];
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
  const changes = journalPlacement(journal.folder, role, folder);
  const [oldTitle, localeKey] = oldRecordTitles[role] ?? [];

  if (journal.name === oldTitle) changes.name = localTitle(localeKey);

  return Object.keys(changes).length ? { _id: journal.id, ...changes } : null;
}

async function removeRetiredFolders(rootId, isAuthority) {
  for (const [folderId, role] of Object.entries(retiredFolders)) {
    if (!isAuthority()) return;

    const folder = game.folders.get(folderId);

    if (
      folder?.type !== "JournalEntry" ||
      folder.folder?.id !== rootId ||
      folder.getFlag(MODULE_ID, FOLDER_FLAG) !== role ||
      game.journal.some((entry) => entry.folder?.id === folderId) ||
      game.folders.some((child) => child.folder?.id === folderId)
    )
      continue;
    await folder.delete({ deleteSubfolders: false, deleteContents: false });
  }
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
  await removeRetiredFolders(folders.get("root"), isAuthority);
}
