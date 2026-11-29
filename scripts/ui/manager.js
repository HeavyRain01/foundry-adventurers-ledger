import { MODULE_ID } from "../core/identity.js";
import { preserveNativeNavigation } from "../input/native-controls.js";
import { mountComposer } from "./composer.js";
import { observe, translate } from "./dialogs.js";
import { mountHistory, statisticsContext } from "./history.js";
import { bindWorkspace } from "./workspace-layout.js";
import { workspaceWriter } from "./workspace-storage.js";
import { templates } from "./templates.js";
import { renderDialogContent } from "./templates/dom.js";

const DESTINATIONS = [
  { id: "compose", label: "INVOICES.ManagerCompose", icon: "fa-square-plus" },
  { id: "catalog", label: "INVOICES.ManagerCatalog", icon: "fa-store" },
  { id: "places", label: "INVOICES.ManagerPlaces", icon: "fa-location-dot" },
  { id: "categories", label: "INVOICES.ManagerCategories", icon: "fa-tags" },
  { id: "history", label: "INVOICES.ManagerHistory", icon: "fa-clock-rotate-left" },
  { id: "statistics", label: "INVOICES.ManagerStatistics", icon: "fa-chart-column" },
  { id: "series", label: "INVOICES.RecurringInvoices", icon: "fa-repeat" },
  { id: "batches", label: "INVOICES.MassInvoices", icon: "fa-users" },
  { id: "configuration", label: "INVOICES.ManagerConfiguration", icon: "fa-gear" },
];

function managerViews({ service, catalog, list, canRespond, historyActions, series, batches }) {
  return {
    compose: (target) => bindComposers(target, service, catalog.mountComposer),
    catalog: (target) => catalog.mount(target, "services"),
    places: (target) => catalog.mount(target, "places"),
    categories: (target) => catalog.mount(target, "categories"),
    series,
    batches,
    history: async (target) => mountHistory(target, await list(), canRespond, historyActions),
    statistics: async (target) => {
      const content = await renderDialogContent("statistics", statisticsContext(await list()));
      target.replaceChildren(content);
    },
  };
}

function bindComposers(target, composer, mountService) {
  const oneOff = target.querySelector("[data-one-off-composer]");
  const service = target.querySelector("[data-service-composer]");
  const toggle = target.querySelector("[data-toggle-composer]");
  function refresh() {
    if (!oneOff.hidden && !oneOff.querySelector("[data-draft]"))
      observe(mountComposer(oneOff, composer));
    if (!service.hidden && !service.querySelector("[data-draft]")) observe(mountService(service));
  }
  toggle.onclick ??= () => {
    service.hidden = !service.hidden;
    oneOff.hidden = !service.hidden;
    toggle.textContent = translate(service.hidden ? "CatalogCompose" : "OneOffCompose");
    refresh();
  };
  refresh();
}

function bindManager(element, views, actions, persist) {
  const showPanel = (panel) => {
    const target = panel.querySelector("[data-manager-content]");
    const render = views[panel.dataset.managerPanel];
    if (target && render) observe(render(target));
  };
  for (const button of element.querySelectorAll("[data-manager-command]"))
    button.addEventListener("click", () => observe(actions[button.dataset.managerCommand]()));
  return bindWorkspace(
    element,
    DESTINATIONS.map(({ id: destination }) => destination),
    showPanel,
    persist,
  );
}

function managerContext() {
  return {
    destinations: DESTINATIONS.map((entry) => ({
      ...entry,
      name: game.i18n.localize(entry.label),
    })),
    panes: [1, 2, 3],
    layouts: [
      { columns: 1, name: translate("LayoutFocus") },
      { columns: 2, name: translate("LayoutTwoColumns") },
      { columns: 3, name: translate("LayoutThreeColumns") },
    ],
    savedLayoutsHeading: `${MODULE_ID}-saved-layouts-heading`,
  };
}

function managerClass() {
  const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;
  return class InvoiceManager extends HandlebarsApplicationMixin(ApplicationV2) {
    static PARTS = { body: { template: templates.manager } };
    static DEFAULT_OPTIONS = {
      id: `${MODULE_ID}-manager`,
      classes: ["invoices-workspace"],
      window: { title: "INVOICES.Manager", minimizable: true, draggable: false },
      actions: {
        collapse() {
          observe(this.minimized ? this.maximize() : this.minimize());
        },
      },
    };
    _prepareContext() {
      return managerContext();
    }
    _getFrameButtons() {
      return [
        {
          action: "collapse",
          icon: "fa-solid fa-window-minimize",
          label: "INVOICES.ToggleManager",
        },
      ];
    }
  };
}

function preserveComposerDraft() {
  let draft;
  return (element) => {
    const panel = element.querySelector('[data-manager-panel="compose"]');
    const incoming = panel.querySelector("[data-manager-content]");
    if (draft?.querySelector("[data-draft]") && !draft.isConnected) incoming.replaceWith(draft);
    else draft = incoming;
  };
}

function bindManagerFrame(element) {
  element.setAttribute("aria-label", translate("Manager"));
  element.setAttribute("role", "dialog");
  preserveNativeNavigation(element);
}

function createApplication(dependencies, actions) {
  const InvoiceManager = managerClass();
  const application = new InvoiceManager();
  let presenceHook;
  let releaseWorkspace;
  const preserveDraft = preserveComposerDraft();
  const persist = workspaceWriter();
  application.addEventListener("render", () => {
    bindManagerFrame(application.element);
    preserveDraft(application.element);
    releaseWorkspace?.();
    releaseWorkspace = bindManager(
      application.element,
      managerViews(dependencies),
      actions,
      persist,
    );
    presenceHook ??= Hooks.on("userConnected", () => {
      for (const picker of application.element.querySelectorAll("[data-batch-picker]"))
        picker.dispatchEvent(new Event("invoicesPresenceChanged"));
    });
  });
  application.addEventListener("close", () => {
    releaseWorkspace?.();
    if (presenceHook !== undefined) Hooks.off("userConnected", presenceHook);
    presenceHook = undefined;
  });
  return application;
}

export function managerOpener(dependencies, actions) {
  let application;
  let opening;
  return async () => {
    if (!game.user.isGM) return;
    if (!globalThis.isSecureContext) return ui.notifications.warn(translate("SecureContext"));
    application ??= createApplication(dependencies, actions);
    if (opening) return opening;
    if (application.rendered) {
      await application.maximize();
      application.bringToFront();
      return application;
    }
    const position = { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight };
    opening = application.render({ force: true, position });
    try {
      return await opening;
    } finally {
      opening = null;
    }
  };
}
