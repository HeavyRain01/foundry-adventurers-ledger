import { click, root, send } from "./helpers/shared-flow.js";
import { chooseRecipient } from "./helpers/recipients.js";
import { fillRewards } from "./helpers/rewards.js";
import { test, expect } from "./helpers/world.js";
import { openCurrencies } from "./helpers/manager.js";
import { addCurrency, configureEuro, investigators, balances } from "./helpers/coc7-euro.js";
import { mixedQuote, invoiceRecord } from "./helpers/payment.js";
import { incoming, sendOneOff, historyRecord } from "./helpers/invoice.js";

test.skip(!process.env.E2E_FOUNDRY_COC7, "Set the CoC7 system fixture path.");

async function individual({ gm, open }, funds, policy, amount) {
  const seed = await investigators(gm, [funds]);
  const player = await open("Payer");

  await configureEuro(gm, policy);

  const title = "Museum entrance";
  const form = await mixedQuote(gm, seed, title, [["Euro", amount]]);

  await sendOneOff(form);

  return { seed, player, invoice: incoming(player), record: () => invoiceRecord(gm, title) };
}

test("Custom Euro accepts whole tokens and returns cents as change", async ({ world }, info) => {
  const { gm } = world;
  const { invoice, seed, record } = await individual(world, ["0", "3"], {}, 4.99);

  await expect(invoice.locator("[data-wallet-paid]")).toHaveText("3 Token");
  await expect(invoice.locator("[data-wallet-change]")).toHaveText("1.01 Euro");
  await invoice.screenshot({ path: info.outputPath("euro.png") });
  await invoice.locator("[data-action=accept]").click();
  await expect.poll(record).toMatchObject({ status: "paid" });
  expect(await balances(gm, seed)).toEqual([["1.01", "0"]]);

  const history = await historyRecord(gm);

  await expect(history.locator("[data-wallet-change]")).toHaveText("1.01 Euro");
});

function part(container, name) {
  return container.locator('[data-coin-part][aria-label$="' + name + '"]');
}

test("Custom Euro exact-only blocks overpayment and accepts a smaller exact installment", async ({
  world,
}) => {
  const { invoice, seed, record } = await individual(world, ["0", "3"], { change: false }, 4.99);

  await expect(invoice.locator("[data-action=accept]")).toBeDisabled();
  await invoice.locator("[data-choose-payment]").click();

  const contribute = invoice.locator("[data-action=contribute]");

  await part(invoice, "Euro").fill("1.99");
  await expect(contribute).toBeDisabled();
  await expect(invoice.locator("[data-wallet]")).toContainText("Exact coins needed");
  await part(invoice, "Euro").fill("4");
  await expect(invoice.locator("[data-wallet-paid]")).toHaveText("2 Token");
  await contribute.click();
  await expect.poll(record).toMatchObject({ status: "partial" });
  expect(await balances(world.gm, seed)).toEqual([["0", "1"]]);
});

test("Custom Euro uses returned cents to finish an installment after reload", async ({ world }) => {
  const { invoice, seed, player, record } = await individual(world, ["0", "3"], {}, 5.01);

  await invoice.locator("[data-choose-payment]").click();
  await part(invoice, "Token").fill("1");
  await part(invoice, "Euro").fill("0.51");
  await expect(invoice.locator("[data-wallet-paid]")).toHaveText("2 Token");
  await expect(invoice.locator("[data-wallet-change]")).toHaveText("1.49 Euro");
  await invoice.locator("[data-action=contribute]").click();
  await expect.poll(record).toMatchObject({ status: "partial" });
  expect(await balances(world.gm, seed)).toEqual([["1.49", "1"]]);
  await player.reload();
  await player.locator("[data-invoice-manager]").click();
  await player.locator('[data-manager-panel="pending"] [data-history-open]').first().click();
  await expect(invoice.locator("[data-wallet-paid]")).toHaveText("1 Token + 0.5 Euro");
  await invoice.locator("[data-action=accept]").click();
  await expect.poll(record).toMatchObject({ status: "paid" });
  expect(await balances(world.gm, seed)).toEqual([["0.99", "0"]]);

  const history = await historyRecord(world.gm);

  await expect(history.locator("[data-wallet-paid]")).toHaveCount(2);
  await expect(history).toContainText("1.49 Euro");
});

for (const [reason, policy, funds] of [
  ["disabled conversions", { conversions: false }, ["0", "3"]],
  ["no exchange rate", { rate: "" }, ["0", "3"]],
  ["insufficient total", {}, ["0.98", "2"]],
  ["non-numeric cash", {}, ["€5", "0"]],
]) {
  test("Custom Euro blocks payment with " + reason, async ({ world }) => {
    const { invoice, seed } = await individual(world, funds, policy, 4.99);

    await expect(invoice.locator("[data-action=accept]")).toBeDisabled();
    expect(await balances(world.gm, seed)).toEqual([funds]);
  });
}

async function shared({ gm, open }) {
  const seed = await investigators(gm, [
    ["0", "2"],
    ["0", "2"],
  ]);
  const player = await open("Payer");

  await configureEuro(gm, { conversions: false, change: false });

  const form = await mixedQuote(gm, seed, "Museum visit", [["Euro", 5.01]]);

  await chooseRecipient(form, seed.ids[1], seed.payerId);
  await form.locator('[data-delivery="shared"]').click();
  await fillRewards(form, [["Euro", 1.01]]);
  await gm.locator("[data-quote-policy]").click();
  await gm.locator('dialog input[value="on"]').check();
  await gm.locator("dialog [data-allow-change]").check();
  await gm.locator("dialog [data-apply]:visible").click();
  await send({ gm, form });

  return { seed, player };
}

test("Custom Euro quote override shares odd cents for price, change and rewards", async ({
  world,
}) => {
  const { seed, player } = await shared(world);
  const invoice = root(player);
  const offers = invoice.locator("[data-share-owner]");

  await expect(offers).toHaveCount(2);
  await expect(offers.first().locator("[data-share-slider]")).toHaveCount(1);
  await expect(part(offers.first(), "Token")).toHaveValue("1");
  await expect(part(offers.first(), "Euro")).toHaveValue("0.51");
  await expect(part(offers.last(), "Euro")).toHaveValue("0.5");
  await invoice.locator("nav [data-party-step=rewards]").click();
  await expect(part(offers.first(), "Euro")).toHaveValue("0.51");
  await expect(part(offers.last(), "Euro")).toHaveValue("0.5");
  await invoice.locator("nav [data-party-step=review]").click();
  await click(player, "approve");
  await expect(invoice).toHaveAttribute("data-stage", "paid");
  expect(await balances(world.gm, seed)).toEqual([
    ["2", "0"],
    ["2", "0"],
  ]);

  const history = await historyRecord(world.gm);

  await expect(history.locator("[data-wallet-change]")).toHaveText(["1.49 Euro", "1.5 Euro"]);
});

test("Custom Euro draft survives adding a second currency while Compose is open", async ({
  world: { gm },
}) => {
  const seed = await investigators(gm, [["2.01", "3"]]);

  await addCurrency(await openCurrencies(gm), "Euro", "cash");

  const title = "Museum tour";
  const form = await mixedQuote(gm, seed, title, [["Euro", 1.01]]);

  await fillRewards(form, [["Euro", 0.05]]);

  const button = gm.locator("[data-quote-policy]");

  await button.click();
  await gm.locator('dialog input[value="on"]').check();
  await gm.locator("dialog [data-allow-change]").uncheck();
  await gm.locator("dialog [data-apply]:visible").click();
  await addCurrency(await openCurrencies(gm), "Token", "assets");
  await gm
    .getByRole("navigation", { name: "Pane 1 destination" })
    .getByRole("button", { name: "Compose", exact: true })
    .click();
  await expect(form.locator("[data-catalog-prices] [data-currency-label=Token]")).toBeVisible();
  await expect(form.locator("[data-catalog-prices] [data-currency-label=Euro]")).toHaveValue(
    "1.01",
  );
  await expect(form.locator("[data-rewards] [data-currency-label=Euro]")).toHaveValue("0.05");
  await expect(form.locator("[name=title]")).toHaveValue(title);
  await expect(form.locator("[data-recipient-pair]:checked")).toHaveCount(1);
  await expect(button).toHaveText("2 currencies · Exact only");
});
