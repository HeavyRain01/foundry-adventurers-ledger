import { currencyWorkspace } from "./currency-editor.js";

export function currencyPanes(createController) {
  const editors = new Map();

  return {
    mount(target) {
      const key = target.closest("[data-pane-key]").dataset.paneKey;

      if (!editors.has(key)) {
        const refreshOthers = () =>
          Promise.all(
            [...editors].filter(([other]) => other !== key).map(([, editor]) => editor.refresh()),
          );

        editors.set(key, currencyWorkspace(createController(), refreshOthers));
      }

      return editors.get(key).mount(target);
    },
    clear() {
      for (const editor of editors.values()) editor.close();
      editors.clear();
    },
  };
}
