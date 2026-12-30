import { historyRecord } from "../helpers/invoice.js";
import { narrowInvoice } from "../helpers/pane-width.js";
import { test, expect } from "../helpers/world.js";
import { setup, send, root, click } from "../helpers/shared-flow.js";
import { fillRewards } from "../helpers/rewards.js";

async function verifyAmount(invoice, info) {
  const parts = invoice.locator("[data-coin-part]");

  await expect(parts).toHaveCount(3);

  const slider = invoice.locator("[data-share-slider]");

  await expect(slider).toHaveCount(1);
  await expect(slider).toHaveValue("632");
  for (const [index, piece] of ["6", "3", "2"].entries())
    await expect(parts.nth(index)).toHaveValue(piece);
  await expect(invoice.locator("tbody tr").first().locator("td")).toHaveText("6 gp 3 sp 2 cp");
  await expect(invoice.locator("tfoot td")).toHaveText("12 gp 6 sp 4 cp");
  await invoice.screenshot({ path: info.outputPath("mixed-offer.png") });
  await slider.focus();
  await slider.press("ArrowRight");
  await expect(invoice.locator("[data-coin-part]").last()).toHaveValue("3");
  await expect(slider).toHaveValue("633");
  await parts.nth(1).fill("4");
  await expect(slider).toHaveValue("643");
  await parts.nth(1).press("Enter");
  await expect(invoice.locator("tbody tr").first().locator("td")).toHaveText("6 gp 4 sp 3 cp");
}

for (const reward of [false, true])
  test(
    "One slider adjusts three coins for " + (reward ? "Rewards" : "Price"),
    async ({ world }, info) => {
      const flow = await setup(world);
      const { form, player } = flow;
      const values = [
        ["gp", 12],
        ["sp", 6],
        ["cp", 4],
      ];

      if (reward) {
        await form.locator("[data-catalog-prices] [data-currency-label=gp]").fill("");
        await fillRewards(form, values);
      } else
        for (const [unit, amount] of values)
          await form
            .locator("[data-catalog-prices] [data-currency-label=" + unit + "]")
            .fill(String(amount));
      await send(flow);
      await verifyAmount(root(player), info);
    },
  );

test("Shared History separates converted net price, change and a mixed reward", async ({
  world,
}, info) => {
  const flow = await setup(world, true);
  const { form, player, gm } = flow;
  const price = form.locator("[data-catalog-prices]");

  await price.locator("[data-currency-label=gp]").fill("");
  await price.locator("[data-currency-label=sp]").fill("5");
  await fillRewards(form, [
    ["gp", 12],
    ["sp", 6],
    ["cp", 4],
  ]);
  await send(flow);
  await root(player).locator("nav [data-party-step=review]").click();
  await click(player, "approve");
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
  await checkExchange(gm, info);
});

async function checkExchange(gm, info) {
  const history = await historyRecord(gm);
  const split = history.locator(".invoices-party-allocation");

  await expect(split.locator("tbody tr").first().locator("td")).toHaveText([
    "2 sp 5 cp",
    "6 gp 3 sp 2 cp",
  ]);
  await expect(split.locator("tfoot td")).toHaveText(["5 sp", "12 gp 6 sp 4 cp"]);
  await expect(history.locator("[data-wallet-change]").first()).toHaveText("7 sp + 5 cp");
  await narrowInvoice(history, 1252);
  await history.screenshot({
    path: info.outputPath("mixed-history.png"),
    style: "#notifications{visibility:hidden}",
  });
}
