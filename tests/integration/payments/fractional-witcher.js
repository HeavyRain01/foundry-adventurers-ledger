import { reopenInstallment } from "../helpers/invoice.js";
import { matchPaneWidth } from "../helpers/place-detail.js";
import { captureUI } from "../helpers/evidence.js";

import { openCurrencies } from "../helpers/manager.js";
import {
  invoicePopup,
  invoiceRecord,
  mixedQuote,
  paySelected,
  remainingBalance,
  sendQuote,
} from "../helpers/payment.js";
import { fillRewards } from "../helpers/rewards.js";
import { expect } from "../helpers/world.js";

async function issueFraction(gm, seed, description, info) {
  const form = await mixedQuote(gm, seed, description, [["Crown", 1.25]]);
  await fillRewards(form, [["Floren", 0.1]]);
  const input = form.locator('[data-catalog-prices] [data-currency-label="Crown"]');
  await matchPaneWidth(form.locator("xpath=ancestor-or-self::*[@data-manager-panel][1]"), gm, 1100);
  await input.fill("1.256");
  expect(await input.evaluate((field) => field.checkValidity())).toBe(false);
  await expect(form.locator("[data-precision-feedback]").first()).toContainText(
    "valid denominations",
  );
  await form.locator("[data-precision-feedback]").first().scrollIntoViewIfNeeded();
  await captureUI(gm, info, "fractional-third-decimal");
  await input.fill("1.25");
  await captureUI(gm, info, "fractional-composer");
  await sendQuote(form);
}

async function disableCrowns(gm, info) {
  const currencies = await openCurrencies(gm);
  await currencies.getByRole("button", { name: "Edit Crown", exact: true }).click();
  const option = currencies.getByLabel("Allow smaller coins");
  await expect(option).toBeChecked();
  await matchPaneWidth(currencies, gm, 484);
  await captureUI(gm, info, "fractional-currency-option");
  await matchPaneWidth(currencies, gm, 412);
  await option.focus();
  await option.press("Space");
  await option.press("Space");
  await captureUI(gm, info, "fractional-keyboard-focus");
  await matchPaneWidth(currencies, gm, 484);
  await option.uncheck();
  await captureUI(gm, info, "fractional-currency-off");
  await currencies.getByRole("button", { name: "Save changes", exact: true }).click();
}

export async function fractionalWitcher(world, info, seedWallet, wallet) {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedWallet(gm);
  const description = "Fractional guild toll";
  await issueFraction(gm, seed, description, info);
  await disableCrowns(gm, info);
  const popup = invoicePopup(payer, description);
  await popup.locator("[data-choose-payment]").click();
  await popup.getByRole("spinbutton", { name: /^Crown / }).fill("0.50");
  await captureUI(payer, info, "fractional-contribution");
  await paySelected(popup, [[/^Crown /, 0.5]]);
  const record = () => invoiceRecord(gm, description);
  await expect.poll(record).toMatchObject({
    status: "partial",
    snapshot: {
      version: 8,
      lines: [{ amount: 1.25, precision: 2 }],
      rewards: [{ amount: 0.1, precision: 2 }],
    },
  });
  await reopenInstallment(payer);
  await expect(remainingBalance(popup)).toContainText(["0.75/11.5"]);
  await captureUI(payer, info, "fractional-balance");
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(record).toMatchObject({ status: "paid" });
  expect(await wallet(gm, seed.actorId)).toMatchObject({ crown: 10.75, floren: 0.1 });
}
