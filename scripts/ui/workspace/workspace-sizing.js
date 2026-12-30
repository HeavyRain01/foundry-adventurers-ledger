import { separatorCommand } from "../../input/native-controls.js";
import { translate } from "../../infrastructure/foundry/client-messages.js";
import { bindDividerDrag, finishDividerDrag } from "./workspace-divider-drag.js";
import { DIVIDER_WIDTH, PANE_MINIMUM, resizePair } from "./workspace-widths-core.js";

const KEYBOARD_STEP = 16;

function widthRange(widths, index, minimum) {
  return { min: minimum, max: widths[index] + widths[index + 1] - minimum };
}

function showSizingForm(stage, state, index) {
  const { form, popover, dividers, widths } = state;
  const divider = dividers[index];
  const input = form.elements.namedItem("paneWidth");
  const { min, max } = widthRange(widths, index, state.minimum);
  const stagePosition = stage.getBoundingClientRect();
  const edge = divider.getBoundingClientRect();

  popover.style.setProperty(
    "--invoice-divider-center",
    `${edge.left + edge.width / 2 - stagePosition.left}px`,
  );
  form.querySelector("[data-pane-sizing-title]").textContent = divider.getAttribute("aria-label");
  form.querySelector("[data-pane-sizing-label]").textContent = translate("PaneWidthLabel", {
    name: divider.dataset.leading,
  });
  form.querySelector("[data-pane-sizing-range]").textContent = translate("PaneWidthRange", {
    min,
    max,
  });
  input.min = min;
  input.max = max;
  input.value = widths[index];
  state.editing = divider;
  popover.hidden = false;
  input.select();
  input.focus();
}

function closeSizingForm(state, restoreFocus) {
  if (!state.editing) return;
  state.popover.hidden = true;
  if (restoreFocus) state.editing.focus();
  state.editing = null;
}

function renderWidths(state, widths) {
  state.widths = widths;
  state.stage.style.gridTemplateColumns = widths.length
    ? widths.map((width) => `${width}px`).join(` ${DIVIDER_WIDTH}px `)
    : "minmax(0, 1fr)";
  for (const [index, divider] of state.dividers.entries()) {
    divider.hidden = index + 1 >= widths.length;
    if (divider.hidden) continue;

    const { min, max } = widthRange(widths, index, state.minimum);

    divider.style.gridColumn = index * 2 + 2;
    divider.setAttribute("aria-valuemin", min);
    divider.setAttribute("aria-valuemax", max);
    divider.setAttribute("aria-valuenow", widths[index]);
    divider.setAttribute("aria-valuetext", translate("PaneWidthPixels", { width: widths[index] }));
  }
}

function commitWidth(state, index, requested) {
  const widths = resizePair(state.widths, index, requested, state.minimum);

  if (widths[index] !== state.widths[index]) state.commit(widths);
}

function bindSeparator(state, divider, index, signal) {
  bindDividerDrag(state, divider, index, signal, renderWidths, closeSizingForm);
  divider.addEventListener(
    "click",
    () => {
      if (!state.suppressClick) showSizingForm(state.stage, state, index);
    },
    { signal },
  );
  divider.addEventListener(
    "keydown",
    (event) => {
      const command = separatorCommand(event);

      if (!command || command === "cancel" || state.drag) return;
      event.preventDefault();
      event.stopPropagation();
      if (command === "edit") return showSizingForm(state.stage, state, index);

      const { widths } = state;
      const { min, max } = widthRange(widths, index, state.minimum);
      const requested = {
        decrease: widths[index] - KEYBOARD_STEP,
        increase: widths[index] + KEYBOARD_STEP,
        minimum: min,
        maximum: max,
      }[command];

      commitWidth(state, index, requested);
    },
    { signal },
  );
}

function bindSizingForm(state, signal) {
  const { form, stage } = state;

  form
    .querySelector("[data-pane-sizing-cancel]")
    .addEventListener("click", () => closeSizingForm(state, true), { signal });
  form.addEventListener(
    "submit",
    (event) => {
      event.preventDefault();

      const index = state.dividers.indexOf(state.editing);
      const requested = form.elements.namedItem("paneWidth").valueAsNumber;

      closeSizingForm(state, true);
      commitWidth(state, index, requested);
    },
    { signal },
  );
  stage.addEventListener(
    "keydown",
    (event) => {
      if (separatorCommand(event) !== "cancel") return;
      if (!state.drag && !(state.editing && form.contains(event.target))) return;
      event.preventDefault();
      event.stopPropagation();
      finishDividerDrag(state, false, renderWidths);
      closeSizingForm(state, true);
    },
    { signal, capture: true },
  );
}

function labelDividers(state, controls, panels) {
  const destinations = controls.map((control) =>
    control.querySelector("[data-pane-destination][aria-current=true]"),
  );

  for (const [index, divider] of state.dividers.entries()) {
    if (!destinations[index + 1]) continue;

    const leading = destinations[index];

    divider.dataset.leading = leading.ariaLabel;
    divider.setAttribute(
      "aria-label",
      translate("ResizePanes", {
        leading: leading.ariaLabel,
        trailing: destinations[index + 1].ariaLabel,
      }),
    );
    divider.setAttribute(
      "aria-controls",
      panels.get(controls[index].dataset.instance ?? leading.value).id,
    );
  }
}

export function bindWorkspaceSizing(stage, commit, minimum = PANE_MINIMUM) {
  const dividers = Array.from(stage.querySelectorAll("[data-pane-divider]"));
  const popover = stage.querySelector("[data-pane-sizing]");
  const state = { stage, minimum, dividers, commit, popover, form: popover.querySelector("form") };
  const events = new AbortController();

  dividers.forEach((divider, index) => bindSeparator(state, divider, index, events.signal));
  bindSizingForm(state, events.signal);

  return {
    render(widths, controls, panels) {
      labelDividers(state, controls, panels);
      renderWidths(state, widths);
    },
    size(widths) {
      renderWidths(state, widths);
    },
    cancel() {
      finishDividerDrag(state, false, renderWidths);
      closeSizingForm(state, true);
    },
    destroy() {
      events.abort();
      finishDividerDrag(state, false, renderWidths);
      closeSizingForm(state, false);
    },
  };
}
