import { openPlaceJournal } from "../catalog/foundry-catalog.js";
import { cardContext, detailTerms, serviceDetail, transactionSelection } from "./catalog-cards.js";
import { mountCatalogEditor, openCatalogEditor } from "./catalog-editor.js";
import { catalogLabel, kindLabels } from "./catalog-editor-context.js";
import { bindCatalogDrag, bindRelation, relationOptions } from "./catalog-relations.js";
import { observe, translate } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";

const ROOT_KINDS = { services: "service", places: "place", categories: "category" };
const ADD_KINDS = {
  services: ["service"],
  places: ["place", "attachment", "placeVariant"],
  categories: ["category"],
};
const bindings = new WeakMap();

function addLabel(kind) {
  return translate("CatalogAdd", { kind: translate(kindLabels[kind]) });
}

function bindCards(body, entries, state) {
  const listen = (action, run) => {
    for (const button of body.querySelectorAll(`[data-catalog-${action}]`)) {
      const entryId = button.getAttribute(`data-catalog-${action}`);
      button.addEventListener("click", () => observe(run(entryId)));
    }
  };
  listen("detail", state.open);
  listen("journal", openPlaceJournal);
  listen("start", (entryId) =>
    state.start(
      transactionSelection(
        entries.find((entry) => entry.id === entryId),
        entries,
      ),
    ),
  );
  listen("add", (kind) => openCatalogEditor(state.catalog, { kind }, state.list));
  listen("edit-variation", (entryId) => {
    const variation = entries.find((record) => record.id === entryId);
    return openCatalogEditor(state.catalog, variation, () =>
      state.detail(variation.serviceId, variation.id),
    );
  });
  for (const handle of body.querySelectorAll("[data-catalog-drag]"))
    bindCatalogDrag(
      handle,
      entries.find(({ id: entryId }) => entryId === handle.dataset.catalogDrag),
    );
}

function addRelated(entry) {
  if (entry.kind === "service") return { kind: "variant", serviceId: entry.id };
  if (entry.kind === "place") return { kind: "attachment", placeId: entry.id };
  if (entry.kind === "attachment") return { kind: "placeVariant", attachmentId: entry.id };
  return null;
}

async function revert(catalog, entry, field, refresh) {
  const terms = { ...entry.terms };
  delete terms[field];
  const error = await catalog.save({ ...entry, terms }, entry);
  if (error) ui.notifications.warn(translate(error));
  await refresh();
}

function bindDetail(target, body, state, entry, context) {
  const refresh = () => state.detail(entry.id);
  bindDetailNavigation(body, state, entry);
  body.querySelector("[data-catalog-edit-inline]").addEventListener("click", () => {
    state.editing = true;
    state.cleanup.splice(0).forEach((release) => release());
    const editor = mountCatalogEditor(target, state.catalog, entry, refresh);
    observe(editor);
  });
  body
    .querySelector("[data-catalog-add-related]")
    ?.addEventListener("click", () =>
      observe(openCatalogEditor(state.catalog, addRelated(entry), refresh)),
    );
  for (const button of body.querySelectorAll("[data-catalog-revert]"))
    button.addEventListener("click", () =>
      observe(revert(state.catalog, entry, button.dataset.catalogRevert, refresh)),
    );
  bindRelation(
    target.closest("[data-manager-panel]"),
    body,
    state.catalog,
    entry,
    context.relation,
    refresh,
    state.cleanup,
  );
}

function bindDetailNavigation(body, state, entry) {
  body.querySelector("[data-catalog-back]").addEventListener("click", () => observe(state.back()));
  body
    .querySelector("[data-catalog-parent]")
    ?.addEventListener("click", () => observe(state.detail(entry.serviceId, entry.id)));
}

function listCard(entry, entries) {
  const card = cardContext(entry, entries);
  const serviceCard = entry.kind === "service";
  const duplicateName = entries.some(
    (other) => other.kind === entry.kind && other.id !== entry.id && other.name === entry.name,
  );
  const label = catalogLabel(entry);
  return {
    ...card,
    label,
    serviceCard,
    title: serviceCard && !duplicateName ? entry.name : label,
    children:
      entry.kind === "category"
        ? []
        : card.children.map((child) => ({
            ...child,
            name: serviceCard ? child.name : catalogLabel(child),
          })),
  };
}

function focusCard(body, entryId) {
  return body.querySelector(`[data-catalog-detail="${CSS.escape(entryId)}"]`);
}

async function renderCards(target, state, focusId) {
  const attempt = ++state.revision;
  const entries = state.catalog.list();
  const rows = entries
    .filter(({ kind }) => kind === ROOT_KINDS[state.destination])
    .map((entry) => listCard(entry, entries));
  const sections = ADD_KINDS[state.destination].map((kind) => ({
    kind,
    label: translate(kindLabels[kind]),
    add: addLabel(kind),
  }));
  const body = await renderDialogContent("catalog-workspace", { rows, sections });
  if (attempt !== state.revision) return;
  state.cleanup.splice(0).forEach((release) => release());
  state.current = null;
  state.listOrigin = null;
  bindCards(body, entries, state);
  target.replaceChildren(body);
  if (focusId) (focusCard(body, focusId) ?? body.querySelector("[data-catalog-add]"))?.focus();
}

function detailContext(entry, entries) {
  const card = cardContext(entry, entries, true);
  const related = addRelated(entry);
  return {
    ...card,
    service: serviceDetail(entry, entries, card.children),
    relation: relationOptions(entry, entries),
    terms: detailTerms(entry, entries),
    relatedAdd: related && addLabel(related.kind),
  };
}

async function renderDetail(target, state, entryId, focusId) {
  const entries = state.catalog.list();
  const entry = entries.find((item) => item.id === entryId);
  if (!entry) return state.list();
  const attempt = ++state.revision;
  const context = detailContext(entry, entries);
  const body = await renderDialogContent("catalog-detail", context);
  if (attempt !== state.revision) return;
  state.cleanup.splice(0).forEach((release) => release());
  state.current = entryId;
  state.editing = false;
  bindCards(body, entries, state);
  bindDetail(target, body, state, entry, context);
  target.replaceChildren(body);
  if (focusId) (focusCard(body, focusId) ?? body.querySelector("[data-catalog-heading]"))?.focus();
}

export function mountCatalogWorkspace(target, catalog, destination, start) {
  let state = bindings.get(target);
  if (!state) {
    state = { catalog, start, destination, revision: 0, cleanup: [] };
    state.list = (focusId) => renderCards(target, state, focusId);
    state.detail = (entryId, focusId) => renderDetail(target, state, entryId, focusId);
    state.open = (entryId) => {
      if (!state.current) state.listOrigin = entryId;
      return state.detail(entryId, entryId);
    };
    state.back = () => state.list(state.listOrigin);
    bindings.set(target, state);
  }
  if (state.editing) return;
  return state.current ? state.detail(state.current) : state.list();
}
