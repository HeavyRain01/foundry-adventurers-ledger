import { reopenInstallment } from "../helpers/invoice.js";
import { captureUI } from "../helpers/evidence.js";
import { compose, historyRecord, issue, saved, seedActor } from "../helpers/invoice.js";
import { useOriginalCoins } from "../helpers/invoice.js";
import {
  dndBalances,
  invoicePopup,
  invoiceRecord,
  mixedQuote,
  paySelected,
  seedDndItems,
  sendQuote,
} from "../helpers/payment.js";
import { fillRewards } from "../helpers/rewards.js";
import { expect, test } from "../helpers/world.js";

async function inspectReview(gm, description, info) {
  const record = await historyRecord(gm, description);

  await record.getByText("Review payment writes").click();
  await expect(record.getByText("20 → 16 planned · 16 now · Write confirmed")).toBeVisible();
  await expect(record.getByText("1 → 0 planned · 1 now · Write unconfirmed")).toBeVisible();
  await captureUI(gm, info, "partial-payment-review");
}

async function interruptPayment(gm, payer, seed, description, writ) {
  await sendQuote(
    await mixedQuote(gm, seed, description, [
      ["gp", 4],
      [{ uuid: writ }, 1],
    ]),
  );
  await gm.evaluate(() => {
    Hooks.once("preDeleteItem", () => false);
  });
  await invoicePopup(payer, description).getByRole("button", { name: "Pay full balance" }).click();
  await expect(gm.getByText(/Adventurer’s Ledger couldn’t complete the action/)).toBeVisible();
  await expect
    .poll(() => invoiceRecord(gm, description))
    .toMatchObject({
      status: "processing",
      payment: { confirmed: 1 },
    });
}

test("INV-P04 a canceled item write survives a Foundry restart for reconciliation without another charge", async ({
  world,
  server,
}, info) => {
  test.setTimeout(180_000);

  const { gm, open, rejoin } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const { writ } = await seedDndItems(gm, seed.actorId);
  const description = "Interrupted payment";

  await interruptPayment(gm, payer, seed, description, writ);
  await server.restart();
  await rejoin(gm, "Gamemaster");
  await gm.waitForFunction(() => game.ready && game.users.activeGM?.id === game.user.id);
  await inspectReview(gm, description, info);
  await rejoin(payer, "Payer");

  const payerRecord = await historyRecord(payer, description);

  await expect(payerRecord.getByText(/Needs review/i)).toBeVisible();
  await expect(payerRecord.getByRole("button", { name: "Pay full balance" })).toHaveCount(0);
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 16, writ: true });
});

async function openRelief(gm, open) {
  const reliefId = await gm.evaluate(
    async () =>
      (
        await foundry.documents.User.create({
          name: "Relief GM",
          role: CONST.USER_ROLES.GAMEMASTER,
        })
      ).id,
  );
  const relief = await open("Relief GM");

  await gm.waitForFunction(
    (userId) => game.users.get(userId).getFlag("adventurers-ledger", "publicKeys"),
    reliefId,
  );

  return relief;
}

async function queueFromTwoTabs(gm, payer, seed) {
  const other = await payer.context().newPage();

  await other.goto(payer.url());
  await other.waitForFunction(() => game.ready);

  const composer = await compose(gm, {
    ...seed,
    description: "First concurrent invoice",
    amount: 3,
  });

  await useOriginalCoins(gm);
  await fillRewards(composer, [["sp", 5]]);
  await sendQuote(composer);

  const accept = (page, description) =>
    invoicePopup(page, description).getByRole("button", { name: "Pay full balance" });

  await expect(accept(other, "First concurrent invoice")).toBeVisible();
  await issue(gm, seed, "Second concurrent invoice", 4);
  await expect(accept(other, "Second concurrent invoice")).toBeVisible();
  await gm.close();
  await payer.waitForFunction(() => !game.users.activeGM);
  await accept(payer, "Second concurrent invoice").click();
  await invoicePopup(other, "Second concurrent invoice").locator("[data-card-collection]").click();
  await Promise.all([payer, other].map(contributeFromPending));

  return other;
}

async function contributeFromPending(tab) {
  const description = "First concurrent invoice";

  await tab
    .locator('[data-manager-panel="pending"] [data-history-open]')
    .filter({ hasText: description })
    .first()
    .click();
  await paySelected(invoicePopup(tab, description), [[/^gp /, 2]]);
}

test("INV-P05 duplicate tabs and concurrent actor payments survive a GM handoff", async ({
  world,
}) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const relief = await openRelief(gm, open);
  const reliefContext = relief.context();
  const reliefUrl = relief.url();

  await relief.close();
  await gm.waitForFunction(() => game.users.activeGM?.id === game.user.id);

  const seed = await seedActor(gm);
  const duplicate = await queueFromTwoTabs(gm, payer, seed);
  const successor = await reliefContext.newPage();

  await successor.goto(reliefUrl);
  await successor.waitForFunction(() => game.ready && game.users.activeGM?.id === game.user.id);
  await checkHandoff(successor, seed.actorId);

  // Both tabs have submitted and the successor has confirmed exactly one installment.
  // Release the extra canvas before loading the player's world again.
  await duplicate.close();
  await payer.bringToFront();
  await finishAfterHandoff(payer, successor, seed.actorId);
});

async function checkHandoff(successor, actorId) {
  await expect
    .poll(() => invoiceRecord(successor, "First concurrent invoice"))
    .toMatchObject({
      status: "partial",
      contributions: [{ amounts: [2] }],
    });
  await expect
    .poll(() => saved(successor, actorId, "Second concurrent invoice"))
    .toMatchObject({
      status: "paid",
      balance: 14,
    });
  expect(await dndBalances(successor, actorId)).toMatchObject({ gp: 14, sp: 0 });
}

async function finishAfterHandoff(payer, successor, actorId) {
  const description = "First concurrent invoice";

  await reopenInstallment(payer);
  await invoicePopup(payer, description).getByRole("button", { name: "Pay full balance" }).click();
  await expect
    .poll(() => saved(successor, actorId, description))
    .toMatchObject({ status: "paid", balance: 13 });
  expect(await dndBalances(successor, actorId)).toMatchObject({ gp: 13, sp: 5 });
}
