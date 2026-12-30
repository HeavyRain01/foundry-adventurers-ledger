import { resolveDraft } from "../compose/draft-dialog.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { pageOf } from "./workspace-navigation-core.js";
import { navigateWorkspace } from "./workspace-layout.js";

export async function draftDestination(element, destination, origin) {
  let blocked;
  const selector = destination === "series" ? "[data-schedule-discard]" : "[data-draft]";
  const clean = (key) => {
    if (blocked && destination === "compose") return false;

    const panel = element.querySelector(`[data-pane-key="${key}"]`);

    if (!panel?.querySelector(selector)) return true;
    blocked ??= panel;

    return false;
  };
  const panel = await navigateWorkspace(element, destination, undefined, clean, origin);

  if (panel || !blocked) return panel;

  const reveal = (key) => navigateWorkspace(element, destination, key);

  if (await resolveDraft(blocked, reveal))
    return navigateWorkspace(element, destination, blocked.dataset.paneKey, undefined, origin);
}

export async function openLedgerPage(manager, catalog, destination, selection, origin) {
  if (!game.user.isGM) return;

  const ledger = await manager();

  if (!ledger?.element) return;

  const panel = selection
    ? await draftDestination(ledger.element, destination, origin)
    : await navigateWorkspace(ledger.element, destination, undefined, undefined, origin);

  if (!panel) return;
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

export const scheduleOpener = (manager, show) => async (seriesId, source, version) => {
  if (!game.user.isGM) return;

  const ledger = await manager();
  const panel = await draftDestination(ledger.element, "series", source);

  if (!panel) return;

  const target = panel.querySelector("[data-manager-content]");

  await show(target, seriesId);
  if (Number.isSafeInteger(version)) {
    const history = target.querySelector(".invoices-revision-history");

    if (history) history.open = true;

    const rows = target.querySelectorAll("[data-revision]");
    const revision = [...rows].find((row) => Number(row.dataset.revision) === version);

    for (const row of rows) row.open = row === revision;
    if (revision) {
      revision.querySelector("summary").focus();
      revision.scrollIntoView({ block: "center" });
    } else ui.notifications.warn(translate("RevisionUnavailable", { number: version }));
  }
};
