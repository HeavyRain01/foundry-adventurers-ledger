import { bindPlaceVariations, focusPlaceOverride } from "./catalog-place.js";
import { openCatalogEditor } from "./catalog-editor.js";
import { observe, reportError, translate } from "../../infrastructure/foundry/client-messages.js";
import {
  catalogRemoval,
  removeCatalogEntry,
  showCatalogRemoval,
} from "./services/service-list-actions.js";

export function focusDetail(body, focus) {
  const control =
    typeof focus === "string"
      ? body.querySelector(
          `[data-catalog-detail="${CSS.escape(focus)}"], [data-card-ancestor="${CSS.escape(focus)}"]`,
        )
      : body.querySelector(`[data-catalog-${focus.action}="${CSS.escape(focus.entryId)}"]`);
  const edit = focus?.action === "edit-inline" && body.querySelector("[data-catalog-edit-inline]");

  (control || edit || body.querySelector("[data-catalog-heading]"))?.focus();
}

function refreshDetail(state, entryId, focus) {
  return state.detail(entryId, focus).then(() => state.changed());
}

async function editEntry(state, current, entry, editInline, button) {
  const focus = { action: "edit-inline", entryId: entry.id };

  if (
    entry.id === current.id ||
    ["service", "place", "category", "attachment", "placeVariant"].includes(entry.kind)
  )
    return editInline(entry, focus);

  const editor = await openCatalogEditor(state.catalog, entry, () =>
    refreshDetail(state, current.id, focus),
  );

  editor.addEventListener("close", () => button.isConnected && button.focus(), { once: true });
}

function afterRemoval(state, current, plan, error) {
  const removed = plan.entry ?? plan.service ?? plan.place;
  const entryId = removed.id;

  if (error) {
    ui.notifications.warn(translate(error));

    return refreshDetail(state, current.id, { action: "delete", entryId });
  }
  if (current.id !== entryId) return refreshDetail(state, current.id, current.id);
  if (plan.owner) return refreshDetail(state, plan.owner.id, plan.owner.id);

  return state.back().then(() => state.changed());
}

function confirmDelete(state, current, entry, button) {
  const plan = catalogRemoval(state.catalog, entry.id, entry.kind);

  if (!plan) {
    ui.notifications.warn(translate("CatalogRemoveChanged"));

    return refreshDetail(state, current.id, current.id);
  }

  let saving = false;

  return showCatalogRemoval(plan, state.catalog.list(), button, async (application) => {
    if (saving) return;
    saving = true;
    try {
      const error = await removeCatalogEntry(state.catalog, plan, application);

      await application.close();
      await afterRemoval(state, current, plan, error);
    } catch (error) {
      reportError(error);
    } finally {
      saving = false;
    }
  });
}

function bindDetailActions(body, state, current, entries, editInline) {
  const find = (entryId) => entries.find(({ id: recordId }) => recordId === entryId);

  for (const button of body.querySelectorAll("[data-catalog-edit-inline]"))
    button.addEventListener("click", () =>
      observe(
        editEntry(state, current, find(button.dataset.catalogEditInline), editInline, button),
      ),
    );
  for (const button of body.querySelectorAll("[data-catalog-delete]"))
    button.addEventListener("click", () =>
      observe(confirmDelete(state, current, find(button.dataset.catalogDelete), button)),
    );
}

export function bindCatalogDetailEditors(target, body, state, entry, entries, mount) {
  const edit = async (record, focus) => {
    const link =
      record.kind === "attachment"
        ? record
        : entries.find((item) => item.id === record.attachmentId);
    const place = link && entries.find((item) => item.id === link.placeId);
    const parent =
      record.kind === "variant" &&
      entries.find((row) => row.kind === "service" && row.id === record.serviceId);

    await mount(place || parent || record, focus);
    if (place) focusPlaceOverride(target, link.serviceId, record.variantId);
  };

  bindDetailActions(body, state, entry, entries, edit);
  if (entry.kind === "attachment" || entry.kind === "place")
    bindPlaceVariations(body, state, entries);
}
