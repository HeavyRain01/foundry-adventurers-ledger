import { rememberList } from "./issued-revisions.js";
import { bindFieldActions } from "../input/native-controls.js";
import { eligiblePair, recipientLists, writeRecipientList } from "../invoices/recipient-lists.js";
import { dialog, observe, translate } from "./dialogs.js";

function choices(root) {
  return root.querySelectorAll("[data-recipient-pair]");
}
function selectedPairs(root) {
  return [...choices(root)]
    .filter((input) => input.checked)
    .map(({ dataset: { actorId, recipientId } }) => ({ actorId, recipientId }));
}
function selectPairs(root, pairs) {
  for (const input of choices(root)) {
    const match = pairs.some(
      (pair) =>
        pair.actorId === input.dataset.actorId && pair.recipientId === input.dataset.recipientId,
    );
    if (input.checked === match) continue;
    input.checked = match;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }
}

function listControls(form) {
  const control = (key) => form.querySelector("[data-list-" + key + "]");
  return {
    select: form.querySelector("[data-saved-list]"),
    name: control("name"),
    edit: control("edit"),
    remove: control("delete"),
    create: control("new"),
    editor: control("editor"),
    save: control("save"),
    cancel: control("cancel"),
    feedback: control("feedback"),
  };
}

function refresh(controls, listId) {
  const lists = recipientLists();
  controls.select.replaceChildren(
    new Option(translate("ChooseRecipientList"), ""),
    ...lists.map((list) => new Option(list.name, list.id)),
  );
  controls.select.value = lists.some((list) => list.id === listId) ? listId : "";
  controls.edit.hidden = controls.remove.hidden = !controls.select.value;
  return lists.find((list) => list.id === controls.select.value);
}

function loadMembers(form, controls, list, merge) {
  const pairs = list?.pairs ?? [];
  const previous = selectedPairs(form).filter(eligiblePair);
  const unavailable = pairs.filter(
    (pair) =>
      !eligiblePair(pair) ||
      ![...choices(form)].some(
        ({ dataset }) =>
          dataset.actorId === pair.actorId && dataset.recipientId === pair.recipientId,
      ),
  );
  selectPairs(form, [
    ...(merge ? previous : []),
    ...pairs.filter((pair) => !unavailable.includes(pair)),
  ]);
  controls.feedback.hidden = !unavailable.length;
  controls.feedback.textContent = unavailable.length
    ? unavailableMessage(list, unavailable, merge ? previous : [])
    : "";
}

function unavailableMessage(list, unavailable, previous) {
  const added = list.pairs.filter(
    (pair) =>
      !unavailable.includes(pair) &&
      !previous.some(
        (member) => member.actorId === pair.actorId && member.recipientId === pair.recipientId,
      ),
  );
  const summary = translate(added.length === 1 ? "ListAddedOne" : "ListAdded", {
    name: list.name,
    count: added.length,
  });
  const members = unavailable.map((pair) => pair.userName + " / " + pair.actorName).join(", ");
  return summary + "\n" + translate("ListUnavailable", { members });
}

async function confirmDelete(list, removed, focus) {
  await dialog(
    "service-delete",
    translate("DeleteListQuestion"),
    { name: list.name, description: translate("DeleteListBody") },
    [
      { action: "cancel", label: translate("Cancel"), default: true },
      {
        action: "delete",
        label: translate("DeleteList"),
        callback: async () => {
          const deletion = await writeRecipientList(list);
          if (deletion.error) ui.notifications.warn(translate(deletion.error));
          removed();
        },
      },
    ],
    { modal: true, close: focus },
  );
}

function labelSave(button, list) {
  button.setAttribute("aria-label", translate(list ? "SaveListChanges" : "SaveList"));
  button.dataset.tooltip = list ? "INVOICES.SaveListChanges" : "INVOICES.SaveList";
}

function bindEditor(form, controls, current) {
  let editing, previous;
  function close() {
    controls.name.setCustomValidity("");
    controls.editor.hidden = true;
    controls.create.hidden = false;
    controls.select.disabled = controls.edit.disabled = controls.remove.disabled = false;
    (editing && !controls.edit.hidden ? controls.edit : controls.create).focus();
  }
  function open(list) {
    editing = list;
    previous = selectedPairs(form);
    if (list) loadMembers(form, controls, list, false);
    controls.name.value = list?.name ?? "";
    labelSave(controls.save, list);
    controls.editor.hidden = false;
    controls.create.hidden = true;
    controls.select.disabled = controls.edit.disabled = controls.remove.disabled = true;
    controls.name.focus();
  }
  controls.name.oninput = () => controls.name.setCustomValidity("");
  controls.create.onclick = () => open(null);
  controls.edit.onclick = () => open(current());
  controls.cancel.onclick = () => {
    selectPairs(form, previous);
    close();
  };
  bindFieldActions(controls.name, controls.save, controls.cancel);
  controls.save.onclick = () => observe(saveEditor(form, controls, editing, close));
}

async function saveEditor(form, controls, editing, close) {
  if (controls.save.disabled) return;
  if (!controls.name.value.trim()) {
    controls.name.setCustomValidity(translate("ListNameRequired"));
    controls.name.reportValidity();
    controls.name.focus();
    return;
  }
  controls.save.disabled = true;
  try {
    const saved = await writeRecipientList(editing, controls.name.value, selectedPairs(form));
    if (saved.error) {
      controls.name.setCustomValidity(translate(saved.error));
      controls.name.reportValidity();
      return;
    }
    refresh(controls, saved.id);
    rememberList(form, saved);
    close();
  } finally {
    controls.save.disabled = false;
  }
}

export function bindSavedRecipients(form) {
  const controls = listControls(form);
  refresh(controls);
  const current = () => recipientLists().find((list) => list.id === controls.select.value);
  controls.select.onfocus = () => refresh(controls, controls.select.value);
  controls.select.onchange = () => {
    const list = refresh(controls, controls.select.value);
    rememberList(form, list);
    loadMembers(form, controls, list, true);
  };
  controls.remove.onclick = () => {
    const list = current();
    if (list)
      observe(
        confirmDelete(
          list,
          () => {
            refresh(controls);
            rememberList(form, null);
          },
          () => controls.select.focus(),
        ),
      );
  };
  bindEditor(form, controls, current);
}
