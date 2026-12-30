import { openCatalog, sendService } from "../helpers/catalog.js";
import { capturePane } from "../helpers/history-pane.js";
import { seedActor } from "../helpers/invoice.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { seedEffect, seedServices } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

test.use({ inspectReceipts: true });

test("A receipt opens the issued transaction after returning to Services", async ({
  world,
}, info) => {
  const { gm } = world;
  const { actorId, payerId } = await seedActor(gm);
  await seedEffect(gm, actorId);
  const { serviceId } = await seedServices(gm, actorId);
  const ledger = await openCatalog(gm);
  const services = ledger.locator("[data-manager-panel=catalog]:visible");
  await services.locator(`[data-catalog-detail="${serviceId}"]`).click();
  await services
    .getByRole("button", { name: /^Start transaction/ })
    .first()
    .click();
  const pane = ledger.locator("[data-manager-panel=compose]:visible");
  await chooseRecipient(pane, actorId, payerId);
  await pane.getByLabel("parcel", { exact: true }).fill("2");
  await pane.locator("[name=title]").fill("Courier receipt check");
  await pane.getByRole("button", { name: "Review transaction" }).click();
  await sendService(pane);
  const receipt = ledger.locator("[data-delivery-receipt]");
  await expect(services).toBeVisible();
  await receipt.screenshot({ path: info.outputPath("service-receipt.png") });
  await receipt.getByRole("button", { name: /^Open transaction/ }).click();
  await expect(receipt).toHaveCount(0);
  const history = ledger.locator("[data-manager-panel=history]:visible");
  const record = history.locator("[data-invoice-status]");
  await expect(record.locator(".invoices-detail-header")).toContainText("Courier receipt check");
  await capturePane(history, 828, info, "issued-card");
});
