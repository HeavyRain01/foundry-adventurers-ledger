import { MODULE_ID } from "../core/identity.js";
import { bindSelection, catalogOptions } from "./catalog-selection.js";
import { bindComposer, composeOptions, composerPanel, trackDraft } from "./composer.js";
import { dialog, observe, reportError, translate } from "./dialogs.js";
import { selectedPrices } from "./price-lines.js";
import { quoteDisplay } from "./quote-display.js";
import { selectedRewards } from "./reward-lines.js";
import { renderDialogContent } from "./templates/dom.js";

function formData(form) {
  const values = new FormData(form);
  const fields = { selections: selectedPrices(form), rewardSelections: selectedRewards(form) };
  for (const key of ["actorId", "recipientId", "serviceId", "attachmentId", "variantId"])
    fields[key] = values.get(key);
  const inputs = [];
  for (const [key, fieldValue] of values)
    if (key.startsWith("input.")) inputs.push([key.slice(6), fieldValue]);
  return { fields, inputs: Object.fromEntries(inputs) };
}

function previewControls(element) {
  return {
    preview: element.querySelector("[data-catalog-preview]"),
    reroll: element.querySelector("[data-catalog-reroll]"),
    send: element.querySelector('[data-action="send"]'),
    result: element.querySelector("[data-catalog-result]"),
  };
}

function updateControls({ targets, quote, busy }) {
  targets.preview.disabled = busy || Boolean(quote);
  targets.reroll.hidden = !quote?.canReroll;
  targets.reroll.disabled = busy || !quote?.canReroll;
  targets.send.disabled = busy || !quote;
}

function resetPreview(state) {
  state.revision++;
  state.quote = null;
  state.targets.result.replaceChildren();
  updateControls(state);
  state.refit();
}

async function showResult(prepared, target, current) {
  const context = prepared.error
    ? { error: translate(prepared.error) }
    : quoteDisplay(prepared.snapshot);
  const content = await renderDialogContent("catalog-preview", context);
  if (current()) target.replaceChildren(content);
}

async function previewQuote(state, service, form) {
  if (state.busy) return;
  for (const field of state.fields.querySelectorAll("select, input"))
    if (!field.reportValidity()) return;
  const attempt = state.revision;
  const formValues = formData(form);
  const current = () => attempt === state.revision && form.isConnected;
  state.busy = true;
  updateControls(state);
  try {
    const prepared = await service.preview(formValues.fields, formValues.inputs);
    if (!current()) return;
    await showResult(prepared, state.targets.result, current);
    if (current())
      state.quote = prepared.error ? null : { ...prepared, form: JSON.stringify(formValues) };
  } catch (error) {
    if (current()) resetPreview(state);
    reportError(error);
  } finally {
    state.busy = false;
    updateControls(state);
    if (form.isConnected) state.refit();
  }
}

async function sendQuote(state, service, form, sent) {
  const { quote } = state;
  if (state.busy || !quote || quote.form !== JSON.stringify(formData(form))) return;
  state.busy = true;
  updateControls(state);
  try {
    const error = await service.issue(quote);
    if (error) {
      resetPreview(state);
      return ui.notifications.warn(translate(error));
    }
    ui.notifications.info(translate("Sent"));
    await sent();
  } catch (error) {
    resetPreview(state);
    reportError(error);
  } finally {
    state.busy = false;
    updateControls(state);
  }
}

export function bindCatalogQuote(element, state, service) {
  const fields = element.querySelector("[data-compose-fields]") ?? element;
  bindComposer(fields);
  bindSelection(element, state.initial);
  const targets = previewControls(element);
  state.targets = targets;
  state.fields = fields;
  const form = targets.preview.form;
  fields.addEventListener("input", () => resetPreview(state));
  fields.addEventListener("change", () => resetPreview(state));
  for (const button of [targets.preview, targets.reroll])
    button.addEventListener("click", () => observe(previewQuote(state, service, form)));
  resetPreview(state);
  return () => {
    const { quote } = state;
    if (state.busy || quote?.form !== JSON.stringify(formData(form))) return null;
    if (service.isCurrent(quote)) return quote;
    resetPreview(state);
    ui.notifications.warn(translate("CatalogPreviewChanged"));
    return null;
  };
}

export function serviceOptions(catalog, selection) {
  const options = catalogOptions(catalog.list(), selection);
  if (!options.services.length) return { error: "CatalogNoServices" };
  const roles = composeOptions();
  if (!roles.actors.length) return { error: "NoEligibleActors" };
  return { ...roles, ...options, catalogMode: true };
}

export async function mountCatalogComposer(target, catalog, service) {
  const options = serviceOptions(catalog);
  const { body, form } = await composerPanel(options, options.error);
  if (form) {
    const state = { revision: 0, busy: false, refit: () => {} };
    bindCatalogQuote(form, state, service);
    trackDraft(form);
    form.addEventListener("submit", (event) => {
      event.preventDefault();
      observe(
        sendQuote(state, service, form, () => mountCatalogComposer(target, catalog, service)),
      );
    });
  }
  target.replaceChildren(body);
}

export function openCatalogComposer(catalog, service, selection) {
  if (!game.user.isGM) return;
  const options = serviceOptions(catalog, selection);
  if (options.error) return ui.notifications.warn(translate(options.error));
  const state = { revision: 0, busy: false, initial: selection };
  return dialog(
    "composer",
    translate(selection ? "NewTransaction" : "CatalogCompose"),
    options,
    [
      {
        action: "send",
        label: translate("Send"),
        disabled: true,
        callback: (event, button, application) =>
          sendQuote(state, service, button.form, () => application.close()),
      },
    ],
    {
      id: `${MODULE_ID}-catalog-composer`,
      classes: ["invoices-editor-dialog"],
      position: { top: 32, width: 560 },
      form: { closeOnSubmit: false },
      render: (event, application) => {
        state.refit = () => application.setPosition({ height: "auto" });
        bindCatalogQuote(application.element, state, service);
      },
    },
  );
}
