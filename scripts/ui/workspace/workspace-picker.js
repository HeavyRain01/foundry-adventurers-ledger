import { leavePanels } from "./editor-guard.js";
import { cancelsEdit, preserveRadioNavigation } from "../../input/native-controls.js";
import { observe, translate } from "../../infrastructure/foundry/client-messages.js";
import { displayName, layoutDialog, layoutError, layoutSummary } from "./layout-dialog.js";
import {
  defaultLayout,
  layoutNameError,
  matchesLayout,
  reviseLayouts,
} from "./saved-layout-core.js";

export function guardedChange(element, state, storage, update, resetFocus) {
  return async (layout, record) => {
    if (
      !(await leavePanels(element, layout.panes.slice(0, layout.columns))) ||
      !element.isConnected
    )
      return;
    if (record) {
      state.selected = record.name;
      resetFocus();
      storage.frame.restore(layout.frame);
    }
    update(layout);
  };
}

function label(control, text) {
  control.setAttribute("aria-label", text);
  control.dataset.tooltip = foundry.utils.escapeHTML(text);
}

function savedRow(root, record, actions) {
  const row = root
    .querySelector("[data-workspace-saved-row]")
    .content.cloneNode(true).firstElementChild;
  const load = row.querySelector("[data-layout-load]");
  const radio = row.querySelector("input");
  const name = displayName(record.name);

  load.value = name;
  label(load, name);
  row.querySelector("[data-layout-title]").textContent = name;
  row.querySelector("[data-layout-size]").textContent = layoutSummary(record.layout);
  load.onclick = () => actions.load(record);
  label(radio, translate("LayoutOpenOnLaunch", { name }));
  radio.onchange = () => observe(actions.startup(record.name));
  for (const action of ["rename", "delete"]) {
    const button = row.querySelector("[data-layout-" + action + "]");

    if (record.name === null) {
      button.remove();
      continue;
    }
    label(
      button,
      translate(action === "rename" ? "LayoutRenameNamed" : "LayoutDeleteNamed", { name }),
    );
    button.onclick = () => observe(actions.manage(action, record.name, button));
  }

  return { row, load, radio, record };
}

function markSelection(rows, state, current, update) {
  update.hidden = true;
  for (const { row, load, radio, record } of rows) {
    const selected = record.name === state.selected;
    const match = selected && matchesLayout(record.layout, current);
    const modified = selected && !match && record.name !== null;

    load.setAttribute("aria-current", String(match));
    radio.checked = record.name === state.startup;
    row.classList.toggle("invoices-saved-layout--selected", match || modified);

    const status = row.querySelector("[data-layout-status]");

    status.textContent = match
      ? translate("LayoutCurrent")
      : modified
        ? translate("LayoutModified")
        : "";
    if (modified) {
      update.hidden = false;
      update.textContent = translate("LayoutUpdateNamed", { name: record.name });
    }
  }
}

function bindSave(root, state, commit, refresh) {
  const form = root.querySelector("[data-workspace-save]");
  const input = form.elements.namedItem("layoutName");

  input.oninput = () => layoutError(root);

  async function save() {
    const name = input.value.trim();
    const error = layoutNameError(state.saved, name, translate("LayoutDefault"));

    if (error) {
      layoutError(root, error);

      return input.focus();
    }
    try {
      await commit("save", name);
      input.value = "";
      refresh(name);
    } catch {
      layoutError(root, "LayoutWriteFailed");
      input.focus();
    }
  }

  form.onsubmit = (event) => {
    event.preventDefault();
    observe(save());
  };
}

function fitMenu(picker, render) {
  if (!picker.open) return;

  const menu = picker.querySelector(".invoices-layout-menu");

  menu.style.maxHeight =
    Math.max(100, window.innerHeight - menu.getBoundingClientRect().top - 10) + "px";
  render();
}

function bindMenu(element, picker, render) {
  const summary = picker.querySelector("summary");
  const close = () => {
    picker.open = false;
    summary.focus();
  };

  picker.addEventListener("click", (event) => {
    if (event.target.closest("button:is([data-workspace-columns],[data-layout-load]):enabled"))
      close();
  });
  picker.addEventListener("keydown", (event) => {
    if (!cancelsEdit(event) || !picker.open) return;
    event.preventDefault();
    event.stopPropagation();
    close();
  });

  const reposition = () => fitMenu(picker, render);
  const observer = new MutationObserver(reposition);

  picker.addEventListener("toggle", () => {
    observer.disconnect();
    if (picker.open) observer.observe(element, { attributeFilter: ["style", "class"] });
    reposition();
  });

  return () => observer.disconnect();
}

function layoutActions(element, state, storage, refresh) {
  const root = element.querySelector("[data-workspace-picker]");
  const snapshot = () => structuredClone({ ...state.layout, frame: storage.frame.read() });

  async function commit(action, name, replacementData) {
    if (root.hasAttribute("aria-busy")) throw new Error("Layout write pending");
    layoutError(root);
    root.setAttribute("aria-busy", "true");

    const next = reviseLayouts(
      state,
      action,
      name,
      action === "save" ? snapshot() : replacementData,
    );

    try {
      await storage.persist(next);
      Object.assign(state, { saved: next.saved, startup: next.startup, selected: next.selected });
    } finally {
      root.removeAttribute("aria-busy");
    }
  }

  async function manage(action, name, button) {
    const context = { ...state, name, layout: snapshot() };
    const index = state.saved.findIndex((record) => record.name === name);

    if (await layoutDialog(element, action, context, commit))
      refresh(state.saved[index]?.name ?? null);
    else button.focus();
  }

  return { snapshot, manage, commit };
}

function startupChoice(root, commit, render) {
  return async (name) => {
    try {
      await commit("startup", name);
    } catch {
      layoutError(root, "LayoutWriteFailed");
    }
    render();
  };
}

export function bindLayouts(element, state, change, storage) {
  const root = element.querySelector("[data-workspace-picker]");
  const list = root.querySelector("[data-workspace-saved]");
  const update = root.querySelector("[data-layout-update]");
  const defaults = { name: null, layout: defaultLayout(!game.user.isGM) };
  const { snapshot, manage, commit } = layoutActions(element, state, storage, refresh);
  let rows = [];
  const render = () => markSelection(rows, state, snapshot(), update);
  const load = (record) => observe(change(structuredClone(record.layout), record));
  const startup = startupChoice(root, commit, render);

  function refresh(focus) {
    rows = [defaults, ...state.saved].map((record) =>
      savedRow(root, record, { load, startup, manage }),
    );
    list.replaceChildren(...rows.map((entry) => entry.row));
    render();
    if (focus !== undefined) rows.find(({ record }) => record.name === focus)?.load.focus();
  }

  bindSave(root, state, commit, refresh);
  preserveRadioNavigation(list);

  const destroy = bindMenu(element, root, render);

  update.onclick = () => observe(manage("update", state.selected, update));
  refresh();

  return { render, destroy };
}
