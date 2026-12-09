import { translate } from "./dialogs.js";
import { pageOf } from "./workspace-navigation-core.js";
import { navigateWorkspace } from "./workspace-layout.js";

export async function openLedgerPage(manager, catalog, destination, selection, origin) {
  if (!game.user.isGM) return;
  const ledger = await manager();
  if (!ledger?.element) return;
  const clean = (key) => !ledger.element.querySelector(`[data-pane-key="${key}"] [data-draft]`);
  const panel = navigateWorkspace(
    ledger.element,
    destination,
    undefined,
    selection ? clean : undefined,
    origin,
  );
  if (!panel) return ui.notifications.warn(translate("CardNavigationDraft"));
  if (destination === "compose") {
    const pane = panel.querySelector("[data-manager-content]");
    const returnToOrigin = () =>
      navigateWorkspace(
        ledger.element,
        pageOf(origin),
        undefined,
        undefined,
        panel.dataset.paneKey,
      );
    await catalog.mountComposer(pane, selection, origin && returnToOrigin);
  }
  return ledger;
}

export const scheduleOpener = (manager, show) => async (seriesId, source) => {
  if (!game.user.isGM) return;
  const ledger = await manager();
  const clean = (instance) =>
    !ledger.element.querySelector(`[data-pane-key="${instance}"] [data-schedule-discard]`);
  const panel = navigateWorkspace(ledger.element, "series", undefined, clean, source);
  if (!panel) return ui.notifications.warn(translate("CardNavigationDraft"));
  const target = panel.querySelector("[data-manager-content]");
  await show(target, seriesId);
};
