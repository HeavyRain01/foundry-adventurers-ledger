import { setup } from "../helpers/editor-world.js";
import { seedDeliveryTable } from "../helpers/delivery-table.js";
import { test, expect } from "../helpers/world.js";
import { openCatalogSection } from "../helpers/catalog.js";

async function openOverride(gm) {
  const { ledger, serviceId, dialog } = await setup(gm);
  await openCatalogSection(ledger, "Places");
  const place = ledger.locator("[data-manager-panel=places]:visible");
  await place
    .locator("[data-place-card]")
    .getByRole("button", { name: "Edit", exact: true })
    .click();
  await place.getByRole("button", { name: "Edit Courier", exact: true }).click();
  await gm.evaluate(async () => ui.sidebar.changeTab("journal", "primary"));
  const link = gm.locator(`[data-entry-id="${serviceId}"] [data-action="activateEntry"]`);
  const follow = () => link.evaluate((entry) => entry.click());
  return { follow, ledger, place, dialog };
}

test("A journal link identifies the unfinished override and saves the parent before navigating", async ({
  world: { gm },
}, info) => {
  const { follow, ledger, place, dialog } = await openOverride(gm);
  await place
    .locator(".invoices-variation-editor [data-variation-mode=price]")
    .selectOption("none");
  await follow();
  await expect(dialog).toContainText("Guild Hall");
  await expect(dialog).toContainText("Courier");
  await dialog.screenshot({ path: info.outputPath("override.png") });
  await dialog.getByText("Keep editing").click();
  await place.locator("[data-variation-apply]").click();
  await expect(place.locator(".invoices-variation-editor")).toHaveCount(0);
  await rejectEmptyName(place, follow, dialog);
  await place.locator('[name="name"]').fill("Courier Guild Hall");
  await follow();
  await expect(dialog).toContainText("Courier Guild Hall");
  await dialog.screenshot({ path: info.outputPath("save.png") });
  await dialog.press("Escape");
  await expect(place.locator('[name="name"]')).toHaveValue("Courier Guild Hall");
  await follow();
  await dialog.getByText("Save and continue").click();
  await expect(ledger.locator("[data-manager-panel=catalog]:visible h2").first()).toContainText(
    "Courier",
  );
  await openCatalogSection(ledger, "Places");
  await expect(place).toContainText("Courier Guild Hall");
});

async function rejectEmptyName(place, follow, dialog) {
  const name = place.locator('[name="name"]');
  await name.fill("");
  await follow();
  await dialog.getByText("Save and continue").click();
  await expect(name).toBeFocused();
  await expect(name).toHaveValue("");
  await expect(dialog).toHaveCount(0);
}

async function reopenCleanQuote(ledger, start, dialog) {
  const panel = ledger.locator("[data-pane-key=compose]");
  await expect(panel.locator("[data-recipient-pair]").first()).toBeChecked();
  await expect(panel.locator("[data-quote-table]")).toHaveAttribute("data-draw-status", "ready");
  await expect(panel.locator("[data-draft]")).toHaveCount(0);
  await openCatalogSection(ledger, "Places");
  await start.click();
  await expect(panel).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await panel.locator("[data-table-draw]").click();
  await expect(panel.locator("[data-draft]")).toHaveCount(1);
  await panel.locator("[name=title]").fill("Real changes");
  await openCatalogSection(ledger, "Places");
  await start.click();
  await expect(dialog).toContainText("Real changes");
  await dialog.getByText("Cancel").click();
}

async function refreshCustom(ledger) {
  const title = ledger.locator("[data-pane-key=compose] [name=title]");
  const original = await title.elementHandle();
  await ledger.locator("[data-pane-controls][data-instance=compose] [data-pane-refresh]").click();
  await expect.poll(() => original.evaluate((field) => field.isConnected)).toBe(false);
  await expect(title).toHaveValue("Parcel 1");
}

async function chooseDefault(ledger) {
  const panel = ledger.locator("[data-pane-key=compose]");
  await panel.locator("[data-recipient-pair]").first().check();
  await panel.locator("[data-list-new]").click();
  await panel.getByLabel("List name").fill("Morning");
  await panel.locator("[data-list-save]").click();
  await expect(panel.locator("[data-saved-list] option:checked")).toHaveText("Morning");
  const preference = panel.getByLabel("My default list");
  await preference.press("Space");
  await expect(preference).toBeChecked();
  await expect(preference).not.toHaveAttribute("aria-busy", "true");
}

async function prepareDrafts(ledger) {
  await openCatalogSection(ledger, "Compose");
  await chooseDefault(ledger);
  await occupy(ledger);
  await refreshCustom(ledger);
}

async function occupy(ledger) {
  await ledger.getByLabel("Layouts", { exact: true }).click();
  await ledger.getByRole("button", { name: "Three columns" }).click();
  for (const index of [1, 2, 3]) {
    await ledger
      .getByLabel("Pane " + index + " destination")
      .locator("[value=compose]")
      .click();
    const key = index === 1 ? "compose" : "compose~" + index;
    await ledger.locator(`[data-pane-key="${key}"] [name=title]`).fill("Parcel " + index);
  }
}

test("Blocked transactions can be opened or explicitly discarded without sending", async ({
  world: { gm },
}, info) => {
  await gm.setViewportSize({ width: 2000, height: 1300 });
  const tableId = await seedDeliveryTable(gm);
  const { ledger, dialog } = await setup(gm, [{ name: "dispatch", type: "rollTable", tableId }]);
  await prepareDrafts(ledger);
  await openCatalogSection(ledger, "Places");
  await ledger.locator("[data-place-card] [data-catalog-detail]").click();
  const start = ledger.getByRole("button", { name: "Start transaction for Courier", exact: true });
  await start.click();
  await expect(dialog).toContainText("Parcel 1");
  await dialog.screenshot({ path: info.outputPath("transaction.png") });
  await dialog.getByText("Open draft").click();
  const title = ledger.locator("[data-pane-key=compose] [name=title]");
  await expect(title).toHaveValue("Parcel 1");
  await openCatalogSection(ledger, "Places");
  await start.click();
  await dialog.getByText("Discard and continue").click();
  await expect(title).toHaveValue("Courier");
  await reopenCleanQuote(ledger, start, dialog);
  await expect(ledger.locator('[data-pane-key="compose~2"] [name=title]')).toHaveValue("Parcel 2");
  expect(
    await gm.evaluate(
      async () => (await game.modules.get("adventurers-ledger").api.listInvoices()).length,
    ),
  ).toBe(0);
});
