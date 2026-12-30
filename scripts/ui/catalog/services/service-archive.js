import { resolveArchive } from "../catalog-guard.js";
import { dialog } from "../../blocks/dialog/dialogs.js";
import { observe, translate } from "../../../infrastructure/foundry/client-messages.js";

export function bindServiceArchive(element, entry, change) {
  const button = element.querySelector("[data-catalog-archive]");

  button?.addEventListener("click", () => observe(resolveArchive(element, confirm)));

  function confirm() {
    if (entry.archived) return observe(change());
    observe(
      dialog(
        "service-archive",
        translate("ArchiveServiceTitle"),
        { name: entry.name },
        [
          { action: "cancel", label: translate("Cancel"), default: true },
          {
            action: "archive",
            label: translate("CatalogArchive"),
            class: "invoices-service-delete",
            callback: () => button.isConnected && change(),
          },
        ],
        {
          classes: ["invoices-service-delete-dialog"],
          close: () => button.isConnected && button.focus(),
        },
      ),
    );
  }
}
