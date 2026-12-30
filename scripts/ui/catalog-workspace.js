import { fileNewRecord } from "./folder-controls.js";
import { visitPane } from "./workspace/pane-history.js";
import { placeDetailEntry, placeDetailRoute } from "../domains/catalog/places/place-detail-core.js";
import { visitCard } from "./workspace/card-navigation.js";
import { openPlaceJournal } from "../infrastructure/foundry/catalog/foundry-catalog.js";
import { serviceCount, cardContext, detailTerms, transactionSelection } from "./catalog-cards.js";
import { focusDetail } from "./catalog-detail-actions.js";
import { mountCatalogEditor, openCatalogEditor } from "./catalog-editor.js";
import {
  addLabel,
  focusList,
  renderPlaces,
  renderServices,
  renderSharedCards,
} from "./catalog-list-view.js";
import { bindDetail, addRelated } from "./catalog-detail-bindings.js";
import { catalogBreadcrumb } from "./catalog-breadcrumb.js";
import { bindCardNavigation, editorNavigation } from "./catalog-navigation.js";
import { placeServiceGroups } from "./catalog-place.js";
import { bindCatalogDrag, relationOptions } from "./catalog-relations.js";
import { observe } from "./dialogs.js";
import { serviceFilters } from "./services-list.js";
import { renderDialogContent } from "./templates/dom.js";

import { catalogProfile } from "./place-profile.js";
import { bindTermLinks } from "./catalog-term-display.js";
const bindings = new WeakMap();

function bindCards(body, entries, state) {
  const listen = (action, run) => {
    for (const button of body.querySelectorAll(`[data-catalog-${action}]`)) {
      const entryId = button.getAttribute(`data-catalog-${action}`);
      button.addEventListener("click", () => observe(run(entryId, button)));
    }
  };
  listen("detail", state.open);
  listen("journal", openPlaceJournal);
  const entryById = (entryId) => entries.find((entry) => entry.id === entryId);
  listen("start", (entryId) => state.start(transactionSelection(entryById(entryId), entries)));
  listen("add", state.add);
  for (const handle of body.querySelectorAll("[data-catalog-drag]"))
    bindCatalogDrag(
      handle,
      entries.find(({ id: entryId }) => entryId === handle.dataset.catalogDrag),
    );
}

async function renderCards(target, state, focusId) {
  const attempt = ++state.revision;
  const entries = state.catalog.list();
  const render =
    { services: renderServices, places: renderPlaces }[state.destination] ?? renderSharedCards;
  const body = await render(entries, state);
  if (attempt !== state.revision) return;
  state.cleanup.splice(0).forEach((release) => release());
  state.current = null;
  state.editing = false;
  state.listOrigin = null;
  bindCards(body, entries, state);
  target.replaceChildren(body);
  visitCard(target, null);
  if (focusId) focusList(body, focusId);
  return body;
}

function linkedService({ id: serviceId, name, image, archived }) {
  return {
    id: serviceId,
    name,
    image: image || "icons/svg/wingfoot.svg",
    archived,
    canStart: !archived,
  };
}

async function detailContext(entry, entries) {
  const card = cardContext(entry, entries, true);
  const related = addRelated(entry);
  const isPlace = entry.kind === "place";
  const placeServices = isPlace ? placeServiceGroups(card.children, entries) : [];
  const service = await catalogProfile(entry, entries, card.children);
  return {
    ...card,
    isAttachment: entry.kind === "attachment",
    isCategory: entry.kind === "category",
    linkedServices: entry.kind === "category" && card.children.map(linkedService),
    isPlace,
    placeServices,
    placeServiceCount: isPlace && serviceCount(placeServices.length),
    disablePlaceStart: isPlace && !placeServices.some((row) => row.canStart),
    name: service?.localName ?? card.name,
    inheritedOnly: entry.inheritedOnly,
    service,
    relation: isPlace ? null : relationOptions(entry, entries),
    terms: detailTerms(entry, entries),
    relatedAdd: related && addLabel(related.kind),
  };
}

async function renderDetail(target, state, entryId, focusId) {
  const entries = state.catalog.list();
  const entry = placeDetailEntry(entries, entryId);
  if (!entry) return state.list();
  if (entry.inheritedOnly) entries.push(entry);
  const attempt = ++state.revision;
  const context = await detailContext(entry, entries);
  context.requestedRevision = focusId?.revision;
  context.breadcrumb = catalogBreadcrumb({ ...entry, name: context.name }, entries);
  const body = await renderDialogContent(
    context.isCategory ? "category-detail" : "catalog-detail",
    context,
  );
  if (attempt !== state.revision) return;
  state.cleanup.splice(0).forEach((release) => release());
  state.current = entryId;
  state.editing = false;
  bindCards(body, entries, state);
  bindTermLinks(body, context.service?.columns);
  bindDetail(target, body, state, entry, context, entries, mountEditor);
  target.replaceChildren(body);
  const route = placeDetailRoute(entry);
  visitCard(target, route, () => Boolean(placeDetailEntry(state.catalog.list(), route)));
  if (focusId && !context.requestedRevision) focusDetail(body, focusId);
}

function refreshWorkspace(state) {
  if (state.editing) return;
  return state.current ? state.detail(state.current) : state.list();
}

function refreshOtherPanes(target, catalog) {
  const stage = target.closest(".invoices-stage");
  if (!stage) return;
  for (const pane of stage.querySelectorAll("[data-manager-panel]:not([hidden])")) {
    const content = pane.querySelector("[data-manager-content]");
    const state = bindings.get(content);
    if (content !== target && state?.catalog === catalog) observe(refreshWorkspace(state));
  }
}

function afterSave(state, entry, refresh, target) {
  return async (savedId, archived, resume) => {
    await fileNewRecord(state, entry, savedId);
    if (resume) {
      state.editing = false;
      const fresh = state.catalog.list().find((row) => row.id === (savedId || entry.id));
      if (fresh) await mountEditor(target, state, fresh, refresh);
      else await state.list();
    } else if (archived) await state.list("new");
    else if (entry.kind === "category" && savedId) await state.detail(savedId, savedId);
    else await refresh();
    state.changed();
  };
}
async function mountEditor(target, state, entry, refresh, variationId) {
  if (state.editing) return;
  state.editing = true;
  state.revision += 1;
  state.cleanup.splice(0).forEach((release) => release());
  try {
    await mountCatalogEditor(
      target,
      state.catalog,
      entry,
      afterSave(state, entry, refresh, target),
      variationId,
      editorNavigation(state, entry),
    );
    visitPane(target, `editor:${entry.kind}:${entry.id ?? ""}`, (panel) => {
      const content = panel.querySelector("[data-manager-content]");
      const local = bindings.get(content);
      if (local.editing) return;
      return entry.id ? local.editCard(entry.id, entry.id) : local.add(entry.kind);
    });
  } catch (error) {
    state.editing = false;
    throw error;
  }
}

function workspaceState(target, catalog, destination, start) {
  const state = {
    catalog,
    start,
    destination,
    revision: 0,
    cleanup: [],
    filters: { ...serviceFilters },
  };
  state.list = (focusId) => renderCards(target, state, focusId);
  state.detail = (entryId, focusId) => renderDetail(target, state, entryId, focusId);
  bindCardNavigation(target, state);
  state.back = () => state.list(state.listOrigin);
  state.changed = () => refreshOtherPanes(target, catalog);

  state.add = (kind) =>
    ["service", "place", "category"].includes(kind)
      ? mountEditor(target, state, { kind }, () => state.list("new"))
      : openCatalogEditor(state.catalog, { kind }, () => state.list("new"));
  state.editCard = (entryId, origin) => {
    const entry = state.catalog.list().find((record) => record.id === entryId);
    if (entry) return mountEditor(target, state, entry, () => state.list(origin));
    return state.list(origin);
  };
  return state;
}

export function mountCatalogWorkspace(target, catalog, destination, start) {
  if (!bindings.has(target))
    bindings.set(target, workspaceState(target, catalog, destination, start));
  return refreshWorkspace(bindings.get(target));
}
