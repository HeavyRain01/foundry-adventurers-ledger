import { LOCALE_PREFIX } from "../../../core/identity.js";

export function bindInputTables(root) {
  for (const link of root.querySelectorAll("[data-input-table]")) {
    link.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();

      const tableId = link.dataset.inputTable;
      const table = tableId.startsWith("Compendium.")
        ? await foundry.utils.fromUuid(tableId).catch(() => null)
        : game.tables.get(tableId);

      if (!table?.visible || !table.sheet) {
        link.replaceWith(game.i18n.localize(LOCALE_PREFIX + ".Unavailable"));

        return;
      }

      const sheet = table.sheet;

      sheet.addEventListener("close", () => link.isConnected && link.focus(), { once: true });
      sheet.render({ force: true }).catch((error) => ui.notifications.error(error.message));
    });
  }
}
