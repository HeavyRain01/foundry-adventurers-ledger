import {
  guardedClose,
  changedFields,
  registerEditor,
  resolveEditor,
} from "../workspace/editor-guard.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { collectionLabel } from "./catalog-navigation.js";
import { restoredDrafts } from "../../infrastructure/persistence/catalog/catalog-versions.js";

const parents = new WeakMap();

export function guardCatalog(form, entry, draft, save, exit) {
  const fields = changedFields(form);
  const parent = {
    entry,
    subject: () =>
      [collectionLabel(entry.kind), form.elements.name.value || entry.name || form.ariaLabel].join(
        " / ",
      ),
    changed: () => restoredDrafts.has(entry) || fields() || Boolean(draft()),
    save: (resume) => form.reportValidity() && withFilters(form, resume, () => save(resume)),
    discard: (resume) => withFilters(form, resume, () => exit(undefined, false, resume)),
  };

  parents.set(form, parent);
  registerEditor(form, parent);
  for (const button of form.querySelectorAll("[data-catalog-cancel]"))
    button.onclick = () => observe(resolveEditor(form, parent));
}

export async function prepareChild(button, required, selector) {
  const form = button.closest("form");
  const parent = parents.get(form);

  if (!parent) return true;

  const prerequisite = required || !parent.entry.id;

  if (!prerequisite && !parent.changed()) return true;

  const panel = form.closest("[data-manager-panel]");

  if (await resolveEditor(form, parent, prerequisite, true)) {
    const next = panel.querySelector(selector);

    if (next) next.click();
    else ui.notifications.warn(translate("RevisionMissing"));
  }

  return false;
}

export function guardChild(root, state, stage, close, direct) {
  const form = root.closest("form");
  const parent = parents.get(form);
  const button = root.querySelector("[data-variation-apply]");
  const panel = form.closest("[data-manager-panel]");
  const subject = () => childName(parent, root);

  async function save(resume) {
    if (button.disabled || !stage()) return false;
    state.editing = false;
    try {
      const saved = await parent.save(resume && !direct);

      if (saved && resume && !direct) focusSaved(panel, root);

      return saved;
    } finally {
      if (root.isConnected) state.editing = true;
    }
  }

  const discard = async () => {
    close();
    if (direct) await parent.discard(false);
  };
  const changed = changedFields(root);
  const child = { subject, changed, save, discard };

  registerEditor(root, child);
  button.onclick = () => observe(save(true));
  root.querySelector("[data-variation-cancel]").onclick = () =>
    observe(resolveEditor(root, child, false, true));
}

async function withFilters(form, resume, commit) {
  const filters = form.querySelector("[data-attachment-filters]");

  if (!resume || !filters) return commit();

  const panel = form.closest("[data-manager-panel]");
  const expanded = Array.from(
    form.querySelectorAll("[data-place-disclosure][aria-expanded=true]"),
    (button) => button.closest("[data-place-service-row]").dataset.placeServiceRow,
  );
  const saved = await commit();
  const next = panel.querySelector("[data-attachment-filters]");

  if (next && next !== filters) {
    next.querySelector("[data-changes-only]").checked =
      filters.querySelector("[data-changes-only]").checked;

    const search = next.querySelector("[type=search]");

    search.value = filters.querySelector("[type=search]").value;
    search.dispatchEvent(new Event("input", { bubbles: true }));
    for (const button of panel.querySelectorAll("[data-place-disclosure]")) {
      const serviceId = button.closest("[data-place-service-row]").dataset.placeServiceRow;

      if (expanded.includes(serviceId) !== (button.getAttribute("aria-expanded") === "true"))
        button.click();
    }
  }

  return saved;
}

const dialogSaves = new WeakMap();

export function guardRelated(application, save) {
  const form = application.element.querySelector("form");
  const accept = guardedClose(application, {
    subject: () =>
      [application.element.ariaLabel, form.elements.name.value].filter(Boolean).join(" / "),
    changed: changedFields(form),
    save: () => form.reportValidity() && save(form),
    discard: () => {},
  });

  dialogSaves.set(application, accept);
}

export function closeSaved(application) {
  dialogSaves.get(application)?.();

  return application.close();
}

function focusSaved(panel, root) {
  const name = root.querySelector("[name=variationName]")?.value.trim();
  const target =
    name &&
    Array.from(panel.querySelectorAll("[data-variation-edit],[data-place-link-edit]")).find(
      (button) => button.ariaLabel?.endsWith(" " + name),
    );

  (target || panel.querySelector("[data-place-service-drop],[data-variation-add]"))?.focus();
}

function childName(parent, root) {
  const child =
    root.querySelector("[name=variationName]")?.value ||
    root.querySelector("[data-card-ancestor]:last-of-type")?.textContent ||
    root.querySelector("h2")?.textContent;

  return [parent.subject(), child].join(" / ");
}

export async function resolveArchive(form, change) {
  const parent = parents.get(form);

  if (!parent?.changed()) return change();

  const panel = form.closest("[data-manager-panel]");

  if (await resolveEditor(form, parent, false, true))
    panel.querySelector("[data-catalog-archive]")?.click();
}
