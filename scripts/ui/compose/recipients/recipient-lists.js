import { guardList } from "../../workspace/editor-guard.js";
import { rememberList } from "../../individual/issued-revisions.js";
import { bindFieldActions } from "../../../input/native-controls.js";
import * as storage from "../../../infrastructure/persistence/recipient-lists.js";
import { dialog } from "../../blocks/dialog/dialogs.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";
import {
  bindListDefault,
  listControls,
  restoreVisibility,
  showListDefault,
} from "./recipient-preferences.js";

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

function refresh(controls, listId) {
  const lists = storage.recipientLists();

  controls.select.replaceChildren(
    new Option(translate("ChooseRecipientList"), ""),
    ...lists.map((list) => new Option(list.name, list.id)),
  );
  controls.select.value = lists.some((list) => list.id === listId) ? listId : "";
  controls.edit.hidden = controls.remove.hidden = !controls.select.value;
  showListDefault(controls);

  return lists.find((list) => list.id === controls.select.value);
}

function loadMembers(form, controls, list, merge) {
  const pairs = list?.pairs ?? [];
  const previous = selectedPairs(form).filter(storage.eligiblePair);
  const unavailable = pairs.filter(
    (pair) =>
      !storage.eligiblePair(pair) ||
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
          const deletion = await storage.writeRecipientList(list);

          if (deletion.error) return ui.notifications.warn(translate(deletion.error));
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

function openEditor(form, controls, list) {
  if (list) {
    loadMembers(form, controls, list, false);
    restoreVisibility(controls, list.selectedOnly);
  }
  controls.name.value = list?.name ?? "";
  labelSave(controls.save, list);
  controls.editor.hidden = false;
  controls.create.hidden = true;
  controls.select.disabled = controls.edit.disabled = controls.remove.disabled = true;
  controls.name.focus();
}

function bindEditor(form, controls, current) {
  let editing, previous, release;

  function close() {
    release?.();
    controls.name.setCustomValidity("");
    controls.editor.hidden = true;
    controls.create.hidden = false;
    controls.select.disabled = controls.edit.disabled = controls.remove.disabled = false;
    (editing && !controls.edit.hidden ? controls.edit : controls.create).focus();
  }

  function open(list) {
    editing = list;
    previous = { pairs: selectedPairs(form), only: controls.only.checked };
    openEditor(form, controls, list);
    release = guardList(controls, () => selectedPairs(form), save, discard, list);
  }

  controls.name.oninput = () => controls.name.setCustomValidity("");
  controls.create.onclick = () => open(null);
  controls.edit.onclick = () => open(current());

  function discard() {
    selectPairs(form, previous.pairs);
    restoreVisibility(controls, previous.only);
    close();
  }

  bindFieldActions(controls.name, controls.save, controls.cancel);

  const save = () => saveEditor(form, controls, editing, close);

  controls.save.onclick = () => observe(save());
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
    const saved = await storage.writeRecipientList(
      editing,
      controls.name.value,
      selectedPairs(form),
      controls.only.checked,
    );

    if (saved.error) {
      controls.name.setCustomValidity(translate(saved.error));
      controls.name.reportValidity();

      return;
    }
    refresh(controls, saved.id);
    rememberList(form, saved);
    close();

    return true;
  } finally {
    controls.save.disabled = false;
  }
}

export function bindSavedRecipients(form, fresh) {
  const controls = listControls(form);
  const initial = refresh(controls, bindListDefault(controls, fresh));
  const current = () => storage.recipientLists().find((list) => list.id === controls.select.value);

  controls.select.onfocus = () => refresh(controls, controls.select.value);

  function load(list) {
    rememberList(form, list);
    loadMembers(form, controls, list, true);
    restoreVisibility(controls, list?.selectedOnly ?? false);
  }

  controls.select.onchange = () => load(refresh(controls, controls.select.value));
  if (initial) load(initial);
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
