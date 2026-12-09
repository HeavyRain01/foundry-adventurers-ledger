import { observe } from "./dialogs.js";
import { createPlaceOverrideEditor } from "./place-override-editor.js";
import { updateLinkOverride } from "./place-link-rows.js";

export async function openPlaceOverride(state, row, variant, trigger, draw) {
  if (state.editing || state.switching) return;
  const service = state.entries.find((entry) => entry.id === row.attachment.serviceId);
  if (!service) return;
  const form = trigger.closest("form");
  const slot = form.querySelector("[data-variation-editor]");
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
      close,
      apply: (next) => updateLinkOverride(state, row, next, variant),
    });
    if (trigger.isConnected) showCard(editor, state, trigger, slot, close, draw);
  } finally {
    state.switching = false;
  }
}

function showCard(editor, state, trigger, slot, close, draw) {
  state.editing = true;
  slot.replaceChildren(editor.body);
  editor.body.querySelector("[data-variation-apply]").addEventListener("click", () => {
    if (!editor.stage()) return;
    close();
    observe(draw(state, trigger));
  });
  editor.body.querySelector("[data-variation-mode]").focus();
}
