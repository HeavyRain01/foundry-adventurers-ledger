import { test, expect } from "../helpers/world.js";
import { setup, send, root, click, balances } from "../helpers/shared-flow.js";

test("Disabling conversions keeps the original 3 and 2 gold shares", async ({ world }) => {
  const flow = await setup(world);
  const { gm, form, player, partner } = flow;

  await form.locator("[data-catalog-prices] [data-currency-label=gp]").fill("5");
  await gm.locator("[data-quote-policy]").click();
  await gm.locator("dialog input[type=radio][value=off]").check();
  await expect(gm.locator("dialog [data-allow-change]")).toBeDisabled();
  await gm.locator("dialog [data-apply]:visible").click();
  await send(flow);
  await expect(root(player).locator("[data-wallet-paid]")).toHaveText("3 gp");
  await expect(root(partner).locator("[data-wallet-paid]")).toHaveText("2 gp");
  await expect(root(player).locator("[data-tender]")).toHaveCount(0);
  await click(player, "approve");
  await expect(root(partner)).toContainText("1 of 2 approved");
  await click(partner, "approve");
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
  await expect(root(player).locator("[data-wallet-paid]")).toHaveText("3 gp");
  expect(await balances(gm)).toEqual([17, 28]);
});
