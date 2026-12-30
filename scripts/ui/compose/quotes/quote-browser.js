import {
  closeDialogOnEscape,
  preserveNativeNavigation,
  preventSearchSubmit,
} from "../../../input/native-controls.js";

export function showQuoteBrowser(dialog, search) {
  const pane = dialog.closest("[data-manager-panel]");

  if (pane) dialog.style.maxWidth = pane.offsetWidth + "px";
  dialog.showModal();
  search.focus();
}

export function bindQuoteBrowser(dialog, search, update) {
  closeDialogOnEscape(dialog);
  preserveNativeNavigation(dialog);
  preventSearchSubmit(search);
  search.addEventListener("change", (event) => event.stopPropagation());
  search.addEventListener("input", (event) => {
    event.stopPropagation();
    update();
  });
  dialog.querySelector("[data-quote-close]").onclick = () => dialog.close();
  dialog.querySelector("[data-quote-clear]").onclick = () => {
    search.value = "";
    update();
    search.focus();
  };
}
