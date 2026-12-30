import {
  addParameter,
  addServiceCurrency,
  dropCatalogDocument,
  openCatalog,
  saveEntry,
  selectEntry,
} from "../helpers/catalog.js";
import { openComposePane, sizeComposePane } from "../helpers/compose-pane.js";
import { seedDeliveryTable } from "../helpers/delivery-table.js";
import { openOneOff, seedActor } from "../helpers/invoice.js";
import { seedServices } from "../helpers/service-list.js";
import { expect, test } from "../helpers/world.js";

async function capture(host, info, label) {
  const menu = host.locator("[data-input-suggestions]:popover-open");
  await expect(menu).toBeVisible();
  const panel = host.locator("xpath=ancestor-or-self::*[@data-manager-panel][1]");
  const pane = await panel.boundingBox();
  const box = await menu.boundingBox();
  expect(box.x).toBeGreaterThanOrEqual(pane.x - 1);
  expect(box.x + box.width).toBeLessThanOrEqual(pane.x + pane.width + 1);
  await host.page().screenshot({ path: info.outputPath(label + ".png") });
  await menu.screenshot({ path: info.outputPath(label + "-menu.png") });
}

async function dismissSuggestions(host, field, info, label) {
  await field.pressSequentially("zz");
  const menu = host.locator("[data-input-suggestions]:popover-open");
  await expect(menu.getByText("No matching inputs", { exact: true })).toBeVisible();
  await capture(host, info, label + "-empty");
  await field.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(field).toBeFocused();
  await expect(field).toHaveText("Deliver {{zz");
}

async function reviewStates(host, name, info, label) {
  const field = host.locator("[data-invoice-description] [contenteditable=true]").first();
  const option = host.locator('[role=option][data-option="' + name + '"]');
  await field.fill("Deliver {{");
  await expect(option).toBeVisible();
  await capture(host, info, label + "-open");
  await field.press("ArrowDown");
  await expect(option).toHaveAttribute("aria-selected", "true");
  await expect(field).toBeFocused();
  await capture(host, info, label + "-keyboard");
  await dismissSuggestions(host, field, info, label);
  await field.press("Backspace");
  await field.press("Backspace");
  await field.pressSequentially(name.slice(0, 2));
  await option.click();
  await expect(field).toHaveText("Deliver {{" + name + "}}");
  await field.press("ControlOrMeta+z");
  await expect(field).toHaveText("Deliver {{" + name.slice(0, 2));
  await field.press("ArrowDown");
  await field.press("Enter");
  await expect(field).toHaveText("Deliver {{" + name + "}}");
}

test("New and Edit Service complete current draft inputs", async ({ world }, info) => {
  const ledger = await openCatalog(world.gm);
  await ledger.getByRole("button", { name: "New Service", exact: true }).click();
  const form = ledger.getByRole("form", { name: "New Service" });
  await form.getByLabel("Name", { exact: true }).fill("Courier contract");
  await addParameter(form, "parcels", "number");
  await addParameter(form, "deliveryNote", "text");
  const pane = ledger.locator("[data-manager-panel=catalog]:visible");
  await pane.evaluate((panel) => {
    panel.style.width = panel.style.flexBasis = "750px";
  });
  await reviewStates(form, "parcels", info, "service-750");
  await addServiceCurrency(form, "gp", "1");
  await saveEntry(form);
  await ledger.getByRole("button", { name: /^Courier contract \(/ }).click();
  await ledger.getByRole("button", { name: "Edit Courier contract", exact: true }).click();
  const edit = ledger.getByRole("form", { name: "Edit Service" });
  await expect(edit.locator("[contenteditable=true]").first()).toContainText("{{parcels}}");
  await pane.evaluate((panel) => {
    panel.style.width = panel.style.flexBasis = "452px";
  });
  await edit.getByLabel("Input name").first().fill("packages");
  await reviewStates(edit, "packages", info, "service-452");
});

test("Service composer completes selected service inputs", async ({ world }, info) => {
  const { actorId } = await seedActor(world.gm);
  await seedServices(world.gm, actorId);
  const pane = await openComposePane(world.gm);
  await pane.getByRole("radio", { name: "Service quote", exact: true }).check();
  await selectEntry(pane, "Service", /^Courier/);
  await pane.getByRole("button", { name: "Edit description" }).click();
  for (const width of [882, 326]) {
    await sizeComposePane(pane, width);
    await reviewStates(pane, "parcel", info, "service-quote-" + width);
  }
  await pane.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(pane.locator("[data-description-saved]")).toHaveText("Deliver a sealed parcel.");
});

test("Custom composer completes the attached table alias", async ({ world }, info) => {
  await seedActor(world.gm);
  const table = await seedDeliveryTable(world.gm);
  const form = await openOneOff(world.gm);
  await dropCatalogDocument(form.locator("[data-custom-table-slot]"), "RollTable." + table);
  await form.getByRole("button", { name: "Edit description" }).click();
  for (const width of [1360, 326]) {
    await sizeComposePane(form, width);
    await reviewStates(form, "rollTable", info, "custom-quote-" + width);
  }
  await form.getByRole("button", { name: "Save description" }).click();
  await expect(form.locator("[data-description-saved]")).toContainText("Deliver Use the gate");
});
