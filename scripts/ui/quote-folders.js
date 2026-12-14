import { MODULE_ID } from "../core/identity.js";
import { catalogFolders } from "../catalog/foundry-folders.js";
import { folderLevel } from "../catalog/folders-core.js";
import { allLabel, folderSummary } from "./folder-view.js";
import { translate, observe } from "./dialogs.js";
import { list as catalogList } from "../catalog/foundry-catalog.js";

const pending = new Map();

function remember(key, nested) {
  const save = async () => game.user.setFlag(MODULE_ID, key, nested);
  const previous = pending.get(key)?.task ?? Promise.resolve();
  const task = previous.then(save, save);
  pending.set(key, { task, nested });
  observe(
    task.finally(() => {
      if (pending.get(key)?.task === task) pending.delete(key);
    }),
  );
}

export function eligibleQuote(state, recordId) {
  const option = Array.from(state.form.elements[state.active].options).find(
    (row) => row.value === recordId,
  );
  if (!option || option.disabled) return false;
  if (!recordId || state.active === "variantId") return true;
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
  state.preference = "quoteFolders." + kind;
  state.folderId = state.index?.rootId;
  state.nested =
    !!state.index &&
    (pending.get(state.preference)?.nested ??
      game.user.getFlag(MODULE_ID, state.preference) !== false);
  state.dialog.querySelector("[data-folder-up]").hidden = true;
  state.dialog.querySelector("[data-quote-nav]").hidden = !state.index;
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
  upButton.hidden = !state.nested || !parent;
  upButton.onclick = upButton.hidden
    ? null
    : () => navigate(state, redraw, parent.id, state.folderId);
}

function showTrail(state, trail, redraw) {
  const path = state.dialog.querySelector("[data-quote-path]");
  path.replaceChildren();
  bindUpButton(state, trail.at(-2), redraw);
  if (!state.nested) {
    path.textContent = allLabel(state.kind);
    return;
  }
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

function showToggle(state, redraw) {
  const button = state.dialog.querySelector("[data-quote-toggle]");
  button.querySelector("span").textContent = state.nested
    ? allLabel(state.kind)
    : translate("Folders.Browse");
  button.onclick = () => {
    state.nested = !state.nested;
    remember(state.preference, state.nested);
    redraw();
    button.focus();
  };
}

export function quoteLevel(state, append, redraw) {
  if (!state.index) return state.entries;
  if (!append) {
    const { trail, folders } = folderLevel(state.index, state.folderId, true);
    showToggle(state, redraw);
    showTrail(state, trail, redraw);
    if (state.nested) for (const folder of folders) folderChoice(state, folder, redraw);
  }
  if (!state.nested) return state.entries;
  return state.entries.filter(
    (row) => !row.id || state.index.items.get(row.recordId)?.parent === state.folderId,
  );
}
