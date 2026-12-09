import { currencyWorkspace } from "./currency-editor.js";

export function currencyPanes() {
  const editors = new Map();
  return {
    mount(target) {
      const key = target.closest("[data-pane-key]").dataset.paneKey;
      if (!editors.has(key)) {
        const refreshOthers = () =>
          Promise.all(
            [...editors].filter(([other]) => other !== key).map(([, editor]) => editor.refresh()),
          );
        editors.set(key, currencyWorkspace(refreshOthers));
      }
      return editors.get(key).mount(target);
    },
    async mayClose(navigate) {
      for (const [key, editor] of editors)
        if (!(await editor.mayClose(() => navigate(key)))) return false;
      return true;
    },
    clear() {
      editors.clear();
    },
  };
}
