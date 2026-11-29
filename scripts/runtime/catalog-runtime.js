import { createCatalogService } from "../catalog/catalog-service.js";
import { createFoundryCatalog } from "../catalog/foundry-catalog.js";
import {
  mountCatalogComposer,
  openCatalogComposer,
  serviceOptions,
} from "../ui/catalog-composer.js";
import { openCatalogManager } from "../ui/catalog-manager.js";
import { mountCatalogWorkspace } from "../ui/catalog-workspace.js";
import { translate } from "../ui/dialogs.js";

export function createCatalogRuntime(invoices) {
  const catalog = createFoundryCatalog(() => translate("CatalogRecord"));
  const service = createCatalogService(catalog, invoices);
  const compose = () => openCatalogComposer(catalog, service);
  return {
    service,
    options: () => serviceOptions(catalog),
    mountComposer: (target) => mountCatalogComposer(target, catalog, service),
    mount: (target, destination) =>
      mountCatalogWorkspace(target, catalog, destination, (selection) =>
        openCatalogComposer(catalog, service, selection),
      ),
    open: () =>
      globalThis.isSecureContext
        ? openCatalogManager(catalog, compose)
        : ui.notifications.warn(translate("SecureContext")),
  };
}
