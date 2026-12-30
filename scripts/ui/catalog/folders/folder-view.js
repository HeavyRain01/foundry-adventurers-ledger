import { folderGroups, folderLevel } from "../../../domains/catalog/folders/folders-core.js";
import { catalogFolders } from "../../../infrastructure/persistence/catalog/foundry-folders.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

export function folderSummary(folder, kind) {
  const count = folder.count;
  const items = translate(
    (kind === "service" ? "ServiceCount" : "PlaceCount") + (count === 1 ? "One" : ""),
    { count },
  );
  const children = translate(folder.subfolders === 1 ? "Folders.One" : "Folders.Many", {
    count: folder.subfolders,
  });

  return children + " · " + items;
}

export function folderContext(entries, state, kind, rows) {
  const index = catalogFolders(kind, entries);

  if (!index || index.tree.size === 1) {
    state.folderId = null;

    return {
      rows,
      index,
      hasContents: !!rows.length,
      canCreateFolder: !!index,
      catalogTitle: !!index,
    };
  }

  const { current, trail, folders } = folderLevel(index, state.folderId);

  state.folderId = current.id;

  const grouped = folderGroups(index, current.id, rows).flatMap(
    ({ id: folderId, depth, entries }) =>
      entries.map((row) => ({ ...row, movable: true, location: { folderId, depth } })),
  );

  return {
    index,
    canCreateFolder: true,
    rows: grouped,
    parentFolderId: current.parent,
    trail,
    folders: folders.map((folder) => folderCard(folder, kind)),
    emptyFolder: !folders.length && !grouped.length,
    hasContents: !!(folders.length || grouped.length),
  };
}

function folderCard(folder, kind) {
  const { id: folderId, name, color } = folder;

  return {
    id: folderId,
    name,
    color,
    kind: "folder",
    summary: folderSummary(folder, kind),
    moveLabel: translate("Folders.Move", { name }),
    editLabel: translate("EditNamedVariation", { name }),
    deleteLabel: translate("DeleteNamedVariation", { name }),
  };
}

export function updateFolderCount(body, count, label) {
  const folders = body.querySelectorAll("[data-folder-card]:not([hidden])").length;
  const prefix = folders
    ? translate(folders === 1 ? "Folders.One" : "Folders.Many", { count: folders }) + " · "
    : "";

  body.querySelector("[data-filter-count]").textContent = prefix + label;
  body.querySelector(".invoices-services-grid").hidden = !count && !folders;
  body.querySelector(".invoices-services-empty").hidden = Boolean(count || folders);
}
