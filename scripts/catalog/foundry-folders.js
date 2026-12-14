import { existingJournalFolder, isGmJournal } from "../journals/foundry-journals.js";
import { MODULE_ID } from "../core/identity.js";
import { folderIndex, folderSnapshot, applyFolderChange } from "./folders-core.js";

function journalNode(document) {
  const color = document.color?.toString();
  return {
    id: document.id,
    name: document.name,
    parent: document.folder?.id,
    color: /^#[0-9a-f]{6}$/i.test(color) ? color : "#6ac7c0",
  };
}

export const FOLDER_DATA = "virtualFolders";
const ids = { service: "advLedgrFoldersS", place: "advLedgrFoldersP" };

function savedLayout(document) {
  if (!document) return null;
  if (!isGmJournal(document) || document.ownership.default !== CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE)
    return false;
  const layout = document.getFlag(MODULE_ID, FOLDER_DATA);
  return layout?.version === 1 && Array.isArray(layout.folders) && layout.placements
    ? layout
    : false;
}

function nativeFolders() {
  return game.folders
    .filter(
      (folder) => folder.type === "JournalEntry" && !folder.getFlag(MODULE_ID, "journalFolder"),
    )
    .map(journalNode);
}

export function catalogFolders(kind, entries) {
  if (!game.user.isGM || !ids[kind]) return null;
  const root = existingJournalFolder(kind + "s");
  if (!root) return null;
  const saved = savedLayout(game.journal.get(ids[kind]));
  if (saved === false) return null;
  const records = entries
    .filter((entry) => entry.kind === kind)
    .map(({ id: entryId, name }) => ({
      id: entryId,
      name,
      parent: saved ? saved.placements[entryId] : game.journal.get(entryId)?.folder?.id,
    }));
  return folderIndex({ id: root.id, name: root.name }, saved?.folders ?? nativeFolders(), records);
}

async function persist(kind, document, index) {
  const payload = folderSnapshot(index);
  const { ForcedReplacement } = foundry.data.operators;
  const options = { ledgerFolder: true };
  if (document)
    return document.update(
      { ["flags." + MODULE_ID + "." + FOLDER_DATA]: ForcedReplacement.create(payload) },
      options,
    );
  return foundry.documents.JournalEntry.create(
    {
      _id: ids[kind],
      name:
        index.tree.get(index.rootId).name + " / " + game.i18n.localize("INVOICES.Folders.Title"),
      folder: index.rootId,
      ownership: { default: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE },
      flags: { [MODULE_ID]: { [FOLDER_DATA]: payload } },
    },
    { ...options, keepId: true },
  );
}

async function saveChange(state, source, action, change) {
  const index = catalogFolders(source.kind, state.catalog.list());
  if (!index) return "Folders.Stale";
  const document = game.journal.get(ids[source.kind]);
  if (document && !document.canUserModify(game.user, "update")) return "Folders.Stale";
  if (!source.folder && !game.journal.get(source.id)?.canUserModify(game.user, "update"))
    return "Folders.Stale";
  const error = applyFolderChange(index, source, action, change);
  if (error) return error;
  try {
    return (await persist(source.kind, document, index)) ? null : "Folders.Stale";
  } catch (error) {
    console.warn(MODULE_ID, error);
    return "Folders.Stale";
  }
}

let pending = Promise.resolve();
export function changeFolder(state, source, action, change) {
  const save = () => saveChange(state, source, action, change);
  pending = pending.then(save, save);
  return pending;
}
