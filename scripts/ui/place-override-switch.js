import { localDraft } from "./place-variation-editor.js";
import { overrideNavigation, showAppliedOverride } from "./place-override-navigation.js";
import { observe } from "./dialogs.js";
import { createPlaceOverrideEditor } from "./place-override-editor.js";
import { updateLinkOverride } from "./place-link-rows.js";

export async function openPlaceOverride(state, row, variant, trigger, draw, action) {
  if (state.editing || state.switching) return;
  const service = state.entries.find((entry) => entry.id === row.attachment.serviceId);
  if (!service) return;
  const local = localDraft(row, variant, action);
  const form = trigger.closest("form");
  const slot = form.querySelector("[data-variation-editor]");
  const direct = Boolean(trigger.dataset.localDetail);
  const close = closeEditor(slot, state, trigger);
  state.switching = true;
  try {
    const editor = await createPlaceOverrideEditor({
      row,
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
    if (trigger.isConnected)
      showCard(editor, state, trigger, slot, close, draw, direct && { row, variant }, local);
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
function showCard(editor, state, trigger, slot, close, draw, direct, local) {
  state.editing = true;
  slot.replaceChildren(editor.body);
  editor.body.querySelector("[data-variation-apply]").addEventListener("click", () => {
    if (!editor.stage()) return;
    close();
    observe(
      draw(state, trigger, local?.variantId).then(
        () => direct && showAppliedOverride(state, slot, direct),
      ),
    );
  });
  editor.body.querySelector(local ? '[name="variationName"]' : "[data-variation-mode]").focus();
}
