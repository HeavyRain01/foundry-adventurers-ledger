import { parseParameters, parseTerms } from "../catalog/catalog-terms-core.js";
import { openPlaceJournal } from "../catalog/foundry-catalog.js";
import { editorContext, kindLabels } from "./catalog-editor-context.js";
import { bindDescriptions, readDescription } from "./descriptions.js";
import { dialog, observe, reportError, translate } from "./dialogs.js";
import { bindRewards, selectedRewards } from "./reward-lines.js";
import { renderDialogContent } from "./templates/dom.js";

function parameterRows(values) {
  const types = values.getAll("parameterType");
  const options = values.getAll("parameterChoices");
  return values.getAll("parameterName").map((name, index) => ({
    name: name.trim(),
    type: types[index],
    choices: options[index],
  }));
}

function termFields(fields, values, entry, entries, rewards) {
  const attachment = entries.find((record) => record.id === fields.attachmentId);
  const serviceId = fields.serviceId ?? attachment?.serviceId;
  const service = entries.find((record) => record.id === serviceId);
  const isService = entry.kind === "service";
  const parameters = isService
    ? parseParameters(parameterRows(values))
    : (service?.parameters ?? []);
  if (!parameters) return { error: "CatalogInvalidParameters" };
  const tenders = values.getAll("tender");
  const priceRows = values
    .getAll("quantity")
    .flatMap((quantity, index) =>
      quantity.trim() ? [{ quantity: quantity.trim(), tender: tenders[index] }] : [],
    );
  const terms = parseTerms(fields, priceRows, parameters, isService);
  if (!terms || (isService && !terms.price.length && !rewards.length))
    return { error: "CatalogInvalidTerms" };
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
  if (fields.image !== undefined) next.image = fields.image.trim();
  if (fields.journalId !== undefined) next.journalId = fields.journalId;
  if (kind === "place" || kind === "category")
    return { ...next, ...readDescription(form, "placeDescription") };
  if (kind === "service")
    Object.assign(next, {
      categoryId: fields.categoryId,
      categoryIds: values.getAll("categoryIds"),
      archived: Boolean(entry.archived),
    });
  for (const field of ["serviceId", "placeId", "attachmentId", "variantId"])
    if (entry[field] || fields[field]) next[field] = entry[field] ?? fields[field];
  return {
    ...next,
    ...termFields({ ...fields, ...next }, values, entry, entries, selectedRewards(form)),
  };
}

function bindParameterRow(row, sync) {
  row.querySelector("[data-parameter-remove]").addEventListener("click", () => {
    row.remove();
    sync();
  });
  const type = row.querySelector('[name="parameterType"]');
  const choices = row.querySelector('[name="parameterChoices"]');
  const enableChoices = () => {
    choices.closest("label").hidden = type.value !== "choice";
  };
  type.addEventListener("change", enableChoices);
  enableChoices();
}

function bindParameters(element) {
  const container = element.querySelector("[data-catalog-parameters]");
  if (!container) return;
  const template = element.querySelector("[data-parameter-template]");
  const add = element.querySelector("[data-parameter-add]");
  const sync = () => {
    add.disabled = container.children.length >= 24;
  };
  for (const row of container.children) bindParameterRow(row, sync);
  add.addEventListener("click", () => {
    const row = template.content.firstElementChild.cloneNode(true);
    container.append(row);
    bindParameterRow(row, sync);
    row.querySelector("input").focus();
    sync();
  });
  sync();
}

function editorActions(catalog, entry, onSaved) {
  let saving = false;
  return async (next, application) => {
    if (saving) return;
    if (next.error) return ui.notifications.warn(translate(next.error));
    saving = true;
    try {
      const error = await catalog.save(next, entry.id ? entry : null);
      if (error) return ui.notifications.warn(translate(error));
      await application.close();
      await onSaved();
    } catch (error) {
      reportError(error);
    } finally {
      saving = false;
    }
  };
}

function bindEditor(application, entry, archive) {
  const element = application.element;
  bindDescriptions(element);
  bindParameters(element);
  bindRewards(element, entry.terms?.rewards);
  const refit = () => {
    if (element.isConnected && application.rendered) application.setPosition({ height: "auto" });
  };
  element.addEventListener("change", refit);
  element.addEventListener("click", (event) => {
    if (event.target.closest("[data-parameter-add], [data-parameter-remove]")) refit();
  });
  bindSource(element);
  element.querySelector("[data-catalog-archive]")?.addEventListener("click", archive);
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

function bindSource(element) {
  const source = element.querySelector('[name="sourceType"]');
  if (source) {
    const sourceFields = element.querySelectorAll("[data-description-source]");
    const syncSource = () => {
      for (const field of sourceFields)
        field.hidden = field.dataset.descriptionSource !== source.value;
    };
    source.addEventListener("change", syncSource);
    syncSource();
  }
}

export function openCatalogEditor(catalog, entry, onSaved) {
  const entries = catalog.list();
  const context = editorContext(entry, entries);
  const save = editorActions(catalog, entry, onSaved);
  const title = translate(entry.id ? "CatalogEdit" : "CatalogAdd", {
    kind: translate(kindLabels[entry.kind]),
  });
  const archive = (application) =>
    observe(save({ ...entry, archived: !entry.archived }, application));
  return dialog(
    "catalog-editor",
    title,
    context,
    [
      {
        action: "save",
        label: translate("Save"),
        default: true,
        callback: (event, button, application) =>
          save(editedEntry(button.form, entry, entries), application),
      },
    ],
    {
      classes: ["invoices-editor-dialog"],
      position: { top: 32, width: 620 },
      form: { closeOnSubmit: false },
      render: (event, application) => bindEditor(application, entry, () => archive(application)),
    },
  );
}

export async function mountCatalogEditor(target, catalog, entry, onSaved) {
  const entries = catalog.list();
  const content = await renderDialogContent("catalog-editor", editorContext(entry, entries));
  const shell = await renderDialogContent("catalog-edit-panel", {});
  const form = shell.querySelector("form");
  form.querySelector("[data-catalog-fields]").replaceChildren(content);
  const application = { element: form, close: async () => target.replaceChildren() };
  const save = editorActions(catalog, entry, onSaved);
  bindEditor(application, entry, () =>
    observe(save({ ...entry, archived: !entry.archived }, application)),
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    observe(save(editedEntry(form, entry, entries), application));
  });
  form.querySelector("[data-catalog-cancel]").addEventListener("click", () => observe(onSaved()));
  target.replaceChildren(shell);
}
