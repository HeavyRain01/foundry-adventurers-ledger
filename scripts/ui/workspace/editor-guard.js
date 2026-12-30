import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { ask } from "../compose/draft-prompt.js";

const editors = new WeakMap();

export function registerEditor(root, editor) {
  root.dataset.entityEditor = "";
  editors.set(root, editor);

  return () => {
    delete root.dataset.entityEditor;
    editors.delete(root);
  };
}

export function changedFields(root, extra = () => null) {
  const descriptions = initialDescriptions(root);
  const snapshot = () => {
    const fields = root.querySelectorAll("input,textarea,select,prose-mirror");

    return JSON.stringify([
      extra(),
      ...Array.from(fields)
        .filter(
          (field) =>
            field.type !== "search" &&
            !field.parentElement.closest("[data-invoice-description]") &&
            !root.contains(field.closest("dialog")) &&
            !field.closest(
              "[data-attachment-filters], [data-place-linked-rows], [data-list-editor], .editor-menu",
            ),
        )
        .map((field) => [
          field.name,
          descriptions.get(field) === field.value ? null : field.value,
          field.checked,
        ]),
    ]);
  };
  const initial = snapshot();

  return () => initial !== snapshot();
}

export function currentEditor(panel) {
  const root = panel?.querySelectorAll("[data-entity-editor]");

  return root?.length ? editors.get(root[root.length - 1]) : undefined;
}

export async function resolveEditor(root, editor, required = false, resume = false) {
  if (editor.busy) return false;
  editor.busy = true;
  try {
    const kind = required ? "Parent" : editor.schedule ? "Schedule" : "Record";
    const action =
      required || editor.changed()
        ? await ask(root, { kind, subject: editor.subject(), save: true, discard: !required })
        : "discard";

    if (!root.isConnected) return false;
    if (action === "save") return (await editor.save(resume)) === true;
    if (action !== "discard") return false;
    await editor.discard(resume);

    return true;
  } finally {
    editor.busy = false;
  }
}

export async function leavePanel(panel) {
  for (let editor = currentEditor(panel); editor; editor = currentEditor(panel)) {
    if (!(await resolveEditor(panel, editor)) || currentEditor(panel) === editor) return false;
  }

  return true;
}

export async function leavePanels(element, keep = []) {
  for (const panel of element.querySelectorAll("[data-manager-panel]:has([data-entity-editor])")) {
    if (!keep.includes(panel.dataset.paneKey) && !(await leavePanel(panel))) return false;
  }

  return true;
}

export function guardedClose(application, editor) {
  const close = application.close.bind(application);
  let accepted = false;

  application.close = async (...args) => {
    if (!accepted && (!(await resolveEditor(application.element, editor)) || accepted))
      return application;

    return close(...args);
  };

  return () => {
    accepted = true;
  };
}

export function guardList(controls, pairs, save, discard, list) {
  const snapshot = () => JSON.stringify([controls.name.value, pairs(), controls.only.checked]);
  const initial = snapshot();
  const editor = {
    subject: () =>
      [translate("RecipientList"), controls.name.value || list?.name].filter(Boolean).join(" / "),
    changed: () => snapshot() !== initial,
    save,
    discard,
  };

  controls.cancel.onclick = () => observe(resolveEditor(controls.editor, editor));

  return registerEditor(controls.editor, editor);
}

function initialDescriptions(root) {
  const values = new WeakMap();

  for (const field of root.querySelectorAll("[data-invoice-description]")) {
    // ProseMirror canonicalizes the initial HTML when its view opens.
    values.set(field, field.value);
    field.addEventListener("open", () => values.set(field, field.value), { once: true });
  }

  return values;
}
