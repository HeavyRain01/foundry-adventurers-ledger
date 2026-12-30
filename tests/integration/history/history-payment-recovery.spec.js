import { openManager } from "../helpers/manager.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { expect, test } from "../helpers/world.js";

test("GM opens payment recovery at the right of History filters", async ({ world }, info) => {
  const page = world.gm;
  const ledger = await openManager(page);
  const nav = ledger.getByLabel("Pane 1 destination");

  await expect(nav.getByRole("button", { name: "Configuration", exact: true })).toHaveCount(0);
  await nav.getByRole("button", { name: "History", exact: true }).click();

  const pane = ledger.locator('[data-manager-panel="history"]');
  const filters = pane.locator(".invoices-filter-block");
  const action = filters.getByRole("button", { name: "Unblock stuck payments" });

  for (const width of [828, 412]) {
    await matchPaneWidth(pane, page, width);
    await expect(action).toBeVisible();

    const box = await action.boundingBox();
    const block = await filters.boundingBox();

    expect(Math.round(block.x + block.width - box.x - box.width)).toBe(16);
    await pane.screenshot({
      path: info.outputPath("history-" + width + ".png"),
      style: "#notifications {visibility:hidden}",
    });
  }
  await action.press("Enter");

  const dialog = page.getByRole("dialog", { name: "Payment reservations" });

  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Release old reservations" }).click();
  await expect(dialog).toBeHidden();

  const player = await openManager(await world.open("Payer"));

  await expect(player.locator("[data-history-filters]").first()).toBeVisible();
  await expect(player.locator("[data-history-release-locks]")).toHaveCount(0);
});
