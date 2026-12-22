import { bindPicker, localExtras } from "./currency-picker.js";
import { guardCatalog, guardRelated, closeSaved } from "./catalog-guard.js";
import { adjustmentFields } from "./term-adjustment.js";
import { previousEntry } from "../catalog/previous-entry.js";
import { bindCardBreadcrumb } from "./card-navigation.js";
import { catalogRewards } from "./catalog-rewards.js";
import { bindCategoryColor } from "./category-color-field.js";
import { parseParameters, parseTerms } from "../catalog/catalog-terms-core.js";
import { openPlaceJournal } from "../catalog/foundry-catalog.js";
import { editorContext, kindLabels } from "./catalog-editor-context.js";
import { bindCatalogPrices, selectedCatalogPrices, overridePrices } from "./catalog-prices.js";
import { bindDescriptionSource } from "./service-description.js";
import { bindDescriptions, readDescription } from "./descriptions.js";
import { dialog, observe, reportError, translate } from "./dialogs.js";
import { bindPlaceLinks } from "./place-links.js";
import { bindRewards } from "./reward-lines.js";
import { bindParameters, parameterRows } from "./service-inputs.js";
import { bindServiceCategory } from "./service-category-target.js";
import { bindServiceArchive } from "./service-archive.js";
import { bindServiceMedia } from "./service-media.js";
import { bindVariations, variationDraftError } from "./service-variations.js";
import { editorPanel } from "./catalog-editor-panel.js";

function termFields(fields, values, entry, entries, main, priceRows) {
  const attachment = entries.find((record) => record.id === fields.attachmentId);
  const serviceId = fields.serviceId ?? attachment?.serviceId;
  const service = entries.find((record) => record.id === serviceId);
  const isService = entry.kind === "service";
  const parameters = isService
    ? parseParameters(parameterRows(values))
    : (service?.parameters ?? []);
  if (!parameters) return { error: "CatalogInvalidParameters" };
  const terms = parseTerms(fields, priceRows, parameters, isService);
  const rewards = catalogRewards(main, parameters);
  if (!rewards) return { error: "CatalogInvalidTerms" };
  if (!terms || (isService && !terms.price.length && !rewards.length))
    return { error: "CatalogInvalidTerms" };
  Object.assign(terms, localExtras(main));
  if (rewards.length || fields.overrideRewards) terms.rewards = rewards;
  return { terms, ...(isService && { parameters }) };
}

function editedEntry(form, entry, entries) {
  const values = new FormData(form);
  const fields = { ...Object.fromEntries(values), ...readDescription(form) };
  const { kind } = entry;
  const name = fields.name.trim();
  if (!name) return { error: "CatalogNameRequired" };
  const next = { kind, name };
  if (kind === "category" && fields.color) next.color = fields.color;
  for (const field of ["image", "journalId"])
    if (fields[field] !== undefined) next[field] = fields[field].trim();
  if (next.journalId && !game.journal.has(next.journalId)) return { error: "RevisionMissing" };
  if (kind === "place") Object.assign(next, adjustmentFields(form));
  if (kind === "place" || kind === "category")
    return { ...next, ...readDescription(form, "placeDescription") };
  if (kind === "service")
    Object.assign(next, {
      categoryId: fields.categoryId,
      archived: Boolean(entry.archived),
    });
  for (const field of ["serviceId", "placeId", "attachmentId", "variantId"])
    if (entry[field] || fields[field]) next[field] = entry[field] ?? fields[field];
  return { ...next, ...editorTerms(form, fields, next, values, entry, entries) };
}

function editorTerms(form, fields, next, values, entry, entries) {
  if (form.querySelector("[data-service-table-drop][data-table-lookup]"))
    return { error: "QuoteDrawing" };
  const { kind } = entry;
  const main = form.querySelector("[data-service-main]") ?? form;
  return termFields(
    { ...fields, ...next },
    values,
    entry,
    entries,
    main,
    kind === "service" ? selectedCatalogPrices(main) : overridePrices(values, entry.terms?.price),
  );
}

function editorActions(catalog, entry, onSaved) {
  let saving = false;
  return async (next, application, draft, resume) => {
    if (saving) return;
    const errorKey =
      next.error ??
      (entry.kind === "place"
        ? draft?.error
        : variationDraftError(draft, next.parameters, entry.variations));
    if (errorKey) return ui.notifications.warn(translate(errorKey));
    saving = true;
    try {
      let savedId;
      const saved = (recordId) => (savedId = recordId);
      const previous = previousEntry(entry);
      const error =
        entry.kind === "category"
          ? await catalog.saveCategory(next, previous, saved)
          : await catalog.save(next, previous, draft, saved);
      if (error) return ui.notifications.warn(translate(error));
      await closeSaved(application);
      await onSaved(savedId, next.archived && !entry.archived, resume);
      return true;
    } catch (error) {
      reportError(error);
    } finally {
      saving = false;
    }
  };
}

function bindEditor(application, entry, archive) {
  const element = application.element;
  bindCategoryColor(element);
  bindDescriptions(element);
  bindParameters(element);
  bindRewards(element, entry.terms?.rewards);
  bindCatalogPrices(element, entry.terms?.price);
  bindPicker(element.querySelector("[data-service-main]"), entry.terms);
  bindServiceMedia(element);
  const refit = () => {
    if (element.isConnected && application.rendered) application.setPosition({ height: "auto" });
  };
  element.addEventListener("change", refit);
  element.addEventListener("click", (event) => {
    if (event.target.closest("[data-parameter-add], [data-parameter-remove]")) refit();
  });
  bindDescriptionSource(element);
  bindServiceArchive(element, entry, archive);
  const journal = element.querySelector('[name="journalId"]');
  const open = element.querySelector("[data-catalog-journal]");
  if (!open) return;
  const sync = () => {
    open.disabled = !journal.value;
  };
  journal.addEventListener("change", sync);
  open.addEventListener("click", () => observe(openPlaceJournal(journal.value)));
  sync();
}

function editorDialogOptions(entry, save, bindDraft) {
  return {
    classes: ["invoices-editor-dialog"],
    position: { top: 32, width: entry.kind === "service" ? 1020 : 620 },
    form: { closeOnSubmit: false },
    render: (event, application) => {
      bindEditor(application, entry, () =>
        save({ ...entry, archived: !entry.archived }, application),
      );
      bindDraft(application.element, application);
    },
  };
}

export function openCatalogEditor(catalog, entry, onSaved) {
  const entries = catalog.list();
  const context = editorContext(entry, entries);
  const save = editorActions(catalog, entry, onSaved);
  let variationDraft;
  const title = translate(entry.id ? "CatalogEdit" : "CatalogAdd", {
    kind: translate(kindLabels[entry.kind]),
  });
  return dialog(
    entry.kind === "service" ? "service-editor" : "catalog-editor",
    title,
    context,
    [
      {
        action: "save",
        label: translate("Save"),
        default: true,
        callback: (event, button, application) =>
          save(editedEntry(button.form, entry, entries), application, variationDraft?.()),
      },
    ],
    editorDialogOptions(entry, save, (element, app) => {
      bindServiceCategory(element, catalog, entry);
      variationDraft = bindVariations(element, entry, entries);
      guardRelated(app, (form) => save(editedEntry(form, entry, entries), app, variationDraft()));
    }),
  );
}

export async function mountCatalogEditor(target, catalog, entry, onSaved, variationId, navigation) {
  const entries = catalog.list();
  const { form, shell } = await editorPanel(entry, entries);
  bindCardBreadcrumb(shell, navigation);
  const application = { element: form, close: async () => target.replaceChildren() };
  const save = editorActions(catalog, entry, onSaved);
  bindEditor(application, entry, () => save({ ...entry, archived: !entry.archived }, application));
  bindServiceCategory(form, catalog, entry);
  const draft =
    entry.kind === "place"
      ? await bindPlaceLinks(form, entry, entries, navigation)
      : bindVariations(form, entry, entries, variationId, navigation);
  const commit = (resume) => save(editedEntry(form, entry, entries), application, draft(), resume);
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    observe(commit());
  });
  target.replaceChildren(shell);
  guardCatalog(form, entry, draft, commit, onSaved);
  await draft.ready;
  form.elements.namedItem("name").focus();
}
