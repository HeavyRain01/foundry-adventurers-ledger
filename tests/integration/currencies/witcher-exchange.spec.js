import { test, expect } from "../helpers/world.js";
import { openCurrencies } from "../helpers/manager.js";
import { wallets } from "../helpers/shared-systems.js";
import { mixedQuote } from "../helpers/payment.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { fillRewards } from "../helpers/rewards.js";
import { root, send, click } from "../helpers/shared-flow.js";
import { historyRecord } from "../helpers/invoice.js";
import { narrowInvoice } from "../helpers/pane-width.js";

test.skip(!process.env.E2E_FOUNDRY_WITCHER, "Set the pinned Witcher system fixture path.");

async function worldPolicy(gm) {
  const pane = await openCurrencies(gm);

  await pane.getByLabel("Show Floren by default").check();
  await pane.locator('[data-currency="save"]').click();
  await expect(pane.locator('[data-currency="save"]')).toBeDisabled();
  await pane.locator('[data-currency="reporting"]').click();
  await pane.locator("[name=conversions]").check();
  await pane.locator("[name=allowChange]").check();
  await pane.locator("button[type=submit]").click();
  await expect(pane.locator("[data-show-currency]:checked")).toHaveCount(2);
}

async function enableCoins(gm, labels = ["Floren"], convert = false) {
  await gm.locator("[data-quote-policy]").click();

  const dialog = gm.locator("dialog.invoices-quote-conversion-menu");

  for (const name of labels) await dialog.getByRole("checkbox", { name, exact: true }).check();
  if (convert) {
    await dialog.locator('input[value="on"]').check();
    await dialog.locator("[data-allow-change]").check();
  }
  await dialog.locator("[data-apply]").click();
}

async function issue({ gm, open }, campaign, conversions = true) {
  const seed = await wallets(gm);
  const player = await open("Payer");

  if (campaign) await worldPolicy(gm);

  const form = await mixedQuote(gm, seed, "Regional fare", [["Crown", 1]]);

  await chooseRecipient(form, seed.ids[1], seed.payerId);
  await form.locator('[data-delivery="shared"]').click();
  if (!campaign) await enableCoins(gm, ["Floren"], conversions);
  await form.locator("[data-catalog-prices] [data-currency-label=Floren]").fill("1");
  await fillRewards(form, [
    ["Crown", 1],
    ["Floren", 0.5],
  ]);
  await send({ gm, form });

  return { player, ids: seed.ids };
}

test("All Witcher currencies enabled per quote use one slider when FalseCoin is unused", async ({
  world: { gm, open },
}) => {
  const seed = await wallets(gm);
  const player = await open("Payer");
  const form = await mixedQuote(gm, seed, "Crown fare", [["Crown", 1]]);

  await chooseRecipient(form, seed.ids[1], seed.payerId);
  await form.locator('[data-delivery="shared"]').click();
  await enableCoins(gm, ["Oren", "Floren", "Lintar", "Ducat", "Bizant", "FalseCoin"], true);
  await expect(form.locator("[data-catalog-prices] [data-currency-label]:visible")).toHaveCount(7);
  await send({ gm, form });

  const offer = root(player).locator("[data-share-owner]").first();
  const slider = offer.locator("[data-share-slider]");

  await expect(slider).toHaveCount(1);
  await expect(offer.locator("[data-coin-part]")).toHaveCount(6);

  const crowns = offer.locator('[data-coin-part][aria-label$="Crown"]');
  const ducats = offer.locator('[data-coin-part][aria-label$="Ducat"]');

  await expect(crowns).toHaveValue("0.5");
  await slider.press("Home");
  await expect(crowns).toHaveValue("0");
  await slider.press("ArrowRight");
  await expect(ducats).toHaveValue("0.5");
  await expect(slider).toHaveAttribute("aria-valuetext", /0.5 Ducat/);
  await ducats.fill("1.5");
  await expect(offer.locator("[data-party-percent]")).toHaveText("50%");
});

async function checkOffer(invoice, floren, crown) {
  const offer = invoice.locator("[data-share-owner]").first();

  await expect(offer.locator("[data-share-slider]")).toHaveCount(1);

  const parts = offer.locator("[data-coin-part]");

  await expect(parts).toHaveCount(2);
  await expect(parts.first()).toHaveValue(floren);
  await expect(parts.last()).toHaveValue(crown);

  return offer.locator("[data-share-slider]");
}

async function settle(gm, player, ids) {
  await root(player).locator("nav [data-party-step=review]").click();
  await click(player, "approve");
  await expect(root(player)).toHaveAttribute("data-stage", "paid");

  const balances = await gm.evaluate(
    (ids) =>
      ids.map((id) => {
        const { crown, floren } = game.actors.get(id).toObject().system.currency;

        return [crown, floren];
      }),
    ids,
  );

  expect(balances).toEqual([
    [7.5, 0.25],
    [9.5, 0.25],
  ]);

  const history = await historyRecord(gm);
  const cells = history.locator(".invoices-party-allocation tbody tr").first().locator("td");

  await expect(cells).toHaveText(["0.5 Floren 0.5 Crown", "0.25 Floren 0.5 Crown"]);
}

test("Crowns and Florens stay separate with Witcher conversions disabled", async ({ world }) => {
  const { player } = await issue(world, false, false);
  const offer = root(player).locator("[data-share-owner]").first();

  await expect(offer.locator("[data-share-slider]")).toHaveCount(2);
  await expect(offer.locator("[data-coin-part]")).toHaveCount(0);
});

for (const campaign of [true, false])
  test(
    "Crowns and Florens share one slider via " + (campaign ? "world defaults" : "quote override"),
    async ({ world }, info) => {
      const { player, ids } = await issue(world, campaign);
      const invoice = root(player);
      const slider = await checkOffer(invoice, "0.5", "0.5");

      await player.setViewportSize({ width: 1450, height: 1600 });
      await narrowInvoice(invoice, 1252);
      await invoice.screenshot({
        path: info.outputPath("floren-price.png"),
        style: "#notifications{visibility:hidden}",
      });
      if (!campaign) {
        await slider.press("Home");
        await checkOffer(invoice, "0", "0");
        await slider.press("ArrowRight");
        await checkOffer(invoice, "0", "0.5");
        await slider.press("ArrowRight");
        await checkOffer(invoice, "0.25", "0");

        return;
      }
      await invoice.locator("nav [data-party-step=rewards]").click();
      await checkOffer(invoice, "0.25", "0.5");
      await invoice.screenshot({
        path: info.outputPath("floren-rewards.png"),
        style: "#notifications{visibility:hidden}",
      });
      await settle(world.gm, player, ids);
    },
  );
