import { currencyViewer } from "../../infrastructure/foundry/foundry-currencies.js";
import { closeDialogOnEscape } from "../../input/native-controls.js";
import { renderDialogContent } from "../templates/dom.js";

export async function popup(button, template, context, setup) {
  const viewer = currencyViewer();

  if (!viewer.isGM) return;

  const wrapper = await renderDialogContent(template, context);

  const current = currencyViewer();

  if (!button.isConnected || !current.isGM || current.id !== viewer.id) return;

  const dialog = wrapper.firstElementChild;

  button.closest(".application")?.append(dialog);
  if (!dialog.isConnected) button.after(dialog);
  dialog.addEventListener(
    "close",
    () => {
      dialog.remove();
      button.focus();
    },
    { once: true },
  );
  closeDialogOnEscape(dialog);
  dialog.querySelector("[data-cancel]").onclick = () => dialog.close();
  setup(dialog);
  dialog.showModal();
}
