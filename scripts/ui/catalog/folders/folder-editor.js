import { guardedClose, changedFields } from "../../workspace/editor-guard.js";
import { bindCategoryColor } from "../categories/category-color-field.js";
import { dialog } from "../../blocks/dialog/dialogs.js";
import { translate } from "../../../infrastructure/foundry/client-messages.js";

function submitFolder(context, source, action, fields) {
  if (action !== "delete" && !fields.name.value.trim()) return false;

  return context.commit(
    context,
    source,
    action,
    action !== "delete" ? { name: fields.name.value, color: fields.color.value } : null,
  );
}

export function folderDialog(context, source, button, action) {
  const edit = action !== "delete";
  const create = action === "create";
  const title = translate(create ? "Folders.New" : edit ? "Folders.Edit" : "Folders.Delete", {
    name: source.name,
  });
  const message = translate("Folders.Confirm", {
    parent: context.index.tree.get(source.parent).name,
  });
  const { apply, render } = folderActions(context, source, action, title);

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
      render: edit ? render : undefined,
    },
  );
}

function folderActions(context, source, action, title) {
  let accept;
  const apply = async (event, control) => {
    const saved = await submitFolder(context, source, action, control.form.elements);

    if (saved === true) accept?.();

    return saved;
  };

  const render = (event, app) => {
    bindCategoryColor(app.element);

    const form = app.element.querySelector("form");

    accept = guardedClose(app, {
      subject: () => title + " / " + form.elements.name.value,
      changed: changedFields(form),
      save: () => form.reportValidity() && submitFolder(context, source, action, form.elements),
      discard: () => {},
    });
  };

  return { apply, render };
}
