import { categoryIds } from "../catalog/catalog-core.js";
import { observe, translate } from "./dialogs.js";

const TRANSFER = "application/x-invoices-catalog";
let dragged;

export function bindCatalogDrag(element, entry) {
  element.addEventListener("dragstart", (event) => {
    dragged = entry;
    event.dataTransfer.setData(TRANSFER, entry.id);
    event.dataTransfer.effectAllowed = "link";
  });
  element.addEventListener("dragend", () => {
    dragged = null;
  });
}

export function relationOptions(entry, entries) {
  if (!entry) return null;
  if (entry.kind === "service")
    return {
      label: translate("LinkCategory"),
      options: entries.filter(
        ({ kind, id: categoryId }) =>
          kind === "category" && !categoryIds(entry).includes(categoryId),
      ),
    };
  if (entry.kind !== "place") return null;
  const linked = entries.filter((item) => item.kind === "attachment" && item.placeId === entry.id);
  return {
    label: translate("LinkService"),
    options: entries.filter(
      (item) =>
        item.kind === "service" &&
        !item.archived &&
        !linked.some(({ serviceId }) => serviceId === item.id),
    ),
  };
}

async function attach(catalog, target, sourceId, refresh) {
  const entries = catalog.list();
  const entry = entries.find(({ id: entryId }) => entryId === target.id);
  const source = relationOptions(entry, entries)?.options.find(
    ({ id: entryId }) => entryId === sourceId,
  );
  if (!source) return;
  const service = entry.kind === "service";
  const next = service
    ? { ...entry, categoryIds: [...categoryIds(entry), sourceId] }
    : { kind: "attachment", name: source.name, serviceId: sourceId, placeId: entry.id, terms: {} };
  const error = await catalog.save(next, service ? entry : null);
  if (error) ui.notifications.warn(translate(error));
  await refresh();
}

function bindDrop(element, entry, status, available, link, cleanup) {
  const clear = () => {
    element.classList.remove("invoices-valid-drop");
    status.textContent = "";
  };
  const hover = (event) => {
    if (!event.dataTransfer.types.includes(TRANSFER) || !available(dragged?.id)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "link";
    element.classList.add("invoices-valid-drop");
    status.textContent = translate(entry.kind === "service" ? "DropCategory" : "DropService", {
      name: dragged.name,
      target: entry.name,
    });
  };
  const leave = (event) => {
    if (!element.contains(event.relatedTarget)) clear();
  };
  const drop = (event) => {
    const sourceId = event.dataTransfer.getData(TRANSFER);
    clear();
    if (!available(sourceId)) return;
    event.preventDefault();
    link(sourceId);
  };
  listenForDrop(element, { dragover: hover, dragleave: leave, drop }, cleanup, clear);
}

function listenForDrop(element, events, cleanup, clear) {
  const controller = new AbortController();
  const options = { signal: controller.signal };
  for (const [event, handler] of Object.entries(events))
    element.addEventListener(event, handler, options);
  cleanup.push(() => {
    controller.abort();
    clear();
  });
}

export function bindRelation(pane, body, catalog, entry, relation, refresh, cleanup) {
  if (!relation) return;
  const link = (sourceId) => observe(attach(catalog, entry, sourceId, refresh));
  const status = body.querySelector("[data-catalog-drop-status]");
  const available = (sourceId) => {
    const entries = catalog.list();
    const current = entries.find(({ id: entryId }) => entryId === entry.id);
    return relationOptions(current, entries)?.options.some((option) => option.id === sourceId);
  };
  const form = body.querySelector("[data-catalog-link]");
  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    link(form.elements.namedItem("relationId").value);
  });
  bindDrop(pane, entry, status, available, link, cleanup);
}
