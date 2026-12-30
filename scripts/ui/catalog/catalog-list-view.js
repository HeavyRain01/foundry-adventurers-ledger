import { folderContext } from "./folders/folder-view.js";
import { bindFolders } from "./folders/folder-controls.js";
import { categoryColor } from "../../core/category-color.js";
import { bindCategoryDefaults } from "./categories/category-defaults.js";
import { bindAttachmentCards } from "./categories/category-attachment.js";
import { cardContext } from "./catalog-cards.js";
import { catalogLabel, kindLabels } from "./catalog-editor-context.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { bindPlaceSearch, placesContext } from "./places/places-list.js";
import { bindListActions, serviceDeleteFocus } from "./services/service-list-actions.js";
import { bindServiceFilters, servicesContext } from "./services/services-list.js";
import { renderDialogContent } from "../templates/dom.js";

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
  const context = folderContext(entries, state, "place", placesContext(entries));
  const { rows } = context;
  const error = state.listError ? translate(state.listError) : null;
  const body = await renderDialogContent("places-list", {
    ...context,
    hasGrid: !!(rows.length || context.trail),
    error,
  });

  bindFolders(body, state, context.index, "place");
  bindPlaceSearch(body, context, state);
  bindListActions(body, state, "place");
  bindAttachmentCards(body, state, entries, true);

  return body;
}

export async function renderServices(entries, state) {
  const services = servicesContext(entries);
  const context = { ...services, ...folderContext(entries, state, "service", services.rows) };
  const error = state.listError ? translate(state.listError) : null;
  const body = await renderDialogContent("services-list", { ...context, error });

  bindAttachmentCards(body, state, entries);
  bindFolders(body, state, context.index, "service");
  bindServiceFilters(body, context, state.filters);
  bindListActions(body, state, "service");

  return body;
}

function focusCard(body, entryId) {
  return body.querySelector(`[data-catalog-detail="${CSS.escape(entryId)}"]`);
}

export function replaceList(target, body, origin) {
  const active = target.querySelector("[data-service-delete]:focus");
  const restore = !origin && active ? serviceDeleteFocus(active) : null;

  target.replaceChildren(body);

  return origin ? () => focusList(body, origin) : restore;
}

function focusList(body, origin) {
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
