import {
  defaultListId,
  setDefaultList,
} from "../../../infrastructure/persistence/recipient-lists.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";

export function listControls(form) {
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
    only: form.querySelector("[data-selected-only]"),
    preference: control("default"),
  };
}

export function restoreVisibility(controls, selectedOnly) {
  controls.only.checked = selectedOnly;
  controls.only.dispatchEvent(new Event("change"));
}

export function showListDefault({ preference, select }) {
  preference.closest("[data-default-label]").hidden = !select.value;
  preference.checked = Boolean(select.value && select.value === defaultListId());
}

async function saveDefault(controls) {
  const { preference, select } = controls;

  if (preference.getAttribute("aria-busy") === "true") return;
  preference.setAttribute("aria-busy", "true");
  try {
    const saved = await setDefaultList(preference.checked ? select.value : "");

    if (!saved) ui.notifications.warn(translate("ListChanged"));
  } finally {
    preference.removeAttribute("aria-busy");
    showListDefault(controls);
  }
}

export function bindListDefault(controls, fresh) {
  controls.preference.onchange = () => observe(saveDefault(controls));

  return fresh ? defaultListId() : "";
}
