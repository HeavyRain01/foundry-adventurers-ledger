import { serviceVariations } from "../catalog/catalog-records-core.js";
import { dialog, observe, translate } from "./dialogs.js";
import { readVariation, variationFields, variationSummary } from "./service-variation-fields.js";
import { renderDialogContent } from "./templates/dom.js";

export function variationDraftError(draft, parameters) {
  if (!draft || draft.error) return draft?.error;
  const numbers = new Set(
    parameters
      .filter(({ type }) => ["number", "inlineRoll"].includes(type))
      .map(({ name }) => name),
  );
  if (
    draft.next.some(({ terms }) =>
      terms?.price?.some(({ parameter }) => parameter && !numbers.has(parameter)),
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

function showFields(editor, entry, index, state, draw, button) {
  const close = () => {
    editor.remove();
    state.editing = false;
    for (const control of state.section.querySelectorAll("button")) control.disabled = false;
    button.focus();
  };
  editor.querySelector("[data-card-collection]").addEventListener("click", close);
  editor.querySelector("[data-variation-cancel]").addEventListener("click", close);
  editor.querySelector("[data-variation-apply]").addEventListener("click", () => {
    const next = readVariation(editor, entry);
    if (next.error) {
      const alert = editor.querySelector("[data-variation-error]");
      alert.textContent = translate(next.error);
      alert.hidden = false;
      (editor.querySelector("[aria-invalid=true]") ?? alert).focus();
      return;
    }
    const position = index ?? state.rows.length;
    state.rows[position] = next;
    close();
    observe(draw(`[data-variation-edit="${position}"]`));
  });
  state.section.querySelector("[data-variation-editor]").replaceChildren(editor);
  editor.querySelector('[name="variationName"]').focus();
}

export function bindVariations(element, service, entries, variationId) {
  const section = element.querySelector("[data-service-variations]");
  if (!section) return () => undefined;
  const original = serviceVariations(entries, service.id);
  const state = { section, rows: [...original], editing: false };
  const dirty = () =>
    state.rows.length !== original.length ||
    state.rows.some((entry, index) => entry !== original[index]);
  const draw = async (focus) => {
    const rows = state.rows.map((entry, index) => ({
      index,
      image: entry.image || service.image || "icons/svg/book.svg",
      artwork: entry.image || service.image,
      name: entry.name,
      removable: true,
      summary: variationSummary(entry),
    }));
    const body = await renderDialogContent("service-variations", { rows });
    bindRows(body, state, draw, (button, index) => openFields(state, entries, draw, button, index));
    section.replaceChildren(body);
    updateFooter(element, Boolean(rows.length) || dirty());
    if (focus) section.querySelector(focus)?.focus();
  };
  observe(draw().then(() => openInitialVariation(state, entries, draw, variationId)));
  return () => {
    if (state.editing) return { error: "VariationFinishEditing" };
    return dirty() ? { original, next: [...state.rows] } : undefined;
  };
}

function updateFooter(element, hasVariations) {
  const hint = element.querySelector("[data-service-variation-hint]");
  const charge = element.querySelector("[data-service-charge-hint]");
  if (hint) hint.hidden = !hasVariations;
  if (charge) charge.hidden = hasVariations;
}

async function openFields(state, entries, draw, button, index) {
  if (state.editing) return;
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
    showFields(editor, entry, index, state, draw, button);
  } catch (error) {
    state.editing = false;
    for (const control of controls) control.disabled = false;
    throw error;
  }
}

function openInitialVariation(state, entries, draw, variationId) {
  const index = variationId ? state.rows.findIndex((row) => row.id === variationId) : -1;
  if (index >= 0)
    return openFields(
      state,
      entries,
      draw,
      state.section.querySelector(`[data-variation-edit="${index}"]`),
      index,
    );
}
