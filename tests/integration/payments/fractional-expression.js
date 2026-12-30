import { selectEntry } from "../helpers/catalog-choice.js";
import { openComposePane } from "../helpers/compose-pane.js";
import { invoicePopup, invoiceRecord } from "../helpers/payment.js";
import { chooseRecipient } from "../helpers/recipients.js";
import { expectCharge, transactionReview } from "../helpers/review.js";
import { catalogRecord } from "../helpers/service-list.js";
import { expect } from "../helpers/world.js";

const description = "Shared stable bill";

async function seedService(gm) {
  await catalogRecord(gm, {
    kind: "service",
    name: "Stabling",
    parameters: [
      { name: "days", type: "number" },
      { name: "bonus", type: "inlineRoll", formula: "1d1" },
    ],
    terms: {
      source: { type: "text", text: description },
      price: [{ tender: '["actor","system.currency.crown",null,null]', expression: "10 / @days" }],
      rewards: [
        { tenderId: '["actor","system.currency.oren",null,null]', expression: "@bonus / 8" },
      ],
    },
  });
}

export async function fractionalExpression({ gm, open }, seedWallet, wallet) {
  const payer = await open("Payer");
  const seed = await seedWallet(gm);
  await seedService(gm);
  const pane = await openComposePane(gm);
  await pane.getByRole("radio", { name: "Service quote" }).check();
  await selectEntry(pane, "Service", /^Stabling/);
  await chooseRecipient(pane, seed.actorId, seed.payerId);
  await pane.getByLabel("days", { exact: true }).fill("3");
  await pane.getByRole("button", { name: "Review transaction" }).click();
  await expectCharge(pane, 3.33);
  await transactionReview(pane).locator("[data-player-alert] input[value=open]").check();
  await transactionReview(pane).getByRole("button", { name: "Send to 1 recipient" }).click();
  const popup = invoicePopup(payer, description);
  await expect(popup.locator(".invoices-reward-indicator strong")).toHaveText("+0.13");
  await expect
    .poll(() => invoiceRecord(gm, description))
    .toMatchObject({
      status: "pending",
      snapshot: {
        lines: [{ amount: 3.33, precision: 2 }],
        rewards: [{ amount: 0.13, precision: 2 }],
      },
    });
  await popup.getByRole("button", { name: "Pay full balance" }).click();
  await expect.poll(() => invoiceRecord(gm, description)).toMatchObject({ status: "paid" });
  expect(await wallet(gm, seed.actorId)).toMatchObject({ crown: 8.67, oren: 2.13 });
}
