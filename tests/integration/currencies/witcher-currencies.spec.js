import { test, expect } from "../helpers/world.js";
import { openCurrencies } from "../helpers/manager.js";
import { wallets } from "../helpers/shared-systems.js";
import { mixedQuote, invoiceRecord } from "../helpers/payment.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { fillRewards } from "../helpers/rewards.js";
import { root, send, click } from "../helpers/shared-flow.js";
import { historyRecord, incoming, sendOneOff } from "../helpers/invoice.js";
import { narrowInvoice } from "../helpers/pane-width.js";

test.skip(!process.env.E2E_FOUNDRY_WITCHER, "Set the pinned Witcher system fixture path.");

const name = "Seven currencies";
const pieces = [
  ["Crown", 0.5],
  ["Oren", 0.5],
  ["Floren", 0.25],
  ["Lintar", 0.25],
  ["Ducat", 0.5],
  ["Bizant", 0.25],
  ["FalseCoin", 0.5],
];
const price = pieces.map(([label, amount]) => [label, amount * 2]);
const change = "0.25 Floren + 1 Ducat";
const half = "0.5 Bizant + 0.25 Floren + 0.5 Crown + 0.5 Ducat";

async function configure(gm, allowChange) {
  const pane = await openCurrencies(gm);

  for (const [label] of pieces) await pane.getByLabel("Show " + label + " by default").check();
  await pane.locator('[data-currency="save"]').click();
  await expect(pane.locator('[data-currency="save"]')).toBeDisabled();
  await pane.locator('[data-currency="reporting"]').click();
  await pane.locator("[name=conversions]").check();
  await pane.locator("[name=allowChange]").setChecked(allowChange);
  await pane.locator("button[type=submit]").click();
  await expect(pane.locator("[data-show-currency]:checked")).toHaveCount(7);
}

async function setup({ gm, open }, allowChange = true) {
  const seed = await wallets(gm);

  await gm.evaluate(async (ids) => {
    for (const id of ids) await game.actors.get(id).update({ "system.currency.falsecoin": 1 });
  }, seed.ids);

  const player = await open("Payer");

  await configure(gm, allowChange);

  const form = await mixedQuote(gm, seed, name, price);

  await fillRewards(form, pieces);

  return { seed, player, form };
}

function balance(gm, id) {
  return gm.evaluate(
    ({ id, labels }) => {
      const coins = game.actors.get(id).toObject().system.currency;

      return labels.map((label) => coins[label.toLowerCase()]);
    },
    { id, labels: pieces.map(([label]) => label) },
  );
}

async function checkInputs(panel) {
  await expect(panel.locator("[data-coin-part]")).toHaveCount(6);
  for (const [label, amount] of pieces.slice(0, 6))
    await expect(panel.locator('[data-coin-part][aria-label$="' + label + '"]')).toHaveAttribute(
      "step",
      String(amount),
    );
}

async function checkShared(invoice, info, step) {
  const offer = invoice.locator("[data-share-owner]").first();

  await checkInputs(offer);
  await expect(offer.locator("[data-share-slider]")).toHaveCount(2);

  const combined = offer.locator("[data-share-coin]:has([data-coin-part])");

  await expect(combined.locator("[data-share-slider]")).toHaveCount(1);
  await expect(offer.locator('[data-share-amount][aria-label$="FalseCoin"]')).toHaveValue("0.5");
  await narrowInvoice(invoice, 1252);
  await invoice.screenshot({
    path: info.outputPath(step + ".png"),
    style: "#notifications{visibility:hidden}",
  });
}

test("All Witcher currencies split Price and Rewards with FalseCoin separate", async ({
  world,
}, info) => {
  const { gm } = world;
  const { seed, player, form } = await setup(world);

  await chooseRecipient(form, seed.ids[1], seed.payerId);
  await form.locator('[data-delivery="shared"]').click();
  await send({ gm, form });

  const invoice = root(player);

  await player.setViewportSize({ width: 1450, height: 1800 });
  await checkShared(invoice, info, "price");
  await expect(invoice.locator("[data-wallet-paid]").first()).toHaveText(
    "4.5 Crown + 0.5 FalseCoin",
  );
  await expect(invoice.locator("[data-wallet-change]").first()).toHaveText(change);
  await invoice.locator("nav [data-party-step=rewards]").click();
  await checkShared(invoice, info, "rewards");
  await invoice.locator("nav [data-party-step=review]").click();
  await click(player, "approve");
  await expect(invoice).toHaveAttribute("data-stage", "paid");
  expect(await balance(gm, seed.ids[0])).toEqual([4.5, 0, 0.5, 0, 1, 0.25, 1]);
  expect(await balance(gm, seed.ids[1])).toEqual([7, 0, 0.25, 0, 1.5, 0.25, 0.5]);

  const history = await historyRecord(gm);

  await expect(history.locator("[data-wallet-change]")).toHaveText([change, change]);
});

async function selectHalf(invoice) {
  await invoice.locator("[data-choose-payment]").click();

  const panel = invoice.locator("[data-contribution-picker]");

  await checkInputs(panel);

  const icons = panel.locator("img");

  await expect(icons).toHaveCount(7);
  await expect
    .poll(() => icons.evaluateAll((images) => images.every((icon) => icon.naturalWidth > 0)))
    .toBe(true);

  const separate = panel.locator('[name^="contribution-"]');

  await expect(separate).toHaveCount(1);
  await expect(panel.locator(".invoices-contribution")).toContainText("FalseCoin");
  for (const [label, amount] of pieces.slice(0, 6))
    await panel.locator('[data-coin-part][aria-label$="' + label + '"]').fill(String(amount));
  await separate.fill("0.5");
}

async function reopen(player) {
  await player.reload();
  await player.locator("[data-invoice-manager]").click();
  await player.locator('[data-manager-panel="pending"] [data-history-open]').first().click();
}

async function checkHalf(invoice, info) {
  await selectHalf(invoice);
  await expect(invoice.locator("[data-wallet-paid]")).toHaveText("4.5 Crown + 0.5 FalseCoin");
  await expect(invoice.locator("[data-wallet-change]")).toHaveText(change);

  const amount = half.replaceAll(" + ", ", ") + ", 0.5 FalseCoin";

  await expect(invoice.locator("[data-payment-feedback]")).toHaveText(
    "Pay " + amount + " now. Remaining balance will be " + amount + ".",
  );
  await invoice.page().setViewportSize({ width: 1450, height: 1600 });
  await narrowInvoice(invoice, 412);
  await invoice.screenshot({ path: info.outputPath("partial.png") });
}

test("All Witcher currencies preserve partial payment, change and rewards after reload", async ({
  world,
}, info) => {
  const { gm } = world;
  const { seed, player, form } = await setup(world);

  await sendOneOff(form);

  const invoice = incoming(player);

  await checkHalf(invoice, info);
  await invoice.locator("[data-action=contribute]").click();
  await expect.poll(() => invoiceRecord(gm, name)).toMatchObject({ status: "partial" });
  expect(await balance(gm, seed.actorId)).toEqual([4.5, 0, 0.25, 0, 1, 0, 0.5]);
  await reopen(player);

  const rest = "0.25 Floren + 2.5 Crown + 0.5 Ducat + 0.5 FalseCoin";

  await expect(invoice.locator("[data-wallet-paid]")).toHaveText(rest);
  await invoice.locator("[data-action=accept]").click();
  await expect.poll(() => invoiceRecord(gm, name)).toMatchObject({ status: "paid" });
  expect(await balance(gm, seed.actorId)).toEqual([2.5, 0.5, 0.25, 0.25, 1, 0.25, 0.5]);

  const history = await historyRecord(gm);

  await expect(history.locator("[data-wallet-paid]")).toHaveText([
    "4.5 Crown + 0.5 FalseCoin",
    rest,
  ]);
  await expect(history.locator("[data-wallet-change]").first()).toHaveText(change);
});

test("All Witcher currencies require exact individual installments when change is off", async ({
  world,
}) => {
  const { gm } = world;
  const { seed, player, form } = await setup(world, false);

  await sendOneOff(form);

  const invoice = incoming(player);

  await selectHalf(invoice);

  const pay = invoice.locator("[data-action=contribute]");

  await expect(pay).toBeDisabled();
  await expect(invoice.locator("[data-wallet]")).toContainText("Exact coins needed");
  await invoice.locator('[data-coin-part][aria-label$="Floren"]').fill("0");
  await invoice.locator('[data-coin-part][aria-label$="Ducat"]').fill("0");
  await expect(invoice.locator("[data-wallet-paid]")).toHaveText("2.5 Crown + 0.5 FalseCoin");
  await pay.click();
  await expect.poll(() => invoiceRecord(gm, name)).toMatchObject({ status: "partial" });
  expect(await balance(gm, seed.actorId)).toEqual([6.5, 0, 0, 0, 0, 0, 0.5]);
});
