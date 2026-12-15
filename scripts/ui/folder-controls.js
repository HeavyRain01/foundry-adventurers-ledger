import { bindCategoryColor } from "./category-color-field.js";
import { folderLevel, moveError } from "../catalog/folders-core.js";
import { catalogFolders, changeFolder } from "../catalog/foundry-folders.js";
import { dialog, observe, translate } from "./dialogs.js";
import { bindFolderDrag } from "./folder-drag.js";

const lists = new WeakMap();
export function refreshFolderLists() {
  for (const body of document.querySelectorAll(".invoices-services-list")) {
    const state = lists.get(body);
    if (state && !state.current && !state.editing) observe(state.list());
  }
}

async function navigate(state, recordId, focus) {
  state.folderId = recordId;
  const body = await state.list();
  if (!body) return;
  const target = Array.from(body.querySelectorAll("[data-folder-open]")).find(
    (button) => !button.closest("[hidden]") && button.dataset.folderOpen === focus,
  );
  (
    target ??
    body.querySelector("input[type=search]") ??
    body.querySelector("[data-folder-create]")
  )?.focus();
}

// A remote save can replace the list while a dialog is open or a write is queued.
function hasActiveList({ body, state }) {
  if (state.current || state.editing) return false;
  return (
    body.isConnected ||
    Array.from(document.querySelectorAll(".invoices-services-list")).some(
      (list) => lists.get(list) === state,
    )
  );
}

async function commit(context, source, action, change) {
  if (!hasActiveList(context)) return ui.notifications.warn(translate("Folders.Stale"));
  const error = await changeFolder(context.state, source, action, change);
  if (error) ui.notifications.warn(translate(error));
  if (!error && action === "create") {
    context.state.folderId = source.parent;
    if (context.kind === "service") context.state.filters.query = "";
    else context.state.placeQuery = "";
  }
  if (hasActiveList(context))
    await navigate(context.state, context.state.folderId, action === "move" ? change : source.id);
  context.state.changed();
}

function submitFolder(context, source, action, fields) {
  if (action !== "delete" && !fields.name.value.trim()) return false;
  return commit(
    context,
    source,
    action,
    action !== "delete" ? { name: fields.name.value, color: fields.color.value } : null,
  );
}
function folderDialog(context, source, button, action) {
  const edit = action !== "delete";
  const create = action === "create";
  const title = translate(create ? "Folders.New" : edit ? "Folders.Edit" : "Folders.Delete", {
    name: source.name,
  });
  const message = translate("Folders.Confirm", {
    parent: context.index.tree.get(source.parent).name,
  });
  const apply = (event, control) => submitFolder(context, source, action, control.form.elements);
  return dialog(
    "folder-dialog",
    title,
    { ...source, edit, remove: !edit, message },
    [
      { action: "cancel", label: translate("Cancel"), default: !edit },
      {
        action,
        label: translate(create ? "Folders.Create" : edit ? "Folders.Save" : "Folders.Remove"),
        default: edit,
        callback: apply,
      },
    ],
    {
      close: () => button.focus(),
      render: edit ? (event, app) => bindCategoryColor(app.element) : undefined,
    },
  );
}

function path(index, recordId) {
  return folderLevel(index, recordId)
    .trail.map((node) => node.name)
    .join(" / ");
}

function moveDialog(context, source, button) {
  const { index } = context;
  const destinations = Array.from(index.tree.values())
    .filter((node) => !moveError(index, source, node.id))
    .map((node) => ({ id: node.id, label: path(index, node.id) }));
  const title = translate("Folders.Move", { name: source.name });
  return dialog(
    "folder-dialog",
    title,
    { path: path(index, source.parent), destinations },
    [{ action: "cancel", label: translate("Cancel") }],
    {
      close: () => button.focus(),
      render: (event, app) => {
        for (const choice of app.element.querySelectorAll("[data-move-to]")) {
          choice.onclick = () =>
            observe(commit(context, source, "move", choice.dataset.moveTo).then(() => app.close()));
        }
      },
    },
  );
}

function bindGrip(context, button) {
  const folder = !!button.dataset.folderGrip;
  const recordId = button.dataset.folderGrip ?? button.dataset.catalogDrag;
  const record = (folder ? context.index.tree : context.index.items).get(recordId);
  if (!record) return;
  const source = { ...record, folder, kind: context.kind };
  button.title = translate("Folders.Move", { name: source.name });
  button.setAttribute("aria-label", button.title);
  button.onclick = () => observe(moveDialog(context, source, button));
  bindFolderDrag(button, source);
}

function bindFolderCard(context, card) {
  const source = {
    ...context.index.tree.get(card.dataset.folderCard),
    folder: true,
    kind: context.kind,
  };
  for (const action of ["edit", "delete"]) {
    const button = card.querySelector("[data-folder-" + action + "]");
    button.onclick = () => observe(folderDialog(context, source, button, action));
  }
  card.onclick = (event) => {
    if (!event.target.closest("button")) card.querySelector("[data-folder-open]").click();
  };
}

function bindCreate(context) {
  const { body, kind, index, state } = context;
  const add = body.querySelector("[data-folder-create]");
  add.onclick = () =>
    observe(
      folderDialog(
        context,
        {
          folder: true,
          kind,
          id: foundry.utils.randomID(),
          name: "",
          color: "#6ac7c0",
          parent: folderLevel(index, state.folderId).current.id,
        },
        add,
        "create",
      ),
    );
}

export function bindFolders(body, state, index, kind) {
  lists.set(body.querySelector(".invoices-services-list"), state);
  if (!index) return;
  const context = { body, state, index, kind, commit };
  bindCreate(context);
  if (index.tree.size === 1) return;
  body.querySelector(".invoices-services-grid").addEventListener("click", (event) => {
    const jump = event.target.closest("[data-folder-jump]");
    if (jump) observe(navigate(state, jump.dataset.folderJump));
  });
  for (const button of body.querySelectorAll("[data-folder-open], [data-folder-up]")) {
    const recordId = button.dataset.folderOpen ?? button.dataset.folderUp;
    button.onclick = () => {
      const path = folderLevel(index, state.folderId).trail;
      const position = path.findIndex((node) => node.id === recordId);
      const child = position < 0 ? null : path[position + 1];
      observe(navigate(state, recordId, child?.id ?? state.folderId));
    };
    bindFolderDrag(button.closest("[data-folder-card]") ?? button, null, context, recordId);
  }
  for (const grip of body.querySelectorAll("[data-folder-grip],[data-catalog-drag]"))
    bindGrip(context, grip);
  for (const card of body.querySelectorAll("[data-folder-card]")) bindFolderCard(context, card);
}

export async function fileNewRecord(state, entry, savedId) {
  if (entry.id || !savedId || !state.folderId || !["service", "place"].includes(entry.kind)) return;
  const destination = state.folderId;
  const index = catalogFolders(entry.kind, state.catalog.list());
  if (!index || destination === index.rootId) return;
  const item = index.items.get(savedId);
  if (!item || item.parent !== index.rootId) return;
  const error = await changeFolder(state, { ...item, kind: entry.kind }, "move", destination);
  if (error) ui.notifications.warn(translate(error));
}
