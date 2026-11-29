import { CATALOG_KINDS } from "../catalog/catalog-core.js";
import { openCatalogEditor } from "./catalog-editor.js";
import { catalogLabel, kindLabels } from "./catalog-editor-context.js";
import { dialog, observe, translate } from "./dialogs.js";
import { renderDialogContent } from "./templates/dom.js";

function catalogSections(entries, include = () => true) {
  const name = (entryId) => entries.find((entry) => entry.id === entryId)?.name;
  return CATALOG_KINDS.filter(include).map((kind) => ({
    label: translate(kindLabels[kind]),
    kind,
    add: translate("CatalogAdd", { kind: translate(kindLabels[kind]) }),
    rows: entries
      .filter((entry) => entry.kind === kind)
      .map((entry) => ({
        id: entry.id,
        label: catalogLabel(entry),
        archived: entry.archived,
        context: [
          entry.categoryId,
          entry.serviceId,
          entry.placeId,
          entry.attachmentId,
          entry.variantId,
        ]
          .map(name)
          .filter(Boolean)
          .join(translate("PriceSeparator")),
      })),
  }));
}

function bindCatalog(element, catalog, compose, entries, saved) {
  const edit = (entry) => observe(openCatalogEditor(catalog, entry, saved));
  for (const button of element.querySelectorAll("[data-catalog-edit]")) {
    button.addEventListener("click", () =>
      edit(entries.find((entry) => entry.id === button.dataset.catalogEdit)),
    );
  }
  for (const button of element.querySelectorAll("[data-catalog-add]")) {
    button.addEventListener("click", () => edit({ kind: button.dataset.catalogAdd }));
  }
  element
    .querySelector("[data-catalog-compose]")
    ?.addEventListener("click", () => observe(compose()));
}

export async function mountCatalog(target, catalog, places) {
  const entries = catalog.list();
  const placeKinds = ["place", "attachment", "placeVariant"];
  const sections = catalogSections(entries, (kind) => placeKinds.includes(kind) === places);
  const body = await renderDialogContent("catalog-manager", { sections, expanded: true });
  bindCatalog(body, catalog, null, entries, () => mountCatalog(target, catalog, places));
  target.replaceChildren(body);
}

export function openCatalogManager(catalog, compose) {
  if (!game.user.isGM) return;
  const entries = catalog.list();
  return dialog(
    "catalog-manager",
    translate("CatalogManager"),
    { sections: catalogSections(entries), showCompose: true },
    [{ action: "close", label: translate("Close") }],
    {
      position: { width: 640 },
      render: (event, application) =>
        bindCatalog(application.element, catalog, compose, entries, async () => {
          await application.close();
          return openCatalogManager(catalog, compose);
        }),
    },
  );
}
