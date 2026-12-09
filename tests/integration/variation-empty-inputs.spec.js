import { openCatalog } from "./helpers/catalog.js";
import { catalogRecord } from "./helpers/service-list.js";
import { capture } from "./helpers/variation-editor-layout.js";
import { expect, test } from "./helpers/world.js";

test("Variation with no Service inputs places Description directly after Image", async ({
  world,
}, info) => {
  const { gm } = world;
  const serviceId = await catalogRecord(gm, { kind: "service", name: "Guild courier delivery" });
  const variantId = await catalogRecord(gm, {
    kind: "variant",
    name: "Express delivery",
    serviceId,
  });
  const pane = (await openCatalog(gm)).locator("[data-manager-panel=catalog]");
  await pane.locator(`[data-catalog-detail="${serviceId}"]`).click();
  await pane.locator(`[data-catalog-detail="${variantId}"]`).click();
  await pane.locator("[data-catalog-edit-inline]").click();
  const editor = pane.locator(".invoices-variation-editor");
  await expect(editor.locator(".invoices-catalog-inputs")).toHaveCount(0);
  await expect(
    editor.locator("[data-variation-media] + div [data-variation-mode=description]"),
  ).toBeVisible();
  await capture(pane, info, "variation-no-inputs", 452);
});
