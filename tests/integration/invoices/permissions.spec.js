import { captureUI } from "../helpers/evidence.js";
import { compose, history, incoming, issue, saved, seedActor } from "../helpers/invoice.js";
import { dndBalances, sendQuote } from "../helpers/payment.js";
import { fillRewards } from "../helpers/rewards.js";
import { expect, test } from "../helpers/world.js";

async function sendResponse(page, invoiceId) {
  await page.evaluate(async (invoiceId) => {
    const { submitResponse } = await import(
      "/modules/adventurers-ledger/scripts/infrastructure/persistence/foundry-invoices.js"
    );

    await submitResponse(invoiceId, "accept", "Fixture response");
  }, invoiceId);
}

async function assertRecipientAccess(bystander, invoiceId) {
  const record = await bystander.evaluate((id) => {
    const journal = game.journal.get(id);

    return {
      visible: journal.visible,
      raw: journal.getFlag("adventurers-ledger", "invoice"),
    };
  }, invoiceId);

  expect(record.visible).toBe(false);
  expect(record.raw).toMatchObject({
    version: 1,
    type: "invoice",
    record: { snapshot: { description: "Private dinner" } },
  });
  expect(
    await bystander.evaluate(() => game.modules.get("adventurers-ledger").api.listInvoices()),
  ).toEqual([]);
}

test("INV-W04 a shared owner cannot open or pay an invoice addressed to another user", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const bystander = await open("Bystander");
  const payer = await open("Payer");
  const seed = await seedActor(gm, { shared: true });

  await issue(gm, { ...seed, shared: true }, "Private dinner", 6);
  await expect(incoming(payer).getByRole("heading", { name: "Private dinner" })).toBeVisible();

  const record = await saved(gm, seed.actorId, "Private dinner");

  await expect(incoming(bystander)).toBeHidden();
  await expect((await history(bystander)).getByText("No transactions yet")).toBeVisible();
  await assertRecipientAccess(bystander, record.id);
  await sendResponse(bystander, record.id);
  await incoming(payer)
    .getByLabel("Comment (optional unless declining)")
    .fill("Returning tomorrow.");
  await incoming(payer).getByRole("button", { name: "Decline" }).click();
  await expect
    .poll(() => saved(gm, seed.actorId, "Private dinner"))
    .toMatchObject({ status: "denied", balance: 20 });
  await captureUI(bystander, info, "final-ui");
});

test("INV-W05 a queued acceptance is rejected after ownership is revoked", async ({
  world,
}, info) => {
  const { gm, open } = world;
  const payer = await open("Payer");
  const seed = await seedActor(gm);
  const composer = await compose(gm, { ...seed, description: "Ferry", amount: 3 });

  await fillRewards(composer, [["sp", 2]]);
  await sendQuote(composer);
  await expect(incoming(payer).getByRole("heading", { name: "Ferry" })).toBeVisible();

  const record = await saved(gm, seed.actorId, "Ferry");

  await gm.evaluate(
    ({ actorId, payerId }) =>
      game.actors
        .get(actorId)
        .update({ [`ownership.${payerId}`]: CONST.DOCUMENT_OWNERSHIP_LEVELS.NONE }),
    seed,
  );
  await payer.waitForFunction((actorId) => !game.actors.get(actorId)?.isOwner, seed.actorId);
  await expect(incoming(payer).getByRole("button", { name: "Pay full balance" })).toBeDisabled();
  await sendResponse(payer, record.id);
  await expect
    .poll(() => saved(gm, seed.actorId, "Ferry"))
    .toMatchObject({ status: "ineligible", balance: 20 });
  expect(await dndBalances(gm, seed.actorId)).toMatchObject({ gp: 20, sp: 0 });
  await captureUI(gm, info, "final-ui");
});
