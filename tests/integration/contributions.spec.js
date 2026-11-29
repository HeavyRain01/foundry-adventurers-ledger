import { captureUI } from "./helpers/evidence.js";
import { history, issue, seedActor } from "./helpers/invoice.js";
import { openManager } from "./helpers/manager.js";
import {
  dndBalances,
  invoicePopup,
  invoiceRecord,
  mixedQuote,
  paySelected,
  seedDndItems,
  sendQuote,
} from "./helpers/payment.js";
import { fillRewards } from "./helpers/rewards.js";
import { expect, test } from "./helpers/world.js";

async function mixedOffer(gm, seed, description, itemUUID, itemAmount, reward = "sp") {
  const composer = await mixedQuote(gm, seed, description, [
    ["gp", 8],
    [{ uuid: itemUUID }, itemAmount],
  ]);
  await fillRewards(composer, [[reward, 2]]);
  await composer.getByRole("button", { name: "Preview quote" }).click();
  await expect(
    composer.getByText(`Cora receives 2 ${reward} when all charges are paid.`),
  ).toBeVisible();
  await sendQuote(composer);
}

async function verifyReopened(payer, popup, description, info) {
  const amount = (label) => popup.getByText(label, { exact: true }).locator("..").locator("dd");
  await expect(amount("Original charges")).toHaveText("8 gp, 4 Guild Voucher");
  await expect(popup.getByText("Cora receives 2 sp when all charges are paid.")).toBeVisible();
  await expect(amount("Confirmed payments")).toHaveText("3 gp, 1 Guild Voucher");
  await expect(amount("Remaining balance")).toHaveText("5 gp, 3 Guild Voucher");
  await popup.getByText("Choose amounts to pay", { exact: true }).click();
  await expect(popup.getByRole("spinbutton", { name: "gp (5 remaining)" })).toHaveAttribute(
    "max",
    "5",
  );
  await captureUI(payer, info, "resumed-installment");
  await popup.getByRole("button", { name: "Close Window" }).click();
  const row = (await history(payer)).locator("article").filter({ hasText: description });
  await expect(row.getByText("Remaining charges: 5 gp, 3 Guild Voucher")).toBeVisible();
  await row.getByRole("button", { name: "Review transaction" }).click();
}

async function finishInstallments(payer, popup, record) {
  await paySelected(popup, [[/^Guild Voucher /, 3]]);
  await expect.poll(record).toMatchObject({
    status: "partial",
    contributions: [{ amounts: [3, 1] }, { amounts: [0, 3] }],
  });
  const payerHistory = payer.getByRole("dialog", { name: "My history" });
  await payerHistory.getByRole("button", { name: "Close Window" }).click();
  await (await history(payer)).getByRole("button", { name: "Review transaction" }).click();
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(record).toMatchObject({
    status: "paid",
    contributions: [{ amounts: [3, 1] }, { amounts: [0, 3] }, { amounts: [5, 0] }],
  });
}

test("TX-F01 mixed installments survive reload and grant rewards only on fulfillment", async ({
  world,
}, info) => {
  const { gm, open, rejoin } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const { source } = await seedDndItems(gm, seed.actorId);
  const description = "Installment guild dues";
  await mixedOffer(gm, seed, description, source, 4);
  const popup = invoicePopup(payer, description);
  await paySelected(popup, [
    [/^gp /, 3],
    [/^Guild Voucher /, 1],
  ]);
  const record = () => invoiceRecord(gm, description);
  await expect.poll(record).toMatchObject({
    status: "partial",
    contributions: [{ amounts: [3, 1] }],
    snapshot: { version: 7, rewardRelease: "onFulfillment" },
  });
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 17, sp: 6, vouchers: 4 });
  await rejoin(payer, "Payer");
  await verifyReopened(payer, popup, description, info);
  await finishInstallments(payer, popup, record);
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 12, sp: 8, vouchers: 1 });
});

async function interruptContribution(gm, payer, description, popup) {
  await gm.evaluate(() => {
    Hooks.once("preDeleteItem", () => false);
  });
  const payerHistory = await history(payer);
  await payerHistory.getByRole("button", { name: "Review transaction" }).click();
  await paySelected(popup, [
    [/^gp /, 5],
    [/^Writ /, 1],
  ]);
  await expect
    .poll(() => invoiceRecord(gm, description))
    .toMatchObject({
      status: "processing",
      contributions: [{ amounts: [3, 0] }],
      payment: { amounts: [5, 1], confirmed: 1 },
    });
}

test("TX-F02 an interrupted final contribution retains prior progress and waits to grant rewards", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const { writ } = await seedDndItems(gm, seed.actorId);
  const description = "Interrupted guild dues";
  await mixedOffer(gm, seed, description, writ, 1, "gp");
  const popup = invoicePopup(payer, description);
  await paySelected(popup, [[/^gp /, 3]]);
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "partial" });
  await interruptContribution(gm, payer, description, popup);
  const gmHistory = await history(gm);
  await expect(gmHistory.getByText("Confirmed payments: 3 gp")).toBeVisible();
  await expect(gmHistory.getByText("Remaining charges: 5 gp, 1 Writ")).toBeVisible();
  await gmHistory.getByText("Review payment writes").click();
  await expect(gmHistory.getByText("Payment under review: 5 gp, 1 Writ")).toBeVisible();
  await expect(gmHistory.getByText("1 → 0 planned · 1 now · Write unconfirmed")).toBeVisible();
  await expect(gmHistory.getByText("12 → 14 planned · 12 now · Write unconfirmed")).toBeVisible();
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 12, sp: 6, writ: true });
  await captureUI(gm, info, "interrupted-installment-review");
});

async function rejectEmptySelection(payer, popup, gm, description) {
  await popup.getByRole("button", { name: "Pay selected amounts" }).click();
  await expect(
    payer.getByText(
      "Choose at least one amount and use whole numbers within the remaining charges.",
      { exact: true },
    ),
  ).toBeVisible();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "pending" });
}

test("TX-F03 declining retains an earlier contribution in history and statistics", async ({
  world,
}) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const description = "Declined guild dues";
  await issue(gm, seed, description, 7);
  const popup = invoicePopup(payer, description);
  await rejectEmptySelection(payer, popup, gm, description);
  await paySelected(popup, [[/^gp /, 2]]);
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "partial" });
  await (await history(payer)).getByRole("button", { name: "Review transaction" }).click();
  await popup.getByRole("button", { name: "Decline" }).click();
  await expect
    .poll(() => invoiceRecord(gm, description))
    .toMatchObject({
      status: "denied",
      contributions: [{ amounts: [2] }],
    });
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 18 });
  const manager = await openManager(gm);
  await manager.getByRole("button", { name: "Statistics" }).click();
  const currencies = manager
    .locator(".invoices-totals section")
    .filter({ hasText: "Currencies charged" });
  await expect(currencies.locator("dd")).toHaveText("2");
});
