import { catalogSelection } from "../../../domains/transactions/quotes/catalog-selection-core.js";
import { resultHeading } from "../../catalog/folders/folder-results.js";
import { catalogFolders } from "../../../infrastructure/persistence/catalog/foundry-folders.js";
import { folderGroups, folderLevel } from "../../../domains/catalog/folders/folders-core.js";
import { folderSummary } from "../../catalog/folders/folder-view.js";
import { list as catalogList } from "../../../infrastructure/foundry/catalog/foundry-catalog.js";

export function eligibleQuote(state, recordId) {
  const option = Array.from(state.form.elements[state.active].options).find(
    (row) => row.value === recordId,
  );

  if (!option || option.disabled) return false;
  if (!recordId) return true;
  if (state.active === "variantId") {
    const { serviceId, attachmentId } = state.form.elements;

    return Boolean(
      catalogSelection(catalogList(), {
        serviceId: serviceId.value,
        attachmentId: attachmentId.value,
        variantId: recordId,
      }),
    );
  }

  const entry = catalogList().find((record) => record.id === recordId);

  if (state.active === "serviceId") return entry?.kind === "service" && !entry.archived;

  return (
    entry?.kind === "attachment" &&
    entry.placeId === option.dataset.placeId &&
    entry.serviceId === state.form.elements.serviceId.value
  );
}

export function openQuoteFolders(state) {
  const kind = { serviceId: "service", attachmentId: "place" }[state.active];
  const records = state.entries
    .filter((row) => row.id)
    .map((row) => ({ id: row.recordId, name: row.name, kind }));
  const index = kind && catalogFolders(kind, records);

  state.index = index?.tree.size > 1 ? index : null;
  state.kind = kind;
  state.folderId = state.index?.rootId;
  state.dialog.querySelector("[data-folder-up]").hidden = true;
  state.dialog.querySelector("[data-quote-path]").hidden = !state.index;
}

function navigate(state, redraw, recordId, focus) {
  state.folderId = recordId;
  redraw();

  const buttons = state.dialog.querySelectorAll("[data-quote-node]");

  (
    Array.from(buttons).find((button) => button.dataset.quoteNode === focus) ?? state.search
  ).focus();
}

function folderChoice(state, folder, redraw) {
  const { dialog, kind } = state;
  const button = dialog
    .querySelector("[data-quote-folder]")
    .content.firstElementChild.cloneNode(true);

  button.style.setProperty("--folder-color", folder.color);
  button.querySelector("strong").textContent = folder.name;
  button.querySelector("[data-folder-total]").textContent = folderSummary(folder, kind);
  button.dataset.quoteNode = folder.id;
  button.onclick = () => navigate(state, redraw, folder.id, folder.parent);
  state.results.append(button);
}

function bindUpButton(state, parent, redraw) {
  const upButton = state.dialog.querySelector("[data-folder-up]");

  upButton.hidden = !parent;
  upButton.onclick = upButton.hidden
    ? null
    : () => navigate(state, redraw, parent.id, state.folderId);
}

function showTrail(state, trail, redraw) {
  const path = state.dialog.querySelector("[data-quote-path]");

  path.replaceChildren();
  bindUpButton(state, trail.at(-2), redraw);
  for (const [index, node] of trail.entries()) {
    const child = trail[index + 1];

    if (!child) {
      const label = state.dialog
        .querySelector("[data-quote-current]")
        .content.firstElementChild.cloneNode(true);

      label.textContent = node.name;
      path.append(label);
      continue;
    }

    const crumb = state.dialog.querySelector("[data-quote-crumb]").content.cloneNode(true);
    const button = crumb.firstElementChild;

    button.textContent = node.name;
    button.dataset.quoteNode = node.id;
    button.onclick = () => navigate(state, redraw, node.id, child.id);
    path.append(crumb);
  }
}

export function quoteLevel(state, append, redraw, query, entries) {
  if (!state.index) return entries;

  const { trail, folders } = folderLevel(state.index, state.folderId, true);

  if (!append) {
    showTrail(state, trail, redraw);
    if (!query) for (const folder of folders) folderChoice(state, folder, redraw);
  }
  if (!query)
    return entries.filter(
      (row) => !row.id || state.index.items.get(row.recordId)?.parent === state.folderId,
    );

  const matches = entries.filter((row) => !row.id);

  for (const group of folderGroups(state.index, state.folderId, entries)) {
    const [first, ...rest] = group.entries;
    const location = { folderId: group.id, depth: group.depth, count: group.entries.length };

    matches.push({ ...first, location }, ...rest);
  }

  return matches;
}

export function appendQuoteHeading(state, location, redraw) {
  const heading = resultHeading(state.dialog, state.index, location, location.count);

  if (location.depth) heading.onclick = () => navigate(state, redraw, location.folderId);
  state.results.append(heading);
}
