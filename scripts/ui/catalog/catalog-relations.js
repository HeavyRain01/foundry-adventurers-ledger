import { categoryIds, singleCategory } from "../../domains/catalog/categories/categories-core.js";
import { confirmCatalogAttachment } from "./categories/category-confirmation.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";

const TRANSFER = "application/x-invoices-catalog";
let dragged;
let clearPreview;

function artworkDragPreview(image) {
  const preview = document.createElement("canvas");
  const bounds = image.getBoundingClientRect();
  const scale = Math.min(1, 96 / Math.max(bounds.width, bounds.height));

  preview.width = Math.max(1, Math.round(bounds.width * scale));
  preview.height = Math.max(1, Math.round(bounds.height * scale));

  const fit = Math.max(preview.width / image.naturalWidth, preview.height / image.naturalHeight);
  const width = image.naturalWidth * fit;
  const height = image.naturalHeight * fit;

  preview
    .getContext("2d")
    .drawImage(image, (preview.width - width) / 2, (preview.height - height) / 2, width, height);

  return preview;
}

export function bindCatalogDrag(element, entry) {
  element.addEventListener("dragstart", (event) => {
    const header = element.closest(".invoices-entity-grid-header");
    const image = element.closest("[data-category-drag-media]")?.querySelector("img");

    if (image?.complete && image.naturalWidth) {
      const preview = artworkDragPreview(image);

      preview.style.cssText = "position:fixed;pointer-events:none";
      preview.style.left = event.clientX - 4 + "px";
      preview.style.top = event.clientY - 4 + "px";
      document.body.append(preview);
      event.dataTransfer.setDragImage(preview, 4, 4);
      requestAnimationFrame(() => preview.remove());
    } else if (header) {
      const { left, top } = header.getBoundingClientRect();

      event.dataTransfer.setDragImage(
        header,
        Math.round(event.clientX - left),
        Math.round(event.clientY - top),
      );
    }
    dragged = entry;
    event.dataTransfer.setData(TRANSFER, entry.id);
    event.dataTransfer.effectAllowed = "linkMove";
  });
  element.addEventListener("dragend", () => {
    dragged = null;
    clearPreview?.();
    clearPreview = null;
  });
}

export function bindServiceDrop(target, { service, preview, clear, link }) {
  target.addEventListener("dragover", (event) => {
    if (!event.dataTransfer.types.includes(TRANSFER) || !service(dragged?.id)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "link";
    if (clearPreview !== clear) clearPreview?.();
    clearPreview = clear;
    preview(dragged);
  });
  target.addEventListener("dragleave", (event) => {
    if (!target.contains(event.relatedTarget)) clear();
  });
  target.addEventListener("drop", (event) => {
    const entry = service(event.dataTransfer.getData(TRANSFER));

    if (!entry) return;
    event.preventDefault();
    event.stopPropagation();
    clearPreview = null;
    clear();
    link(entry);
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

export async function attach(catalog, target, sourceId, refresh) {
  const entries = catalog.list();
  const entry = entries.find(({ id: entryId }) => entryId === target.id);
  const source = relationOptions(entry, entries)?.options.find(
    ({ id: entryId }) => entryId === sourceId,
  );

  if (!source) return;

  const service = entry.kind === "service";

  if (service && categoryIds(entry)[0] !== categoryIds(target)[0])
    return ui.notifications.warn(translate("CatalogEditChanged"));

  const next = service
    ? { ...singleCategory(entry), categoryId: sourceId }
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

  const dropped = (sourceId) => {
    if (entry.kind !== "service") return link(sourceId);

    const source = catalog.list().find((record) => record.id === sourceId);

    if (source)
      observe(
        confirmCatalogAttachment(body.querySelector("[data-catalog-heading]"), entry, source, () =>
          attach(catalog, entry, sourceId, refresh),
        ),
      );
  };

  bindDrop(pane, entry, status, available, dropped, cleanup);
}
