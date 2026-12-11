import { overrideNavigation, showAppliedOverride } from "./place-override-navigation.js";
import { observe } from "./dialogs.js";
import { createPlaceOverrideEditor } from "./place-override-editor.js";
import { updateLinkOverride } from "./place-link-rows.js";

export async function openPlaceOverride(state, row, variant, trigger, draw) {
  if (state.editing || state.switching) return;
  const service = state.entries.find((entry) => entry.id === row.attachment.serviceId);
  if (!service) return;
  const form = trigger.closest("form");
  const slot = form.querySelector("[data-variation-editor]");
  const direct = Boolean(trigger.dataset.localDetail);
  const close = () => {
    slot.replaceChildren();
    state.editing = false;
    trigger.focus();
  };
  state.switching = true;
  try {
    const editor = await createPlaceOverrideEditor({
      row,
      service,
      variant,
      entries: state.entries,
      form,
      ...overrideNavigation(state, row, service, variant, form, direct, close),
      apply: (next) => updateLinkOverride(state, row, next, variant),
    });
    if (!direct) editor.body.querySelector("[data-variation-cancel]").dataset.draftBack = "";
    if (trigger.isConnected)
      showCard(editor, state, trigger, slot, close, draw, direct && { row, variant });
  } finally {
    state.switching = false;
  }
}

function showCard(editor, state, trigger, slot, close, draw, direct) {
  state.editing = true;
  slot.replaceChildren(editor.body);
  editor.body.querySelector("[data-variation-apply]").addEventListener("click", () => {
    if (!editor.stage()) return;
    close();
    observe(draw(state, trigger).then(() => direct && showAppliedOverride(state, slot, direct)));
  });
  editor.body.querySelector("[data-variation-mode]").focus();
}
