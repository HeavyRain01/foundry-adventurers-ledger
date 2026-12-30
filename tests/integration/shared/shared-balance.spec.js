import { test, expect } from "../helpers/world.js";
import { setup, send, root, click, balances } from "../helpers/shared-flow.js";
import { fillRewards } from "../helpers/rewards.js";
import { compareWidth } from "../helpers/pane-width.js";

const field = (page, index) => root(page).locator('[data-share-amount="' + index + '"]');
const range = (page, index) => root(page).locator('[data-share-slider="' + index + '"]');
const panel = (page) => page.locator("[data-manager-panel]:visible:has(> [data-issued-id])");
const revision = (page, n) => expect(root(page)).toHaveAttribute("data-revision", String(n));

test("An empty wallet leaves other sliders live and the GM can restore both sides", async ({
  world,
}, info) => {
  test.setTimeout(120000);
  const { gm, player, partner } = await mixedWallets(world);
  await expect(root(player).locator("[data-reset-balance]")).toHaveCount(0);
  await expect(range(player, 1)).toBeDisabled();
  await expect(range(player, 0)).toBeEnabled();
  await checkColumns(player, info);
  await compareWidth(panel(player), info, 1252, 1, "wallet-price");
  await dragFunded(player);
  await revision(player, 1);
  await expect(range(player, 0)).toBeFocused();
  await expect(field(player, 0)).toHaveValue("11");
  await expect(field(player, 1)).toHaveValue("0");
  await expect(field(partner, 1)).toHaveValue("10");
  await expect(field(partner, 0)).toHaveValue("10");
  await expect(root(player).locator("[data-tip-value]")).toContainText("1");
  await editRewards(player, info);
  await confirmBalance(gm, info);
  await revision(player, 3);
  await expect(field(player, 3)).toHaveValue("4");
  await root(player).locator("footer [data-party-step=price]").click();
  await expect(field(player, 0)).toHaveValue("10");
  await expect(field(player, 1)).toHaveValue("0");
  expect(await balances(gm)).toEqual([20, 30]);
});

async function dragFunded(player) {
  const slider = range(player, 0);
  const { x, y, width, height } = await slider.boundingBox();
  const point = (f) => player.mouse.move(x + 10 + f * (width - 20), y + height / 2, { steps: 10 });
  await point(0.5);
  await player.mouse.down();
  await point(0.75);
  await expect(field(player, 0)).toHaveValue("15");
  await expect(field(player, 1)).toHaveValue("0");
  await revision(player, 0);
  await point(0.55);
  await expect(field(player, 0)).toHaveValue("11");
  await player.mouse.up();
}

async function editRewards(player, info) {
  await root(player).locator("footer [data-party-step=rewards]").click();
  await expect(root(player).locator("[data-share-slider]")).toHaveCount(4);
  await range(player, 3).press("ArrowLeft");
  await revision(player, 2);
  await expect(field(player, 3)).toHaveValue("3");
  await expect(root(player).locator("[data-party-feedback]")).toContainText("Unclaimed 1");
  await expect(root(player).locator("nav [data-party-step=price]")).not.toHaveAttribute(
    "data-incomplete",
    "",
  );
  await expect(root(player).locator("nav [data-party-step=rewards]")).toHaveAttribute(
    "data-incomplete",
    "",
  );
  await expect(field(player, 4)).toHaveValue("2");
  const steps = root(player).locator("footer [data-party-step]");
  for (const width of [1252, 412]) {
    await compareWidth(panel(player), info, width, 1, "wallet-rewards-" + width);
    expect((await steps.first().boundingBox()).y).toBeCloseTo(
      (await steps.last().boundingBox()).y,
      0,
    );
  }
}
async function confirmBalance(gm, info) {
  await revision(gm, 2);
  const trigger = root(gm).locator("[data-reset-balance]");
  await compareWidth(panel(gm), info, 1252, 1, "balance-gm");
  await trigger.click();
  const cancel = root(gm).locator("[data-balance-confirm] [data-reset-cancel]");
  await expect(cancel).toBeFocused();
  await cancel.press("Escape");
  await expect(trigger).toBeFocused();
  await revision(gm, 2);
  await trigger.click();
  await compareWidth(panel(gm), info, 1252, 1, "balance-confirm");
  await click(gm, "resetBalance");
  await revision(gm, 3);
  await expect(trigger).toBeFocused();
}

async function mixedWallets(world) {
  const flow = await setup(world);
  const { gm, form, other } = flow;
  await gm.evaluate((id) => game.actors.get(id).update({ "system.currency.sp": 15 }), other);
  await form.locator('[data-catalog-prices] [data-currency-label="sp"]').fill("10");
  await gm.locator("[data-quote-policy]").click();
  const menu = gm.locator("dialog.invoices-quote-conversion-menu");
  await menu.getByRole("checkbox", { name: "Platinum" }).check();
  await menu.locator("input[value=off]").check();
  await menu.locator("[data-apply]").click();
  await fillRewards(form, [
    ["gp", 8],
    ["sp", 4],
    ["cp", 5],
    ["pp", 3],
  ]);
  await send(flow);
  return flow;
}

async function checkColumns(player, info) {
  await compareWidth(panel(player), info, 1594, 1, "wide-terms");
  const terms = root(player).locator(
    ".invoices-party-totals [data-reward] .invoices-party-totals__term",
  );
  const items = await terms.evaluateAll((nodes) =>
    nodes.map((n) => [n.offsetTop, n.offsetLeft, n.offsetWidth]),
  );
  expect(items).toHaveLength(4);
  expect(items[0][0]).toBe(items[1][0]);
  expect(items[0][1]).toBe(items[2][1]);
  expect(items[1][1]).toBe(items[3][1]);
  expect(Math.abs(items[0][2] - items[1][2])).toBeLessThan(2);
}
