import { transactionReview } from "../helpers/review.js";
import { captureUI } from "../helpers/evidence.js";
import {
  compose,
  historyRecord,
  seedActor,
  useOriginalCoins,
  reopenInstallment,
} from "../helpers/invoice.js";
import { openManager } from "../helpers/manager.js";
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

async function mixedOffer(gm, seed, description, itemUUID, itemAmount, reward = "sp") {
  const composer = await mixedQuote(gm, seed, description, [
    ["gp", 8],
    [{ uuid: itemUUID }, itemAmount],
  ]);
  await useOriginalCoins(gm);
  await fillRewards(composer, [[reward, 2]]);
  await composer.getByRole("button", { name: /Preview quote|Review transaction/ }).click();
  await expect(
    transactionReview(composer).locator(".invoices-reward-indicator").filter({ hasText: reward }),
  ).toBeVisible();
  await sendQuote(composer);
}

async function verifyReopened(payer, popup, description, info) {
  const amount = (label) => popup.getByText(label, { exact: true }).locator("..").locator("dd");
  await expect(amount("Original charges")).toHaveText("8 gp, 4 Guild Voucher");
  await expect(popup.getByText("After all charges are paid.")).toBeVisible();
  await expect(amount("Confirmed payments")).toHaveText("3 gp, 1 Guild Voucher");
  await expect(amount("Remaining balance")).toHaveText("5 gp, 3 Guild Voucher");
  await popup.locator("[data-choose-payment]").click();
  await expect(popup.getByRole("spinbutton", { name: "gp (5 remaining)" })).toHaveAttribute(
    "max",
    "5",
  );
  await payer.setViewportSize({ width: 1440, height: 1600 });
  await payer
    .locator("#notifications .notification")
    .filter({ hasText: /no Token in this Scene/i })
    .evaluateAll((notes) => notes.forEach((note) => note.click()));
  await captureUI(payer, info, "resumed-installment");
  await popup.screenshot({ path: info.outputPath("payment-expanded.png") });
  await popup.locator("[data-card-collection]").click();
  const row = await historyRecord(payer, description);
  await expect(row.getByText("Outstanding", { exact: true }).locator("+ dd")).toContainText(
    /5 gp.*3 Guild Voucher/s,
  );
  await reopenInstallment(payer);
}

async function finishInstallments(payer, popup, record) {
  await paySelected(popup, [[/^Guild Voucher /, 3]]);
  await expect.poll(record).toMatchObject({
    status: "partial",
    contributions: [{ amounts: [3, 1] }, { amounts: [0, 3] }],
  });
  await reopenInstallment(payer);
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(record).toMatchObject({
    status: "paid",
    contributions: [{ amounts: [3, 1] }, { amounts: [0, 3] }, { amounts: [5, 0] }],
  });
}

test("TX-F01 mixed installments survive reload and grant rewards only on fulfillment", async ({
  world,
}, info) => {
  const { gm, open } = world;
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
    snapshot: { version: 8, rewardRelease: "onFulfillment" },
  });
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 17, sp: 6, vouchers: 4 });
  await reopenInstallment(payer);
  await verifyReopened(payer, popup, description, info);
  await finishInstallments(payer, popup, record);
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 12, sp: 8, vouchers: 1 });
});

async function interruptContribution(gm, payer, description, popup) {
  await gm.evaluate(() => {
    Hooks.once("preDeleteItem", () => false);
  });
  await reopenInstallment(payer);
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
  const gmHistory = await historyRecord(gm, description);
  await expect(
    gmHistory.getByText("Confirmed payments", { exact: true }).locator("+ dd"),
  ).toContainText("3 gp");
  const outstanding = gmHistory.getByText("Outstanding", { exact: true }).locator("+ dd");
  await expect(outstanding.getByRole("button")).toHaveText(["5 gp", "1 Writ"]);
  await gmHistory.getByText("Review payment writes").click();
  await expect(gmHistory.getByText("Payment under review: 5 gp, 1 Writ")).toBeVisible();
  await expect(gmHistory.getByText("1 → 0 planned · 1 now · Write unconfirmed")).toBeVisible();
  await expect(gmHistory.getByText("12 → 14 planned · 12 now · Write unconfirmed")).toBeVisible();
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 12, sp: 6, writ: true });
  await captureUI(gm, info, "interrupted-installment-review");
});

async function rejectEmptySelection(popup, gm, description) {
  await popup.locator("[data-choose-payment]").click();
  await expect(popup.getByRole("button", { name: "Pay selected amounts" })).toBeDisabled();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "pending" });
}

test("TX-F03 declining retains an earlier contribution in history and statistics", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const description = "Declined guild dues";
  await secretOffer(gm, seed, description);
  const popup = invoicePopup(payer, description);
  await rejectEmptySelection(popup, gm, description);
  await paySelected(popup, [[/^gp /, 2]]);
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "partial" });
  await reopenInstallment(payer);
  await confirmDecline(popup, info);
  await expect
    .poll(() => invoiceRecord(gm, description))
    .toMatchObject({
      status: "denied",
      contributions: [{ amounts: [2] }],
    });
  const declined = await historyRecord(payer, description);
  await expect(declined).toContainText("Not granted");
  await expect(declined).toContainText("1 sealed");
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 18 });
  const manager = await openManager(gm);
  await manager.getByRole("button", { name: "Statistics" }).click();
  await expect(manager.locator(".invoices-tender-totals")).toContainText("2 Gold");
});

async function secretOffer(gm, seed, description) {
  const composer = await compose(gm, { ...seed, description, amount: 7 });
  await useOriginalCoins(gm);
  await fillRewards(composer, [["sp", 5]]);
  await composer.getByRole("checkbox", { name: /Secret reward.*sp$/ }).check();
  await sendQuote(composer);
}

async function confirmDecline(popup, info) {
  await popup.getByRole("button", { name: "Decline" }).click();
  await popup.getByRole("button", { name: "Keep invoice open" }).click();
  await expect(popup.getByRole("button", { name: "Decline", exact: true })).toBeFocused();
  await popup.getByRole("button", { name: "Decline", exact: true }).click();
  const confirm = popup.getByRole("button", { name: "Decline balance" });
  await confirm.click();
  await expect(popup.getByRole("alert")).toContainText("Enter a reason");
  await expect(popup.getByLabel(/Comment/)).toBeFocused();
  const path = info.outputPath("decline-remaining-balance.png");
  await popup.screenshot({ path });
  await info.attach("decline-remaining-balance", { path, contentType: "image/png" });
  await popup.getByLabel(/Comment/).fill("Returning tomorrow.");
  await confirm.click();
}
