import { folderLevel } from "../catalog/folders-core.js";
import { catalogFolders } from "../catalog/foundry-folders.js";
import { translate } from "./dialogs.js";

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

export function allLabel(kind) {
  return translate(kind === "service" ? "Folders.Services" : "Folders.Places");
}

export function folderContext(entries, state, kind, rows) {
  const index = catalogFolders(kind, entries);
  if (!index || index.tree.size === 1) {
    state.folderId = null;
    return { rows, index, canCreateFolder: !!index, flatCatalog: !!index };
  }
  const { current, trail, folders } = folderLevel(index, state.folderId);
  const browse = Boolean(state.folderId);
  if (browse) state.folderId = current.id;
  const direct = browse
    ? rows.filter((row) => index.items.get(row.id)?.parent === current.id)
    : rows;
  return {
    index,
    canCreateFolder: true,
    flatCatalog: !browse,
    rows: direct.map((row) => ({ ...row, movable: true })),
    folderToggle: browse ? allLabel(kind) : translate("Folders.Browse"),
    parentFolderId: browse ? current.parent : null,
    trail: browse ? trail : null,
    folders: browse ? folders.map((folder) => folderCard(folder, kind)) : [],
    emptyFolder: browse && !folders.length && !direct.length,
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
  const folders = body.querySelectorAll("[data-folder-card]").length;
  const prefix = folders
    ? translate(folders === 1 ? "Folders.One" : "Folders.Many", { count: folders }) + " · "
    : "";
  body.querySelector("[data-filter-count]").textContent = prefix + label;
  body.querySelector(".invoices-services-grid").hidden = !count && !folders;
  body.querySelector(".invoices-services-empty").hidden = Boolean(count || folders);
}
