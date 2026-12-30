import { verifyCurrencyIcon } from "../helpers/currency-icons.js";
import { issue, reopenInstallment, seedActor } from "../helpers/invoice.js";
import { invoicePopup, invoiceRecord, paySelected, remainingBalance } from "../helpers/payment.js";
import { expect, test } from "../helpers/world.js";

test("INV-P08 dnd5e currency icons persist without changing an existing installment", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const description = "Balance before currency artwork changes";

  await issue(gm, seed, description, 7);

  const popup = invoicePopup(payer, description);

  await paySelected(popup, [[/ · Gold$/, 2]]);

  const record = () => invoiceRecord(gm, description);

  await expect.poll(record).toMatchObject({ status: "partial" });

  const { snapshot } = await record();

  await verifyCurrencyIcon(
    gm,
    info,
    "system.currency.gp",
    "systems/dnd5e/icons/currency/gold.webp",
  );
  expect(await record()).toMatchObject({ status: "partial", snapshot });
  await reopenInstallment(payer);
  await expect(remainingBalance(popup)).toContainText([/5\/.*gp/]);
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(record).toMatchObject({ status: "paid", snapshot });
});
