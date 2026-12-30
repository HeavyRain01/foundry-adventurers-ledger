import { bindStarter } from "../catalog/starter/starter-dialog.js";
import { MODULE_ID } from "../../core/identity.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { mountHistory, releaseHistory } from "../history/history.js";
import {
  bindLedgerFrame,
  bindLedgerViewport,
  ledgerViewportPosition,
  ledgerWindowClass,
  workspaceFrame,
} from "./ledger-window.js";
import { releaseInvoicePanes } from "../individual/invoice-pane.js";
import { playerDestinations, playerLayoutWriter, playerWorkspace } from "./player-ledger.js";
import { bindWorkspace, showPlayerPanes } from "./workspace-layout.js";
import { startWorkspace } from "./saved-layout-core.js";
import { storedWorkspace, workspaceWriter } from "./workspace-storage.js";
import { mountStatistics, releaseStatistics } from "../statistics/statistics.js";
import { loadReport } from "../reporting/report-loading.js";

const PANE_DESTINATIONS = [
  { id: "compose", label: "INVOICES.ManagerCompose", icon: "fa-square-plus" },
  { id: "invoice", label: "INVOICES.InvoiceTab", icon: "fa-file-invoice" },
  { id: "catalog", label: "INVOICES.ServiceListTitle", icon: "fa-store" },
  { id: "places", label: "INVOICES.ManagerPlaces", icon: "fa-location-dot" },
  { id: "categories", label: "INVOICES.ManagerCategories", icon: "fa-tags" },
  { id: "history", label: "INVOICES.ManagerHistory", icon: "fa-clock-rotate-left" },
  { id: "statistics", label: "INVOICES.ManagerStatistics", icon: "fa-chart-column" },
  { id: "series", label: "INVOICES.SchedulesMenu", icon: "fa-repeat" },
  { id: "currencies", label: "INVOICES.ManagerCurrencies", icon: "fa-coins", currencyHost: true },
];

function reportingViews({ canRespond, historyActions, statistics }) {
  const history = (target, session) =>
    loadReport(target, () => mountHistory(target, canRespond, historyActions, session));

  return {
    history,
    invoice: history,
    statistics: (target, session) =>
      loadReport(target, () => mountStatistics(target, statistics, historyActions, session)),
  };
}

function managerViews({ catalog, series, ...reporting }, start) {
  const catalogPane = (destination) => (target) =>
    catalog.mount(target, destination, (selection) =>
      start(selection, target.closest("[data-pane-key]").dataset.paneKey),
    );

  return {
    compose: catalog.mountComposer,
    catalog: catalogPane("services"),
    places: catalogPane("places"),
    categories: catalogPane("categories"),
    series,
    ...reportingViews({ ...reporting, historyActions: { ...reporting.historyActions, catalog } }),
  };
}

function releaseReports(reports) {
  reports.forEach(releaseStatistics);
  reports.forEach(releaseHistory);
  reports.clear();
}

function bindManager(application, views, persist, player = false, start) {
  const reports = new Set();
  const showPanel = (panel) => {
    const target = panel.querySelector("[data-manager-content]");
    const render = views[panel.dataset.managerPanel];

    if (!target || !render) return;

    const report = render === views.history || render === views.statistics;

    if (report) reports.add(target);

    const active = () =>
      reports.has(target) &&
      state.layout.panes.slice(0, state.layout.columns).includes(panel.dataset.paneKey);
    const pending = report ? render(target, { active }) : render(target);

    observe(pending);

    return pending;
  };
  const state = player
    ? playerWorkspace(start)
    : startWorkspace(
        storedWorkspace(PANE_DESTINATIONS.map(({ id: destination }) => destination)),
        false,
      );
  const frame = workspaceFrame(application);

  frame.restore(state.layout.frame);

  const release = bindWorkspace(application.element, state, showPanel, { persist, frame });

  return () => {
    releaseReports(reports);
    release();
  };
}

function managerContext() {
  const named = (entry) => ({ ...entry, name: game.i18n.localize(entry.label) });

  return {
    paneDestinations: (game.user.isGM ? PANE_DESTINATIONS : playerDestinations).map(named),
    panes: [1, 2, 3],
    layouts: [
      { columns: 1, name: translate("LayoutFocus") },
      { columns: 2, name: translate("LayoutTwoColumns") },
      { columns: 3, name: translate("LayoutThreeColumns") },
    ],
    savedLayoutsHeading: `${MODULE_ID}-saved-layouts-heading`,
    paneSizingHeading: `${MODULE_ID}-pane-sizing-heading`,
    paneSizingRange: `${MODULE_ID}-pane-sizing-range`,
  };
}

function preserveComposerDraft(mount) {
  const drafts = new Map();

  return (target) => {
    const key = target.parentElement.dataset.paneKey;
    const previous = drafts.get(key);

    if (previous !== target && previous?.querySelector("[data-draft]") && !previous.isConnected) {
      target.replaceWith(previous);
      target = previous;
    }
    drafts.set(key, target);

    return mount(target);
  };
}

function bindGameMasterLedger(application, dependencies, actions, currencies, saveLayout) {
  bindStarter(application, dependencies.catalog);

  let presenceHook;
  let releaseWorkspace;
  const compose = preserveComposerDraft(dependencies.catalog.mountComposer);

  application.addEventListener("render", () => {
    releaseWorkspace?.();
    releaseWorkspace = bindManager(
      application,
      { ...managerViews(dependencies, actions.start), compose, currencies: currencies.mount },
      saveLayout,
    );
    presenceHook ??= Hooks.on("userConnected", () => {
      for (const picker of application.element.querySelectorAll("[data-recipient-picker]"))
        picker.dispatchEvent(new Event("invoicesPresenceChanged"));
    });
  });
  application.addEventListener("close", () => {
    releaseWorkspace?.();
    currencies.clear();
    if (presenceHook !== undefined) Hooks.off("userConnected", presenceHook);
    presenceHook = undefined;
  });
}

function createApplication(dependencies, actions) {
  const isGM = game.user.isGM;
  const currencies = isGM && dependencies.createCurrencyPanes();
  const layout = isGM ? workspaceWriter() : playerLayoutWriter();
  const LedgerWindow = ledgerWindowClass(isGM, managerContext, layout.flush);
  const application = new LedgerWindow();

  bindLedgerViewport(application);
  application.addEventListener("close", releaseInvoicePanes);
  application.addEventListener("render", () => bindLedgerFrame(application));
  if (isGM) bindGameMasterLedger(application, dependencies, actions, currencies, layout.save);
  else {
    let release;

    application.addEventListener("render", () => {
      release?.();

      const views = reportingViews(dependencies);

      release = bindManager(
        application,
        { ...views, pending: views.history },
        layout.save,
        true,
        application.playerStart,
      );
    });
    application.addEventListener("close", () => release?.());
  }

  return application;
}

export function managerOpener(dependencies, actions) {
  let application;
  let opening;

  return async (start) => {
    if (!globalThis.isSecureContext) return ui.notifications.warn(translate("SecureContext"));
    await dependencies.catalog.initialize();
    application ??= createApplication(dependencies, actions);
    if (opening) return opening;
    if (application.rendered) {
      if (!game.user.isGM && start === "pending") showPlayerPanes(application.element);
      await application.maximize();
      application.bringToFront();

      return application;
    }
    application.playerStart = typeof start === "string" ? start : undefined;

    const position = ledgerViewportPosition();

    opening = application.render({ force: true, position });
    try {
      return await opening;
    } finally {
      opening = null;
    }
  };
}
