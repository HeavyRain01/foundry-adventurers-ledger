import { expect } from "@playwright/test";

export async function dragWithHeader(handle, target) {
  await handle.evaluate((grip) => {
    grip.addEventListener(
      "dragstart",
      (event) => {
        const transfer = event.dataTransfer;
        const nativeImage = transfer.setDragImage.bind(transfer);
        transfer.setDragImage = (element, x, y) => {
          const box = element.getBoundingClientRect();
          grip.dataset.headerPreview = String(
            element === grip.closest(".invoices-entity-grid-header") &&
              x === Math.round(event.clientX - box.left) &&
              y === Math.round(event.clientY - box.top),
          );
          nativeImage(element, x, y);
        };
      },
      { capture: true, once: true },
    );
  });
  await handle.dragTo(target);
  await expect(handle).toHaveAttribute("data-header-preview", "true");
}
