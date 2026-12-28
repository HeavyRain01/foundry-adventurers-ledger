import { bindPanKeys } from "../../input/native-controls.js";

export function bindTimelinePan(plot) {
  let drag;

  bindPanKeys(plot);
  plot.addEventListener("pointerdown", (event) => {
    if (event.pointerType === "touch" || !event.isPrimary || event.button !== 0) return;
    if (
      plot.scrollWidth <= plot.clientWidth ||
      (event.offsetY >= plot.clientHeight && event.target === plot)
    )
      return;
    drag = { id: event.pointerId, x: event.clientX, left: plot.scrollLeft };
    plot.setPointerCapture(event.pointerId);
    plot.dataset.dragging = "";
  });
  plot.addEventListener("pointermove", (event) => {
    if (drag?.id === event.pointerId) plot.scrollLeft = drag.left + drag.x - event.clientX;
  });
  plot.addEventListener("lostpointercapture", () => {
    drag = undefined;
    delete plot.dataset.dragging;
  });
}
