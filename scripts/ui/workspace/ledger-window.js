import { fittedBounds, windowSettings } from "./saved-layout-core.js";
import { leavePanels } from "./editor-guard.js";
import { MODULE_ID } from "../../core/identity.js";
import { preserveNativeNavigation, windowResizeDelta } from "../../input/native-controls.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { flushGridLocks } from "./grid-lock-storage.js";
import { loadLedgerPartials, templates } from "../templates/registry.js";

const SIDEBAR_SPACE = "invoices-sidebar-space";
const SIDEBAR_BUTTON = '[data-action="toggleSidebarSpace"]';

export function ledgerViewportPosition() {
  return { top: 0, left: 0, width: window.innerWidth, height: window.innerHeight };
}

const actions = {
  collapse() {
    observe(this.minimized ? this.maximize() : this.minimize());
  },
  toggleFullScreen() {
    if (!this.fullScreen) this.windowedBounds = { ...this.position };
    this.fullScreen = !this.fullScreen;
    syncFrame(this);
    this.setPosition(
      this.fullScreen ? ledgerViewportPosition() : (this.windowedBounds ?? initialWindow(this)),
    );
  },
  toggleSidebarSpace() {
    const active = this.element.classList.toggle(SIDEBAR_SPACE);

    fitLedger(this);
    this.element.querySelector(SIDEBAR_BUTTON).setAttribute("aria-pressed", String(active));
  },
};

function frameButtons() {
  return [
    {
      action: "toggleSidebarSpace",
      icon: "fa-solid fa-table-columns",
      label: "INVOICES.ToggleSidebarSpace",
    },
    { action: "collapse", icon: "fa-solid fa-window-minimize", label: "INVOICES.MinimizeLedger" },
    { action: "toggleFullScreen", icon: "fa-solid fa-expand", label: "INVOICES.EnterFullScreen" },
  ];
}

function constrainLedger(app, bounds) {
  if (!app.rendered || app.minimized) return bounds;
  if (app.fullScreen) return { ...bounds, top: 0, left: 0 };
  if (app.element.classList.contains(SIDEBAR_SPACE)) {
    const available = parseFloat(getComputedStyle(app.element).maxWidth);

    bounds.left = Math.min(bounds.left, Math.max(0, available - bounds.width));
  }

  return bounds;
}

function ledgerFrameClass() {
  const { ApplicationV2, HandlebarsApplicationMixin } = foundry.applications.api;

  return class LedgerFrame extends HandlebarsApplicationMixin(ApplicationV2) {
    #minimizing;
    _updatePosition(position) {
      return constrainLedger(this, super._updatePosition(position));
    }
    minimize() {
      this.#minimizing ??= super.minimize().finally(() => {
        this.#minimizing = null;
      });
      syncFrame(this);

      return this.#minimizing;
    }
    async maximize() {
      await this.#minimizing;

      const restoring = this.minimized;

      await super.maximize();
      if (restoring) {
        fitLedger(this);
        syncFrame(this);
      }
    }
  };
}

async function ledgerContext(isGM, gmContext) {
  await loadLedgerPartials();

  const context = gmContext();

  context.player = !isGM;

  return context;
}

export function ledgerWindowClass(isGM, gmContext, flushLayout) {
  const roleClass = isGM ? "invoices-gm-window" : "invoices-player-window";

  return class LedgerWindow extends ledgerFrameClass() {
    fullScreen = true;
    static PARTS = { body: { template: templates.manager } };
    static DEFAULT_OPTIONS = {
      id: `${MODULE_ID}-manager`,
      classes: ["invoices-workspace", "invoices-ledger-frame", roleClass],
      window: { title: "INVOICES.Manager", minimizable: true, draggable: true, resizable: true },
      actions,
    };
    _prepareContext() {
      return ledgerContext(isGM, gmContext);
    }
    async close(options) {
      if (isGM && !(await leavePanels(this.element))) return this;
      await Promise.all([flushLayout(), flushGridLocks()]);

      return super.close(options);
    }
    _getFrameButtons() {
      return frameButtons();
    }
  };
}

export function workspaceFrame(app) {
  const sidebar = () => app.element.classList.contains(SIDEBAR_SPACE);

  return {
    read: () => windowSettings({ ...app.position, fullScreen: app.fullScreen, sidebar: sidebar() }),
    restore(bounds) {
      const frame = windowSettings(bounds);

      app.fullScreen = frame.fullScreen;
      app.windowedBounds = undefined;

      const element = app.element;

      element.classList.toggle(SIDEBAR_SPACE, frame.sidebar);
      element.querySelector(SIDEBAR_BUTTON).setAttribute("aria-pressed", String(frame.sidebar));
      syncFrame(app);

      const width = Math.min(
        window.innerWidth,
        parseFloat(getComputedStyle(element).maxWidth) || window.innerWidth,
      );

      app.setPosition(
        fittedBounds(frame, { width, height: window.innerHeight }, initialWindow(app)),
      );
    },
  };
}

function initialWindow(app) {
  const gameMaster = app.element.classList.contains("invoices-gm-window");
  const width = Math.min(window.innerWidth, gameMaster ? 960 : 840);
  const height = Math.min(window.innerHeight, gameMaster ? 600 : 560);

  return {
    width,
    height,
    left: (window.innerWidth - width) / 2,
    top: (window.innerHeight - height) / 2,
  };
}

function fitLedger(app) {
  if (!app.minimized)
    app.setPosition(app.fullScreen ? ledgerViewportPosition() : { ...app.position });
}

function labelControl(element, action, label, icons) {
  const button = element.querySelector('[data-action="' + action + '"]');

  if (!button) return;
  button.setAttribute("aria-label", translate(label));
  for (const [icon, active] of Object.entries(icons)) button.classList.toggle(icon, active);
}

function syncFrame(app) {
  const element = app.element;

  element.classList.toggle("invoices-ledger-full", app.fullScreen);
  labelControl(element, "toggleFullScreen", app.fullScreen ? "ExitFullScreen" : "EnterFullScreen", {
    "fa-expand": !app.fullScreen,
    "fa-compress": app.fullScreen,
  });
  labelControl(element, "collapse", app.minimized ? "RestoreLedger" : "MinimizeLedger", {
    "fa-window-restore": app.minimized,
    "fa-window-minimize": !app.minimized,
  });
}

export function bindLedgerFrame(app) {
  const element = app.element;

  element.setAttribute("aria-label", translate("Manager"));
  element.setAttribute("role", "dialog");
  element
    .querySelector(SIDEBAR_BUTTON)
    .setAttribute("aria-pressed", String(element.classList.contains(SIDEBAR_SPACE)));

  const grip = element.querySelector(".window-resize-handle");

  // Keep a fast first drag movement on the Foundry frame even outside its edge.
  grip.onpointerdown = (event) => {
    if (event.button === 0) grip.setPointerCapture(event.pointerId);
  };
  grip.classList.add("invoices-window-resize");
  grip.tabIndex = 0;
  grip.setAttribute("role", "group");
  grip.setAttribute("aria-label", translate("ResizeLedger"));
  grip.title = translate("ResizeLedger");
  grip.onkeydown = (event) => {
    const delta = windowResizeDelta(event);

    if (!delta) return;
    event.preventDefault();
    event.stopPropagation();
    app.setPosition({
      width: app.position.width + delta[0],
      height: app.position.height + delta[1],
    });
  };
  syncFrame(app);
  preserveNativeNavigation(element);
}

export function bindLedgerViewport(application) {
  const fit = () => fitLedger(application);

  application.addEventListener("render", () => window.addEventListener("resize", fit));
  application.addEventListener("close", () => {
    window.removeEventListener("resize", fit);
    application.fullScreen = true;
  });
}
