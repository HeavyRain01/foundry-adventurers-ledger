import { LISTBOX_COMMAND, PANEL_DIRECTION } from "./navigation-core.js";

export function preserveNativeNavigation(element) {
  // Foundry's canvas bindings also listen for these keys on the window.
  element.addEventListener("keydown", (event) => {
    if (event.key === "Tab" || (event.key === " " && event.target.closest("button")))
      event.stopPropagation();
  });
}

// Space belongs to the focused disclosure, even with Foundry's pause shortcut.
export function preserveDisclosureNavigation(summary) {
  function keepActivationLocal(event) {
    if (event.key === " " || event.key === "Enter") event.stopPropagation();
  }

  summary.addEventListener("keydown", keepActivationLocal);
  summary.addEventListener("keyup", keepActivationLocal);
}

const separatorKeys = new Map([
  ["ArrowLeft", "decrease"],
  ["ArrowRight", "increase"],
  ["Home", "minimum"],
  ["End", "maximum"],
  ["Enter", "edit"],
  ["Escape", "cancel"],
]);

export function separatorCommand(event) {
  return separatorKeys.get(event.key);
}

export function cancelsEdit(event) {
  return event.key === "Escape";
}

export function closeDialogOnEscape(dialog) {
  dialog.addEventListener("keydown", (event) => {
    if (!cancelsEdit(event)) return;
    event.preventDefault();
    event.stopPropagation();
    dialog.close();
  });
}

export function preventSearchSubmit(element) {
  element.addEventListener("keydown", (event) => {
    if (event.key === "Enter") event.preventDefault();
  });
}

export function preserveRadioNavigation(group) {
  group.addEventListener("keydown", (event) => {
    if ([" ", "ArrowLeft", "ArrowRight", "ArrowDown", "ArrowUp"].includes(event.key))
      event.stopPropagation();
  });
}

export function listboxCommand(event) {
  return {
    ArrowDown: LISTBOX_COMMAND.NEXT,
    ArrowUp: LISTBOX_COMMAND.PREVIOUS,
    Enter: LISTBOX_COMMAND.ACCEPT,
    Escape: LISTBOX_COMMAND.CLOSE,
  }[event.key];
}

export const dateFieldCommand = listboxCommand;

export function bindPanKeys(plot) {
  plot.addEventListener("keydown", (event) => {
    if (
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      !["ArrowLeft", "ArrowRight"].includes(event.key)
    )
      return;
    event.preventDefault();
    event.stopPropagation();

    const step = plot.firstElementChild.getBoundingClientRect().width;

    plot.scrollBy({
      left: event.key === "ArrowLeft" ? -step : step,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  });
}

export function panelDirection(event) {
  return {
    ArrowUp: PANEL_DIRECTION.UP,
    ArrowDown: PANEL_DIRECTION.DOWN,
    ArrowRight: PANEL_DIRECTION.RIGHT,
    ArrowLeft: PANEL_DIRECTION.LEFT,
  }[event.key];
}

export function windowResizeDelta(event) {
  return { ArrowLeft: [-16, 0], ArrowRight: [16, 0], ArrowUp: [0, -16], ArrowDown: [0, 16] }[
    event.key
  ];
}

export function bindFieldActions(field, accept, cancel) {
  field.addEventListener("keydown", (event) => {
    const action = { Enter: accept, Escape: cancel }[event.key];

    if (!action) return;
    event.preventDefault();
    event.stopPropagation();
    action.click();
  });
}
