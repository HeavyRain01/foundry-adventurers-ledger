import { MODULE_ID } from "../../core/identity.js";
import { pageOf } from "./workspace-navigation-core.js";

export function workspacePanels(stage) {
  const panels = new Map();
  const templates = new Map();

  function register(key, panel) {
    panel.id = MODULE_ID + "-workspace-" + key;
    panel.dataset.paneKey = key;
    panels.set(key, panel);
  }

  for (const panel of stage.querySelectorAll("[data-manager-panel]")) {
    const page = panel.dataset.managerPanel;

    templates.set(page, panel.cloneNode(true));
    register(page, panel);
  }

  function ensure(key) {
    if (panels.has(key)) return;

    const panel = templates.get(pageOf(key)).cloneNode(true);

    register(key, panel);
    stage.append(panel);
  }

  return { panels, ensure };
}
