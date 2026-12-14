import { existingJournalFolder } from "../journals/foundry-journals.js";
import { MODULE_ID } from "../core/identity.js";
import { folderIndex, moveError } from "./folders-core.js";

function journalNode(document) {
  const color = document.color?.toString();
  return {
    id: document.id,
    name: document.name,
    parent: document.folder?.id,
    color: /^#[0-9a-f]{6}$/i.test(color) ? color : "#6ac7c0",
  };
}

export function catalogFolders(kind, entries) {
  if (!game.user.isGM) return null;
  const folders = game.folders.filter((folder) => folder.type === "JournalEntry");
  const role = kind + "s";
  const root = existingJournalFolder(role);
  if (!root) return null;
  const children = folders
    .filter((folder) => !folder.getFlag(MODULE_ID, "journalFolder"))
    .map(journalNode);
  const records = entries
    .filter((entry) => entry.kind === kind)
    .map(({ id: entryId, name }) => ({
      id: entryId,
      name,
      parent: game.journal.get(entryId)?.folder?.id,
    }));
  return folderIndex({ id: root.id, name: root.name }, children, records);
}

export async function changeFolder(state, source, action, change) {
  const options = { ledgerFolder: true };
  const index = catalogFolders(source.kind, state.catalog.list());
  const live = index && (source.folder ? index.tree : index.items).get(source.id);
  const document = (source.folder ? game.folders : game.journal).get(source.id);
  if (
    !live ||
    !document ||
    live.parent !== source.parent ||
    live.id === index.rootId ||
    !document.canUserModify(game.user, action === "delete" ? "delete" : "update")
  )
    return "Folders.Stale";
  if (action === "move") {
    const error = moveError(index, source, change);
    if (error) return error;
    return (await document.update({ folder: change }, options)) ? null : "Folders.Stale";
  }
  if (!source.folder || live.name !== source.name || live.color !== source.color)
    return "Folders.Stale";
  if (action === "edit" && change.name.trim() && /^#[a-f0-9]{6}$/i.test(change.color))
    return (await document.update({ name: change.name.trim(), color: change.color }, options))
      ? null
      : "Folders.Stale";
  if (action === "delete")
    return (await document.delete({ ...options, deleteSubfolders: false, deleteContents: false }))
      ? null
      : "Folders.Stale";
  return "Folders.Stale";
}
