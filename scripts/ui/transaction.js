import { composerValidation } from "./composer-validation.js";
import { dateFieldCommand } from "../input/native-controls.js";
import { currencyAmountFields } from "./currency-amount.js";
import { editFields, restoreQuote, restoreRecipients } from "./schedule-prefill.js";
import { editTiming } from "./schedule-timing-edit.js";
import { MODULE_ID } from "../core/identity.js";
import { editorCurrencies } from "./catalog-editor-context.js";
import { placeComposerControls, placeRecipients } from "./composer-controls.js";
import { bindSend } from "./transaction-send.js";
import { bindSchedule } from "./schedule-editor.js";
import { bindCatalogQuote } from "./catalog-composer.js";
import { bindComposer, composerPanel, invoiceForm, trackDraft } from "./composer.js";
import { bindCategoryPicker } from "./category-picker.js";
import { bindCustomTable } from "./custom-table.js";
import { bindQuoteDescription } from "./quote-description.js";
import { bindCustomPreview } from "./custom-preview.js";
import { observe, translate } from "./dialogs.js";
import { bindRecipientPicker, recipientOptions } from "./recipient-picker.js";
import { bindSavedRecipients } from "./recipient-lists.js";
import { loadLedgerPartials } from "./templates.js";
import { renderDialogContent } from "./templates/dom.js";

function customQuote(form, oneOff, recipients, initial, state) {
  bindComposer(form, initial);
  bindCategoryPicker(form);
  bindQuoteDescription(form)({ text: initial?.description, format: initial?.descriptionFormat });
  bindCustomTable(form, oneOff, initial?.customTable);
  const expected = bindCustomPreview(form, oneOff.preview, invoiceForm, state);
  return {
    additional: recipients,
    current: () => {
      const snapshot = expected();
      if (!snapshot) return null;
      const details = oneOff.resolve(invoiceForm(form));
      return details ? { details, snapshot } : { error: "CatalogInvalidRelation" };
    },
  };
}

async function createMode(services, selection, serviceMode, sent, recipients) {
  const { context, error } = modeContext(services, selection, serviceMode);
  const { body, form } = await composerPanel(context, error);
  if (!form) return body;
  const state = {
    validate: composerValidation(form, services),
    revision: 0,
    initial: selection,
    saved: services.initial,
    saveButton: services.saveButton ?? form.querySelector("[data-direct-delivery]"),
  };
  const controller = serviceMode
    ? bindCatalogQuote(form, state, services.service, recipients)
    : customQuote(form, services.oneOff, recipients, services.initial, state);
  if (services.initial) restoreQuote(form, services.initial);
  trackDraft(form);
  const issue = serviceMode ? services.service.issue : services.oneOff.issue;
  bindSend(form, controller, { ...services, issue }, sent);
  return body;
}

async function transactionRecipients(fresh = true) {
  const picker = await renderDialogContent("recipient-picker", recipientOptions());
  const recipients = bindRecipientPicker(picker);
  bindSavedRecipients(picker, fresh);
  return { picker, recipients, toolbar: picker.querySelector(".invoices-recipient-toolbar") };
}

function termsSource(host, initialMode) {
  const source = host.querySelector("[data-transaction-source]");
  const name = MODULE_ID + "-terms-" + foundry.utils.randomID();
  for (const radio of source.querySelectorAll("input")) {
    radio.name = name;
    radio.checked = radio.value === initialMode;
  }
  return source;
}

function quoteMode(services, mode, launch, sent, recipients) {
  return createMode(
    services,
    launch.selection,
    mode === "service",
    async () => {
      await sent();
      launch.completed?.();
    },
    recipients,
  );
}

async function bindTransaction(host, services, sent) {
  const launch = { selection: undefined, completed: undefined };
  services = { ...services, readSchedule: await bindSchedule(host) };
  const source = termsSource(host, "custom");
  const selectedMode = () => source.querySelector("input:checked").value;
  const fields = host.querySelector("[data-transaction-fields]");
  const modes = new Map();
  const { picker, recipients, toolbar } = await transactionRecipients();
  async function show() {
    const mode = selectedMode();
    if (!modes.has(mode)) modes.set(mode, quoteMode(services, mode, launch, sent, recipients));
    const pending = modes.get(mode);
    const body = await pending;
    if (mode !== selectedMode() || pending !== modes.get(mode)) return;
    placeRecipients(body, picker);
    fields.replaceChildren(body);
    placeComposerControls(host, body, toolbar, mode);
    if (!body.querySelector("form")) modes.delete(mode);
  }
  source.addEventListener("change", () => observe(show()));
  await show();
  return async (initial, completed) => {
    Object.assign(launch, { completed, selection: initial });
    modes.delete("service");
    source.querySelector('[value="service"]').checked = true;
    await show();
  };
}

export function transactionWorkspace(services) {
  const mounts = new WeakMap();
  function mount(target) {
    const ready = (async () => {
      await loadLedgerPartials();
      const body = await renderDialogContent("transaction-host");
      target.replaceChildren(body);
      return bindTransaction(body, services, () => mount(target));
    })();
    mounts.set(target, ready);
    ready.catch(() => {
      if (mounts.get(target) === ready) mounts.delete(target);
    });
    return ready;
  }
  return async (target, selection, completed) => {
    const selectService = await (mounts.get(target) ?? mount(target));
    if (selection) await selectService(selection, completed);
  };
}

export function scheduleComposer(services) {
  return async (target, record, back, list) => {
    const initial = editFields(record);
    await loadLedgerPartials();
    const host = await renderDialogContent("transaction-host", {
      editing: true,
      parents: [{ id: record.id, name: record.name }],
    });
    target.replaceChildren(host);
    const readSchedule = editTiming(host, record, await bindSchedule(host));
    const source = termsSource(host, initial.serviceId ? "service" : "custom");
    source.disabled = true;
    host.querySelector("[data-card-ancestor]").onclick = () => observe(back());
    host.querySelector("[data-card-collection]").onclick = () => observe(list());
    const { picker, recipients, toolbar } = await transactionRecipients(false);
    const saveButton = host.querySelector("[data-schedule-save]");
    const edit = { ...services, initial, record, readSchedule, saveButton };
    const body = await createMode(edit, initial, !!initial.serviceId, back, recipients);
    placeRecipients(body, picker);
    host.querySelector("[data-transaction-fields]").replaceChildren(body);
    placeComposerControls(host, body, toolbar);
    if (restoreRecipients(picker, initial))
      ui.notifications.warn(translate("ScheduleMissingRecipients"));
    host.querySelector("[data-schedule-discard]").onclick = () => observe(back());
    discardOnEscape(host, back);
  };
}

function modeContext(services, selection, serviceMode) {
  const options = serviceMode
    ? services.options(selection)
    : {
        ...recipientOptions(),
        customQuote: true,
        quoteCategories: services.oneOff.categories(),
      };
  const error = options.error || (!options.recipients?.length && "NoEligibleActors");
  const context = {
    ...options,
    tenders: editorCurrencies(true),
    categoryOverflow: options.quoteCategories?.length > 4,
    unified: true,
    directDelivery: !services.record,
  };
  context.priceCurrencies = currencyAmountFields(context.tenders, services.initial?.selections);
  context.rewardCurrencies = currencyAmountFields(
    context.tenders,
    services.initial?.rewardSelections,
  );
  return { context, error };
}
function discardOnEscape(host, back) {
  host.addEventListener("keydown", (event) => {
    if (
      dateFieldCommand(event) === "close" &&
      !event.defaultPrevented &&
      !host.querySelector("dialog[open]")
    ) {
      event.preventDefault();
      event.stopPropagation();
      observe(back());
    }
  });
}
