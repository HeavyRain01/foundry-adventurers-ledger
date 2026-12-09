import { categoryColor } from "../core/category-color.js";
import { bindCategoryDefaults } from "./category-defaults.js";
import { bindAttachmentCards } from "./category-attachment.js";
import { cardContext } from "./catalog-cards.js";
import { catalogLabel, kindLabels } from "./catalog-editor-context.js";
import { translate } from "./dialogs.js";
import { bindPlaceSearch, placesContext } from "./places-list.js";
import { bindListActions } from "./service-list-actions.js";
import { bindServiceFilters, servicesContext } from "./services-list.js";
import { renderDialogContent } from "./templates/dom.js";

export function addLabel(kind) {
  return translate("CatalogAdd", { kind: translate(kindLabels[kind]) });
}

function sharedCard(entry, entries) {
  const card = cardContext(entry, entries);
  const label = catalogLabel(entry);
  return {
    ...card,
    label,
    categoryColor: categoryColor(entry),
    editLabel: translate("EditNamedVariation", { name: entry.name }),
    deleteLabel: translate("DeleteNamedVariation", { name: entry.name }),
  };
}

export async function renderSharedCards(entries, state) {
  const rows = entries
    .filter(({ kind }) => kind === "category")
    .map((entry) => sharedCard(entry, entries));
  const error = state.listError && translate(state.listError);
  const body = await renderDialogContent("catalog-workspace", { rows, error });
  bindListActions(body, state, "category");
  bindCategoryDefaults(body, state);
  return body;
}

export async function renderPlaces(entries, state) {
  const rows = placesContext(entries);
  const error = state.listError ? translate(state.listError) : null;
  const body = await renderDialogContent("places-list", { rows, error });
  bindPlaceSearch(body, rows, state);
  bindListActions(body, state, "place");
  bindAttachmentCards(body, state, entries, true);
  return body;
}

export async function renderServices(entries, state) {
  const context = servicesContext(entries);
  const error = state.listError ? translate(state.listError) : null;
  const body = await renderDialogContent("services-list", { ...context, error });
  bindAttachmentCards(body, state, entries);
  bindServiceFilters(body, context.rows, state.filters);
  bindListActions(body, state, "service");
  return body;
}

export function focusCard(body, entryId) {
  return body.querySelector(`[data-catalog-detail="${CSS.escape(entryId)}"]`);
}

export function focusList(body, origin) {
  const service =
    origin.serviceId && body.querySelector(`[data-service-card="${CSS.escape(origin.serviceId)}"]`);
  const control = service
    ? focusCard(service, origin.entryId)
    : typeof origin === "string"
      ? focusCard(body, origin)
      : body.querySelector(`[data-${origin.action}="${CSS.escape(origin.entryId)}"]`);
  const fallback = body.querySelector(
    ":is([data-service-card], [data-place-card], [data-category-card]):not([hidden]) h3 [data-catalog-detail]",
  );
  const preferred = control?.closest("[hidden]") ? fallback : control;
  (
    preferred ??
    (origin === "new" ? null : fallback) ??
    body.querySelector("[data-catalog-add]")
  )?.focus();
}
