import { bindQuotePolicy, startQuote, refreshCurrencyPickers } from "./currency-picker.js";
import { bindSharedComposer } from "./shared-composer.js";
import { historyFields, showCopy } from "./history-copy.js";
import { bindQuoteItems } from "./quote-item-input.js";
import { guardSchedule } from "./schedule-guard.js";
import { registerQuoteReplacement } from "./quote-change.js";
import { modeContext } from "./transaction-context.js";
import { registerComposer } from "./draft-dialog.js";
import { bindQuoteRefresh, restoreEdits } from "./quote-refresh.js";
import { composerValidation } from "./composer-validation.js";
import { editFields, restoreQuote, restoreRecipients } from "./schedule-prefill.js";
import { editTiming } from "./schedule-timing-edit.js";
import { termsSource } from "./review-page.js";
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
import { bindGuided, guidedContext } from "./guided-compose.js";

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
    saved: services.initial ?? selection?.edits,
    saveButton: services.saveButton ?? form.querySelector("[data-direct-delivery]"),
  };
  startQuote(form, state.saved);
  const controller = serviceMode
    ? bindCatalogQuote(form, state, services.service, recipients)
    : customQuote(form, services.oneOff, recipients, state.saved, state);
  if (services.initial) restoreQuote(form, services.initial);
  restoreEdits(form, selection?.edits);
  if (serviceMode) bindQuoteItems(form);
  trackDraft(form);
  const issue = serviceMode ? services.service.issue : services.oneOff.issue;
  state.review = bindSend(form, controller, { ...services, issue }, sent);
  if (services.record) services.review = state.preview;
  return body;
}

async function transactionRecipients(fresh = true) {
  const picker = await renderDialogContent("recipient-picker", recipientOptions());
  const recipients = bindRecipientPicker(picker);
  bindSavedRecipients(picker, fresh);
  return { picker, recipients, toolbar: picker.querySelector(".invoices-recipient-toolbar") };
}

function quoteMode(services, mode, launch, sent, recipients) {
  return createMode(
    { ...services, initial: launch.initial },
    launch.selection,
    mode === "service",
    async () => {
      await sent();
      return launch.completed?.();
    },
    recipients,
  );
}

function bindLaunch(host, source, launch, modes, show, load) {
  source.addEventListener("change", () => observe(show()));
  const reload = (selection, refreshedFrom) => {
    const mode = source.querySelector("input:checked").value;
    modes.set(mode, load(mode, { ...launch, selection }));
    return show(false, refreshedFrom);
  };
  registerQuoteReplacement(host, reload);
  bindQuoteRefresh(host, reload);
  return async (initial, completed) => {
    Object.assign(launch, { completed, selection: initial });
    modes.delete("service");
    source.querySelector('[value="service"]').checked = true;
    await show(true);
  };
}

async function bindTransaction(host, services, sent) {
  const { initial, completed } = services;
  const launch = { selection: undefined, completed };
  const transaction = host.querySelector("[data-transaction]");
  // The view switch is already interactive while the schedule and recipients load.
  const present = bindGuided(transaction, services);
  services.readSchedule = await bindSchedule(transaction);
  const source = termsSource(host, initial?.serviceId ? "service" : "custom");
  const selectedMode = () => source.querySelector("input:checked").value;
  const modes = new Map();
  const { picker, recipients, toolbar } = await transactionRecipients(!initial);
  const refreshShared = bindSharedComposer(transaction, picker);
  const load = (mode, draft) => quoteMode(services, mode, draft, sent, recipients);
  if (initial)
    modes.set(selectedMode(), load(selectedMode(), { initial, selection: initial, completed }));
  async function show(launchService = false, refreshedFrom) {
    const mode = selectedMode();
    if (!modes.has(mode)) modes.set(mode, load(mode, launch));
    const pending = modes.get(mode);
    const body = await pending;
    if (mode !== selectedMode() || pending !== modes.get(mode)) return;
    mountFields(host, transaction, body, picker, toolbar, mode);
    refreshShared();
    present(body.querySelector("form"), launchService, refreshedFrom);
    if (!body.querySelector("form")) modes.delete(mode);
  }
  const replace = bindLaunch(host, source, launch, modes, show, load);
  await show();
  if (initial) showCopy(host, picker, initial);
  return replace;
}

function mountFields(host, transaction, body, picker, toolbar, mode) {
  placeRecipients(body, picker);
  transaction.querySelector("[data-transaction-fields]").replaceChildren(body);
  placeComposerControls(host, body, toolbar, mode);
  bindQuotePolicy(host, body.querySelector("form"));
}

async function mountCopy(mounts, target, services, selection, mount, completed) {
  if (!game.user.isGM) return;
  const current = mounts.get(target);
  const initial = await historyFields(selection.copy, services);
  if (mounts.get(target) !== current || !target.isConnected) return;
  if (target.closest("[hidden]") || target.querySelector("[data-draft]")) return;
  return mount(target, initial, completed);
}

export function transactionWorkspace(services) {
  const mounts = new WeakMap();
  function mount(target, initial, completed) {
    const ready = (async () => {
      await loadLedgerPartials();
      const body = await renderDialogContent("transaction-host", guidedContext());
      if (mounts.get(target) !== ready) return;
      target.replaceChildren(body);
      const reset = () => mount(target);
      registerComposer(body.querySelector("[data-transaction]"), reset);
      return bindTransaction(body, { ...services, initial, completed }, reset);
    })();
    mounts.set(target, ready);
    ready.catch(() => {
      if (mounts.get(target) === ready) mounts.delete(target);
    });
    return ready;
  }
  return async (target, selection, completed) => {
    if (selection?.copy) return mountCopy(mounts, target, services, selection, mount, completed);
    const selectService = await (mounts.get(target) ?? mount(target));
    if (selection) await selectService?.(selection, completed);
    refreshCurrencyPickers(target);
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
    const source = termsSource(
      host,
      initial.serviceId ? "service" : "custom",
      record.quote?.playerAlert,
    );
    source.disabled = true;

    const { picker, recipients, toolbar } = await transactionRecipients(false);
    const saveButton = host.querySelector("[data-schedule-save]");
    const edit = { ...services, initial, record, readSchedule, saveButton };
    const body = await createMode(edit, initial, !!initial.serviceId, back, recipients);
    placeRecipients(body, picker);
    host.querySelector("[data-transaction-fields]").replaceChildren(body);
    placeComposerControls(host, body, toolbar);
    bindQuotePolicy(host, body.querySelector("form"));
    if (restoreRecipients(picker, initial))
      ui.notifications.warn(translate("ScheduleMissingRecipients"));
    guardSchedule(host, edit, back, list);
  };
}
