import {
  addServiceCurrency,
  addNamedEntry,
  addVariation,
  openCatalog,
  openServiceComposer,
  selectEntry,
  serviceDescription,
} from "../helpers/catalog.js";
import { narrowInvoice } from "../helpers/pane-width.js";
import { fillRewards } from "../helpers/rewards.js";
import { test, expect } from "../helpers/world.js";
import { compose, incoming, seedActor, sendOneOff, historyRecord } from "../helpers/invoice.js";
import { setup, send, root, click } from "../helpers/shared-flow.js";
import { openManager } from "../helpers/manager.js";

async function setGold(gm, actorId) {
  await gm.evaluate(
    (id) =>
      game.actors
        .get(id)
        .update({ "system.currency.gp": 3 })
        .then(() => true),
    actorId,
  );
}

async function coins(gm, actorId) {
  return gm.evaluate((id) => {
    const { gp, sp, cp } = game.actors.get(id).system.currency;

    return [gp, sp, cp];
  }, actorId);
}

test("Conversions show the split and let the GM save visibility and change", async ({
  world: { gm },
}, info) => {
  const manager = await openManager(gm);

  await manager.getByLabel("Pane 1 destination").locator('[value="currencies"]').click();

  const pane = manager.locator('[data-pane-key="currencies"]');

  await expect(pane.locator("[data-show-currency]:checked")).toHaveCount(3);
  await pane.getByRole("checkbox", { name: /Show ep by default/i }).check();
  await pane.locator('[data-currency="save"]').click();
  await expect(pane.locator('[data-currency="save"]')).toBeDisabled();
  await pane.locator('[data-currency="reporting"]').click();
  await expect(pane.locator("[data-split-preview]")).toContainText("2 Gold");
  await pane.evaluate((node) => {
    node.style.inlineSize = "484px";
  });
  await pane.screenshot({ path: info.outputPath("conversions-484.png") });
  await pane.locator("[name=conversions]").uncheck();
  await expect(pane.locator("[data-split-preview]")).toContainText("3 Gold");
  await pane.locator("button[type=submit]").click();
  await expect(pane.locator("[data-show-currency]:checked")).toHaveCount(4);
});

test("Individual payment returns five silver from three gold", async ({
  world: { gm, open },
}, info) => {
  const seed = await seedActor(gm);

  await setGold(gm, seed.actorId);

  const player = await open("Payer");
  const form = await compose(gm, { ...seed, description: "Ferry crossing", amount: 2 });

  await form.locator("[data-catalog-prices] [data-currency-label=sp]").fill("5");
  await sendOneOff(form);

  const invoice = incoming(player);

  await expect(invoice.locator("[data-wallet-change]")).toHaveText("5 sp");
  await expect(invoice.locator("select[data-tender] option")).toHaveText("Gold only");
  await expect(invoice.locator("[data-charge-ratio]")).toHaveText(["2/3", "5/0"]);
  await expect(invoice.locator("[data-charge-status]")).toHaveText(["Enough", "Via conversion"]);
  await expect(invoice.locator('[data-action="accept"]')).toHaveText("Pay 3 gp");
  await narrowInvoice(invoice, 412);
  await invoice.screenshot({ path: info.outputPath("individual.png") });
  await invoice.locator('[data-action="accept"]').click();
  await expect.poll(() => coins(gm, seed.actorId)).toEqual([0, 5, 0]);
});

test("Shared approval uses private wallets and returns only the change", async ({
  world,
}, info) => {
  const flow = await setup(world);
  const { gm, form, seed, player, partner, other } = flow;

  await setGold(gm, seed.actorId);
  await form.locator("[data-catalog-prices] [data-currency-label=gp]").fill("5");
  await send(flow);
  await expect(root(player).locator("[data-wallet-paid]")).toHaveText("3 gp");
  await expect(root(player).locator("[data-wallet-change]")).toHaveText("5 sp");
  await expect(root(player).locator("[data-wallet]")).toHaveCount(1);
  await expect(root(player).locator("tr[data-own] td")).toHaveText("2 gp 5 sp");
  await narrowInvoice(root(player), 594);
  await root(player).screenshot({ path: info.outputPath("shared.png") });
  await click(player, "approve");
  await expect(root(player).locator('[data-shared-action="withdrawVote"]')).toBeVisible();
  await expect(root(player).locator("select[data-tender]")).toHaveCount(0);
  await expect(root(partner).locator("[data-wallet]")).toHaveCount(1);
  expect(await coins(gm, seed.actorId)).toEqual([3, 0, 0]);
  await click(partner, "approve");
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
  await expect(root(player).locator("[data-wallet-change]")).toHaveText("5 sp");
  expect(await coins(gm, seed.actorId)).toEqual([0, 5, 0]);
  expect(await coins(gm, other)).toEqual([27, 5, 0]);
  await checkSharedHistory(gm, player, info);
});

async function checkSharedHistory(gm, player, info) {
  const history = await historyRecord(gm);

  await expect(history.locator("[data-wallet-change]")).toHaveText(["5 sp", "5 sp"]);
  await expect(history.locator("tbody tr").first().locator("td")).toHaveText("2 gp 5 sp");
  await narrowInvoice(history, 1252);
  await history.screenshot({ path: info.outputPath("shared-history.png") });

  const own = await historyRecord(player);

  await expect(own.locator("[data-wallet-change]")).toHaveText("5 sp");
  await expect(own.locator("[data-wallet]")).toHaveCount(1);
}

test("Quote-only coins and exact payment stay local to the GM draft", async ({
  world: { gm, open },
}, info) => {
  const seed = await seedActor(gm);

  await setGold(gm, seed.actorId);

  const player = await open("Payer");
  const form = await compose(gm, { ...seed, description: "Exact ferry fare", amount: 2 });
  const price = form.locator("[data-catalog-prices]");

  await expect(price.locator("[data-currency-label=ep]")).toBeHidden();
  await addCoin(gm, /Electrum/i);
  await expect(price.locator("[data-currency-label=ep]")).toBeVisible();
  await expect(price.locator("[data-currency-label=pp]")).toBeHidden();
  await price.locator("[data-currency-label=sp]").fill("5");
  await gm.locator("[data-quote-policy]").click();
  await gm.getByRole("checkbox", { name: "Allow change" }).uncheck();
  await gm.locator("dialog [data-apply]:visible").click();
  await sendOneOff(form);

  const invoice = incoming(player);

  await expect(invoice.locator("[data-wallet]")).toContainText("Exact coins needed");
  await expect(invoice.locator('[data-action="accept"]')).toBeDisabled();
  await expect(invoice.locator("[data-payment-feedback]")).toHaveText("Exact coins needed");
  await expect(invoice.locator("[data-charge-status]")).toHaveText([
    "Enough",
    "Exact coins needed",
  ]);
  await invoice.screenshot({ path: info.outputPath("exact-needed.png") });
  await finishExactPayment(gm, invoice, seed);
});

test("Shared reward pays two equal shares without debiting a wallet", async ({ world }) => {
  const flow = await setup(world, true);
  const { form, player, gm, seed, other } = flow;

  await form.locator("[data-catalog-prices] [data-currency-label=gp]").fill("");
  await fillRewards(form, [["gp", 5]]);
  await send(flow);
  await expect(root(player).locator("tbody tr").first().locator("td")).toHaveText("2 gp 5 sp");
  await click(player, "approve");
  await expect(root(player)).toHaveAttribute("data-stage", "paid");
  expect(await coins(gm, seed.actorId)).toEqual([22, 5, 0]);
  expect(await coins(gm, other)).toEqual([32, 5, 0]);
});

async function finishExactPayment(gm, invoice, seed) {
  await gm.evaluate(
    (id) =>
      game.actors
        .get(id)
        .update({ "system.currency.sp": 5 })
        .then(() => true),
    seed.actorId,
  );
  await expect(invoice.locator("[data-wallet-paid]")).toHaveText("2 gp + 5 sp");
  await invoice.locator('[data-action="accept"]').click();
  await expect.poll(() => coins(gm, seed.actorId)).toEqual([1, 0, 0]);
}

async function addCoin(editor, name) {
  const button = editor.locator("[data-pick-coins]:visible, [data-quote-policy]:visible");

  await button.click();

  const dialog = button.page().locator("dialog:has([data-extra-currency]):visible");

  await dialog.getByRole("checkbox", { name }).check();
  await dialog.locator("[data-apply]").click();
  await expect(button).toBeFocused();
}

test("Service and variation save extra coins for Price and Rewards", async ({
  world: { gm },
}, info) => {
  const seed = await seedActor(gm);
  const manager = await openCatalog(gm);

  await addNamedEntry(manager, "Service", "River ferry", async (editor) => {
    await serviceDescription(editor).fill("Passage across the river");
    await addCoin(editor, /Electrum/);
    await addServiceCurrency(editor, "gp", "5");
    await expect(editor.locator("[data-catalog-prices] [data-currency-label=ep]")).toBeVisible();
  });
  await addVariation(manager, /^River ferry \(/, "Sunset", async (editor) => {
    await addCoin(editor, /Platinum/);
  });

  const composer = await openServiceComposer(manager, seed.actorId, /^River ferry/);

  await expect(composer.locator("[data-catalog-prices] [data-currency-label=ep]")).toBeVisible();
  await expect(composer.locator("[data-catalog-prices] [data-currency-label=pp]")).toBeHidden();
  await selectEntry(composer, "Variant", /^Sunset/);
  await expect(composer.locator("[data-catalog-prices] [data-currency-label=pp]")).toBeVisible();
  await expect(composer.locator("[data-rewards] [data-currency-label=ep]")).toBeVisible();
  await composer.screenshot({ path: info.outputPath("service-coins.png") });
});
