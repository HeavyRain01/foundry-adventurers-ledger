// Omit the folder field when saving a correctly placed record. A concurrent
// sidebar move should not be overwritten by a stale document update.
export function journalPlacement(current, role, rootId) {
  if (current?.id === rootId) return {};
  if (role === "services" || role === "places") {
    let folder = current;

    for (let depth = 0; depth < 2 && folder?.type === "JournalEntry"; depth++) {
      folder = folder.folder;
      if (folder?.id === rootId) return {};
    }
  }

  return { folder: rootId };
}
