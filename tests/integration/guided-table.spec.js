import { test, expect } from "./helpers/world.js";
import { seedActor } from "./helpers/invoice.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { guidedPane, capture } from "./helpers/guided.js";
import { catalogRecord } from "./helpers/service-list.js";
import { selectEntry } from "./helpers/catalog-choice.js";
import { seedDeliveryTable, changeNote } from "./helpers/delivery-table.js";

async function courier(gm, tableId) {
  const { actorId, payerId } = await seedActor(gm);
  await catalogRecord(gm, {
    kind: "service",
    name: "Courier",
    parameters: [{ name: "route", type: "rollTable", tableId }],
    terms: {
      source: { type: "text", text: "Instructions: {{route}}." },
      price: [{ tender: '["actor","system.currency.gp",null,null]', amount: 2 }],
    },
  });
  const host = await guidedPane(gm, 740);
  await host.locator("[data-transaction-source] [value=service]").check();
  await selectEntry(host, "Service", "Courier");
  await host.locator("[data-guide-next]").click();
  await chooseRecipient(host, actorId, payerId);
  await host.locator("[data-guide-next]").click();
  return host;
}

test("A RollTable alone gets an Inputs step and shares the same draw across both views", async ({
  world: { gm },
}) => {
  const tableId = await seedDeliveryTable(gm);
  const host = await courier(gm, tableId);
  await expect(host).toHaveAttribute("data-guided-step", "inputs");
  const result = host.locator("[data-table-result]");
  await expect(result).toBeVisible();
  await expect(result).toContainText("Use the gate");
  await changeNote(gm, tableId, "Use the stairs");
  await host.locator("[data-table-draw]").press("Enter");
  await expect(host.locator("[data-description-saved]")).toContainText("Use the stairs");
  await capture(host, "table-only");
  for (const step of ["price", "presentation", "delivery"]) {
    await host.locator("[data-guide-next]").click();
    await expect(host).toHaveAttribute("data-guided-step", step);
    const summary = host.locator("[data-input-summary]");
    await expect(summary).toBeVisible();
    await expect(summary).toContainText("Use the stairs");
    await capture(host, step);
  }
  await host.locator("[data-guide-next]").click();
  await expect(host.locator(".invoices-review-page")).toContainText("Use the stairs");
  await host.locator("[data-compose-view=full]").check();
  await expect(result).toBeVisible();
  await expect(result).toContainText("Use the stairs");
  await expect(host.locator(".invoices-quote-inputs")).toHaveCount(0);
});
