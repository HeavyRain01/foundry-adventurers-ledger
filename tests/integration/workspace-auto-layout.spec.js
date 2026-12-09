import { seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";
import { expect, test } from "./helpers/world.js";

async function verifyMenu(ledger, columns, info) {
  const menu = ledger.getByLabel("Layouts", { exact: true });
  await menu.click();
  for (const [index, name] of ["Focus", "Two columns", "Three columns"].entries()) {
    const option = ledger.getByRole("button", { name, exact: true });
    await expect(option).toHaveJSProperty("disabled", index + 1 > columns);
    await expect(option).toHaveAttribute("aria-pressed", String(index + 1 === columns));
  }
  await expect(ledger.getByRole("button", { name: "All three", exact: true })).toHaveJSProperty(
    "disabled",
    columns < 3,
  );
  await ledger.screenshot({ path: info.outputPath("columns-" + columns + ".png") });
  await menu.click();
}

async function configure(ledger) {
  const menu = ledger.getByLabel("Layouts", { exact: true });
  await menu.click();
  await ledger.getByRole("button", { name: "Three columns", exact: true }).click();
  await ledger.getByLabel("Pane 1 destination").locator('[value="statistics"]').click();
  await ledger.getByLabel("Pane 2 destination").locator('[value="compose"]').click();
  await ledger.getByLabel("Pane 3 destination").locator('[value="categories"]').click();
  await menu.click();
  await ledger.getByLabel("Layout name").fill("All three");
  await ledger.getByRole("button", { name: "Save layout", exact: true }).click();
  await menu.click();
  await ledger.locator('[data-manager-panel="categories"] button:visible').first().focus();
}

async function resizeLedger(page, width) {
  await page.evaluate(
    (width) =>
      foundry.applications.instances
        .get("adventurers-ledger-manager")
        .setPosition({ width, height: 960, left: 0, top: 0 }),
    width,
  );
}

test("GM presets follow usable pane width and restore the preferred layout", async ({
  world,
}, info) => {
  const page = world.gm;
  await page.setViewportSize({ width: 1700, height: 960 });
  await seedActor(page);
  const ledger = await openManager(page);
  await configure(ledger);
  await ledger.getByRole("button", { name: "Exit full screen" }).click();
  await resizeLedger(page, 1180);
  await verifyMenu(ledger, 2, info);
  await expect(ledger.locator('[data-manager-panel="categories"]')).toBeVisible();
  await expect(ledger.locator('[data-manager-panel="compose"]')).toBeVisible();
  await expect(ledger.locator('[data-manager-panel="statistics"]:visible')).toHaveCount(0);
  await page.setViewportSize({ width: 820, height: 960 });
  await resizeLedger(page, 820);
  await verifyMenu(ledger, 1, info);
  await expect(ledger.locator('[data-manager-panel="categories"]')).toBeVisible();
  await page.setViewportSize({ width: 1700, height: 960 });
  await resizeLedger(page, 1700);
  await verifyMenu(ledger, 3, info);
  await expect(ledger.getByRole("separator")).toHaveCount(2);
});
