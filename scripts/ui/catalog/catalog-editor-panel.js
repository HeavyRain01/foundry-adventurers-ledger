import { catalogBreadcrumb } from "./catalog-breadcrumb.js";
import { draftColor } from "./categories/category-color-field.js";
import { CATEGORY_FALLBACK_IMAGE, PLACE_FALLBACK_IMAGE } from "./catalog-cards.js";
import { editorContext } from "./catalog-editor-context.js";
import { renderDialogContent } from "../templates/dom.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";

const editorTemplates = { place: "place-editor", service: "service-editor" };

function editorBreadcrumb(entry, entries) {
  const titles = {
    category: ["CategoryNew", "CategoryEdit"],
    service: ["CatalogNewService", "ServiceEditTitle"],
    place: ["PlaceNew", "PlaceEditTitle"],
  };
  const title = translate(titles[entry.kind]?.[entry.id ? 1 : 0] ?? "CatalogEdit");

  return { title, breadcrumb: catalogBreadcrumb(entry, entries, title) };
}

export async function editorPanel(entry, entries) {
  const { title, breadcrumb } = editorBreadcrumb(entry, entries);

  if (entry.kind === "category") return categoryPanel(entry, entries, breadcrumb);

  const placeForm = entry.kind === "place";
  const template = editorTemplates[entry.kind] ?? "catalog-editor";
  const serviceSubmit = entry.id ? "RecordSaveChanges" : "CatalogCreateService";
  const content = await renderDialogContent(template, {
    ...editorContext(entry, entries),
    placeForm,
    fallbackImage: PLACE_FALLBACK_IMAGE,
  });
  const shell = await renderDialogContent("catalog-edit-panel", {
    placeForm,
    recordTitle: (placeForm || entry.kind === "service") && title,
    recordSubmit: translate(placeForm ? (entry.id ? "PlaceSave" : "PlaceCreate") : serviceSubmit),
    archiveLabel:
      entry.kind === "service" &&
      entry.id &&
      translate(entry.archived ? "CatalogRestore" : "CatalogArchive"),
    breadcrumb,
    creatingPlace: placeForm && !entry.id,
    creatingService: entry.kind === "service" && !entry.id,
    serviceForm: entry.kind === "service",
  });
  const form = shell.querySelector("form");

  form.querySelector("[data-catalog-fields]").replaceChildren(content);

  return { form, shell };
}

async function categoryPanel(entry, entries, breadcrumb) {
  const shell = await renderDialogContent("category-editor", {
    ...editorContext(entry, entries),
    color: draftColor(entry, entries),
    fallbackImage: CATEGORY_FALLBACK_IMAGE,
    breadcrumb,
    categoryTitle: translate(entry.id ? "CategoryEdit" : "CategoryNew"),
    recordTitle: breadcrumb.current,
    recordSubmit: translate(entry.id ? "CategorySave" : "CategoryCreate"),
  });

  return { shell, form: shell.querySelector("form") };
}
