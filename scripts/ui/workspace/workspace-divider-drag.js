import { resizePair } from "./workspace-widths-core.js";

const DRAG_THRESHOLD = 4;

export function finishDividerDrag(state, save, preview) {
  const drag = state.drag;

  if (!drag) return;
  state.drag = null;
  drag.divider.removeAttribute("data-dragging");
  if (drag.divider.hasPointerCapture(drag.pointerId))
    drag.divider.releasePointerCapture(drag.pointerId);
  state.suppressClick = !save || drag.moved;
  if (save && drag.moved && state.widths[drag.index] !== drag.widths[drag.index])
    state.commit(state.widths);
  if (!save) preview(state, drag.widths);
}

function startDrag(state, divider, index, event) {
  divider.focus();
  divider.setPointerCapture(event.pointerId);
  state.suppressClick = false;
  state.drag = {
    divider,
    index,
    pointerId: event.pointerId,
    start: event.clientX,
    widths: state.widths,
  };
}

function moveDrag(state, event, preview) {
  const drag = state.drag;

  if (!drag || drag.pointerId !== event.pointerId) return;

  const delta = event.clientX - drag.start;

  if (!drag.moved && Math.abs(delta) < DRAG_THRESHOLD) return;
  drag.moved = true;
  drag.divider.setAttribute("data-dragging", "");
  preview(
    state,
    resizePair(drag.widths, drag.index, drag.widths[drag.index] + delta, state.minimum),
  );
}

export function bindDividerDrag(state, divider, index, signal, preview, closeSizingForm) {
  divider.addEventListener(
    "pointerdown",
    (event) => {
      if (state.drag || event.button !== 0) return;
      closeSizingForm(state, false);
      startDrag(state, divider, index, event);
    },
    { signal },
  );
  divider.addEventListener("pointermove", (event) => moveDrag(state, event, preview), { signal });
  for (const type of ["pointerup", "pointercancel", "lostpointercapture"])
    divider.addEventListener(
      type,
      (event) => {
        if (state.drag?.pointerId === event.pointerId)
          finishDividerDrag(state, type === "pointerup", preview);
      },
      { signal },
    );
}
