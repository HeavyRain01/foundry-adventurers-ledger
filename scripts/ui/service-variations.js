import { guardChild, prepareChild } from "./catalog-guard.js";
import { amountInput, validDescriptionInputs } from "../domains/catalog/catalog-terms-core.js";
import { validRewardReference } from "../domains/catalog/services/reward-terms-core.js";
import { restoredDrafts } from "../infrastructure/persistence/catalog/catalog-versions.js";
import { bindCardBreadcrumb } from "./workspace/card-navigation.js";
import { serviceVariations } from "../domains/catalog/catalog-records-core.js";
import { dialog, observe, translate } from "./dialogs.js";
import { readVariation, variationFields, variationSummary } from "./service-variation-fields.js";
import { renderDialogContent } from "./templates/dom.js";

export function variationDraftError(draft, parameters, saved = []) {
  if (draft?.error || !parameters) return draft?.error;
  const hasItem = (name) =>
    parameters.some((input) => input.type === "item" && input.name === name);
  const numbers = new Set(parameters.filter(amountInput).map(({ name }) => name));
  if (
    (draft?.next ?? saved).some(
      ({ terms }) =>
        !validDescriptionInputs(terms?.source?.text, parameters) ||
        terms?.price?.some(
          ({ parameter, itemInput }) =>
            (itemInput && !hasItem(itemInput)) || (parameter && !numbers.has(parameter)),
        ) ||
        terms?.rewards?.some((line) => !validRewardReference(line, parameters)),
    )
  )
    return "VariationInvalidTerms";
}

function confirmDeletion(entry, remove, button) {
  return dialog(
    "service-variation-delete",
    translate("VariationDeleteTitle"),
    entry,
    [
      { action: "cancel", label: translate("Cancel"), default: true },
      {
        action: "delete",
        label: translate("ServiceDelete"),
        callback: remove,
        class: "invoices-service-delete",
      },
    ],
    { close: () => button.isConnected && button.focus() },
  );
}

function bindRows(body, state, draw, open) {
  body
    .querySelector("[data-variation-add]")
    .addEventListener("click", (event) => observe(open(event.currentTarget, null)));
  for (const button of body.querySelectorAll("[data-variation-edit], [data-variation-open]"))
    button.addEventListener("click", () =>
      observe(open(button, Number(button.dataset.variationEdit ?? button.dataset.variationOpen))),
    );
  for (const button of body.querySelectorAll("[data-variation-delete]")) {
    const index = Number(button.dataset.variationDelete);
    const remove = () => {
      state.rows.splice(index, 1);
      observe(draw("[data-variation-add]"));
    };
    button.addEventListener("click", () => {
      const entry = state.rows[index];
      if (entry.id) observe(confirmDeletion(entry, remove, button));
      else remove();
    });
  }
}

function bindVariationNavigation(editor, entry, close, navigation) {
  if (!navigation) {
    editor.querySelector("[data-variation-cancel]").dataset.draftBack = "";

    bindCardBreadcrumb(editor, { list: close, ancestor: close });
    return;
  }
  const returnToVariation = () =>
    navigation.ancestor(entry.id, { action: "edit-inline", entryId: entry.id });

  bindCardBreadcrumb(editor, {
    list: navigation.list,
    ancestor: (parentId) =>
      parentId === entry.id ? returnToVariation() : navigation.ancestor(parentId, entry.id),
  });
}

function showFields(editor, entry, index, state, button, navigation) {
  const original = [...state.rows];
  const close = () => {
    state.rows = original;
    editor.remove();
    state.editing = false;
    for (const control of state.section.querySelectorAll("button")) control.disabled = false;
    button.focus();
  };
  bindVariationNavigation(editor, entry, close, navigation);
  const stage = () => {
    const next = readVariation(editor, entry);
    if (next.error) {
      const alert = editor.querySelector("[data-variation-error]");
      alert.textContent = translate(next.error);
      alert.hidden = false;
      (editor.querySelector("[aria-invalid=true]") ?? alert).focus();
      return;
    }
    state.rows[index ?? original.length] = next;
    return true;
  };
  state.section.querySelector("[data-variation-editor]").replaceChildren(editor);
  guardChild(editor, state, stage, close, !!navigation);
  editor.querySelector('[name="variationName"]').focus();
}

export function bindVariations(element, service, entries, variationId, navigation) {
  const section = element.querySelector("[data-service-variations]");
  if (!section) return () => undefined;
  const original = serviceVariations(entries, service.id);
  const state = variationState(section, service, original);
  const dirty = () =>
    state.rows.length !== original.length ||
    state.rows.some((entry, index) => entry !== original[index]);
  const draw = async (focus) => {
    const rows = variationRows(state, service);
    const body = await renderDialogContent("service-variations", { rows });
    markVariations(body, state);
    bindRows(body, state, draw, (button, index) => openFields(state, entries, button, index));
    section.replaceChildren(body);
    updateFooter(element, Boolean(rows.length) || dirty());
    if (focus) section.querySelector(focus)?.focus();
  };
  state.ready = draw().then(() => openInitialVariation(state, entries, variationId, navigation));
  observe(state.ready);
  const draft = () => {
    if (state.editing) return { error: "VariationFinishEditing" };
    return dirty() ? { original, next: [...state.rows] } : undefined;
  };
  draft.ready = state.ready;
  return draft;
}

function updateFooter(element, hasVariations) {
  const hint = element.querySelector("[data-service-variation-hint]");
  const charge = element.querySelector("[data-service-charge-hint]");
  if (hint) hint.hidden = !hasVariations;
  if (charge) charge.hidden = hasVariations;
}

async function openFields(state, entries, button, index, navigation) {
  if (state.editing) return;
  const selector =
    index === null ? "[data-variation-add]" : `[data-row-id="${CSS.escape(state.rows[index].id)}"]`;
  if (!navigation && !(await prepareChild(button, false, selector))) return;
  state.editing = true;
  const controls = state.section.querySelectorAll("button");
  for (const control of controls) control.disabled = true;
  try {
    const entry = state.rows[index] ?? {};
    const editor = await variationFields(
      entry,
      entries,
      index !== null,
      null,
      state.section.closest("form"),
    );
    showFields(editor, entry, index, state, button, navigation);
  } catch (error) {
    state.editing = false;
    for (const control of controls) control.disabled = false;
    throw error;
  }
}

function openInitialVariation(state, entries, variationId, navigation) {
  const index = variationId ? state.rows.findIndex((row) => row.id === variationId) : -1;
  if (index >= 0)
    return openFields(
      state,
      entries,
      state.section.querySelector(`[data-variation-edit="${index}"]`),
      index,
      navigation,
    );
}

function variationState(section, service, original) {
  const state = {
    section,
    rows: restoredDrafts.has(service)
      ? (service.variations ?? []).map((row) => ({
          ...row,
          kind: "variant",
          serviceId: service.id,
        }))
      : [...original],
    editing: false,
  };
  return state;
}
function markVariations(body, state) {
  for (const button of body.querySelectorAll("[data-variation-edit]"))
    button.dataset.rowId = state.rows[button.dataset.variationEdit].id ?? "";
}
function variationRows(state, service) {
  return state.rows.map((entry, index) => ({
    index,
    image: entry.image || service.image || "icons/svg/book.svg",
    artwork: entry.image || service.image,
    name: entry.name,
    removable: true,
    summary: variationSummary(entry),
  }));
}
