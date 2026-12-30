import { guardChild, prepareChild } from "../catalog-guard.js";
import { localDraft } from "./place-variation-editor.js";
import { overrideNavigation } from "./place-override-navigation.js";

import { createPlaceOverrideEditor } from "./place-override-editor.js";
import { updateLinkOverride } from "./place-link-rows.js";

export async function openPlaceOverride(state, row, variant, trigger, action) {
  if (state.editing || state.switching) return;

  const direct = Boolean(trigger.dataset.localDetail);
  const service = state.entries.find((entry) => entry.id === row.attachment.serviceId);

  if (!service) return;
  if (
    !(await prepareChild(trigger, !row.attachment.id, overrideSelector(service, variant, action)))
  )
    return;

  return editOverride({ state, row, variant, trigger, service, action, direct });
}

function overrideSelector(service, variant, action) {
  const serviceId = CSS.escape(service.id);
  const card =
    `[data-place-service-row="${serviceId}"]` +
    (variant
      ? `[data-place-variant-row="${CSS.escape(variant.id)}"]`
      : ":not([data-place-variant-row])");
  const selector =
    action === "add"
      ? `[data-add-place-variation="${serviceId}"]`
      : card + (action === "copy" ? " [data-place-copy]" : " [data-place-link-edit]");

  return selector;
}

async function editOverride({ state, row, variant, trigger, service, action, direct }) {
  const local = localDraft(row, variant, action);
  const form = trigger.closest("form");
  const slot = form.querySelector("[data-variation-editor]");
  const close = closeEditor(slot, state, trigger);

  return loadOverride(state, async () => {
    const original = structuredClone(row);
    const editor = await createPlaceOverrideEditor({
      row,
      controls: state.controls,
      local,
      service,
      variant,
      entries: state.entries,
      form,
      ...overrideNavigation(state, row, service, local ? undefined : variant, form, direct, close),
      apply: (next) =>
        updateLinkOverride(state, row, next, local ? { id: local.variantId } : variant),
    });

    if (!direct) editor.body.querySelector("[data-variation-cancel]").dataset.draftBack = "";

    const discard = () => {
      Object.assign(row, original);
      state.dirty = false;
      close();
    };

    if (trigger.isConnected) showCard(editor, state, slot, discard, direct, local);
  });
}

async function loadOverride(state, load) {
  state.switching = true;
  try {
    await load();
  } finally {
    state.switching = false;
  }
}

function closeEditor(slot, state, trigger) {
  return () => {
    slot.replaceChildren();
    state.editing = false;
    trigger.focus();
  };
}

function showCard(editor, state, slot, close, direct, local) {
  state.editing = true;
  slot.replaceChildren(editor.body);
  guardChild(editor.body, state, editor.stage, close, direct);
  editor.body.querySelector(local ? '[name="variationName"]' : "[data-variation-mode]").focus();
}
